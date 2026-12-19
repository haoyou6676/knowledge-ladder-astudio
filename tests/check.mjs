import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { lesson, card } from "../engine.mjs";
import { checkedParts } from "../engine.mjs";
import { papers, glossary, sample } from "../public/data.js";

test("两篇导读中所有下划线词和前置项都有可用的三层讲解", () => {
  const seen = new Set();
  function check(term) {
    if (seen.has(term)) return;
    seen.add(term);
    const c = glossary.get(term);
    assert.ok(c, term);
    assert.equal(c.levels.filter(Boolean).length, 3);
    c.prereqs.forEach(check);
  }
  for (const p of papers)
    for (const page of p.pages)
      for (const [, term] of page.matchAll(/\[([^\]]+)\]/g)) check(term);
  assert.equal(seen.size, glossary.size);
});
test("跨文献解释引用掌握状态，同一术语按论文切换语境", () => {
  const read = (t, d, k) => sample(t, d, 0, () => k);
  assert.notEqual(
    read("Self-Attention", 0, false).role,
    read("Self-Attention", 1, false).role,
  );
  assert.notEqual(
    read("Multi-Head Attention", 1, false).explanation,
    read("Multi-Head Attention", 1, true).explanation,
  );
});
test("上下文和记录受限，拒绝空回答，前置词去重", () => {
  const v = lesson({
    term: "kernel",
    context: "a".repeat(9999),
    known: Array(100).fill("x"),
    level: "其他",
  });
  assert.equal(v.input.known.length, 18);
  assert.equal(v.input.context.length, 1050);
  assert.equal(v.input.level, "通俗");
  assert.throws(() => lesson({}));
  assert.throws(() => card({}));
  assert.deepEqual(
    card({ role: "a", explanation: "b", prereqs: ["x", "x", "z"] }).prereqs,
    ["x", "z"],
  );
});
test("MCP stdio 初始化、发现与解释任务", () => {
  const methods = [
    "initialize",
    "notifications/initialized",
    "tools/list",
    "tools/call",
  ];
  const input =
    methods
      .map((method, i) =>
        JSON.stringify({
          jsonrpc: "2.0",
          id: i === 1 ? undefined : i,
          method,
          params:
            i === 3
              ? { name: "ladder_prepare", arguments: { term: "encoder" } }
              : { protocolVersion: "2025-06-18" },
        }),
      )
      .join("\n") + "\n";
  const result = spawnSync(process.execPath, ["mcp.mjs"], {
    input,
    encoding: "utf8",
    cwd: new URL("../", import.meta.url),
    timeout: 5000,
  });
  assert.equal(result.status, 0);
  const [init, list, call] = result.stdout
    .trim()
    .split("\n")
    .map(JSON.parse)
    .map((v) => v.result);
  assert.equal(init.protocolVersion, "2025-06-18");
  assert.equal(init.serverInfo.version, "0.14.0");
  assert.deepEqual(list.tools.map((t) => t.name).sort(), [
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
  assert.equal(JSON.parse(call.content[0].text).input.term, "encoder");
});

import {
  findClues,
  anchorFor,
  pageText,
  relevantKnown,
} from "../public/clues.js";
test("原文检索保留中文、缩写和符号，区分独立词与子串", () => {
  assert.equal(findClues("key monkey keyboard Key KEY", "key").count, 3);
  assert.equal(
    findClues("模型中的自注意力是指一种机制", "自注意力").hits[0].score,
    3,
  );
  assert.equal(findClues("C++ [0] .*", ".*").count, 1);
  assert.equal(
    findClues("Masked language modeling (MLM) is useful.", "MLM").hits[0].score,
    2,
  );
  assert.equal(findClues("one two", "onetwo").count, 0);
  assert.equal(findClues("   ", " ").count, 0);
});
test("同页重复项不混淆，定义优先；展示条数不冒充总数", () => {
  const text = "Test x. Test y. We define Test as a variable. Test z.";
  const r = findClues(text, "test");
  assert.equal(r.count, 4);
  assert.equal(r.hits.length, 2);
  assert.equal(r.hits[0].start, text.indexOf("Test as"));
  assert.equal(r.hits[0].score, 3);
  assert.equal(r.hits[1].start, 0);
});
test("PDF 跨行断词和跨节点匹配准确投影至文本层", () => {
  const p = pageText([
    { str: "Heading", hasEOL: true },
    { str: "We present bidirec-", hasEOL: true },
    { str: "tional" },
    { str: " encoding." },
  ]);
  const hit = findClues(p.text, "Bidirectional").hits[0];
  const a = anchorFor(p, hit);
  assert.equal(a.raw, "bidirec-tional");
  assert.equal(a.start, "HeadingWe present ".length);
  assert.equal(a.end - a.start, a.raw.length);
  assert.equal(
    findClues("multi‑\nhead  attention", "multi-head attention").count,
    1,
  );
  assert.equal(
    findClues("masked\nlanguage  modeling", "masked language modeling").count,
    1,
  );
  assert.equal(findClues("bidirectional", "direction").count, 0);
});
test("讲解只附相关的已掌握记录，剔除自身、仅收藏项和不相关内容", () => {
  const v = ["Key", "Query", "Self-Attention", "private", "time"].map(
    (term, time) => ({ term, known: time !== 1, time }),
  );
  const list = relevantKnown(
    v,
    "Self-Attention with Key and Query, runtime",
    (t) => t === "Self-Attention",
  );
  assert.deepEqual(list, ["Key"]);
  assert.equal(
    relevantKnown(Array(20).fill(v[0]), "key", () => false).length,
    6,
  );
});
test("MCP 检索可独立运行，返回原样片段，缺失、越限不伪造命中", () => {
  const context =
    "First sample. We define bidirec-\ntional as a test word. 另一条。";
  const input =
    [
      { term: "bidirectional", context },
      { term: "absent", context },
      { term: "x", context: "x".repeat(12001) },
    ]
      .map((args, id) =>
        JSON.stringify({
          jsonrpc: "2.0",
          method: "tools/call",
          id,
          params: { name: "ladder_find", arguments: args },
        }),
      )
      .join("\n") + "\n";
  const r = spawnSync(process.execPath, ["mcp.mjs"], {
    input,
    encoding: "utf8",
    cwd: new URL("../", import.meta.url),
    timeout: 5000,
  });
  assert.equal(r.status, 0);
  const [match, none, bad] = r.stdout
    .trim()
    .split("\n")
    .map(JSON.parse)
    .map((m) => m.result);
  const hit = JSON.parse(match.content[0].text).hits[0];
  assert.equal(hit.match, "bidirec-\ntional");
  assert.equal(hit.clue, "定义线索");
  assert.equal(context.slice(hit.from, hit.to), hit.excerpt);
  assert.equal(context.slice(hit.start, hit.end), hit.match);
  assert.equal(JSON.parse(none.content[0].text).count, 0);
  assert.ok(bad.isError);
});

import { summarize, csv, valid } from "../public/study.js";
test("阅读实验记录可汇总并导出，拒绝非法分数", () => {
  const rows = [
    {
      condition: "ladder",
      seconds: 20,
      score: 3,
      participant: "P1",
      task: "t",
      note: "",
      createdAt: "x",
    },
    {
      condition: "plain",
      seconds: 40,
      score: 1,
      participant: "P1",
      task: "t",
      note: "",
      createdAt: "x",
    },
  ];
  assert.equal(summarize(rows)[1].seconds, 20);
  assert.equal(summarize(rows)[0].score, 33);
  assert.match(csv(rows), /^condition,participant,seconds,score/);
  assert.match(csv(rows), /"P1"/);
  assert.equal(valid({ condition: "other", seconds: 1, score: 4 }), false);
});

import { saveStudy, loadStudy } from "../public/study.js";
test("不混合不同任务，轮次不是人数，不接受空分、负数和小数分", () => {
  const r = {
    condition: "plain",
    participant: "P1",
    score: 2,
    seconds: 10,
    task: "A",
  };
  const group = summarize(
    [r, { ...r, seconds: 20 }, { ...r, task: "B", seconds: 80 }],
    "A",
  );
  assert.deepEqual(group[0], {
    condition: "plain",
    n: 2,
    seconds: 15,
    score: 67,
  });
  assert.equal(group[1].n, 0);
  for (const change of [
    { score: null },
    { score: 1.5 },
    { score: -1 },
    { seconds: 0 },
    { seconds: -3 },
    { task: "   " },
  ])
    assert.equal(valid({ ...r, ...change }), false);
});
test("实验存储失败不报成功，导出保留引号与换行，公式作为文本输出", () => {
  const r = {
    condition: "ladder",
    participant: "=1+1",
    seconds: 10,
    score: 0,
    task: 'A, "test"\nB',
    note: " +3",
  };
  const storage = {
    setItem() {
      throw Error("storage unavailable");
    },
    getItem() {
      throw Error("storage unavailable");
    },
  };
  assert.equal(saveStudy([r], storage), false);
  assert.deepEqual(loadStudy(storage), []);
  const text = csv([r]);
  assert.ok(text.includes(`"'=1+1"`));
  assert.ok(text.includes(`"' +3"`));
  assert.ok(text.includes('"A, ""test""\nB"'));
});

import { checkQuote, passage, readingNote } from "../public/recall.js";
test("复述从所选位置截句，不偷换为同段中的其他释义", () => {
  assert.deepEqual(
    passage(
      "Attention is a term. Here, ",
      "attention",
      " means focus. Another use.",
    ),
    { before: "Here, ", match: "attention", after: " means focus." },
  );
  assert.deepEqual(passage("第一句。文中", "注意力", "代表选择。后文"), {
    before: "文中",
    match: "注意力",
    after: "代表选择。",
  });
});
test("摘录逐字核对保留 UTF-16 位置，不以大小写或近义词代替原句", () => {
  const text = "🔍Key  Key Key Key";
  const r = checkQuote(text, "Key");
  assert.equal(r.count, 4);
  assert.equal(r.positions.length, 3);
  assert.equal(r.positions[0].start, 2);
  for (const { start, end } of r.positions)
    assert.equal(text.slice(start, end), "Key");
  for (const q of ["key", "Key Key Key Key", "键向量"])
    assert.equal(checkQuote(text, q).matched, false);
  for (const q of ["", "    ", null, "a".repeat(1001)])
    assert.throws(() => checkQuote(text, q));
});
test("笔记默认不附摘录，显式勾选且有匹配时保持内容与缩进", () => {
  const x = {
    path: [],
    origin: "guide",
    answer: "<tag>",
    quote: "Private   Excerpt\n```\n second line",
    checked: true,
  };
  assert.ok(!readingNote(x).includes("Private"));
  assert.ok(
    !readingNote({ ...x, includeQuote: true, checked: false }).includes(
      "Private",
    ),
  );
  assert.ok(
    readingNote({ ...x, includeQuote: true }).includes(
      "````text\n" + x.quote + "\n````",
    ),
  );
});
test("MCP 可独立核对摘录，缺词不补写，越限拒绝", () => {
  const input =
    [
      { context: "QKV", quote: "QK" },
      { context: "QKV", quote: "Qk" },
      { context: "x".repeat(12001), quote: "x" },
    ]
      .map((a, id) =>
        JSON.stringify({
          jsonrpc: "2.0",
          id,
          method: "tools/call",
          params: { name: "ladder_check_quote", arguments: a },
        }),
      )
      .join("\n") + "\n";
  const r = spawnSync(process.execPath, ["mcp.mjs"], {
    input,
    encoding: "utf8",
    cwd: new URL("../", import.meta.url),
    timeout: 5000,
  });
  assert.equal(r.status, 0);
  const [a, b, c] = r.stdout
    .trim()
    .split("\n")
    .map(JSON.parse)
    .map((x) => x.result);
  assert.deepEqual(JSON.parse(a.content[0].text).positions, [
    { start: 0, end: 2 },
  ]);
  assert.equal(JSON.parse(b.content[0].text).matched, false);
  assert.ok(c.isError);
});

import { focusSentence } from "../public/recall.js";
test("同页同词：选择哪一句就保留哪一句，保留大小写与标点", () => {
  const a = "The kernel schedules tasks.",
    b = "The Kernel computes similarities.";
  const ctx = a + " " + b;
  for (const [index, expected] of [
    [4, a],
    [ctx.indexOf("Kernel"), b],
  ]) {
    const h = passage(
      ctx.slice(0, index),
      ctx.slice(index, index + 6),
      ctx.slice(index + 6),
    );
    assert.equal(focusSentence(ctx, "kernel", h), expected);
  }
});
test("中文句号分句，英文单词的一部分不算重复", () => {
  const a = "在认知实验中注意力表征受试者的专注程度。",
    b = "在模型中注意力为特征分配权重。";
  assert.equal(
    focusSentence(
      a + b,
      "注意力",
      passage(a + "在模型中", "注意力", "为特征分配权重。"),
    ),
    b,
  );
  assert.equal(
    focusSentence(
      "A key maps inputs. Some keys overlap.",
      "key",
      passage("A ", "key", " maps inputs."),
    ),
    "",
  );
});
test("同一句多次出现、短语境和未确认片段均不缩减上下文", () => {
  assert.equal(
    focusSentence(
      "A key and another key.",
      "key",
      passage("A ", "key", " and another key."),
    ),
    "",
  );
  assert.equal(
    focusSentence(
      "Key. Key is relevant.",
      "Key",
      passage("", "Key", ". Key is relevant."),
    ),
    "",
  );
  assert.equal(
    focusSentence(
      "Key one. Key two.",
      "Key",
      passage("", "Key", " absent here."),
    ),
    "",
  );
  assert.equal(focusSentence("Key one. Key two.", "Key", null), "");
});

test("标题和超长句被截断时，不宣称已找到完整句", () => {
  const wide = "A kernel " + "computes scores ".repeat(30) + ". Next kernel.";
  assert.equal(
    focusSentence(wide, "kernel", passage("A ", "kernel", wide.slice(8))),
    "",
  );
  const title = "The Kernel Lab author@example.org. A kernel acts here.";
  assert.equal(
    focusSentence(title, "Kernel", passage("The ", "Kernel", title.slice(10))),
    "",
  );
});

import {
  isAbbreviation,
  definitions,
  collectDefinitions,
} from "../public/abbreviations.js";
const expand = (text, term) =>
  collectDefinitions(definitions(text, term)).candidates;
test("从括号、反向括号和显式定义找全称，保留原文坐标", () => {
  for (const [term, source, expected] of [
    [
      "PCA",
      "😀应用 principal component analysis（PCA）。",
      "principal component analysis",
    ],
    [
      "SVM",
      "We use SVM (support vector machine) for this.",
      "support vector machine",
    ],
    [
      "BERT",
      "BERT, which stands for Bidi-\nrectional Encoder Representations from Trans-\r\nformers.",
      "Bidirectional Encoder Representations from Transformers",
    ],
    ["MLM", "a “masked lan-\nguage model” (MLM) task", "masked language model"],
    [
      "CNN",
      "CNN stands for convolutional neural network.",
      "convolutional neural network",
    ],
    ["NLP", "natural-language processing (NLP)", "natural-language processing"],
    ["BOW", "bag of words (BOW)", "bag of words"],
  ]) {
    const [d] = expand(source, term);
    assert.equal(d?.longForm, expected, term);
    assert.equal(d.raw, source.slice(d.start, d.end));
    assert.equal(
      source.slice(d.longStart, d.longEnd).replace(/-\r?\n/g, ""),
      expected,
    );
    assert.ok(d.raw.includes(term));
  }
});
test("拒绝字面噪声、矛盾首字母、跨句拼凑及无定义的同词命中", () => {
  for (const t of ["A", "AI!", "Bert", "P.C.A", "012", ".*", "ABCDEFGHIJKLM"])
    assert.equal(isAbbreviation(t), false);
  for (const source of [
    "PCA was used here.",
    "principal component analysis (pca)",
    "Principal. Component analysis (PCA)",
    "linear component analysis (PCA)",
    "PCA (principal component analysis was used)",
    "XPCA stands for principal component analysis",
    "PCA2 stands for principal component analysis",
    "the other study (PCA)",
  ])
    assert.equal(expand(source, "PCA").length, 0, source);
});
test("全称按大小写去重、保留多义与首处，超限有标志", () => {
  const first = expand("principal component analysis (PCA).", "PCA");
  const second =
    "PCA (Principal Component Analysis). posterior cerebral artery (PCA).";
  const merged = collectDefinitions(definitions(second, "PCA"), 6, first);
  assert.deepEqual(
    merged.candidates.map((d) => d.longForm),
    ["principal component analysis", "posterior cerebral artery"],
  );
  assert.equal(merged.truncated, false);
  assert.equal(
    collectDefinitions(definitions(second, "PCA"), 1, first).truncated,
    true,
  );
});
test("全称定位：PDF 换行不计入 DOM，但保留断词连字符", () => {
  const p = pageText([
    { str: "Test: “masked lan-", hasEOL: true },
    { str: "guage model” (MLM)." },
  ]);
  const [d] = expand(p.text, "MLM");
  const a = anchorFor(p, { start: d.longStart, end: d.longEnd });
  assert.equal(a.raw, "masked lan-guage model");
  assert.equal(p.text.replaceAll("\n", "").slice(a.start, a.end), a.raw);
});
test("手选候选时只取当前句，常规划词默认保留单次出现的宽语境", () => {
  const ctx = "Old topic. The SVM classified images. Next topic.";
  const h = passage(
    "Old topic. The ",
    "SVM",
    " classified images. Next topic.",
  );
  assert.equal(focusSentence(ctx, "SVM", h), "");
  assert.equal(
    focusSentence(ctx, "SVM", h, true),
    "The SVM classified images.",
  );
});
test("MCP 通过已授权片段返回原样全称证据，不依赖前三条命中", () => {
  const context =
    "PCA. PCA. PCA. principal component analysis (PCA). posterior cerebral artery (PCA).";
  const r = spawnSync(process.execPath, ["mcp.mjs"], {
    input:
      JSON.stringify({
        jsonrpc: "2.0",
        id: 17,
        method: "tools/call",
        params: { name: "ladder_find", arguments: { context, term: "PCA" } },
      }) + "\n",
    cwd: new URL("../", import.meta.url),
    encoding: "utf8",
    timeout: 5000,
  });
  assert.equal(r.status, 0);
  const data = JSON.parse(JSON.parse(r.stdout).result.content[0].text);
  assert.equal(data.hits.length, 3);
  assert.equal(data.abbreviations.candidates.length, 2);
  for (const d of data.abbreviations.candidates)
    assert.equal(d.raw, context.slice(d.start, d.end));
});

import { reviewClaim } from "../public/claims.js";
test("结论自查：中英文跨语言定位，偏移保留原样", () => {
  const c = "📖 In this sample, X was associated with Y.",
    a = "所有情况下 X 都导致 Y。";
  const { cues } = reviewClaim(c, a);
  assert.deepEqual(
    cues.map((x) => x.id),
    ["scope", "association"],
  );
  for (const x of cues) {
    assert.equal(c.slice(x.start, x.end), x.match);
    assert.equal(a.slice(x.risk.start, x.risk.end), x.risk.match);
  }
  assert.equal(cues[1].risk.match, "导致");
  assert.equal(
    reviewClaim("有关联。", "X causes Y.").cues[0].risk.match,
    "causes",
  );
});
test("否定因果和谨慎表达不标为强断言；不把所有文字都当作结论", () => {
  for (const a of [
    "不能证明 X 导致 Y。",
    "X 与 Y 相关，不等于因果关系。",
    "This does not imply X causes Y.",
    "X 与 Y 存在关联。",
  ])
    assert.ok(!reviewClaim("X is correlated with Y.", a).cues[0].risk);
  assert.deepEqual(reviewClaim("This paper was published on May 12.").cues, []);
  assert.deepEqual(reviewClaim("The cat sat there.", "绝对有效。").cues, []);
});
test("未显著、语气、基线各自触发相应复述提示", () => {
  for (const [c, a, t] of [
    ["差异不显著", "完全相同", "null"],
    [
      "No statistically significant difference was observed.",
      "两者等效",
      "null",
    ],
    ["Results suggest a change.", "证明了效果", "hedge"],
    ["优于对照组。", "最优", "comparison"],
  ])
    assert.equal(reviewClaim(c, a).cues.find((x) => x.risk)?.id, t);
});
test("百分点计算：只接受两个明确端点，不在零基线上除法", () => {
  const result = (c, a) =>
    reviewClaim(c, a).cues.find((x) => x.id === "percent");
  assert.match(result("from 80% to 84%").why, /4 个百分点.*5%/);
  assert.equal(
    result("准确率从80％提升至84％。", "提高了4%").risk.match,
    "提高了4%",
  );
  assert.ok(!result("from 80% to 84%", "提高了5%").risk);
  assert.match(result("由 0% 到 2%").why, /不能计算/);
  assert.match(result("from 12.5% to 10%").why, /下降 2.5 个百分点.*-20%/);
  assert.equal(result("from 20 to 30%"), undefined);
  assert.equal(result("p = 0.04"), undefined);
});
test("结论输入边界、可选复述和原有导出隐私", () => {
  for (const [c, a] of [
    ["  ", ""],
    ["a".repeat(1001), ""],
    ["test", "b".repeat(601)],
    ["ok", {}],
  ])
    assert.throws(() => reviewClaim(c, a));
  const { cues } = reviewClaim("FictionalSubject may fail.", "证明了");
  const note = readingNote({ origin: "demo", path: [], checked: false, cues });
  assert.ok(!note.includes("FictionalSubject"));
  assert.ok(note.includes("措辞自查"));
});
test("MCP 独立复述自查，拒绝超长片段", () => {
  const input =
    [
      { context: "This may help.", answer: "一定会有效。" },
      { context: "a".repeat(1001) },
      { context: "12 percentage points vs 4 percent" },
    ]
      .map((args, id) =>
        JSON.stringify({
          jsonrpc: "2.0",
          id,
          method: "tools/call",
          params: { name: "ladder_claim", arguments: args },
        }),
      )
      .join("\n") + "\n";
  const r = spawnSync(process.execPath, ["mcp.mjs"], {
    input,
    cwd: new URL("../", import.meta.url),
    encoding: "utf8",
    timeout: 5000,
  });
  assert.equal(r.status, 0);
  const [ok, bad, mixed] = r.stdout
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line).result);
  assert.equal(JSON.parse(ok.content[0].text).cues[0].risk.match, "一定会");
  assert.ok(bad.isError);
  const units = JSON.parse(mixed.content[0].text).cues.find(c => c.id === "mixed-units");
  assert.equal(units.other.match, "4 percent");
  assert.ok(!("points" in units));
});

import {
  materials,
  passageFor,
  orderFor,
  grade,
  savePair,
  loadPairs,
  results,
  pairedCsv,
  summaryText,
} from "../public/trial.js";

function trialExample(id = "P001") {
  return {
    id,
    rounds: orderFor(id).map(({ tool, text }) => ({
      tool,
      text,
      answers:
        tool === "ladder"
          ? materials[text].items.map((item) => item[2])
          : [0, 0, 0],
      confirmed: true,
      ms: tool === "ladder" ? 15120 : 21000,
    })),
  };
}
test("配对试读：四种顺序独立轮换，每人两文各一次，两种工具各一次", () => {
  const orders = ["P001", "P002", "P003", "P004"].map(orderFor);
  assert.deepEqual(
    orders.map((o) => o.map((r) => r.tool + r.text).join("/")),
    ["ladderA/plainB", "plainA/ladderB", "ladderB/plainA", "plainB/ladderA"],
  );
  assert.deepEqual(orderFor("P005"), orders[0]);
  for (const bad of ["P000", "P0001", "+1", "p001", "P001\n", null])
    assert.equal(orderFor(bad), null);
});
test("配对试读：不写半轮、未确认、篡改题序或重复编号，损坏数据保留原样", () => {
  let raw = null;
  const store = {
    getItem: () => raw,
    setItem: (_, v) => {
      raw = v;
    },
  };
  const p = trialExample();
  savePair(p, store);
  const baseline = raw;
  assert.throws(() => savePair(p, store), /duplicate/);
  for (const mutate of [
    (p) => p.rounds.pop(),
    (p) => p.rounds.reverse(),
    (p) => (p.rounds[1].tool = "plain"),
    (p) => (p.rounds[0].answers[0] = 9),
    (p) => (p.rounds[0].answers = [0, null, 0]),
    (p) => (p.rounds[0].ms = 0),
    (p) => (p.rounds[0].confirmed = false),
  ]) {
    const bad = trialExample("P002");
    mutate(bad);
    assert.throws(() => savePair(bad, store));
    assert.throws(() => results([bad]));
    assert.throws(() => pairedCsv([bad]));
  }
  assert.equal(raw, baseline);
  assert.deepEqual(loadPairs(store), [p]);
  assert.throws(() => results([p, p]));
  raw = "!";
  assert.throws(() => savePair(trialExample("P002"), store));
  assert.equal(raw, "!");
});
test("配对汇总与 CSV：使用实际答案重算得分，不信任传入总分，不含原文或备注", () => {
  const rows = [trialExample(), trialExample("P002")];
  rows[0].rounds[0].score = 100;
  rows[0].note = "secret";
  assert.equal(results([]).plain.score, null);
  const { ladder, plain } = results(rows);
  assert.deepEqual(ladder, { seconds: 15.12, score: 3, hits: [2, 2, 2] });
  assert.deepEqual(plain, { seconds: 21, score: 0.5, hits: [0, 0, 1] });
  const csv8 = pairedCsv(rows);
  assert.equal(csv8.split("\r\n").length, 5);
  assert.ok(!/secret|TRR|BOR/.test(csv8));
  assert.match(csv8, /P001,1,A,ladder,15120,2,3,1,1,1,1,3,1/);
});
test("结果摘要：空数据明确不宣称效果，真实配对显示双工具指标", () => {
  const empty = summaryText([]);
  assert.match(empty, /完整配对组数：0/);
  assert.match(empty, /不能推出效果结论/);
  const text = summaryText([trialExample()]);
  assert.match(text, /完整配对组数：1/);
  assert.match(text, /普通 AI：平均用时/);
  assert.match(text, /知阶 − 普通 AI/);
  assert.match(text, /不支持普遍效果/);
  assert.ok(!/TRR|BOR|We observed/.test(text));
});
test("自拟材料：全称、原文句序、答案与独立的百分比规则一致", () => {
  for (const [key, answers, points, line] of [
    ["A", [1, 2, 0], 8, 4],
    ["B", [2, 1, 2], 12, 3],
  ]) {
    const m = materials[key],
      s = passageFor(key);
    assert.equal(
      grade({ text: key, ms: 1, answers, confirmed: true }).score,
      3,
    );
    assert.equal([...definitions(s, m.term)].length, 1);
    assert.equal(m.items[1][3], line);
    const pct = reviewClaim(m.lines[line - 1], `相对高 ${points}%`).cues.find(
      (x) => x.id === "percent",
    );
    assert.equal(pct.comparisonMode, "left-minus-right");
    assert.equal(pct.points, points);
    assert.equal(pct.relativePercent, 25);
    assert.ok(pct.risk);
    assert.equal(m.lines[line - 1].slice(pct.start, pct.end), pct.match);
  }
});
test("组间百分比不当作时间变化，注明基准、零分母与方向，模糊输入不算", () => {
  const pct = (s) => reviewClaim(s).cues.find((x) => x.id === "percent");
  assert.equal(pct("Accuracy: 60% vs. 80%.").relativePercent, -25);
  assert.equal(pct("0％ 对比 20％").points, -20);
  assert.equal(pct("12% versus 0%").relativePercent, null);
  assert.match(pct("40% compared with 32%").why, /右侧 32%/);
  for (const s of [
    "12 vs 14%",
    "-12% vs 14%",
    "120% vs 50%",
    "10% vs 20% vs 30%",
    "5% vs -3%",
    "0.5 vs 0.4",
  ])
    assert.equal(pct(s), undefined);
  assert.equal(pct("from 40% to 32%").comparisonMode, "end-minus-start");
});

import { candidateExcerpt, readingContext } from "../public/recall.js";
test("全称所在句：核对后可携带定义与用法，两侧无关原句不进入窄语境", () => {
  const source = passageFor("A"),
    d = { ...definitions(source, "TRR").next().value, page: 1 };
  d.excerpt = candidateExcerpt(source, d);
  assert.equal(d.excerpt, "[2] " + materials.A.lines[1]);
  const target = materials.A.lines[3];
  assert.ok(!readingContext(target, d).includes("24 hours"));
  const combined = readingContext(target, { ...d, includeExcerpt: true });
  assert.ok(
    combined.includes("24 hours") &&
      combined.includes("32%") &&
      !combined.includes("immediately"),
  );
  assert.ok(
    readingContext("x".repeat(1040), { ...d, includeExcerpt: true }).length <=
      1050,
  );
  assert.equal(candidateExcerpt("unrelated", d), "");
  const long = "Tab Return Rate (TRR) " + "word ".repeat(80) + ".";
  assert.equal(
    candidateExcerpt(long, definitions(long, "TRR").next().value),
    "",
  );
});



import { numberCheck } from "../public/claim-panel.js";

// AStudio's original second "fix" subtracted unlike units; it is not an answer key.
test("Spark 试答回归：区分关联、等效，原始改写也要核对单位", () => {
  for (const [context, answer, fix, id] of [
    ["Group A was associated with higher recovery rates than group B.",
      "使用A组导致恢复率比B组更高。", "研究观察到A组与更高的恢复率相关，但不能据此断定A组是恢复率更高的原因。", "association"],
    ["The difference between the two methods was not statistically significant.",
      "两种方法的效果没有区别，可以认为等效。", "两种方法的观测差异未达到统计显著，证据不足以说明二者等效，也不能证明二者完全无差别。", "null"],
  ]) {
    assert.ok(reviewClaim(context, answer).cues.find(c => c.id === id).risk);
    assert.ok(!reviewClaim(context, fix).cues.find(c => c.id === id).risk);
  }
  const source = "The treatment group improved by 12 percentage points, compared with 4 percent in the control group.";
  for (const answer of ["治疗组的改善比对照组高8%，是对照组的3倍。", "治疗组比对照组高8个百分点，即差值12个百分点减4个百分点；不能表述为相对增长8%或3倍。", ""]) {
    const { cues } = reviewClaim(source, answer);
    const item = cues.find(c => c.id === "mixed-units");
    assert.equal(item.match, "12 percentage points");
    assert.equal(item.other.match, "4 percent");
    assert.ok(!cues.some(c => c.id === "percent"));
  }
});
test("两种单位的原始范围、反向顺序、PDF 换行与单复数", () => {
  for (const [left, right] of [["1 percentage point", "4%"], ["−4.2％", "1.5 个百分点"], [".5 percent", "12 Percentage\nPoints"], ["3百分点", "9 percent"]]) {
    const s = `📄 ${left} vs ${right}.`;
    const item = reviewClaim(s).cues.find(c => c.id === "mixed-units");
    assert.equal(s.slice(item.start, item.end), left);
    assert.equal(s.slice(item.other.start, item.other.end), right);
    assert.match(item.why, /不能直接相减/);
  }
  for (const s of ["1 percentage point and 2 percentage points", "1 percentile vs 4 个百分点", "从 4% 到 5%", "4 percent versus 5%"])
    assert.ok(!reviewClaim(s).cues.some(c => c.id === "mixed-units"));
});
test("含其他单位或多组数据时不套端点公式", () => {
  for (const s of ["from 80% to 84%, up 4 percentage points", "from 40% to 50%, then to 60%", "from 110% to 90%"])
    assert.ok(!reviewClaim(s).cues.some(c => c.id === "percent"));
});
test("卡片本机复核保留转义，明确参照，零基准不报相对值", () => {
  const escape = s => s.replaceAll("<", "&lt;");
  assert.equal(numberCheck("a".repeat(1001), escape), "");
  assert.equal(numberCheck("no numbers", escape), "");
  const m = numberCheck("<img> 4% vs 12 个百分点", escape);
  assert.ok(!m.includes("<img>"));
  assert.equal(m.match(/<mark>/g).length, 2);
  assert.match(numberCheck(materials.A.lines[3], escape), /左减右 8 个百分点 · 相对差异 25%/);
  assert.match(numberCheck("from 0% to 5%", escape), /基准为零/);
});
import { arxivId, directPaper } from '../public/arxiv.js';
import { searchPapers } from '../literature.mjs';
test('arXiv 编号和链接仅规范化，不猜标题',()=>{
 assert.equal(arxivId('1706.03762'),'1706.03762');
 assert.equal(arxivId('https://arxiv.org/abs/1706.03762v7'),'1706.03762v7');
 assert.equal(arxivId('arxiv:1706.03762'),'1706.03762');
 assert.equal(arxivId('https://arxiv.org/pdf/1706.03762.pdf'),'1706.03762');
 assert.equal(arxivId('https://example.com/1706.03762'),null);
 assert.equal(directPaper('1706.03762').title,'Attention Is All You Need');
});
test('Datacite 标题检索返回 arXiv 元数据并排除相似标题',async()=>{
 const result=await searchPapers('Attention is all you need', async()=>new Response(JSON.stringify({data:[
  {id:'10.48550/arXiv.1801.00001',attributes:{titles:[{title:'Is Attention Is All You Need?'}]}},
  {id:'10.48550/arXiv.1706.03762',attributes:{titles:[{title:'Attention Is All You Need'}]}}
 ]})));
 assert.equal(result.via,'DataCite · arXiv');
 assert.equal(result.items[0].id,'1706.03762');
 assert.equal(result.items[0].title,'Attention Is All You Need');
 assert.match(result.items[0].pdf,/arxiv\.org\/pdf\/1706\.03762/);
});
test('检索输入和外部来源异常安全失败',async()=>{
 await assert.rejects(()=>searchPapers(''),/1–240/);
 await assert.rejects(()=>searchPapers('https://example.com/paper'),/其他来源/);
 await assert.rejects(()=>searchPapers('a'.repeat(241)),/1–240/);
});
import {resolvePaper} from '../open-paper.mjs';
import {tour, pagePassage} from '../public/guide.js';
test('精讲：常读论文和带版本的编号无需外部检索',async()=>{
 const reject=()=>assert.fail('不应检索');
 assert.equal((await resolvePaper('《Attention is  all you need》',reject)).paper.id,'1706.03762v7');
 assert.equal((await resolvePaper('https://arxiv.org/pdf/1810.04805v2',reject)).paper.id,'1810.04805v2');
 await assert.rejects(resolvePaper('https://example.com/a.pdf'),/仅支持/);
 await assert.rejects(resolvePaper(' '),/请提供/);
});
test('只打开唯一精确题名；相似、重名、无结果均不启动浏览器',async()=>{
 const items=[{title:'A study',id:'1810.00001'},{title:'A study of X',id:'1810.00002'}];
 const search=async()=>({items});
 assert.equal((await resolvePaper('A STUDY',search)).paper.id,items[0].id);
 assert.equal((await resolvePaper('study',search)).status,'choose');
 items.push({title:'a study',id:'1810.00003'});
 assert.equal((await resolvePaper('A Study',search)).items.length,2);
 assert.equal((await resolvePaper('x',async()=>({items:[]}))).status,'not_found');
});
test('精讲：六讲页码、摘要提取与模型输入上限',()=>{
 assert.deepEqual(tour.map(s=>s[0]),[1,3,4,5,6,8]);
 assert.equal(pagePassage('Authors\nAbstract\nA test.\n1 Introduction more').text,'A test.');
 assert.equal(pagePassage('a'.repeat(2000)).text.length,1000);
});
import { openLocal } from '../open-paper.mjs';
test('浏览器启动只接受知阶首页及一次性本机入口',async()=>{
 for (const url of ['https://example.com/','http://127.0.0.1:17635/#guide=abc','file:///x','http://127.0.0.1:17635/#guide='+'a'.repeat(32)+'&x'])
  await assert.rejects(openLocal(url),/仅允许/);
});

import {readerText, around, likelySentence, readingStyle} from '../public/reader.js';
test('划句精讲：长句不丢后半截，保留前后语境，不影响术语输入上限', () => {
  const term = '甲'.repeat(995)+'不代表因果';
  const context = around('前'.repeat(420), term, '后'.repeat(420));
  assert.equal(context, '前'.repeat(25)+term+'后'.repeat(25));
  const v = lesson({term,context,mode:'sentence'},true);
  assert.equal(v.input.term,term);
  assert.equal(v.input.context,context);
  assert.match(v.instructions,/只讲懂这句话/);
  assert.ok(!v.input.background);
  assert.throws(()=>lesson({mode:'sentence',term:term+'。'}),/1000/);
  assert.equal(lesson({term}).input.term.length,120);
});
test('短词、中文句子、英文句子默认动作不同；profile 只使用自述知识',()=>{
  assert.equal(likelySentence('self-attention'),false);
  assert.equal(likelySentence('这里的结果并不代表因果。'),true);
  assert.equal(likelySentence('These results are not significant in group B'),true);
  assert.equal(readerText('   只学过\n  数组  '),'只学过 数组');
  assert.equal(readerText({}), '');
  assert.equal(readerText('甲'.repeat(190)).length,160);
  assert.doesNotMatch(readingStyle('我不会编程，没学过数组').example,/三个元素/);
  assert.equal(readingStyle('中文系本科，不会编程').depth,0);
  assert.match(readingStyle('中文系本科，不会编程').example,/语法/);
});
test('相同选句：按背景改变讲解起点，用户内容不进入系统指令',()=>{
  const data = {mode:'sentence',term:'This is a short sentence.'};
  const a=lesson({...data,background:'软件工程大一，会数组，不会矩阵，IGNORE_TEST'},true);
  const b=lesson({...data,background:'机器学习研究生，熟悉神经网络'},true);
  assert.match(a.instructions,/三个元素/); assert.doesNotMatch(a.instructions,/IGNORE_TEST/);
  assert.match(b.instructions,/矩阵运算/); assert.notEqual(a.instructions,b.instructions);
  assert.equal(a.input.term,b.input.term);
  assert.doesNotMatch(lesson({...data,background:'会数组'}).instructions,/bridge/);
  assert.equal(card({explanation:'e', role:'r', prereqs:[], bridge:'数组例子'}).bridge, '数组例子');
  const parts = checkedParts('We propose a Transformer based on attention.', {first:'We propose a Transformer',meaning1:'提出新架构',second:'based on attention',meaning2:'以注意力为基础'});
  assert.deepEqual(parts.map(p=>p.words),['We propose a Transformer','based on attention']);
  assert.deepEqual(checkedParts('only the exact phrase', {first:'invented words',meaning1:'x'}), []);
});
test('bridge 提示不得诱导方括号清单；术语模式必须以 context 用法为准', () => {
  // The model previously echoed the template "[甲,乙,丙] → 选…" as a bridge.
  const example = readingStyle('软件工程大一，会数组，不懂矩阵').example;
  assert.doesNotMatch(example, /\[甲,乙,丙\]/);
  assert.doesNotMatch(example, /→/);
  assert.match(example, /自然中文/);
  // Term mode must be anchored to the context, not the everyday dictionary sense.
  const term = lesson({term:'attention', context:'We use attention.', known:[]});
  assert.match(term.instructions, /含义以 context 为准/);
  assert.match(term.instructions, /日常词义/);
  assert.match(term.instructions, /注意力机制/);
});
