import { readerText, readingStyle, likelySentence, around } from './reader.js';
import { tour, tourHtml, pagePassage } from "./guide.js";
import { discover } from "./discover.js";
import { setupTrial } from "./trial-ui.js";
import { openClaim, claimCards, numberCheck } from "./claim-panel.js";
import { reviewClaim } from "./claims.js";
import {
  isAbbreviation,
  definitions,
  collectDefinitions,
} from "./abbreviations.js";
import {
  checkQuote,
  candidateExcerpt,
  readingContext,
  passage,
  readingNote,
  focusSentence,
} from "./recall.js";
import { pageText, anchorFor, findClues, relevantKnown } from "./clues.js";
import { loadStudy, saveStudy, summarize, csv } from "./study.js";
import { papers, glossary, sample } from "./data.js";
import { icon, visual, diagram } from "./visuals.js";
const $ = (q) => document.querySelector(q),
  $$ = (q) => [...document.querySelectorAll(q)];
const sheet = $("#sheet"),
  stage = $("#stage"),
  detail = $("#detail"),
  actions = $("#actions"),
  dlg = $("dialog"),
  pop = $("#pop");
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const btn = (op, html, cls = "", val = "") =>
  `<button type="button" data-do="${op}" class="${cls}" data-v="${esc(val)}">${html}</button>`;
const row = (op, name, sub, ico, val, cls = "") =>
  btn(
    op,
    `${icon(ico)}<span>${esc(name)}${sub ? `<br><small>${esc(sub)}</small>` : ""}</span>${icon("right", 15)}`,
    "row " + cls,
    val,
  );
const levels = ["通俗", "专业", "深入"];
let level = 0,
  doc = 0,
  page = 1,
  zoom = 100,
  current,
  tab,
  root,
  engine = "",
  paperJob = 0,
  job = 0,
  controller,
  selection,
  toastTimer,
  relay,
  activeQuiz,
  studyTimer,
  studyStarted;
let memory = {};
try {
  const stored = JSON.parse(localStorage.getItem("ladder-v1") || "{}");
  if (stored && typeof stored === "object" && !Array.isArray(stored))
    memory = stored;
} catch {
  notify("知识库暂不可用，仍可阅读论文");
}
const trail = [];
const readerKey = 'ladder-reader-v1';
let background = '';
try { background = readerText(localStorage.getItem(readerKey)); } catch {}
level = readingStyle(background).depth;
function paintReader() {
  const bar = $('#readerBar');
  bar.innerHTML = btn('profile', `<strong>讲解背景</strong><span>${esc(background || '未设置 · 默认通俗')}</span><b>${background ? '修改' : '设置'}</b>`);
  bar.firstElementChild.title = background || '告诉知阶你学过什么';
}
function profile(candidate = '') {
  const repeat = current && tab === 'concept';
  modal(candidate ? '确认你的学习背景' : '从你已经会的地方讲起',
    `<form id="readerForm"><label for="readerInput">${candidate ? '从你的阅读请求中提取，请核对后再使用。' : '一句话告诉我：你学什么、会什么、还不懂什么？'}</label>
    <textarea id="readerInput" maxlength="160" rows="3" autofocus placeholder="例如：我是软件工程大一学生，学过数组和循环，还没学线性代数。">${esc(candidate || background)}</textarea>
    <div class="line">${['软件工程大一，会数组和循环，没学过线性代数','中文系本科生，熟悉语法分析，不会编程','机器学习研究生，熟悉线性代数和神经网络'].map((v,i)=>btn('preset',['编程入门','人文背景','机器学习'][i],'tag',v)).join('')}</div>
    <p class="muted">确认后保存在此浏览器，换论文也会沿用。只填学习背景，不填姓名等个人信息。AStudio 精讲默认不附带。</p>
    <div class="line"><button class="primary">${repeat ? '按此背景重讲' : '确认并使用'}</button>${btn('close','取消','outline')}${background ? btn('resetReader','清除背景','link') : ''}</div></form>`);
  $('#readerForm').onsubmit = e => {
    e.preventDefault();
    const next = readerText($('#readerInput').value);
    hide();
    if (next === background) return;
    background = next;
    level = readingStyle(background).depth;
    try { localStorage.setItem(readerKey, background); } catch { notify('无法保存背景更改，仅本次阅读生效'); }
    paintReader();
    // Reset the whole tree, including ancestors no longer in recent history.
    const seen = new Set();
    function reset(n) {
      if (!n || seen.has(n)) return;
      seen.add(n); n.cache = {}; n.card = null; n.error = null;
      reset(n.parent); n.children.forEach(reset);
    }
    reset(current); trail.forEach(reset);
    if (repeat) visit(current, true);
    else if (!current && tab === 'concept') empty();
  };
}
const norm = (v) =>
  v
    .toLowerCase()
    .trim()
    .replace(/[‐‑–—]/g, "-")
    .replace(/\s+/g, " ");
const alias = {
  自注意力: "Self-Attention",
  多头注意力: "Multi-Head Attention",
  "softmax 函数": "Softmax",
  点积: "Dot Product",
};
const canon = (t) =>
  (Object.hasOwn(alias, norm(t)) ? alias[norm(t)] : null) ||
  [...glossary].find(([k, g]) => norm(k) === norm(t) || g.zh === t)?.[0] ||
  t;
const id = (t) => "t:" + norm(canon(t));
// Imported papers are separate learning contexts. A previous same-name term
// offers a comparison, not permission to skip its explanation or overwrite it.
function scope() {
  if (root?.manual) return "input";
  const p = papers[doc];
  return p.url
    ? "guide"
    : JSON.stringify([p.title, p.size, p.pdf?.fingerprints?.[0] || p.modified]);
}
function keyFor(t, c = current?.term === t ? current?.card : null) {
  const base = id(t),
    group = scope();
  const key = group === "guide" ? base : JSON.stringify([base, group]);
  // The exact same translation may mean two things even on a single page.
  if (root?.isRepeated && root.anchor && id(root.term) === base)
    return JSON.stringify([key, root.page, root.anchor.start]);
  const previous = memory[key];
  const sense = c?.zh && JSON.stringify([key, norm(c.zh)]);
  if (
    sense &&
    (memory[sense] || (previous?.zh && norm(c.zh) !== norm(previous.zh)))
  )
    return sense;
  return key;
}
function parallels() {
  const target = id(current.term);
  const saved = Object.entries(memory)
    .filter(([k, r]) => k !== keyFor(current.term) && id(r.term) === target)
    .map(([, v]) => v)
    .sort((a, b) => b.time - a.time);
  // Unsaved cards are already in trail. Compare them without copying a passage
  // into persistent storage or treating a lookup as a mastery event.
  if (current !== root || !root.anchor) return saved;
  const recent = [],
    seen = new Set([root.place]);
  for (const n of trail) {
    if (n.parent || !n.card || !n.anchor || !n.passage || id(n.term) !== target)
      continue;
    const location = n.place;
    if (seen.has(location)) continue;
    seen.add(location);
    if (saved.some((r) => r.place === n.place && sessionSources.has(r)))
      continue;
    const v = {
      ...n.card,
      term: n.term,
      place: n.place,
      temporary: true,
      reference: `${papers[n.doc].title} · 第 ${n.page} 页`,
    };
    sessionSources.set(v, {
      ...n.passage,
      kind: papers[n.doc].url ? "导读片段" : "原文片段",
    });
    recent.push(v);
    if (recent.length === 3) break;
  }
  return [
    ...recent,
    ...saved.filter((r) => !recent.some((n) => n.place === r.place)),
  ];
}
// The source words belong to the current reading session, never to persisted notes.
const sessionSources = new WeakMap();
function sourceClue(term) {
  const hit =
    term === root.term && root.passage
      ? root.passage
      : findClues(root.context || "", term, 1).hits[0];
  if (!hit) return null;
  return {
    ...hit,
    kind: root.manual ? "输入片段" : papers[doc].url ? "导读片段" : "原文片段",
  };
}
function compare() {
  function block(v, label, origin, hit) {
    const excerpt = hit
      ? `<div class="sourceClue"><small>${hit.kind} · 附近匹配</small><div>${esc(hit.before)}<mark>${esc(hit.match)}</mark>${esc(hit.after)}</div></div>`
      : "<small>没有可展示的匹配片段，请核对来源。</small>";
    return `<section class="hit"><small>${esc(label)} · ${esc(origin)}</small><h3>${esc(v.term)}　${esc(v.zh)}</h3>${excerpt}<p><small>${esc(v.source)} · 解释</small><br>${esc(v.explanation)}</p><div>${esc(v.role)}</div></section>`;
  }
  modal(
    "同词对照",
    `<p>对照高亮处，看看同一个词在两句里是否同义。未收藏、未标记的讲解仅留在本次查阅。</p><div class="comparison">` +
      block(
        { ...current.card, term: current.term },
        "当前",
        root.manual
          ? "手动输入"
          : papers[doc].title + " · 第 " + root.page + " 页",
        sourceClue(current.term),
      ) +
      parallels()
        .map((r) =>
          block(
            r,
            r.temporary ? "本次查阅" : "知识库",
            r.reference || r.paper || r.source,
            sessionSources.get(r),
          ),
        )
        .join("") +
      `</div><small>片段取自查询时的上下文，可能合并换行或断词。刷新后历史片段不再显示。</small>`,
  );
}
const record = (t) => memory[keyFor(t)] || {};
const known = (t) => !!record(t).known;
const persist = () => {
  try {
    localStorage.setItem("ladder-v1", JSON.stringify(memory));
  } catch {
    notify("本地存储已满，记录仅在当前页面有效");
  }
};
const post = async (path, data, signal) => {
  let r = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal,
  });
  let v = await r.json();
  if (!r.ok)
    throw Object.assign(Error(v.error || "请求失败"), { status: r.status });
  return v;
};
const studyTask =
  "在同一篇论文中找到一个陌生术语，用一句话说明它在本文中的作用，并指出一条原文依据。";
function downloadText(name, text, type = "text/plain") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
const trial = setupTrial({
  modal,
  esc,
  downloadText,
  notify,
  openReading(text, title, source) {
    const existing = papers.findIndex((p) => p.trial === text);
    const i =
      existing >= 0
        ? existing
        : papers.push({
            trial: text,
            plain: true,
            title: `试读 ${text} · ${title}`,
            size: source.length,
            modified: "pair-v1",
            pages: [source],
          }) - 1;
    if (doc === i) hide();
    else switchPaper(i);
  },
  leaveReading() {
    if (papers[doc].trial) switchPaper(0);
  },
});
function study() {
  if (trial.active()) return trial.open();
  if (studyStarted) return studyFinish();
  const rows = loadStudy();
  const tasks = [...new Set([...rows].reverse().map((r) => r.task))];
  modal(
    "阅读效率实验",
    `<div class="pairEntry"><b>配对试读 · 普通 AI vs 知阶</b><p>两轮换题，自动核分。看谁更快，更能找到原文依据。</p>${btn("trial", "进入配对试读 →", "primary")}</div>
  <p><b>自定义实验 · 手动评分</b><br>同一篇论文、同一术语，先约定评分标准。以下记录与配对试读分开保存。</p>
  <form id="studyForm">
  ${tasks.length > 1 ? `<label>历史任务<select id="pastTasks">${tasks.map((t, i) => `<option value="${i}">${esc(t.slice(0, 60))}</option>`).join("")}</select></label>` : ""}
  <label>任务描述<textarea name="task" maxlength="500" required rows="3">${esc(tasks[0] || studyTask)}</textarea></label>
  <div><small>仅比较任务描述相同的记录 · 按轮次统计</small><div class="studyStats"></div></div>
  <label>实验条件<select name="condition"><option value="ladder">知阶</option><option value="plain">普通对话</option></select></label>
  <input name="participant" maxlength="30" aria-label="参与者编号" placeholder="匿名编号（可选，如 P01）">
  <small>开始后可以继续读论文。点顶部计时按钮结束并评分。</small><button class="primary">开始计时</button></form>${rows.length ? `<p>${btn("studyExport", "导出手动记录 CSV", "outline")} ${btn("studyClear", "清空手动记录", "link")}</p>` : ""}`,
  );
  const form = $("#studyForm"),
    field = form.elements.task;
  const renderStats = () => {
    const text = field.value.trim();
    field.setCustomValidity(text ? "" : "请输入任务描述");
    $(".studyStats").innerHTML = summarize(rows, text)
      .map(
        (x) =>
          `<div class="studyStat"><b>${x.condition === "ladder" ? "知阶" : "普通对话"}</b><span>${x.n ? `${x.n} 轮 · 平均 ${x.seconds} 秒 · 平均得分率 ${x.score}%` : "暂无记录"}</span></div>`,
      )
      .join("");
  };
  if ($("#pastTasks"))
    $("#pastTasks").onchange = (e) => {
      field.value = tasks[+e.target.value];
      renderStats();
    };
  field.oninput = renderStats;
  renderStats();
  form.onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(form);
    studyStart({
      condition: f.get("condition"),
      participant: f.get("participant").trim(),
      task: field.value.trim(),
    });
  };
}
function studyStart(meta) {
  studyStarted = { ...meta, started: performance.now() };
  hide();
  const button = $('nav [data-do="study"]');
  button.classList.add("timing");
  button.title = meta.task;
  const tick = () => {
    const sec = Math.floor((performance.now() - studyStarted.started) / 1000);
    $("#studyLabel").textContent =
      `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")} 结束`;
    studyTimer = setTimeout(tick, 500);
  };
  tick();
  notify("计时中 · 点顶部计时按钮结束并评分");
}
function resetStudy() {
  clearTimeout(studyTimer);
  studyStarted = null;
  const button = $('nav [data-do="study"]');
  button.classList.remove("timing");
  button.removeAttribute("title");
  $("#studyLabel").textContent = "阅读实验";
  hide();
}
function studyFinish() {
  if (!studyStarted) return;
  clearTimeout(studyTimer);
  studyStarted.seconds ??= Math.max(
    1,
    Math.round((performance.now() - studyStarted.started) / 1000),
  );
  $("#studyLabel").textContent = "待评分";
  const { condition, participant, task, seconds } = studyStarted;
  modal(
    "完成任务 · 记录理解分",
    `<p>${condition === "ladder" ? "知阶" : "普通对话"} · 用时 <b>${seconds} 秒</b>。请按实际回答打分。</p><div class="studyTask">${esc(task)}</div><form id="scoreForm"><label>理解分（0–3）<select name="score" required><option value="">请选择评分</option><option value="0">0 · 没有理解</option><option value="1">1 · 能说出词义</option><option value="2">2 · 能解释本文作用</option><option value="3">3 · 能解释并找到原文依据</option></select></label><input name="note" maxlength="120" placeholder="可选备注"><p id="studyError" role="alert" hidden></p><button class="primary">保存记录</button>${btn("studyDiscard", "放弃本轮", "link")}</form>`,
  );
  $("#scoreForm").onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const entry = {
      condition,
      participant,
      task,
      seconds,
      score: +f.get("score"),
      note: f.get("note").trim(),
      createdAt: new Date().toISOString(),
    };
    if (!saveStudy([...loadStudy(), entry])) {
      const error = $("#studyError");
      error.hidden = false;
      error.textContent = "本机存储不可用，记录未保存。请先记下本轮结果。";
      return;
    }
    resetStudy();
    study();
  };
}
function studyExport() {
  downloadText(
    "知阶-阅读效率实验.csv",
    "\uFEFF" + csv(loadStudy()),
    "text/csv;charset=utf-8",
  );
}
function studyClear() {
  if (!confirm("仅清空本浏览器中的手动评分记录？配对试读不受影响。")) return;
  if (!saveStudy([])) return alert("本机存储不可用，清空失败。");
  study();
}
function notify(text) {
  clearTimeout(toastTimer);
  $("#toast").textContent = text;
  toastTimer = setTimeout(() => ($("#toast").textContent = ""), 2850);
}
function modal(title, body) {
  dlg.innerHTML =
    `<div class="modalTitle"><h2>${esc(title)}</h2>${btn("close", icon("close"), "square")}</div>` +
    body;
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
}
function hide() {
  if (relay) cancel();
  dlg.close();
}
function mobile() {
  if (matchMedia("(max-width:850px)").matches)
    $("aside").scrollIntoView({ block: "start", behavior: "smooth" });
}
function clearMark() {
  CSS.highlights?.delete("term");
  $$(".chosen").forEach((e) => e.classList.remove("chosen"));
}
function mark(t) {
  clearMark();
  const el = $$("[data-word]").find((e) => e.dataset.word === t);
  if (el) el.classList.add("chosen");
  return el;
}
function selected(range) {
  clearMark();
  if (CSS.highlights && range) CSS.highlights.set("term", new Highlight(range));
}
function info() {
  const p = papers[doc];
  const origin = focusHit?.origin;
  $("#guidance").innerHTML =
    origin?.doc === doc
      ? btn(
          "returnTrace",
          icon("pin", 14) + `返回第 ${origin.page} 页划词处`,
          "link",
        )
      : `划句精讲 · 划词解释　${btn("challenge", "读结论挑战 →", "link")}`;
  $("#filename").textContent = p.title;
  $("#page").value = page;
  $("#total").textContent = "/ " + (p.pdf?.numPages || p.pages.length);
  $("#zoom").textContent = zoom + "%";
  $("[data-do=prev]").disabled = page <= 1;
  $("[data-do=next]").disabled = page >= (p.pdf?.numPages || p.pages.length);
  $("#info").innerHTML = p.trial
    ? "试读 · 自拟材料"
    : p.url
      ? `导读改写版 ${p.url.includes("arxiv.org/abs/") ? btn("discover", "读原版 PDF", "link", p.url) : ""} <a href="${p.url}" target="_blank" rel="noopener noreferrer">原论文 ${icon("external", 13)}</a>`
      : p.arxiv ? `<a href="https://arxiv.org/abs/${esc(p.arxiv)}" target="_blank" rel="noopener noreferrer">arXiv:${esc(p.arxiv)} ${icon("external", 13)}</a>` : "本地文件";
}
function demoHTML(p, page) {
  const body = p.pages[page - 1];
  return `<article>${page === 1 ? `<h1>${esc(p.title)}</h1><div class="authors">${p.author}<br><span>${p.ref}</span></div>` : ""}${body.replace(/\[([^\]]+)\]/g, (_, t) => `<span data-word="${t}">${t}</span>`).replace("@diagram", diagram)}</article>`;
}
async function renderPaper(reset = true) {
  const p = papers[doc],
    serial = ++paperJob;
  info();
  pop.hidden = true;
  clearMark();
  if (reset) stage.scrollTo(0, 0);
  sheet.style.width = zoom + "%";
  sheet.style.setProperty("--mag", zoom / 100);
  sheet.style.minHeight = "";
  if (!p.pdf) {
    let body = p.pages[page - 1];
    if (p.plain) {
      sheet.innerHTML = `<article class="plain">${esc(body)}</article>`;
      restoreMark();
      return;
    }
    sheet.innerHTML = demoHTML(p, page);
    restoreMark();
    return;
  }
  sheet.innerHTML = '<div class="blank"><span class="loader"></span></div>';
  try {
    const pg = await p.pdf.getPage(page);
    if (serial !== paperJob) return;
    const container = document.createElement("div"),
      canvas = document.createElement("canvas"),
      layer = document.createElement("div");
    layer.className = "textLayer";
    container.append(canvas, layer);
    container.style.position = "relative";
    const view = pg.getViewport({
      scale: sheet.clientWidth / pg.getViewport({ scale: 1 }).width,
    });
    const ratio = Math.min(
      Math.max(1.5, devicePixelRatio),
      Math.sqrt(15000000 / (view.width * view.height)),
    );
    canvas.width = view.width * ratio;
    canvas.height = view.height * ratio;
    layer.style.setProperty("--total-scale-factor", view.scale);
    const drawing = pg.render({
      canvasContext: canvas.getContext("2d"),
      viewport: view,
      transform: [ratio, 0, 0, ratio, 0, 0],
    });
    const text = new p.lib.TextLayer({
      textContentSource: pg.streamTextContent(),
      container: layer,
      viewport: view,
    });
    await Promise.all([drawing.promise, text.render()]);
    if (serial !== paperJob) return;
    // An English PDF can inherit the Chinese UI's generic serif font, moving
    // hit targets away from the canvas. Keep CJK and mixed runs untouched.
    for (const span of layer.querySelectorAll("span")) {
      if (
        /^[\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]+$/u.test(
          span.textContent,
        )
      )
        span.lang = "en";
    }
    sheet.style.minHeight = "0";
    sheet.replaceChildren(container);
    restoreMark();
    if (!layer.textContent.trim())
      notify("本页没有文字层，可用右侧放大镜手动输入术语");
  } catch {
    if (serial === paperJob)
      sheet.innerHTML =
        '<div class="blank">这页渲染失败，请翻页或换一个文件。</div>';
  }
}
let importJob = 0;
async function openFile(file, remote = null) {
  if (!file) return;
  const serial = ++importJob;
  try {
    if (file.size > 90 * 1024 * 1024) throw Error("请使用 90 MB 以内的论文");
    const item = {
      title: remote?.title || file.name,
      arxiv: remote?.id,
      size: file.size,
      modified: file.lastModified,
    };
    if (/\.pdf$/i.test(file.name)) {
      const lib = await import("./vendor/pdf.min.mjs");
      lib.GlobalWorkerOptions.workerSrc = new URL(
        "./vendor/pdf.worker.min.mjs",
        import.meta.url,
      ).href;
      item.pdf = await lib.getDocument({
        data: new Uint8Array(await file.arrayBuffer()),
        isEvalSupported: false,
        cMapUrl: location.origin + "/vendor/cmaps/",
        cMapPacked: true,
        standardFontDataUrl: location.origin + "/vendor/standard_fonts/",
        wasmUrl: location.origin + "/vendor/wasm/",
      }).promise;
      item.lib = lib;
    } else if (/\.(txt|md)$/i.test(file.name)) {
      const s = (await file.text()).trim();
      if (!s || s.length > 2000000)
        throw Error("请使用非空且不超过 200 万字的文本");
      item.pages = s.match(/[\s\S]{1,5000}/gu);
      item.plain = true;
    } else throw Error("请选择 PDF、TXT 或 Markdown 文件");
    if (serial !== importJob || remote?.signal.aborted) {
      await item.pdf?.destroy();
      return;
    }
    papers.push(item);
    switchPaper(papers.length - 1);
    const proposed = readerText(remote?.background);
    if (proposed && proposed !== background) profile(proposed);
  } catch (e) {
    if (remote) throw Error("无法解析原站 PDF，请在详情页核对后重试。");
    notify(
      e.name === "PasswordException"
        ? "请导入不带密码的 PDF"
        : e.message.includes("请")
          ? e.message
          : "无法解析文件，请检查格式或浏览器版本",
    );
  }
}
function switchPaper(i) {
  ++importJob;
  hide();
  cancel();
  root = current = focusHit = null;
  doc = i;
  page = 1;
  zoom = 100;
  renderPaper();
  const p = papers[i];
  $("[data-do=guide]").hidden = !p.arxiv;
  document.title = p.arxiv ? `${p.title} · 知阶精讲` : '知阶 · 论文精读';
  empty();
  window.scrollTo(0, 0);
}
function empty() {
  setTab("concept");
  actions.innerHTML = "";
  detail.innerHTML = `<div class="blank intro">${icon('pointer',32)}<h3>哪句话没看懂？</h3>在原文中选中它，点「精讲这句」。<br>我会结合前后文，拆开讲清这句话。<p>${background ? '会从你学过的知识讲起。' : btn('profile','告诉我你学过什么 →','link')}</p>${btn('find','粘贴句子或术语','outline')}</div>`;
}
function fromWord(el) {
  if (el) start(el.dataset.word, el.closest("p").innerText, true);
}
function setTab(v) {
  tab = v;
  $('#readerBar').hidden = v !== 'concept';
  for (const t of ["tree", "concept", "guide"])
    $(`[data-do=${t}]`).classList.toggle("on", t === tab);
  detail.scrollTop = 0;
}
function cancel() {
  job++;
  controller?.abort();
  if (relay) {
    clearTimeout(relay.timer);
    clearInterval(relay.clock);
    post("cancel", { code: relay.code }).catch(() => {});
    relay = null;
  }
}
function node(term, parent = null) {
  return { term, parent, children: [], cache: {}, seen: false };
}
function start(
  t,
  context,
  demo = false,
  range = null,
  manual = false,
  anchor = capture(range),
  snippet = null,
  wide = false,
  definition = null,
  isSentence = false,
) {
  focusHit = null;
  info();
  cancel();
  t = t.trim();
  if (!t) return;
  exitFocus();
  const repeated = isSentence ? null : focusSentence(context, t, snippet);
  root = Object.assign(node(demo ? canon(t) : t), {
    doc,
    page,
    context,
    demo,
    anchor,
    passage: snippet,
    definition,
    isSentence,
    isRepeated: !!repeated,
    sentence:
      repeated || (definition ? focusSentence(context, t, snippet, true) : ""),
    wide,
    manual,
  });
  if (anchor) root.place = JSON.stringify([scope(), page, anchor.start]);
  if (demo) mark(root.term);
  else if (range || manual) selected(range);
  else if (sheet.querySelector("article,.textLayer")) restoreMark(true);
  visit(root);
}
function chain(n = current) {
  const a = [];
  while (n) {
    a.unshift(n);
    n = n.parent;
  }
  return a;
}
function modelContext() {
  const context = root.sentence && !root.wide ? root.sentence : root.context;
  return readingContext(context, root.definition);
}
function contextNotice() {
  if (current.parent) return "";
  const d = root.definition;
  const trace = d
    ? `<section class="sense"><div class="line"><strong>已参考全称 · 第 ${d.page} 页</strong><span class="space"></span>${btn("sourceName", "定位全称", "link")}</div>${esc(d.longForm)}${d.includeExcerpt ? `<div class="pairedExcerpt"><b>同时参考的原文</b><br>${esc(d.excerpt)}</div>` : ""}</section>`
    : "";
  if (!root.sentence) return trace;
  const h = root.passage;
  return (
    trace +
    `<section class="sense"><div class="line"><strong>${d ? "划词语境" : "附近有同词"} · ${root.wide ? "已扩展语境" : "聚焦所选句"}</strong><span class="space"></span>${btn("scope", root.wide ? "仅按这句重讲" : "结合前后文重讲", "link")}</div><div>${esc(h.before)}<mark>${esc(h.match)}</mark>${esc(h.after)}</div></section>`
  );
}
function args() {
  return {
    term: current.term,
    mode: current === root && root.isSentence ? 'sentence' : 'term',
    background,
    context: modelContext(),
    level: levels[level],
    parent: current.parent?.term || "",
    known: relevantKnown(
      Object.values(memory).filter((r) => !r.group || r.group === scope()),
      [
        modelContext(),
        ...chain().map((n) => n.term),
        ...(glossary.get(canon(current.term))?.prereqs || []),
      ].join(" "),
      (t) => id(t) === id(current.term),
    ),
  };
}
function go(t) {
  const ancestor = chain().find((n) => id(n.term) === id(t));
  if (ancestor) return visit(ancestor);
  if (chain().length >= 10) return notify("已经展开 10 层，请先返回上一级");
  let child = current.children.find((n) => id(n.term) === id(t));
  if (!child) {
    child = node(t, current);
    child.manual = true;
    current.children.push(child);
  }
  visit(child);
}
function showCard(c) {
  current.card = c;
  current.cardLevel = level;
  current.seen = true;
  current.error = null;
  // Keep explored paths, but remove unused suggestions from older answers.
  current.children = current.children.filter(
    (n) => n.seen || n.manual || c.prereqs.some((t) => id(t) === id(n.term)),
  );
  if (chain().length < 10)
    for (const t of c.prereqs)
      if (
        !chain().some((n) => id(n.term) === id(t)) &&
        !current.children.some((n) => id(n.term) === id(t))
      )
        current.children.push(node(t, current));
  if (!trail.some((x) => x === current)) trail.unshift(current);
  if (trail.length > 120) trail.pop();
  draw();
}
async function visit(n, live = false) {
  cancel();
  current = n;
  setTab("concept");
  const ticket = job;
  const ready =
    !live &&
    (n.cache[level] ||
      (!background && !n.preferAI && root.demo && sample(n.term, doc, level, known)));
  if (ready) return showCard(ready);
  const prev = n.cardLevel === level ? n.card : null;
  if (!engine) {
    n.error = "选区已就绪，确认后由 AStudio 结合语境讲解。";
    draw();
    return;
  }
  controller = new AbortController();
  n.error = null;
  n.card = null;
  actions.innerHTML = "";
  detail.innerHTML = `${back()}<div class="blank"><span class="loader"></span><h3>${n.isSentence ? "正在拆解你选的这句话…" : esc(n.term)}</h3>${background ? "正在结合你的背景和上下文生成" : "正在结合上下文生成"}${levels[level]}讲解…<br><small>本版本不在本机运行模型，请使用 AStudio 精讲调用宿主模型</small><p>${findButton()}</p><p>${btn("abort", "取消", "outline")}</p></div>`;
  try {
    const result = await post("explain", args(), controller.signal);
    if (ticket !== job) return;
    n.preferAI = true;
    n.cache[level] = { ...result, source: engine || "AStudio 精讲" };
    showCard(n.cache[level]);
  } catch (e) {
    if (ticket !== job) return;
    n.card = prev;
    n.error =
      e.message === "Failed to fetch"
        ? "本地服务未连接，请重新启动知阶。"
        : e.message;
    draw();
  }
}
async function directStart() { return startExternal(true); }
async function relayStart() { return startExternal(false); }
const back = () =>
  current.parent
    ? btn(
        "back",
        icon("left", 14) +
          '<span class="ell">返回 ' +
          esc(current.parent.term) +
          "</span>",
        "back",
      )
    : "";
function recallButton() {
  return root?.card && current?.card
    ? btn(
        "recall",
        icon("bulb", 16) + (root.manual ? "复述练习" : "回到原句"),
        "recallBtn",
      )
    : "";
}
function draw() {
  if (tab === "tree") return treeView();
  if (!current) return empty();
  const { term, card: c, error } = current,
    mem = record(term);
  detail.scrollTop = 0;
  const heading = current.isSentence
    ? `<div class="line"><b>${root.manual ? '你输入的句子' : '你选中的原句'}</b><span class="space"></span>${root.manual ? '' : btn('locate','定位原句 · 第 '+root.page+' 页','link')}</div><div class="selectedQuote" dir="auto">${esc(term)}</div>`
    : `${current.parent ? `<div class="line recallNav">${back()}<span class="space"></span>${recallButton()}</div>` : ""}<div class="hrow"><div><h1>${esc(term)}</h1><div class="zh">${esc(c?.zh === term ? "" : c?.zh)}</div></div>${current.parent ? "" : recallButton()}${c ? btn("save", icon("bookmark", 22), mem.saved ? "saved square" : "square") : ""}</div>`;
  const err = error
    ? `<p class="warn">${esc(error)}</p><div class="line">${engine ? btn("live", "重试", "outline") : ""}${btn("relay", "AStudio 精讲", "primary")}${root.demo && glossary.has(term) ? btn("original", "回到导读", "link") : ""}</div>`
    : "";
  if (!c) {
    detail.innerHTML =
      heading +
      contextNotice() +
      err +
      `<p class="line">${btn("evidence", "查看所选语境", "link")}${findButton()}</p>`;
    actions.innerHTML = "";
    return;
  }
  const links = current.children.filter(
      (n) => n.manual || c.prereqs.some((t) => id(t) === id(n.term)),
    ),
    learned = links.filter((n) => known(n.term)),
    previous =
      c.source === "内置导读" &&
      mem.known &&
      !!c.zh &&
      mem.paper !== papers[doc].title &&
      norm(mem.zh || "") === norm(c.zh || "");
  // Only inspect the selected sentence; never combine a definition with its usage.
  const checkSource = current.parent || c.source === "内置导读"
    ? ""
    : current.isSentence ? term : root.sentence || focusSentence(root.context || "", root.term, root.passage, true);
  const showVisual =
    term === "Self-Attention" && level === 0 && c.source === "内置导读";
  const note = previous
    ? `《${esc(mem.paper)}》中有同名同译记录。若此处含义不同，请展开基础讲解。`
    : learned.length
      ? "已掌握：" +
        learned.map((n) => esc(n.term)).join("、") +
        "。可跳过这些基础概念。"
      : "";
  detail.innerHTML =
    heading +
    err +
    `<div class="segment">${levels.map((l, i) => btn("level", l + ["易懂", "解读", "探究"][i], i === level ? "on" : "", i)).join("")}</div>
 ${contextNotice()}
 ${parallels().length ? btn("compare", icon("book", 15) + "同词对照 · 比较两处用法" + icon("right", 14), "tag parallel") : ""}
 ${note ? `<div class="note">${icon("done", 15)} ${note}</div>` : ""}
 ${c.source === "MCP 接力回传" ? '<small class="relayCredit">MCP 接力回传 · 模型讲解</small>' : ""}
 ${current.isSentence ? `<div class="label">${icon('spark')}这句话在说什么</div>` : ''}
 ${previous ? `<details><summary class="accent">回顾基础讲解</summary><p class="exp">${esc(c.explanation)}</p></details>` : `<p class="exp">${esc(c.explanation)}</p>`}${showVisual && !previous ? visual : ""}
 ${current.isSentence && c.bridge ? `<div class="bridge"><b>用你熟悉的例子理解</b>${esc(c.bridge)}</div>` : ''}
 ${numberCheck(checkSource, esc)}
 <div class="label">${icon("book")}${current.isSentence ? "拆开看" : current.parent ? "与上级的关系" : root.manual ? "输入语境" : papers[doc].url ? "导读语境" : "语境解读"}<span class="space"></span>${findButton()}${btn("evidence", icon("pin", 14) + (root.manual ? "输入片段" : "第 " + root.page + " 页"), "link")}</div>${current.isSentence && c.parts?.length ? c.parts.map(part=>`<div class="phrase"><b>${esc(part.words)}</b>${esc(part.meaning)}</div>`).join('') : ''}<p class="context">${esc(c.role)}</p>
 <div class="label">${icon("branch")}${c.source === "内置导读" ? "前置知识" : "前置与关联概念"}<small>点击继续探索</small><span class="space"></span>${btn("follow", icon("plus", 16), "link")}</div><div class="line">${links.map((n) => btn("child", `<span class="ell">${esc(n.term)}</span>` + icon(known(n.term) ? "check" : "right", 14), "tag " + (known(n.term) ? "green" : ""), n.term)).join("") || btn("follow", "添加想继续理解的词", "tag")}</div>
 <div class="source line"><span>${esc(c.source)}</span><div class="space"></div>${c.source !== "内置导读" && root.demo && glossary.has(term) ? btn("original", "导读", "link") : ""}${engine ? btn("live", icon("refresh", 14) + "本地 AI", "link") : ""}${btn("relay", "AStudio 精讲", "link")}</div>`;
  $("button[data-do=follow]").title = "添加想继续理解的词";
  if (!current.isSentence) $("[data-do=save]").title = mem.saved ? "取消收藏" : "收藏概念";
  actions.innerHTML =
    (c.test || (questions[canon(term)] && c.source === "内置导读")
      ? btn("quiz", icon("test") + "测一测", "outline")
      : "") +
    (current.isSentence ? recallButton() : btn(
      "master",
      icon("done") + (mem.known ? "已掌握 · 撤销" : "标为已掌握"),
      mem.known ? "green" : "primary",
    ));
}
function changeRecord(field, value, method = "主动确认") {
  const { term, card: c } = current;
  const prev = record(term);
  const k = keyFor(term);
  if (!value) prev[field] = false;
  else
    memory[k] = {
      ...prev,
      term,
      zh: c.zh,
      explanation: c.explanation,
      role: c.role,
      source: c.source,
      prereqs: c.prereqs,
      time: Date.now(),
      group: scope(),
      place: current === root ? root.place : undefined,
      reference: root.manual
        ? "手动输入"
        : `${papers[doc].title} · ${papers[doc].url ? "导读改写 · " : ""}第 ${root.page} 页${current.parent ? root.isSentence ? " · 从选句追问" : " · 根概念 " + root.term : ""}`,
      [field]: value,
    };
  if (value) sessionSources.set(memory[k], sourceClue(term));
  if (field === "known" && value)
    Object.assign(record(term), {
      paper: root.manual ? "手动输入" : papers[doc].title,
      method,
    });
  if (!record(term).saved && !record(term).known) delete memory[k];
  persist();
  if (field === "known") invalidateLessons();
  draw();
  notify(
    field === "saved"
      ? value
        ? "已收藏至知识库"
        : "已取消收藏"
      : value
        ? "已记录 · 下篇可对照"
        : "已撤销掌握标记",
  );
}
function invalidateLessons() {
  for (const n of trail)
    if (n.preferAI)
      for (const k in n.cache)
        if (!["MCP 接力回传", "MCP 选区回传"].includes(n.cache[k].source)) delete n.cache[k];
}
let flat = [];
function treeView() {
  if (!root) return empty();
  setTab("tree");
  flat = [];
  actions.innerHTML =
    btn("concept", icon("left") + "返回讲解", "outline") + recallButton();
  const branch = (n) => {
    const idx = flat.push(n) - 1;
    return (
      btn(
        "node",
        icon(known(n.term) ? "done" : n.seen ? "book" : "plus", 16) +
          `<span>${esc(n.isSentence ? "原句：" + n.term.slice(0,42) + (n.term.length>42 ? "…" : "") : n.term)}</span><small>${known(n.term) ? "已掌握" : n.seen ? "已读" : "探索"}</small>`,
        "node row " + (n === current ? "on" : known(n.term) ? "green" : ""),
        idx,
      ) +
      (n.children.length
        ? `<ul>${n.children.map((ch) => "<li>" + branch(ch) + "</li>").join("")}</ul>`
        : "")
    );
  };
  const html = branch(root);
  detail.innerHTML = `<div class="tree"><h2>概念路径</h2><p class="muted">${flat.length} 个节点 · ${flat.filter((n) => known(n.term)).length} 个已掌握　点击节点展开讲解</p>${html}</div>`;
}
// A draft stays with its original lookup, not with a term shared by two papers.
function recall() {
  if (!current?.card || !root?.card) return;
  const startNode = root;
  const nodes = chain()
    .reverse()
    .filter((n) => n.card);
  const path = nodes.map((n) => ({
    term: n.term,
    source: n.card.source,
    explanation: n.card.explanation,
    role: n.card.role,
  }));
  const paper = papers[root.doc];
  const origin = root.manual
    ? "手动输入"
    : `${paper.title} · 第 ${root.page} 页 · ${paper.url ? "导读改写" : "选区上下文"}` +
      (root.definition ? ` · 参考全称见第 ${root.definition.page} 页` : "");
  const hit = sourceClue(root.term);
  const excerpt = hit ? hit.before + hit.match + hit.after : root.context || "";
  const draft = (root.recallDraft ??= { answer: "", quote: "" });
  const display = hit
    ? `${esc(hit.before)}<mark>${esc(hit.match)}</mark>${esc(hit.after)}`
    : esc(excerpt);
  const question = `${root.term} 在这段话里起什么作用？`;
  const show = (review) => {
    const status =
      draft.quote.trim() && excerpt ? checkQuote(excerpt, draft.quote) : null;
    const checked = !!status?.matched;
    const pos = status?.positions[0];
    const text =
      review && pos
        ? `${esc(excerpt.slice(0, pos.start))}<mark>${esc(excerpt.slice(pos.start, pos.end))}</mark>${esc(excerpt.slice(pos.end))}`
        : display;
    const head = `<div class="recallSource"><small>${esc(origin)}</small><div id="readExcerpt">${text || "未提供语境，只能复习通义。"}</div></div>`;
    const cues =
      review && excerpt ? reviewClaim(excerpt, draft.answer).cues : [];
    const prompts = cues.length
      ? `<h3>复述有没有说过头？</h3>${claimCards(cues, esc)}<small>仅按措辞提示，不判定语义对错。</small>`
      : "";
    const explain = `<div class="recallRoute">${path.map((n, i) => `<div><span>${i + 1}</span><div><b>${esc(n.term)}</b> <small>${esc(n.source)}</small><div>${esc(i === path.length - 1 && excerpt ? n.role : n.explanation)}</div></div></div>`).join("")}</div>`;
    modal(
      review
        ? "对照复述 · 从基础回到起点"
        : root.manual
          ? "复述练习"
          : "回到原句",
      `<div class="recallPanel">${head}${
        review
          ? `
    <div class="recallAnswer"><small>我的复述</small><div>${esc(draft.answer.trim() || "未填写文字，可口头复述")}</div></div>
    <div class="recallResult ${checked ? "good" : ""}">${checked ? icon("check", 16) + " 摘录在显示片段中逐字匹配" + (status.count > 1 ? ` ${status.count} 处，标出首处` : "") + "。这不代表复述正确。" : "未核对摘录。请自行判断复述是否符合原意。"}</div>
    ${prompts}<h3>倒着走一遍 <small> · 讲解卡，不是引文</small></h3>${explain}
    ${checked ? '<label class="consent"><input type="checkbox" id="includeQuote">导出时附上选中的摘录</label>' : ""}
    <div class="line recallEnd"><button id="revise" class="link">修改复述</button><span class="space"></span><button id="noteDown" class="outline">导出笔记</button><button class="primary" id="returnRoot">${root.manual ? "回到起点" : "回到划词处"} ${icon("arrow", 16)}</button></div>`
          : `
    <h3>${esc(excerpt ? question : "用自己的话解释 " + root.term)}</h3>
    <form id="recallForm"><textarea name="answer" rows="3" maxlength="600" aria-label="我的复述" placeholder="先不看讲解，用一句话说给同学听。也可以口头回答。"></textarea>
    ${excerpt ? `<div><div class="line"><b>哪几个词支持你的理解？</b><small>可选</small><span class="space"></span><button type="button" class="link" id="takeQuote">${icon("pointer", 15)}取用选区</button></div><textarea id="quoteInput" rows="2" maxlength="1000" aria-label="摘录" placeholder="选中上方片段中的文字后点「取用选区」，或直接粘贴。"></textarea><small id="quoteHint" role="status">仅核对显示文字，排版或断词可能与 PDF 不同。</small></div>` : ""}
    <div class="line recallEnd"><small>草稿仅在本页保留，不会自动标为掌握。</small><span class="space"></span><button class="primary">对照讲解 ${icon("arrow", 16)}</button></div></form>`
      }</div>`,
    );
    if (review) {
      $("#revise").onclick = () => show(false);
      $("#noteDown").onclick = () =>
        downloadText(
          "知阶-复述笔记.md",
          readingNote({
            origin,
            path,
            answer: draft.answer,
            quote: draft.quote,
            checked,
            includeQuote: $("#includeQuote")?.checked,
            cues,
          }),
          "text/markdown;charset=utf-8",
        );
      $("#returnRoot").onclick = () => {
        hide();
        if (root !== startNode) return;
        // Restoring a card must not trigger another model call or replace the path.
        cancel();
        current = root;
        level = root.cardLevel;
        setTab("concept");
        draw();
        if (!root.manual) locate();
        else mobile();
      };
      return;
    }
    const form = $("#recallForm");
    const answer = form.elements.answer;
    answer.value = draft.answer;
    answer.oninput = () => (draft.answer = answer.value);
    if (excerpt) {
      const field = $("#quoteInput"),
        hint = $("#quoteHint"),
        area = $("#readExcerpt");
      field.value = draft.quote;
      const update = () => {
        draft.quote = field.value.trim();
        const match = draft.quote && checkQuote(excerpt, draft.quote).matched;
        hint.textContent = !draft.quote
          ? "仅核对显示文字，排版或断词可能与 PDF 不同。"
          : match
            ? "已逐字匹配 · 请再判断是否支持你的复述。"
            : "片段里没有这段连续文字。请核对大小写、空格和标点，或清空后跳过。";
        hint.className = !draft.quote ? "" : match ? "good" : "mismatch";
        return !draft.quote || match;
      };
      field.oninput = update;
      update();
      const take = $("#takeQuote");
      take.onpointerdown = (e) => e.preventDefault();
      take.onclick = () => {
        const sel = getSelection();
        if (
          !sel.rangeCount ||
          sel.isCollapsed ||
          !area.contains(sel.getRangeAt(0).commonAncestorContainer)
        ) {
          hint.textContent = "请先在上方片段中划选几个词。";
          hint.className = "mismatch";
          return;
        }
        const quote = sel.getRangeAt(0).toString().trim();
        if (quote.length > 1000) {
          hint.textContent = "请缩短到 1000 字符内。";
          hint.className = "mismatch";
          return;
        }
        field.value = quote;
        update();
      };
      form.onsubmit = (e) => {
        e.preventDefault();
        if (update()) show(true);
        else field.focus();
      };
    } else
      form.onsubmit = (e) => {
        e.preventDefault();
        show(true);
      };
  };
  show(false);
}

const questions = {
  "Self-Attention": [
    "“小猫喝完牛奶，它睡着了。” 自注意力怎样帮助理解“它”？",
    "只看“它”在句子里的位置",
    "结合句中“小猫”等词提供的线索",
    "跳过前文，只看下一句",
    1,
    "同一序列的其他位置可以为当前位置提供信息。",
  ],
  "Multi-Head Attention": [
    "为什么需要多个头？",
    "并行学习不同的匹配方式",
    "强制所有头学同一关系",
    "把输入复制成不同语言",
    0,
    "不同的投影让多个头有机会捕获不同关系。",
  ],
  Softmax: [
    "一组有限分数经过 Softmax 后，权重总和是多少？",
    "0",
    "取决于词数",
    "1",
    2,
    "每个指数都除以同一个指数总和。",
  ],
  "Dot Product": [
    "(1, 2) 与 (3, 4) 的点积是？",
    "10",
    "11",
    "21",
    1,
    "对应相乘后相加，1×3 + 2×4 = 11。",
  ],
  Query: [
    "在自注意力中，什么和 Query 直接比较来打分？",
    "Key",
    "Value",
    "输出标签",
    0,
    "查询与键匹配，得到用于混合值的分数。",
  ],
  Key: [
    "Key 最像下列哪一项？",
    "被汇总的内容",
    "用来匹配的标签",
    "最终模型输出",
    1,
    "键供查询匹配，值才是被混合的内容。",
  ],
  Value: [
    "注意力权重最终用于组合什么？",
    "Query",
    "Key",
    "Value",
    2,
    "对各位置的值向量加权求和。",
  ],
};
const missed = new Set();
function quiz() {
  const t = current.card.test,
    q = questions[canon(current.term)];
  if (t) {
    const first = Math.random() < 0.5;
    activeQuiz = {
      title: t.question,
      options: first ? [t.correct, t.distractor] : [t.distractor, t.correct],
      correct: first ? 0 : 1,
      why: t.why,
    };
  } else
    activeQuiz = {
      title: q[0],
      options: q.slice(1, 4),
      correct: q[4],
      why: q[5],
    };
  const key = "ladder-practice:" + canon(current.term);
  let retry = missed.has(key);
  if (!t)
    try {
      retry ||= sessionStorage.getItem(key) === "1";
    } catch {}
  Object.assign(activeQuiz, { key, retry, ai: !!t });
  modal(
    "理解小测",
    `<p>${esc(activeQuiz.title)}</p>${activeQuiz.options.map((s, i) => btn("answer", "ABC"[i] + "　" + esc(s), "row outline", i)).join("")}<p id="feedback" role="status">${t ? "AI 生成练习，请核对答案；不会自动标记掌握。" : retry ? "本题已提示过答案，本次仅练习。" : "首次答对才自动标为已掌握。"}</p>`,
  );
}
function answer(i) {
  const q = activeQuiz,
    choices = $$("[data-do=answer]");
  if (choices[i].disabled) return;
  choices.forEach((e) => (e.disabled = true));
  choices[q.correct].classList.add("green");
  const ok = i === q.correct;
  if (!ok) {
    choices[i].classList.add("incorrect");
    if (!q.ai) {
      missed.add(q.key);
      try {
        sessionStorage.setItem(q.key, "1");
      } catch {}
    }
  }
  const auto = ok && !q.ai && !q.retry && !known(current.term);
  if (auto) changeRecord("known", true, "导读小测首答正确");
  $("#feedback").innerHTML =
    (ok ? "回答正确！" : `参考答案：${"ABC"[q.correct]}。`) +
    esc(q.why) +
    `<br><small>${auto ? "已记录本次首答。" : q.ai ? "AI 题目仅供练习，核对后可手动确认。" : "未改变掌握状态。"}</small><br>` +
    btn("close", ok ? "完成" : "回看讲解", "primary");
}
function follow() {
  modal(
    "继续探索",
    `<p>在「${esc(current.term)}」下添加一个想进一步理解的概念。</p><form><input name="term" required maxlength="80" placeholder="输入新概念" autofocus><button class="primary">添加并解释</button></form>`,
  );
  $("form").onsubmit = (e) => {
    e.preventDefault();
    const term = new FormData(e.target).get("term").trim();
    if (!term) return;
    hide();
    go(term);
  };
}
function library() {
  const all = Object.entries(memory)
    .map(([key, r]) => ({ ...r, key }))
    .sort((a, b) => b.time - a.time);
  modal(
    "我的知识库",
    `<p>${all.filter((x) => x.known).length} 个已掌握 · ${all.filter((x) => x.saved).length} 个收藏　仅保存在本浏览器</p><input id="filter" placeholder="搜索概念或中文名"><div class="list"></div>${all.length ? btn("export", icon("copy") + "导出 Markdown", "outline") : ""}`,
  );
  const refresh = () => {
    const search = norm($("#filter").value);
    $(".list").innerHTML =
      all
        .filter((v) => norm(v.term + " " + v.zh).includes(search))
        .map((v) =>
          row(
            "memo",
            v.term,
            (v.known ? "已掌握 · " + v.method : "收藏") +
              "　" +
              v.zh +
              (v.reference ? " · " + v.reference : ""),
            v.known ? "done" : "bookmark",
            v.key,
          ),
        )
        .join("") ||
      '<div class="blank">没有匹配的概念。收藏或掌握后会出现在这里。</div>';
  };
  $("#filter").oninput = refresh;
  refresh();
}
function memo(k) {
  const v = memory[k];
  modal(
    v.term,
    `<p>${esc(v.zh)} · ${esc(v.source)}</p><div class="quote">${esc(v.explanation)}</div><p>${esc(v.role)}</p>${v.reference ? `<p class="muted">语境来源：${esc(v.reference)}</p>` : ""}${v.known ? `<p class="muted">${esc(v.method)} · ${esc(v.paper)}</p>` : ""}<div class="line">${btn("library", "返回知识库", "outline")}${v.known ? btn("unlearn", "撤销掌握", "outline", k) : ""}${v.saved ? btn("unsave", "取消收藏", "outline", k) : ""}</div>`,
  );
}
function exportNotes() {
  const mdSafe = (v) =>
    String(v || "")
      .replace(/\s+/g, " ")
      .replace(/([\\`*_[\]<>!|])/g, "\\$1");
  const md = Object.values(memory)
    .map(
      (v) =>
        `## ${mdSafe(v.term)} · ${mdSafe(v.zh)}\n\n${mdSafe(v.explanation)}\n\n语境解读：${mdSafe(v.role)}\n\n语境来源：${mdSafe(v.reference || v.paper || "旧记录，未记页码")}\n\n讲解来源：${mdSafe(v.source)} ｜ ${v.known ? "已掌握（" + mdSafe(v.method) + "）" : "待复习"}\n`,
    )
    .join("\n");
  const url = URL.createObjectURL(
    new Blob(["# 知阶 · 我的知识库\n\n" + md.replaceAll("<", "&lt;")], {
      type: "text/markdown",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "知阶-知识库.md";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
function evidence() {
  modal(
    root.manual
      ? "查询片段"
      : "第 " +
          root.page +
          " 页 · " +
          (papers[doc].url ? "导读改写" : "划词上下文"),
    `<p>${esc(root.manual ? "手动输入" : papers[root.doc].title)}</p>${root.definition ? `<p>你选的全称候选 · 第 ${root.definition.page} 页</p><div class="quote">${esc(root.definition.includeExcerpt ? root.definition.excerpt : root.definition.raw)}</div>` : ""}${root.sentence && !root.wide ? `<p>讲解所用片段</p><div class="quote">${esc(root.sentence)}</div><p>附近上下文（供核对）</p>` : ""}<div class="quote">${esc(root.context || "未提供上下文")}</div><p class="muted">${current.parent ? "这是根概念的上下文，前置知识可能未在片段中出现。" : "讲解与来源片段分开展示，请回到论文核对。"}</p>${root.manual ? "" : btn("locate", "返回划词处", "primary")}`,
  );
}
// Store numeric text offsets rather than a live Range: a page re-render
// detaches all old text nodes. Check the exact text before highlighting.
function capture(range) {
  if (!range) return null;
  const pre = document.createRange();
  pre.selectNodeContents(sheet);
  pre.setEnd(range.startContainer, range.startOffset);
  const start = pre.toString().length,
    raw = range.toString();
  return { start, end: start + raw.length, raw };
}
let focusHit = null;
function restoreMark(scroll = false) {
  const hit = focusHit?.page === page && focusHit.doc === doc ? focusHit : root;
  if (hit?.doc !== doc || hit.page !== page || hit.manual) return;
  let el;
  if (hit.demo) el = mark(hit.term);
  else if (hit.anchor) {
    const { start, end, raw } = hit.anchor;
    const range = document.createRange();
    const walk = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
    let pos = 0,
      found = false;
    while (walk.nextNode()) {
      const n = walk.currentNode,
        next = pos + n.length;
      if (!found && pos <= start && start < next) {
        range.setStart(n, start - pos);
        found = true;
      }
      if (found && end <= next) {
        range.setEnd(n, end - pos);
        if (raw && range.toString() === raw) {
          selected(range);
          el = range.startContainer.parentElement;
          if (scroll) {
            $("#doc").scrollIntoView({ block: "nearest" });
            const rect = range.getBoundingClientRect(),
              box = stage.getBoundingClientRect();
            stage.scrollBy(
              rect.left - box.left + (rect.width - box.width) / 2,
              rect.top - box.top + (rect.height - box.height) / 2,
            );
          }
        }
        break;
      }
      pos = next;
    }
    if (el) return;
  }
  if (scroll) {
    if (el) el.scrollIntoView({ block: "center" });
    else {
      $("#doc").scrollIntoView({ block: "start" });
      notify("已回到第 " + page + " 页，未能确认精确位置");
    }
  }
}
async function locate(hit = null) {
  hide();
  focusHit = hit;
  info();
  const target = hit || root;
  if (page !== target.page || !sheet.querySelector("article,.textLayer")) {
    page = target.page;
    await renderPaper();
  }
  if (
    doc === target.doc &&
    page === target.page &&
    target === (focusHit || root)
  )
    restoreMark(true);
}
async function readPage(p, i) {
  if (p.pdf) {
    const pg = await p.pdf.getPage(i);
    return pageText((await pg.getTextContent()).items);
  }
  if (p.plain) return { text: p.pages[i - 1].replace(/\r\n?/g, "\n") };
  const tmp = document.createElement("div");
  tmp.innerHTML = demoHTML(p, i);
  return pageText(
    [...tmp.firstChild.childNodes].map((e) => ({
      str: e.textContent,
      hasEOL: e.nodeType === 1,
    })),
  );
}
const findButton = () => current?.isSentence ? '' :
  btn(
    "clues",
    icon("search", 14) + (papers[doc].url ? "查导读" : "查原文"),
    "link",
  ) + (isAbbreviation(current?.term) ? btn("abbr", "查全称", "link") : "");
let results = [];
function tracePanel(term, pairs, origin) {
  if (!isAbbreviation(term)) return;
  const panel = $("#abbrResults");
  const { candidates, truncated } = pairs;
  const many = candidates.length > 1;
  const message = !candidates.length
    ? "已查范围内未识别出明确的英文全称，请核对下方片段或改查关键词。"
    : many
      ? `发现多种写法${truncated ? "（仅列前 6 种）" : ""}，可能同缩写不同义。请按原句判断。`
      : "按首字母和定义写法匹配，请回原文核对。";
  // A new search term is not the original selection. Never bind it to that sentence.
  if (origin && origin.term !== term) origin = null;
  const h = origin?.passage;
  const selected = h
    ? `<div class="traceQuery"><b>你选的第 ${origin.page} 页</b><div>${esc(h.before)}<mark>${esc(h.match)}</mark>${esc(h.after)}</div></div>`
    : "";
  panel.innerHTML =
    selected +
    `<div class="traceHead ${many ? "ambiguous" : ""}"><strong>${esc(term)} · ${many ? "多种全称候选" : "全称候选"}</strong><small>本机匹配 · 查找不用模型</small></div><div class="traceMessage">${message}</div>` +
    candidates
      .map(
        (d, i) =>
          `<section class="definition"><div class="line"><b>第 ${d.page} 页</b><span class="space"></span>${btn("pinName", icon("pin", 14) + "定位全称", "link", i)}</div><strong lang="en">${esc(d.longForm)}</strong>${origin && d.excerpt ? `<div class="nameExcerpt">${esc(d.excerpt)}</div>${btn("useExcerpt", "结合以上片段和划词句讲解 " + icon("arrow", 14), "link", i)}` : ""}<details><summary>核对逐字片段</summary><div>${esc(d.raw.slice(0, d.longStart - d.start))}<mark>${esc(d.raw.slice(d.longStart - d.start, d.longEnd - d.start))}</mark>${esc(d.raw.slice(d.longEnd - d.start))}</div></details>${origin ? btn("useName", `${d.excerpt ? "仅用全称讲解划词句" : "用此全称讲解原句"} ` + icon("arrow", 14), "link", i) : ""}</section>`,
      )
      .join("");
  panel.onclick = async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = candidates[b.dataset.v];
    if (!d || d.doc !== doc) return;
    if (b.dataset.do === "pinName") return locate({ ...d, origin });
    const includeExcerpt = b.dataset.do === "useExcerpt";
    if (!origin || (includeExcerpt ? !d.excerpt : b.dataset.do !== "useName"))
      return;
    hide();
    if (page !== origin.page) {
      page = origin.page;
      await renderPaper();
    }
    if (doc !== origin.doc || page !== origin.page) return;
    start(
      term,
      origin.context,
      false,
      null,
      false,
      origin.anchor,
      origin.passage,
      origin.wide,
      { ...d, includeExcerpt },
    );
    mobile();
  };
}
async function clues(query, selectionOrigin = null) {
  const target = current,
    p = papers[doc],
    term = query || target.term;
  const origin =
    selectionOrigin ||
    (target && target === root && !root.manual && root.anchor ? root : null);
  const originPage = origin?.page || root?.page || page;
  const total = p.pdf?.numPages || p.pages.length,
    limit = p.pdf ? 80 : 400;
  const pages = Array.from({ length: Math.min(total, limit) }, (_, i) => i + 1);
  if (originPage > limit) pages.push(originPage);
  modal(
    p.url ? "导读线索 · 改写版" : "原文线索",
    `<form class="queryline"><input name="query" aria-label="查找原文词或缩写" value="${esc(term)}" maxlength="120" required><button type="submit">${icon("search", 16)}本机查找</button></form><p id="progress" role="status"></p><section id="abbrResults" aria-live="polite"></section><div id="hits"></div>`,
  );
  $(".queryline").onsubmit = (e) => {
    e.preventDefault();
    const t = e.currentTarget.elements.query.value.trim();
    if (t) clues(t, selectionOrigin);
  };
  const progress = $("#progress"),
    valid = () =>
      dlg.open &&
      progress.isConnected &&
      current === target &&
      papers[doc] === p;
  let count = 0,
    empty = 0,
    failed = 0;
  const found = [];
  let pairs = { candidates: [], truncated: false };
  for (const [j, i] of pages.entries()) {
    if (!valid()) return;
    progress.textContent = `正在查找第 ${i} 页 · ${j + 1}/${pages.length}`;
    try {
      const source = await readPage(p, i);
      if (!valid()) return;
      if (!source.text.trim()) {
        empty++;
        continue;
      }
      if (!pairs.truncated && isAbbreviation(term)) {
        // Merge in page order, independently of the ten ordinary snippets.
        pairs = collectDefinitions(
          definitions(source.text, term),
          6,
          pairs.candidates,
        );
        for (const d of pairs.candidates)
          if (!d.anchor) {
            d.page = i;
            d.doc = doc;
            d.excerpt = candidateExcerpt(source.text, d);
            d.anchor = anchorFor(source, {
              start: d.longStart,
              end: d.longEnd,
            });
          }
      }
      const r = findClues(source.text, term, 10);
      count += r.count;
      for (const hit of r.hits) {
        const tidy = (s) =>
          s.replace(/([a-z])-\r?\n([a-z])/g, "$1$2").replace(/\s+/g, " ");
        const snippet = passage(
          tidy(source.text.slice(Math.max(0, hit.start - 360), hit.start)),
          hit.match,
          tidy(source.text.slice(hit.end, hit.end + 420)),
        );
        found.push({
          snippet,
          ...hit,
          doc,
          page: i,
          anchor: anchorFor(source, hit),
          origin: selectionOrigin,
          term,
          context: source.text
            .slice(Math.max(0, hit.start - 360), hit.end + 420)
            .replace(/([a-z])-\r?\n([a-z])/g, "$1$2")
            .replace(/\s+/g, " "),
        });
      }
    } catch {
      failed++;
    }
    if (j % 8 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  if (!valid()) return;
  results = found
    .sort((a, b) => b.score - a.score || a.page - b.page)
    .slice(0, 10);
  const coverage =
    total > limit
      ? `前 ${limit} 页${originPage > limit ? "及选区页" : ""}（共 ${total} 页）`
      : `共 ${total} 页`;
  progress.textContent =
    `${coverage} · 匹配 ${count} 处${empty ? " · " + empty + " 页无文字" : ""}${failed ? " · " + failed + " 页读取失败" : ""}。` +
    (count
      ? `展示 ${results.length} 条，按措辞筛选，不代表论文证实了讲解。`
      : "未找到对应字面表述，可能是译名、缩写或缺少文字层。");
  tracePanel(term, pairs, origin?.term === term ? origin : null);
  $("#hits").innerHTML =
    results
      .map(
        (h, i) =>
          `<section class="hit"><div class="line"><b>第 ${h.page} 页</b><small>${["", "相关片段", "缩写线索", "定义线索"][h.score]}</small><span class="space"></span>${btn("hit", icon("pin", 14) + "定位", "link", i)}</div><div>${esc(h.before)}<mark>${esc(h.match)}</mark>${esc(h.after)}</div>${btn("useHit", "用这段重新解释 " + icon("arrow", 14), "link", i)}</section>`,
      )
      .join("") +
    (selectionOrigin || !root || root.manual
      ? ""
      : btn("locate", "返回最初划词处", "outline"));
}
function ask() {
  modal(
    "精讲句子或术语",
    `<form><textarea name="term" required maxlength="1000" placeholder="粘贴一句看不懂的原文，或输入术语" autofocus rows="3"></textarea><label><input type="checkbox" name="sentence" checked> 按整句精讲（只查术语时取消勾选）</label><textarea name="context" maxlength="1000" rows="5" placeholder="可选：粘贴包含它的句子，帮助模型判断语境"></textarea><div class="line"><button class="primary">结合语境解释</button><button type="submit" value="search" class="outline">${icon("search", 15)}仅查${papers[doc].url ? "导读" : "原文"}</button></div></form>`,
  );
  $("form").onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    if (!f.get("term").trim()) return;
    const t = f.get('term').trim(), sentence = f.has('sentence');
    if ((!sentence || e.submitter?.value === 'search') && t.length > 120) return notify('查词最多 120 字，请选择整句精讲');
    if (e.submitter?.value === "search") return clues(t);
    hide();
    start(t, f.get('context') || (sentence ? t : ''), false, null, true, null, null, false, null, sentence);
    mobile();
  };
}
function share() {
  const a = args();
  modal(
    "AStudio 精讲",
    `<p>仅授权下方选区和语境，5 分钟有效。随后在 AStudio 说「精讲当前选区」。云端处理可能消耗积分，请勿提交保密资料。</p><div class="quote">${esc([a.term, a.level, a.parent, a.context].filter(Boolean).join("\n"))}</div>${a.background ? `<label class="consent"><input type="checkbox" id="shareBackground"><span>附带我的学习背景：${esc(a.background)}</span></label>` : ''}${a.known.length ? `<label class="consent"><input type="checkbox" id="shareKnown"><span>附带相关已掌握项：${esc(a.known.join("、"))}</span></label>` : '<p class="muted">不附带知识库记录。</p>'}<p id="relayError" role="alert" class="warn" hidden></p><p>${btn("confirmDirect", "授权本次精讲", "primary")} ${btn("confirmRelay", "备用接力码", "outline")} ${btn("close", "取消", "link")}</p>`,
  );
}
async function startExternal(direct = false) {
  cancel();
  const ticket = job;
  const formButton = $(`[data-do=${direct ? "confirmDirect" : "confirmRelay"}]`);
  try {
    const payload = args();
    if (!$('#shareBackground')?.checked) delete payload.background;
    if (!$("#shareKnown")?.checked) payload.known = [];
    const buttons = dlg.querySelectorAll("[data-do=confirmDirect],[data-do=confirmRelay]");
    buttons.forEach(b => b.disabled = true);
    $("#relayError").hidden = true;
    const { code, expiresAt } = await post(
      direct ? "direct/start" : "share",
      payload,
      AbortSignal.timeout(6500),
    );
    if (!dlg.open || !formButton.isConnected || ticket !== job) {
      post("cancel", { code }).catch(() => {});
      return;
    }
    modal(
      direct ? "选区已授权" : "等待 AStudio 回传",
      direct
        ? `<p>在 AStudio 选择 <b>knowledge-ladder</b>，发送：</p><div class="quote" id="code">请用知阶精讲当前选区并回传阅读器。</div><p>${btn("copy", "复制这句话", "primary")} ${btn("close", "取消等待", "outline")}</p><div class="relayState"><div class="line"><strong id="relayState" role="status">等待 AStudio 读取</strong><span class="space"></span><b id="relayTime"></b></div><small id="relayTip">请保持本页打开。</small></div><p class="muted">没有读取？请重连知阶 MCP 并新建对话，或${btn('retryRelay','改用备用接力码','link')}。</p>`
        : `<p>在 AStudio 新任务中输入 <b>$know</b>，选择 knowledge-ladder 技能后粘贴以下指令：</p><div class="quote" id="code">请使用知阶接力讲解，接力码 ${code}，并把讲解回传到阅读器。${payload.mode === "sentence" ? "只精讲我选中的原句，按已授权的学习背景举例并拆解原话，不要概括整篇。" : "按所给语境解释这个词。"}</div><p>${btn("copy", "复制指令", "primary")} ${btn("close", "取消等待", "outline")}</p><div class="relayState"><div class="line"><strong id="relayState" role="status">接力码已生成</strong><span class="space"></span><b id="relayTime"></b></div><small id="relayTip">请保持窗口打开，接力码 5 分钟后失效。</small></div>`,
    );
    const state = $("#relayState"),
      tip = $("#relayTip"),
      time = $("#relayTime");
    const deadline = expiresAt || Date.now() + 300000;
    const valid = () => ticket === job && dlg.open && state.isConnected;
    const fail = (reason) => {
      cancel();
      modal(
        "讲解未完成",
        `<p>${esc(reason)}</p><p>确认知阶服务已启动，AStudio 已启用知阶工具 knowledge-ladder。重新生成后，请使用新指令。</p>${btn("relay", "重新核对片段", "primary")} ${btn("close", "返回阅读", "outline")}`,
      );
    };
    const updateClock = () => {
      if (!valid()) return;
      const left = Math.ceil((deadline - Date.now()) / 1000);
      if (left <= 0) return fail("授权已过期，未收到讲解。");
      time.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    };
    let failures = 0;
    const tick = async () => {
      if (!valid()) return;
      try {
        const c = await post("poll", { code }, AbortSignal.timeout(5000));
        if (!valid()) return;
        failures = 0;
        if (c.explanation) {
          clearInterval(relay.clock);
          relay = null;
          hide();
          current.cache[level] = { ...c, source: direct ? "MCP 选区回传" : "MCP 接力回传" };
          showCard(current.cache[level]);
          notify("已收到讲解卡");
          return;
        }
        state.textContent = c.read
          ? "任务已读取 · 等待回传"
          : c.read === false
            ? "等待工具读取"
            : "等待讲解回传";
        tip.textContent = c.read
          ? "选区已被工具读取，请保持窗口打开。"
          : "请保持窗口打开，在 AStudio 查看工具调用详情。";
      } catch (e) {
        if (!valid()) return;
        if (e.status === 404) return fail(direct ? "直接讲解任务已失效或本机服务已重启。" : "接力码已失效或本机服务已重启。");
        if (++failures > 3)
          return fail("多次连接本机服务失败，未能确认讲解结果。");
        state.textContent = `连接中断 · 自动重试 ${failures}/3`;
        tip.textContent = "暂时无法联系本机阅读器，先不要重复发送指令。";
      }
      relay.timer = setTimeout(tick, 1300);
    };
    relay = {
      code,
      timer: setTimeout(tick, 800),
      clock: setInterval(updateClock, 1000),
    };
    updateClock();
  } catch (e) {
    if (ticket !== job || !dlg.open || !formButton.isConnected) return;
    dlg.querySelectorAll("[data-do=confirmDirect],[data-do=confirmRelay]").forEach(b => b.disabled = false);
    formButton.textContent = direct ? "重新授权" : "重新生成";
    const hint = $("#relayError");
    hint.hidden = false;
    hint.textContent = e.status
      ? (direct && e.status === 404 ? "阅读器服务版本过旧，请重启新版知阶，或改用备用接力码。" : e.message)
      : "本机服务未响应。请双击「双击启动知阶.cmd」，回到此页重试，无需刷新。";
  }
}
window.addEventListener('pagehide', () => {
  if (relay) {
    fetch('/api/cancel', {method:'POST', keepalive:true, headers:{'Content-Type':'application/json'}, body:JSON.stringify({code:relay.code})}).catch(() => {});
    clearInterval(relay.clock);
    clearTimeout(relay.timer);
    relay = null;
    hide();
  }
});
dlg.addEventListener("close", () => {
  if (relay && !dlg.open) cancel();
});
function exitFocus() {
  if (document.body.classList.contains("focus"))
    document.body.classList.remove("focus");
}
function toPage(v) {
  if (
    !Number.isInteger(v) ||
    v < 1 ||
    v > (papers[doc].pdf?.numPages || papers[doc].pages.length)
  )
    return info();
  page = v;
  renderPaper();
  if (tab === 'guide' && papers[doc].arxiv && !special(papers[doc])) showGuide();
}
function pick() {
  const s = getSelection();
  if (!s.rangeCount || s.isCollapsed) return (pop.hidden = true);
  const range = s.getRangeAt(0);
  const nested =
    !!current?.card &&
    tab === "concept" &&
    detail.contains(range.commonAncestorContainer);
  if (!nested && !sheet.contains(range.commonAncestorContainer))
    return (pop.hidden = true);
  const extract = r => {
    const d = r.cloneContents();
    d.querySelectorAll('br').forEach(e => e.replaceWith('\n'));
    d.querySelectorAll('p,h1,h2,h3').forEach(e => e.after(' '));
    return d.textContent.replace(/([a-z])-\n([a-z])/g, '$1$2').replace(/\s+/g, ' ');
  };
  const raw = extract(range);
  const term = raw.trim();
  if (!term) return;
  if (term.length > (nested ? 120 : 1000)) {
    pop.hidden = true;
    return notify(
      nested
        ? "请选中不超过 120 字的术语或短句"
        : "整句精讲支持最多 1000 字，请缩短选区",
    );
  }
  const box = range.getBoundingClientRect();
  if (nested) {
    selection = { term, nested: true };
  } else {
    const pre = range.cloneRange(),
      postr = range.cloneRange();
    pre.selectNodeContents(sheet);
    pre.setEnd(range.startContainer, range.startOffset);
    postr.selectNodeContents(sheet);
    postr.setStart(range.endContainer, range.endOffset);
    const before = extract(pre).slice(-420),
      after = extract(postr).slice(0, 420);
    selection = {
      term,
      snippet: passage(before, raw, after),
      range: range.cloneRange(),
      context: around(before, raw, after),
      sentence: likelySentence(term),
    };
  }
  pop.querySelector("[data-do=selection]").innerHTML =
    icon("spark") + (nested ? "追问" : selection.sentence ? "精讲这句" : "解释术语");
  const other = pop.querySelector('[data-do=otherMode]');
  other.hidden = nested || term.length > 120;
  other.textContent = selection.sentence ? '解释术语' : '精讲这句';
  const trace = !nested && isAbbreviation(term);
  pop.querySelector("[data-do=trace]").hidden = !trace;
  pop.querySelector("[data-do=claim]").hidden = nested;
  pop.hidden = false;
  const width = pop.offsetWidth;
  pop.style.left =
    Math.max(
      5,
      Math.min(innerWidth - width - 5, box.left + box.width / 2 - width / 2),
    ) + "px";
  pop.style.top = Math.max(4, box.top - pop.offsetHeight - 8) + "px";
  pop.hidden = false;
}
for (const area of [sheet, detail])
  area.addEventListener("pointerup", () => setTimeout(pick, 1));
detail.onscroll = () => (pop.hidden = true);
document.addEventListener("selectionchange", () => {
  if (getSelection().isCollapsed) pop.hidden = true;
});
pop.onpointerdown = (e) => e.preventDefault();
stage.onscroll = () => (pop.hidden = true);
window.onscroll = () => (pop.hidden = true);
document.addEventListener("keydown", (e) => {
  if (dlg.open) return;
  if (e.key === "Escape") {
    pop.hidden = true;
    exitFocus();
  }
  if (e.key === "Enter" && !pop.hidden) {
    e.preventDefault();
    pop.querySelector("button:not([hidden])").click();
  }
  if (e.shiftKey && e.key.startsWith("Arrow")) setTimeout(pick, 0);
});
$("#page").onchange = (e) => toPage(Number(e.target.value));
$("#page").onkeydown = (e) => {
  if (e.key === "Enter") e.target.blur();
};
$("#file").onchange = (e) => {
  openFile(e.target.files[0]);
  e.target.value = "";
};
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => {
  e.preventDefault();
  openFile(e.dataTransfer.files[0]);
});
let resizeTimer;
new ResizeObserver(() => {
  if (!papers[doc].pdf) return;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => renderPaper(false), 160);
}).observe(stage);
function special(p) {
  return (p.arxiv === '1706.03762v7' || p.arxiv === '1706.03762') && p.pdf.numPages === 15;
}
async function showGuide(generate = false) {
  const p = papers[doc];
  if (!p.arxiv) return;
  cancel();
  const ticket = job, n = page;
  setTab('guide');
  actions.innerHTML = '';
  if (special(p)) {
    detail.innerHTML = tourHtml(p.step || 0, btn, esc);
    return;
  }
  const valid = () => ticket === job && page === n && tab === 'guide' && p === papers[doc];
  detail.innerHTML = '<div class="blank">正在提取本页原文…</div>';
  let excerpt;
  try { excerpt = pagePassage((await readPage(p,n)).text); }
  catch { if (valid()) detail.textContent = '本页无法提取文字，请翻页重试。'; return; }
  if (!valid()) return;
  const hasText = excerpt.text.length >= 35;
  const cards = p.guideCards ??= new Map();
  const needsModel = !!engine && generate && hasText && !cards.has(n);
  const ready = cards.get(n);
  detail.innerHTML = `<div class="guide"><div class="line"><strong>逐页精讲 · 第 ${n} 页</strong><span class="space"></span>${btn('sourcePage','查看原文 ↗','link',n)}</div>
    ${ready ? `<h2>${esc(ready.zh || '本页要点')}</h2><p>${esc(ready.explanation)}</p><div class="guideTip"><b>对照原文</b>${esc(ready.role)}</div>
      ${ready.test ? `<details><summary>${esc(ready.test.question)}</summary><p>${esc(ready.test.correct)} · ${esc(ready.test.why)}</p></details>`:''}
      <small>AStudio 宿主模型生成 · 仅依据下方片段，请核对原文。</small>` :
      `<h2>${excerpt.label === '摘要候选' ? '作者要解决什么问题？' : '这页给出了什么证据？'}</h2>
      <p>${hasText ? '先找作者提出的做法，再对照支持它的实验或论据。注意区分作者的结果和引用的前人工作。' : '本页可提取的文字太少，请翻页或在原文中划词。'}</p>
      <div id="guideState" role="status">${needsModel ? '本地精讲本页… '+btn('guide','取消','link') : hasText && engine ? btn('guideAI','本地精讲本页','primary') : hasText ? '请在左侧选中要讲解的原句。' : ''}</div>`}
    <h3>${excerpt.label} · 最多 1000 字符</h3><div class="guideExcerpt">${esc(excerpt.text)}</div>
    <p class="muted">翻页可查看下一段。划选原句后使用 AStudio 精讲获得宿主模型讲解。</p></div>`;
  if (!needsModel) return;
  controller = new AbortController();
  try {
    const answer = await post('explain',{mode:'guide',term:'本页要点',context:excerpt.text},controller.signal);
    if (!valid()) return;
    cards.set(n,answer);
    showGuide();
  } catch(e) {
    if (valid()) $('#guideState').innerHTML = esc(e.message)+' '+btn('guideAI','重试','link');
  }
}
const ops = {
  profile: () => profile(),
  preset: v => { $('#readerInput').value = v; $('#readerInput').focus(); },
  resetReader: () => { $('#readerInput').value = ''; $('#readerForm').requestSubmit(); },
  guide: () => showGuide(),
  guideAI: () => showGuide(true),
  step: value => {
    const p = papers[doc], i = Number(value);
    if (!p.arxiv || !special(p) || !tour[i]) return;
    p.step = i;
    toPage(tour[i][0]);
    showGuide();
    mobile();
  },
  sourcePage: value => {
    toPage(Number(value));
    $('#doc').scrollIntoView({block:'nearest'});
  },
  follow,
  recall,
  compare,
  reader: () => {
    exitFocus();
    $("#doc").scrollIntoView();
  },
  library,
  close: hide,
  study,
  trial: trial.open,
  studyDiscard: resetStudy,
  studyExport,
  studyClear,
  memo,
  export: exportNotes,
  find: ask,
  challenge: () => openClaim({ modal, esc, downloadText }),
  claim: () => {
    const { range, term, snippet: h } = selection;
    pop.hidden = true;
    getSelection().removeAllRanges();
    selected(range);
    const source =
      term.length > 120 || /[。！？.!?]$/.test(term)
        ? term
        : h.before + h.match + h.after;
    openClaim(
      { modal, esc, downloadText },
      source,
      `${papers[doc].trial ? "试读 · 自拟材料 " + papers[doc].trial : papers[doc].url ? "导读改写" : "选区附近"} · 第 ${page} 页`,
    );
  },
  settings: () =>
    modal(
      "讲解引擎",
      `<h3>${esc(engine || "AStudio 精讲")}</h3><p>${engine ? "检测到模型配置。" : "本版本停用本地模型；请通过 AStudio 直接调用宿主模型生成讲解；接力码仅作备用。"}</p><p>内置导读使用预写卡片。手动划词可直接调用 AStudio，宿主模型会按原句、上下文和你的背景回传讲解；连接异常时再生成接力码。</p><p>知识库保存在此浏览器，文件和查阅记录仅保留到刷新前。</p>`,
    ),
  help: () =>
    modal(
      "如何使用知阶",
      `<p>① 点「我的背景」写下你学过什么。选中不懂的句子点「精讲这句」，选中术语点「解释术语」。同词出现在附近不同句时，优先聚焦所选句，也可以结合前后文重讲。连续划选两处同词，可以直接对照。内置导读的下划线词可直接单击，右侧放大镜可手动输入。</p><p>② 在讲解中再次划词追问，或点前置知识逐层探索，切换「知识树」查看路径。点「回到原句」先复述，再选出支持自己理解的文字，反向回顾刚才的路径。点页码回看选区。「查原文」在本机找同一词的其他用法，点定位或改用命中片段重新解释。</p><p>③ 首答通过导读小测或主动标记掌握（AI 出题仅练习），再点左上方论文标题切换至 BERT，观察讲解变化。</p><p>④ 支持有文字层的 PDF、TXT 和 Markdown。扫描件请先做 OCR。点击引擎状态了解隐私与接力方式。</p><p>⑤ 选中一句话或其中一个词，点「读结论」，核对原句和自己的复述。阅读区下方有五道「读结论挑战」。仅做措辞提示，无需模型。选大写缩写可直接查全称。</p>`,
    ),
  discover: (value) => discover({ modal, dlg, esc, post, papers, switchPaper, openFile }, value),
  papers: () =>
    modal(
      "切换论文",
      papers
        .map((p, i) =>
          p.trial
            ? ""
            : row(
                "paper",
                p.title,
                p.ref ? p.ref + " · 导读改写版" : p.arxiv ? "原版 PDF · arXiv:" + p.arxiv : "本地文件",
                i === doc ? "done" : "file",
                i,
                i === doc ? "on" : "",
              ),
        )
        .join("") + btn("discover", icon("search") + "搜论文", "outline") + btn("import", icon("upload") + "导入本地论文", "primary"),
    ),
  paper: (i) => switchPaper(+i),
  import: () => {
    hide();
    $("#file").click();
  },
  prev: () => toPage(page - 1),
  next: () => toPage(page + 1),
  focus: () => document.body.classList.toggle("focus"),
  otherMode: () => ops.selection('other'),
  selection: mode => {
    if (!selection) return;
    const { term, context, range } = selection;
    getSelection().removeAllRanges();
    pop.hidden = true;
    if (selection.nested) go(term);
    else
      start(term, context, false, range, false, undefined, selection.snippet, false, null,
        mode === 'other' ? !selection.sentence : selection.sentence);
    mobile();
    if (!engine && current && !current.card && !dlg.open) share();
  },
  concept: () => {
    if (!current) return empty();
    if (tab === "concept") return;
    setTab("concept");
    if (current.card || current.error) draw();
    else visit(current);
  },
  tree: treeView,
  back: () => visit(current.parent),
  child: go,
  node: (i) => visit(flat[i]),
  level: (i) => {
    if (level !== +i) {
      level = +i;
      visit(current);
    }
  },
  save: () => changeRecord("saved", !record(current.term).saved),
  master: () => changeRecord("known", !known(current.term)),
  quiz,
  answer: (i) => answer(+i),
  evidence,
  trace: () => {
    const { term, context, range, snippet } = selection;
    const origin = {
      doc,
      page,
      term,
      context,
      anchor: capture(range),
      passage: snippet,
    };
    pop.hidden = true;
    getSelection().removeAllRanges();
    selected(range);
    clues(term, origin);
  },
  abbr: () => clues(current.term),
  sourceName: () => locate({ ...root.definition, origin: root }),
  returnTrace: () => {
    const r = focusHit?.origin;
    if (r?.doc === doc) locate(r === root ? null : r);
  },
  clues: () => clues(),
  locate: () => locate(),
  hit: (i) => locate(results[i]),
  useHit: async (i) => {
    const h = results[i];
    if (h.doc !== doc) return;
    hide();
    let loading;
    if (page !== h.page || !sheet.querySelector("article,.textLayer")) {
      page = h.page;
      loading = renderPaper();
    }
    start(h.term, h.context, false, null, false, h.anchor, h.snippet);
    const active = root;
    if (loading) {
      await loading;
      if (active !== root || h.page !== page) return;
      restoreMark(true);
    }
    mobile();
  },
  scope: () => {
    const r = root;
    if (!r?.sentence || current.parent) return;
    if (page !== r.page) toPage(r.page);
    start(
      r.term,
      r.context,
      false,
      null,
      false,
      r.anchor,
      r.passage,
      !r.wide,
      r.definition,
    );
  },
  relay: share,
  retryRelay: () => { cancel(); share(); },
  confirmDirect: directStart,
  confirmRelay: relayStart,
  copy: async () => {
    const copyButton = $("[data-do=copy]");
    try {
      await navigator.clipboard.writeText($("#code").textContent);
      copyButton.textContent = "已复制";
    } catch {
      copyButton.textContent = "请手动复制";
    }
  },
  live: () => visit(current, true),
  original: () => {
    current.preferAI = false;
    current.cache = {};
    visit(current);
  },
  abort: () => {
    cancel();
    if (root.demo && glossary.has(current.term)) ops.original();
    else {
      current.error = "已取消本次生成";
      draw();
    }
  },
  history: () =>
    modal(
      "本次查阅",
      trail
        .map((n, i) =>
          row("jump", n.term, papers[chain(n)[0].doc].title, "clock", i),
        )
        .join("") || "<p>还没有查阅记录。</p>",
    ),
  jump: (i) => {
    hide();
    const n = trail[i];
    focusHit = null;
    root = chain(n)[0];
    doc = root.doc;
    $('[data-do=guide]').hidden = !papers[doc].arxiv;
    page = root.page;
    zoom = 100;
    renderPaper();
    visit(n);
  },
};
for (const op of ["unlearn", "unsave"])
  ops[op] = (k) => {
    const v = memory[k];
    v[op === "unlearn" ? "known" : "saved"] = false;
    if (!v.known && !v.saved) delete memory[k];
    persist();
    if (op === "unlearn") invalidateLessons();
    library();
    if (current?.card) {
      if (root.demo && current.card.source === "内置导读")
        current.card = sample(current.term, doc, level, known);
      draw();
    }
  };
for (const op of ["minus", "plus", "reset"])
  ops[op] = () => {
    zoom =
      op === "reset"
        ? 100
        : Math.max(70, Math.min(200, zoom + (op === "plus" ? 10 : -10)));
    renderPaper(false);
  };
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-do]");
  if (b) {
    ops[b.dataset.do]?.(b.dataset.v);
    return;
  }
  if (e.target === dlg) {
    const r = dlg.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      hide();
  }
  const word = e.target.closest("[data-word]");
  if (word && getSelection().isCollapsed) {
    fromWord(word);
    mobile();
  }
});
$$("i[data-i]").forEach((e) => (e.outerHTML = icon(e.dataset.i)));
fetch("/api/status")
  .then((r) => r.json())
  .then((v) => {
    engine = v.engine;
    if (!v.direct) notify("请重启新版知阶服务以启用免码精讲");
    $("#status span").textContent = engine ? "本地 AI · " + engine : "AStudio 精讲";
    $("#status u").classList.toggle("off", !engine);
  })
  .catch(() => {
    $("#status span").textContent = "服务未连接";
  });
paintReader();
switchPaper(0);
if (location.hash.startsWith("#arxiv=")) ops.discover(location.hash.slice(7));
else if (/^#guide=[0-9a-f]{32}$/.test(location.hash)) {
  const key = location.hash.slice(7);
  history.replaceState(null,'','/');
  const serial = importJob;
  post('guide/redeem',{key}).then(item => {
    if (serial !== importJob || dlg.open) return;
    history.replaceState(null,'','/#arxiv='+item.id);
    discover({modal,dlg,esc,post,papers,switchPaper,openFile},item.id,item);
  }).catch(e => notify(e.message));
}
