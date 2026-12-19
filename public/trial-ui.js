import {
  materials,
  passageFor,
  orderFor,
  grade,
  loadPairs,
  savePair,
  results,
  pairedCsv,
  summaryText,
} from "./trial.js";

const toolLabel = { ladder: "知阶", plain: "普通 AI" };
const kinds = ["术语理解", "证据定位", "结论边界"];
const action = (id, label, cls = "outline") =>
  `<button type="button" class="${cls}" data-pair="${id}">${label}</button>`;
const plan = (order) =>
  `<div class="pairPlan">${order.map(({ text, tool }, i) => `<div><small>第 ${i + 1} 轮　/　材料 ${text}</small><strong>${toolLabel[tool]}</strong></div>`).join("")}</div>`;
const download = (fn, rows) =>
  fn("知阶-配对试读.csv", "\uFEFF" + pairedCsv(rows), "text/csv;charset=utf-8");
const downloadSummary = (fn, rows) =>
  fn("知阶-配对试读-结果摘要.txt", summaryText(rows), "text/plain;charset=utf-8");
const fmt = (n, d = 1) => n.toFixed(d);
function dashboard(rows) {
  if (!rows.length)
    return `<div class="pairEmpty">尚无完整配对。演练和只完成一轮的记录不计入。</div>`;
  const { plain, ladder } = results(rows),
    n = rows.length;
  const metrics = [
    ["平均总用时", fmt(plain.seconds) + " 秒", fmt(ladder.seconds) + " 秒"],
    ["平均得分 / 3", fmt(plain.score, 2), fmt(ladder.score, 2)],
    ...kinds.map((k, i) => [
      `${k}答对`,
      `${plain.hits[i]} / ${n}`,
      `${ladder.hits[i]} / ${n}`,
    ]),
  ];
  const diff = (v, d = 1) =>
    Math.abs(v) < 0.5 * 10 ** -d
      ? "持平"
      : `${v > 0 ? "+" : "−"}${fmt(Math.abs(v), d)}`;
  return `<div class="pairTable"><b>完整配对 ${n} 组</b><b>普通 AI</b><b>知阶</b>${metrics.flatMap((row) => row.map((v) => `<span>${v}</span>`)).join("")}</div>
 <p>每人两轮之差的平均值（知阶 − 普通 AI）：用时 ${diff(ladder.seconds - plain.seconds)} 秒，得分 ${diff(ladder.score - plain.score, 2)} 分。</p>
 <small>只描述本浏览器内的完整配对。材料难度、工具切换与模型响应速度都会影响结果，不能据此推断普遍效果。</small>
 <div class="pairActions">${action("summary", "导出结果摘要")} ${action("csv", "导出配对 CSV")}</div>`;
}

export function setupTrial({
  modal,
  esc,
  downloadText,
  openReading,
  leaveReading,
  notify,
}) {
  const nav = document.querySelector("nav [data-do=study]"),
    label = document.querySelector("#studyLabel");
  let state, timer;
  const current = () => state.order[state.rounds.length];
  function panel(title, html, handlers) {
    modal(title, `<div id="pairPanel">${html}</div>`);
    const box = document.querySelector("#pairPanel");
    box.onclick = (e) => {
      const btn = e.target.closest("[data-pair]");
      if (btn) handlers[btn.dataset.pair]?.(btn);
    };
    return box;
  }
  function home() {
    let rows;
    try {
      rows = loadPairs();
    } catch {}
    const next =
      rows &&
      Array.from(
        { length: 999 },
        (_, i) => "P" + String(i + 1).padStart(3, "0"),
      ).find((id) => !rows.some((p) => p.id === id));
    const id = next || "P001";
    panel(
      "配对试读 · 普通 AI vs 知阶",
      `
   <div class="pairIntro"><b>囤了论文，就算读过了吗？</b><p>两段自拟英文材料，每轮 3 题。找准术语、指出证据，再判断能下多大的结论。</p><small>下一组正式试读顺序</small>${plan(orderFor(id))}</div>
   <p>请先打开一个空白的普通 AI 对话。普通轮手动复制材料与固定提问，知阶轮点「用知阶划词」。两轮均可看原文，交完第二轮才公布答案。</p>
   <small>从看到材料和题目计时到交卷，含切换与等待。每人只参加一次，按编号轮换顺序。试读记录只保存在本浏览器，不自动发送材料。请勿刷新页面。</small>
   <div class="pairActions">${next ? action("start", `开始正式试读 · ${id}`, "primary") : ""}${action("demo", "只演练 · 知阶先读 A，不计入统计")}</div>
   ${rows ? dashboard(rows) : '<p role="alert">无法安全读取本机记录，已停用正式试读，原记录未改动。</p>'}
   ${rows && !next ? "<small>编号已用完，请先导出数据。</small>" : ""}`,
      {
        start: () => begin(next, false),
        demo: () => begin("P001", true),
        summary: () => downloadSummary(downloadText, rows),
        csv: () => download(downloadText, rows),
      },
    );
  }
  function tag() {
    return state.demo ? "演练 · 不记录" : state.id;
  }
  function begin(id, demo) {
    state = { demo, id, order: orderFor(id), rounds: [] };
    nav.classList.add("timing");
    startRound();
  }
  function startRound() {
    state.entered = false;
    state.started = performance.now();
    state.answers = [];
    state.confirmed = false;
    label.textContent = `答题 ${state.rounds.length + 1}/2`;
    function tick() {
      const sec = Math.floor((performance.now() - state.started) / 1000);
      const value = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
      nav.title = `${tag()} · 已用 ${value}，点击答题`;
      const t = document.querySelector("#pairTime");
      if (t) t.textContent = value;
      timer = setTimeout(tick, 500);
    }
    tick();
    quiz();
  }
  function read(text) {
    state.entered = true;
    openReading(text, materials[text].title, passageFor(text));
    notify(
      `${tag()} · 选中 ${materials[text].term} 查全称，读完点顶部「答题」`,
    );
  }
  function abort() {
    if (
      !state.demo &&
      !confirm("放弃当前编号的两轮试读？未保存的答案和计时无法恢复。")
    )
      return;
    reset();
    home();
  }
  function reset() {
    clearTimeout(timer);
    state = null;
    nav.classList.remove("timing");
    nav.removeAttribute("title");
    label.textContent = "阅读实验";
    leaveReading();
  }
  function quiz() {
    const { tool, text } = current(),
      m = materials[text],
      ordinary = tool === "plain";
    const prompt = `请仅依据以下片段，用中文解释 ${m.term} 的含义和计算口径，指出支持组间差异的原句，并说明可以和不可以得出什么结论。\n\n${passageFor(text)}`;
    const box = panel(
      `${tag()} · 第 ${state.rounds.length + 1} / 2 轮`,
      `<div class="pairBar"><b>${toolLabel[tool]}　/　材料 ${text}</b><span id="pairTime">计时中</span></div>
  <div class="pairGrid"><div><h3>${esc(m.title)}</h3>
   <div class="pairText" lang="en">${m.lines.map((s, i) => `<div><b>${i + 1}</b> ${esc(s)}</div>`).join("")}</div>
   <div class="pairActions">${ordinary ? action("copy", "复制材料与固定提问", "primary") : action("read", state.entered ? "返回知阶划词" : "用知阶划词", "primary")}</div>
   <small>${ordinary ? "正式试读请粘贴到普通 AI 新对话，不要发送题目或选项。演练可直接试答。" : "可用查全称、解释、读结论。点顶部「答题」返回。"}关闭弹窗不暂停计时。</small>
   <textarea hidden readonly aria-label="手动复制材料" rows="5">${esc(prompt)}</textarea>
  </div><form id="pairQuiz">${m.items.map(([q, opts], i) => `<fieldset><legend><small>0${i + 1}　${kinds[i]}</small><br>${esc(q)}</legend>${opts.map((v, j) => `<label><input type="radio" name="q${i}" value="${j}" ${state.answers[i] === j ? "checked" : ""} required>${esc(v)}</label>`).join("")}</fieldset>`).join("")}
  ${state.demo ? "" : `<label class="pairConfirm"><input type="checkbox" name="confirmed" required ${state.confirmed ? "checked" : ""}>我已按要求使用${toolLabel[tool]}，未使用其他辅助工具。</label>`}
  <small hidden role="alert"></small><div class="pairActions"><button class="primary">${state.rounds.length ? "提交并查看解析" : "提交第一轮"}</button>${action("abort", "放弃试读", "link")}</div></form></div>`,
      {
        read: () => read(text),
        abort,
        copy: async (btn) => {
          box.querySelector("[role=alert]").hidden = true;
          try {
            if (!navigator.clipboard?.writeText) throw Error("clipboard unavailable");
            await navigator.clipboard.writeText(prompt);
            state.entered = true;
            btn.textContent = "已复制，请粘贴到普通 AI";
          } catch {
            const field = box.querySelector("textarea");
            field.hidden = false;
            field.select();
            btn.textContent = "请手动复制下方文本";
            if (!box.querySelector('[data-pair="confirmExternal"]')) {
              const confirm = document.createElement("button");
              confirm.type = "button";
              confirm.className = "outline";
              confirm.dataset.pair = "confirmExternal";
              confirm.textContent = "我已在普通 AI 完成阅读";
              btn.parentElement.append(confirm);
            }
            const msg = box.querySelector("[role=alert]");
            msg.hidden = false;
            msg.textContent = "剪贴板不可用。请手动复制下方文本，完成普通 AI 阅读后再点确认。";
          }
        },
        confirmExternal: (btn) => {
          state.entered = true;
          btn.textContent = "已确认普通 AI 阅读";
          btn.disabled = true;
          box.querySelector("[role=alert]").hidden = true;
        },
      },
    );
    const form = box.querySelector("form");
    form.onchange = () => {
      const f = new FormData(form);
      state.answers = m.items.map((_, i) =>
        f.has("q" + i) ? Number(f.get("q" + i)) : null,
      );
      state.confirmed = f.has("confirmed");
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      if (!form.isConnected) return;
      if (!state.entered && !state.demo) {
        const msg = box.querySelector("[role=alert]");
        msg.hidden = false;
        msg.textContent = ordinary
          ? "请先点「复制材料与固定提问」，在普通 AI 中完成阅读。"
          : "请先点「用知阶划词」，在阅读器中完成阅读。";
        form.elements.confirmed.checked = false;
        state.confirmed = false;
        return;
      }
      form.onchange();
      const run = {
        tool,
        text,
        ms: Math.max(1, Math.round(performance.now() - state.started)),
        answers: state.answers,
        confirmed: state.demo || state.confirmed,
      };
      if (!grade(run)) return;
      clearTimeout(timer);
      state.started = null;
      state.rounds.push(run);
      leaveReading();
      if (state.rounds.length === 2) finish();
      else between();
    };
  }
  function between() {
    label.textContent = "继续试读";
    nav.title = "第一轮已锁定，继续第二轮";
    panel(
      `${tag()} · 第一轮已锁定`,
      `<div class="pairIntro"><b>换一种读法，再试一次。</b>${plan(state.order)}</div><p>休息时间不计入成绩。下一轮请${current().tool === "plain" ? "准备一个空白的普通 AI 对话" : "在知阶阅读器划选缩写，读完点顶部「答题」"}。两轮完成后一起看解析。</p><div class="pairActions">${action("next", "开始第二轮", "primary")}${action("abort", "放弃试读", "link")}</div>`,
      { next: startRound, abort },
    );
  }
  function finish() {
    const { demo, id, rounds } = state;
    const pair = { id, rounds };
    if (!demo) {
      try {
        savePair(pair);
      } catch (e) {
        label.textContent = "待保存";
        nav.title = "两轮试读未保存";
        panel(
          "配对未保存",
          `<p role="alert">${e.message === "duplicate" ? "该编号已经使用，未覆盖原记录。请导出后由主持人核对。" : "本机存储不可用，未写入记录。请先导出本次结果。"}</p><div class="pairActions">${action("backup", "导出本次 CSV", "primary")}${action("retry", "重试保存")}${action("abort", "放弃试读", "link")}</div>`,
          {
            backup: () => download(downloadText, [pair]),
            retry: finish,
            abort,
          },
        );
        return;
      }
    }
    const title = tag();
    reset();
    panel(
      `${title} · 两轮解析`,
      `<small>${demo ? "以下是本次演练，不保存，不计入正式统计。" : "本次配对已保存在当前浏览器。请在下一位参与者开始前关闭解析。"}</small>
   <div class="pairGrid">${rounds
     .map((r) => {
       const m = materials[r.text],
         mark = grade(r);
       return `<div><h3>${toolLabel[r.tool]} · ${r.text}　${mark.score}/3　${fmt(r.ms / 1000)} 秒</h3>${m.items.map(([, opts, correct, line, why], i) => `<div class="pairReview"><b class="${mark.hits[i] ? "" : "pairMiss"}">${mark.hits[i] ? "✓ 答对" : "× 待复核"} · ${kinds[i]}</b><p>${mark.hits[i] ? "" : "你选了：" + esc(opts[r.answers[i]]) + "<br>"}参考：${esc(opts[correct])}</p><small>[${line}] ${esc(m.lines[line - 1])}</small><p>${esc(why)}</p></div>`).join("")}</div>`;
     })
     .join(
       "",
     )}</div><div class="pairActions">${action("home", "回到试读与汇总", "primary")}</div>`,
      { home },
    );
  }
  return {
    active: () => !!state,
    open: () => {
      if (!state) return home();
      if (state.rounds.length === 2) return finish();
      if (state.started === null) return between();
      quiz();
    },
  };
}
