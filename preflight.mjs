// Local smoke test. No host login, model requests, user files or persistent study data.
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const cwd = fileURLToPath(new URL(".", import.meta.url));
const origin = "http://127.0.0.1:17635";
const sample = {
  term: "attention",
  context: "We use attention.",
  known: [],
  parent: "",
  level: "通俗",
};
const fixture = {
  zh: "注意力",
  explanation: "自检模拟卡片",
  role: "仅测试本机通信",
  prereqs: [],
};
let step = "检查 Node.js 版本",
  code;
function ok(msg) {
  console.log("  ✓ " + msg);
}
async function http(api, body, status = 200) {
  const res = await fetch(origin + "/api/" + api, {
    redirect: "error",
    signal: AbortSignal.timeout(4000),
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  assert.equal(res.status, status);
  return res.json();
}
function probe(calls, expectError = false) {
  const msgs = [
    [
      "initialize",
      {
        protocolVersion: "2025-06-18",
        clientInfo: { name: "ladder-preflight", version: "1" },
        capabilities: {},
      },
    ],
    ["notifications/initialized", {}],
    ["tools/list", {}],
    ...calls.map(([name, args]) => ["tools/call", { name, arguments: args }]),
  ];
  const input =
    msgs
      .map(([method, params], i) =>
        JSON.stringify({
          jsonrpc: "2.0",
          id: i === 1 ? undefined : i,
          method,
          params,
        }),
      )
      .join("\n") + "\n";
  const run = spawnSync(process.execPath, ["mcp.mjs"], {
    input,
    cwd,
    encoding: "utf8",
    windowsHide: true,
    timeout: 16000,
  });
  assert.equal(run.status, 0);
  const rows = run.stdout
    .trim()
    .split(/\r?\n/)
    .map((s) => JSON.parse(s));
  assert.deepEqual(
    rows.map((x) => x.id),
    [0, 2, ...calls.map((_, i) => i + 3)],
  );
  assert.equal(rows[0].result.protocolVersion, "2025-06-18");
  assert.deepEqual(rows[1].result.tools.map((t) => t.name).sort(), [
    "ladder_check_quote",
    "ladder_claim",
    "ladder_find",
    "ladder_open",
    "ladder_prepare",
    "ladder_read",
    "ladder_read_current",
    "ladder_return",
    "ladder_return_current",
    "ladder_search",
  ]);
  return rows.slice(2).map(({ result }) => {
    if (expectError) { assert.equal(result.isError, true); return result.content[0].text; }
    assert.ok(!result.isError);
    return JSON.parse(result.content[0].text);
  });
}
try {
  console.log("\n知阶  /  本机赛前自检   ·   不调用云端或模型\n");
  assert.ok(parseInt(process.versions.node) >= 22);
  ok("Node.js " + process.versions.node);
  step = "MCP 工具：请确认整包已解压，mcp.mjs 与 public 目录完整";
  const { context, term } = sample;
  const [prep, hit, yes, no, abbr, claim, contrast] = probe([
    ["ladder_prepare", sample],
    ["ladder_find", { context, term }],
    ["ladder_check_quote", { context, quote: "use attention" }],
    ["ladder_check_quote", { context, quote: "never use attention" }],
    [
      "ladder_find",
      { context: "A support vector machine (SVM).", term: "SVM" },
    ],
    [
      "ladder_claim",
      { context: "A was associated with B.", answer: "A 导致 B。" },
    ],
    ["ladder_claim", { context: "40% for group A versus 32% for group B." }],
  ]);
  assert.deepEqual(prep.input, sample);
  assert.equal(hit.count, 1);
  assert.equal(hit.hits[0].match, term);
  assert.deepEqual(yes.positions, [{ start: 3, end: 16 }]);
  assert.equal(no.count, 0);
  assert.equal(
    abbr.abbreviations.candidates[0].longForm,
    "support vector machine",
  );
  ok("缩写溯源：SVM 全称核对");
  assert.equal(claim.cues[0].risk.match, "导致");
  ok("原句与复述：关联和因果措辞核对");
  const gap = contrast.cues.find((x) => x.id === "percent");
  assert.equal(gap.points, 8);
  assert.equal(gap.relativePercent, 25);
  ok("组间对比：40% vs 32% → 差 8 个百分点，相对高 25%");
  ok("MCP 握手、10 项工具发现、任务整理与术语定位");
  ok("逐字核对：原摘录命中，加上 never 后未命中");
  step = "本机阅读器：请先双击「双击启动知阶.cmd」，保持窗口打开后重试";
  const status = await http("status");
  assert.equal(status.app, "knowledge-ladder");
  assert.equal(status.guided, true);
  assert.equal(status.sentence, true);
  const {key} = await http('guide', {id:'1706.03762v7', background:'会数组，不懂矩阵'});
  const ticket = await http('guide/redeem',{key});
  assert.equal(ticket.id,'1706.03762v7');
  assert.equal(ticket.background,'会数组，不懂矩阵');
  await http('guide/redeem',{key},404);
  await http('guide',{id:'https://example.com/x'},400);
  ok('精讲入口：编号校验与一次性打开');
  ok(
    "本机服务 " +
      origin +
      "（" +
      (status.engine ? "检测到模型配置，未推理" : "本地推理已停用") +
      "）",
  );
  step = '免码精讲：请先取消其他免码任务，确认阅读器和 MCP 均为新版';
  assert.equal(status.direct, true);
  const selection = {...sample, mode:'sentence', term:sample.context, background:'懂数组'};
  code = (await http('direct/start', selection)).code;
  await http('direct/start', sample, 409);
  await http('direct/read', {}, 403);
  await http('read', {code}, 403);
  assert.equal((await http('poll', {code})).read, false);
  const [first] = probe([['ladder_read_current', {}]]);
  assert.deepEqual(first.input, selection);
  assert.equal((await http('poll', {code})).read, true);
  await http('cancel', {code});
  const oldCode = code;
  code = (await http('direct/start', sample)).code;
  await http('cancel', {code:oldCode}, 404);
  const [second] = probe([['ladder_read_current', {}]]);
  assert.deepEqual(second.input, sample);
  assert.notEqual(first.taskId, second.taskId);
  const [late] = probe([['ladder_return_current', {...fixture, taskId:first.taskId}]], true);
  assert.match(late, /已取消或已更换/);
  const reply = ['ladder_return_current', {...fixture, taskId:second.taskId}];
  assert.equal(probe([reply])[0].ok, true);
  probe([reply], true);
  assert.deepEqual(await http('poll', {code}), fixture);
  await http('poll', {code}, 404);
  code = undefined;
  ok('免码选句与背景、术语回传、多窗口隔离、拒绝迟到及重复结果');
  step = "接力任务：检查服务版本和剩余槽位，等待过期后可重试";
  const share = await http("share", sample);
  assert.match(share.code, /^[0-9a-f]{12}$/);
  code = share.code;
  const ready = await http("poll", { code });
  const [read] = probe([["ladder_read", { code }]]);
  const after = await http("poll", { code });
  if (ready.read === undefined && after.read === undefined) {
    console.log(
      "  ! 当前是旧版服务，接力可用但没有读取进度；请在方便时重启知阶。",
    );
  } else {
    assert.equal(ready.read, false);
    assert.equal(after.read, true);
    ok("接力进度：未读取 → 已读取");
  }
  const [answer] = probe([["ladder_return", { code, ...fixture }]]);
  assert.deepEqual(read.input, sample);
  assert.equal(answer.ok, true);
  assert.deepEqual(await http("poll", { code }), fixture);
  ok("模拟卡片经 MCP 回传，本机阅读器接口取回内容一致");
  step = "一次性接力码：应在取回后失效";
  await http("read", { code }, 404);
  code = undefined;
  ok("重复读取已拒绝");
  step = "取消后的接力码不应再接受回传";
  code = (await http("share", sample)).code;
  await http("cancel", { code });
  await http("answer", { code, ...fixture }, 404);
  await http("poll", { code }, 404);
  code = undefined;
  ok("取消后迟到的回传已拒绝");
  console.log(
    "\n本机链路通过。不等于已安装 AStudio 技能、已调用宿主模型或已验证讲解质量。",
  );
} catch {
  console.error("\n未通过：" + step + "。");
  process.exitCode = 1;
} finally {
  if (code) await http("cancel", { code }).catch(() => {});
}
