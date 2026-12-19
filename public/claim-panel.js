import { reviewClaim } from "./claims.js";

// Original teaching items only. The answer key is never used to grade free text.
const exercises = [
  {
    source:
      "In this sample, the number of open browser tabs was associated with longer writing times.",
    options: [
      "开更多网页会导致写作变慢。",
      "在这组样本中，打开的网页数与更长的写作时间有关。",
    ],
    key: 1,
    reason:
      "也可能是题目更难，既需要查更多资料，又需要写更久。原句没告诉我们关掉网页能不能加快写作。",
  },
  {
    source: "On this test set, accuracy rose from 80% to 84%.",
    options: [
      "这个测试集上的准确率提高了 4 个百分点。",
      "这个测试集上的准确率提高了 4%。",
    ],
    key: 0,
    reason:
      "假设同样测 100 题，就是从答对 80 题到 84 题。多答对 4 题，但相对于原来的 80 题，增加了 5%。",
  },
  {
    source:
      "We found no statistically significant difference in recall between the two note-taking methods.",
    options: [
      "两种笔记法的记忆效果完全相同。",
      "这次比较没有检出统计上显著的记忆差异。",
    ],
    key: 1,
    reason:
      "样本太少或个体差异太大，也可能让检验难以发现差异。要讨论等效，需要先说明多大差异可以忽略，再看数据能否排除更大的差异。",
  },
  {
    source:
      "Compared with the baseline, the new layout may help readers locate definitions faster.",
    options: [
      "与这条基线相比，新布局可能帮助读者更快找到定义。",
      "这证明了新布局是最好的阅读界面。",
    ],
    key: 0,
    reason:
      "只比较了一个基线，考察的也是找定义的速度。阅读速度、记忆和理解是不同指标。",
  },
  {
    source:
      "The treatment group improved by 12 percentage points, compared with 4 percent in the control group.",
    options: [
      "治疗组比对照组多改善了 8 个百分点。",
      "治疗组改善了 12 个百分点，对照组写的是 4%，还不能直接相减。",
    ],
    key: 1,
    reason:
      "这是一次 AI 试答中的真实误读，原句为自拟示例。假设对照组从 50% 起步，相对提高 4% 只会到 52%，即增加 2 个百分点。原句没给出对照组基准，也没说是 4 个百分点。",
  },
];
function highlight(text, spans, esc) {
  let cursor = 0,
    out = "";
  const ranges = spans.flatMap((s) => s.other ? [s, s.other] : [s]);
  for (const s of ranges.sort((a, b) => a.start - b.start)) {
    if (s.start < cursor) continue;
    out +=
      esc(text.slice(cursor, s.start)) +
      "<mark>" +
      esc(text.slice(s.start, s.end)) +
      "</mark>";
    cursor = s.end;
  }
  return out + esc(text.slice(cursor));
}
export function claimCards(cues, esc) {
  if (!cues.length)
    return '<div class="claimEmpty">没找到预设的措辞。请自己核对：研究了谁？与谁比较？测的是什么？结果能推广到哪里？</div>';
  return cues
    .map(
      (c) =>
        `<div class="claimCue"><strong>${esc(c.title)}</strong><span>${esc(c.match)}</span>${c.risk ? `<div class="claimRisk">再看复述中的「${esc(c.risk.match)}」：这一步推断有依据吗？</div>` : ""}<p>${esc(c.why)}</p></div>`,
    )
    .join("");
}
// Keep the model answer verbatim and separate from the local reader's checks.
export function numberCheck(source, esc) {
  if (!source?.trim() || source.length > 1000) return "";
  const cues = reviewClaim(source).cues;
  const item = cues.find((c) => c.id === "percent" || c.id === "mixed-units");
  if (!item) return "";
  const mixed = item.id === "mixed-units";
  const summary = mixed
    ? "单位不同 · 先核对基准"
    : `${item.comparisonMode === "left-minus-right" ? "左减右" : "终点减起点"} ${item.points} 个百分点 · ${item.relativePercent === null ? "基准为零" : `相对${item.comparisonMode === "left-minus-right" ? "差异" : "变化"} ${item.relativePercent}%`}`;
  const assoc = cues.some((c) => c.id === "association");
  return `<details class="numberCheck${mixed ? " caution" : ""}"><summary>本机复核 · ${esc(summary)}</summary><div>${highlight(source, [item], esc)}</div><p>${esc(item.why)}</p>${assoc ? "<b>关联措辞不能单独证明因果。</b>" : ""}</details>`;
}
export function openClaim(
  { modal, esc, downloadText },
  initial = "",
  label = "手动输入",
) {
  let source = initial,
    answer = "",
    index = initial ? -1 : 0,
    choice = -1;
  const show = (review = false) => {
    const task = exercises[index];
    if (task) source = task.source;
    const tag = task ? `自拟练习　${index + 1} / ${exercises.length}` : label;
    const cues = review ? reviewClaim(source, answer).cues : [];
    const button = (action, text, cls = "link") =>
      `<button type="button" class="${cls}" data-claim="${action}">${text}</button>`;
    const excerpt = `<div class="claimSource"><small>${esc(tag)}</small><div>${highlight(source, cues, esc)}</div></div>`;
    const options = task
      ? task.options
          .map((t, i) =>
            button(
              String(i),
              `<b>${i ? "B" : "A"}</b> ${esc(t)}`,
              "claimOption",
            ),
          )
          .join("")
      : "";
    const head = task
      ? `<h3>哪句复述更忠实？</h3>${options}`
      : `<form id="claimForm"><label>原句 <small>${esc(tag)} · 最多 1000 字</small><textarea rows="4" name="source" required maxlength="1000"></textarea></label><label>我的复述 <small>可选 · 试着用一句话说清楚</small><textarea name="answer" rows="2" maxlength="600" placeholder="不填也能查看原句线索"></textarea></label><div class="claimActions">${button("demo", "做一道练习")}<button class="primary">检查措辞</button></div></form>`;
    const report = review
      ? `${task ? `<div class="claimVerdict"><strong>${choice === task.key ? "选对了" : "再看一眼原句"} · ${task.key ? "B" : "A"} 更贴近原意</strong><div>${esc(task.options[task.key])}</div><p>${esc(task.reason)}</p></div>` : ""}
 ${
   answer.trim() && (!task || choice !== task.key)
     ? `<div class="claimAnswer"><small>${task ? "你选择的说法" : "我的复述"}</small><div>${highlight(
         answer,
         cues
           .flatMap((c) => (c.risk ? [c.risk] : []))
           .sort((a, b) => a.start - b.start),
         esc,
       )}</div></div>`
     : ""
 }
 ${claimCards(cues, esc)}<div class="claimActions">${button("edit", task ? "重答" : "修改复述")}${button("save", "导出含原句笔记", "outline")}${task ? button("next", index === exercises.length - 1 ? "再来一轮" : "下一题", "primary") : button("close", "回到阅读", "primary")}</div>`
      : "";
    modal(
      "读结论 · 这句话能说明什么？",
      `<div id="claimPanel"><div class="claimActions"><small>本机规则 · 不调用模型</small>${task && !review && index !== exercises.length - 1 ? button("trap", "挑战 AI 错题") : ""}${task ? button("paste", "换成自己的原句") : ""}</div>${task || review ? excerpt : ""}${review ? report : head}<small class="claimLimit">${task ? "练习有预设答案，材料非真实研究。" : "只提示措辞，不判断复述对错。"}每类仅列首处，未标出不代表没有问题。</small></div>`,
    );
    const area = document.querySelector("#claimPanel"),
      form = area.querySelector("form");
    if (form) {
      const field = form.elements.source;
      field.value = source;
      form.elements.answer.value = answer;
      field.oninput = () => {
        field.setCustomValidity("");
        label = "手动编辑";
        field.previousElementSibling.textContent = "手动编辑 · 最多 1000 字";
      };
      form.onsubmit = (e) => {
        e.preventDefault();
        if (!field.value.trim()) {
          field.setCustomValidity("请先填写原句");
          field.reportValidity();
          return;
        }
        source = field.value;
        answer = form.elements.answer.value;
        show(true);
      };
    }
    area.onclick = (e) => {
      const action = e.target.closest("[data-claim]")?.dataset.claim;
      if (!action) return;
      if (action === "close") return area.closest("dialog").close();
      if (action === "save")
        return downloadText(
          "知阶-结论核对.txt",
          [
            "知阶 · 结论核对",
            tag,
            "原句（按显示文字）\n" + source,
            "我的复述\n" + (answer || "未填写"),
            ...(task
              ? ["练习参考：" + task.options[task.key], task.reason]
              : []),
            ...cues.map(
              (c) =>
                `${c.title}｜原句：${c.match}${c.risk ? "｜复述待核对：" + c.risk.match : ""}\n${c.why}`,
            ),
            "本机规则仅供自查，非语义判定。练习为自拟材料。",
          ].join("\n\n"),
        );
      if (action === "trap") {
        index = exercises.length - 1;
        choice = -1;
        answer = "";
        return show();
      }
      if (action === "edit") return show();
      if (action === "0" || action === "1") {
        choice = Number(action);
        answer = task.options[choice];
        return show(true);
      }
      if (action === "demo") {
        initial = form.elements.source.value;
        draft = form.elements.answer.value;
      }
      index =
        action === "paste"
          ? -1
          : action === "demo"
            ? 0
            : (index + 1) % exercises.length;
      source = initial;
      answer = draft;
      choice = -1;
      show();
    };
  };
  let draft = "";
  show();
}
