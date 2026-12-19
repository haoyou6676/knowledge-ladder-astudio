// Original, fictional teaching excerpts. Version the storage key with the items:
// a changed answer key must never silently rescore older trials.
export const trialKey = "ladder-pair-v1";
export const materials = {
  A: {
    term: "TRR",
    title: "开了 30 个标签页，算读了吗？",
    lines: [
      "We observed 60 students who chose how to organize their browser tabs.",
      "Tab Return Rate (TRR) was the fraction of new paper tabs revisited within 24 hours.",
      "A return counted even when the student closed the tab immediately.",
      "Using tab groups was associated with higher TRR: 40% for grouped tabs versus 32% for ungrouped tabs.",
      "We did not test whether students understood the papers.",
    ],
    items: [
      [
        "TRR 的分母是什么？",
        ["所有回访次数", "新打开的论文标签页数", "读完的论文数"],
        1,
        2,
        "分母是新开的论文标签页，不是阅读次数。立即关闭也能算回访。",
      ],
      [
        "哪句直接给出两组 TRR 的数值？",
        ["第 2 句", "第 3 句", "第 4 句", "第 5 句"],
        2,
        4,
        "40% 和 32% 在同一句，定义本身不是比较证据。",
      ],
      [
        "这段材料支持哪种写法？",
        [
          "分组标签的回访率高 8 个百分点",
          "分组使理解率提高了 8%",
          "分组标签的回访率相对高 8%",
        ],
        0,
        4,
        "40% − 32% = 8 个百分点，相对高 25%。这是观察结果，没有测理解率。",
      ],
    ],
  },
  B: {
    term: "BOR",
    title: "收藏夹里的论文，后来打开了吗？",
    lines: [
      "We observed 60 students who chose how to organize their reading lists.",
      "Bookmark Open Rate (BOR) was the fraction of new paper bookmarks opened within seven days.",
      "Adding topic labels was associated with higher BOR: 60% for labeled bookmarks versus 48% for unlabeled bookmarks.",
      "An opening counted even when the student left the page immediately.",
      "We did not test whether students remembered the papers.",
    ],
    items: [
      [
        "BOR 的分母是什么？",
        ["记住的论文数", "所有打开次数", "新收藏的论文书签数"],
        2,
        2,
        "分母是新收藏的论文书签，不是打开次数。打开不等于记住。",
      ],
      [
        "哪句直接给出两组 BOR 的数值？",
        ["第 2 句", "第 3 句", "第 4 句", "第 5 句"],
        1,
        3,
        "60% 和 48% 同时出现在这句，计数规则不能代替比较结果。",
      ],
      [
        "这段材料支持哪种写法？",
        [
          "加标签使记忆率提高了 12%",
          "带标签书签的打开率相对高 12%",
          "带标签书签的打开率高 12 个百分点",
        ],
        2,
        3,
        "60% − 48% = 12 个百分点，相对高 25%。这是观察结果，没有测记忆率。",
      ],
    ],
  },
};
export function passageFor(key) {
  return materials[key].lines
    .map((line, i) => `[${i + 1}] ${line}`)
    .join("\n\n");
}
export function orderFor(id) {
  if (typeof id !== "string" || !/^P\d{3}$/.test(id) || id === "P000")
    return null;
  const group = (Number(id.slice(1)) - 1) % 4;
  const texts = group < 2 ? ["A", "B"] : ["B", "A"];
  return texts.map((text, i) => ({
    text,
    tool: group % 2 === i ? "ladder" : "plain",
  }));
}
export function grade(r) {
  const text = materials[r?.text];
  if (
    !["A", "B"].includes(r?.text) ||
    !Number.isSafeInteger(r.ms) ||
    r.ms < 1 ||
    r.confirmed !== true ||
    !Array.isArray(r.answers) ||
    r.answers.length !== text.items.length
  )
    return null;
  const hits = text.items.map(([, choices, correct], i) => {
    const a = r.answers[i];
    return Number.isInteger(a) && a >= 0 && a < choices.length
      ? a === correct
      : null;
  });
  return hits.includes(null)
    ? null
    : { hits, score: hits.filter(Boolean).length };
}
function validPair(p) {
  const order = orderFor(p?.id);
  return (
    !!order &&
    Array.isArray(p.rounds) &&
    p.rounds.length === 2 &&
    order.every(({ text, tool }, i) => {
      const r = p.rounds[i];
      return r?.text === text && r.tool === tool && !!grade(r);
    })
  );
}
function checkRows(rows) {
  if (
    !Array.isArray(rows) ||
    !rows.every(validPair) ||
    new Set(rows.map((p) => p.id)).size !== rows.length
  )
    throw Error("invalid trial data");
  return rows;
}
export function loadPairs(storage = globalThis.localStorage) {
  const raw = storage.getItem(trialKey);
  return checkRows(raw === null ? [] : JSON.parse(raw));
}
export function savePair(pair, storage = globalThis.localStorage) {
  if (!validPair(pair)) throw Error("invalid pair");
  const rows = loadPairs(storage);
  if (rows.some((p) => p.id === pair.id)) throw Error("duplicate");
  const clean = {
    id: pair.id,
    rounds: pair.rounds.map(({ text, tool, ms, answers, confirmed }) => ({
      text,
      tool,
      ms,
      answers,
      confirmed,
    })),
  };
  storage.setItem(trialKey, JSON.stringify([...rows, clean]));
}
export function results(rows) {
  checkRows(rows);
  const totals = {};
  for (const tool of ["plain", "ladder"]) {
    const runs = rows.map((p) => p.rounds.find((r) => r.tool === tool));
    const marks = runs.map(grade);
    totals[tool] = {
      seconds: rows.length
        ? runs.reduce((s, r) => s + r.ms, 0) / rows.length / 1000
        : null,
      score: rows.length
        ? marks.reduce((s, m) => s + m.score, 0) / rows.length
        : null,
      hits: [0, 1, 2].map((i) => marks.filter((m) => m.hits[i]).length),
    };
  }
  return totals;
}
export function summaryText(rows) {
  const checked = checkRows(rows), n = checked.length;
  const lines = [
    "智识·知阶 配对试读结果摘要",
    "数据范围：当前浏览器内保存的完整配对，不含演练和未完成记录。",
    `完整配对组数：${n}`,
  ];
  if (!n) {
    lines.push("当前尚无真实配对数据。不能据此比较工具，也不能推出效果结论。");
    return lines.join("\n");
  }
  const { plain, ladder } = results(checked);
  const diff = (a, b, digits = 2) => (a - b).toFixed(digits);
  lines.push(
    `普通 AI：平均用时 ${plain.seconds.toFixed(2)} 秒，平均得分 ${plain.score.toFixed(2)}/3`,
    `知阶：平均用时 ${ladder.seconds.toFixed(2)} 秒，平均得分 ${ladder.score.toFixed(2)}/3`,
    `知阶 − 普通 AI：平均用时 ${diff(ladder.seconds, plain.seconds)} 秒，平均得分 ${diff(ladder.score, plain.score)}`,
    `术语理解答对：普通 AI ${plain.hits[0]}/${n}，知阶 ${ladder.hits[0]}/${n}`,
    `证据定位答对：普通 AI ${plain.hits[1]}/${n}，知阶 ${ladder.hits[1]}/${n}`,
    `结论边界答对：普通 AI ${plain.hits[2]}/${n}，知阶 ${ladder.hits[2]}/${n}`,
    "解释：这是一个小样本、开卷、配对顺序轮换的现场流程记录；模型响应速度、材料难度、切换成本和参与者熟悉度都会影响结果。它不支持普遍效果、因果关系或统计显著性结论。",
  );
  return lines.join("\n");
}
export function pairedCsv(rows) {
  const csv = [
    "participant,round,material,tool,elapsed_ms,term_answer,evidence_answer,claim_answer,term_correct,evidence_correct,claim_correct,total_3,tool_self_confirmed",
  ];
  for (const pair of checkRows(rows)) {
    pair.rounds.forEach((r, i) => {
      const m = grade(r);
      csv.push(
        [
          pair.id,
          i + 1,
          r.text,
          r.tool,
          r.ms,
          ...r.answers.map((a) => a + 1),
          ...m.hits.map(Number),
          m.score,
          r.confirmed ? 1 : 0,
        ].join(","),
      );
    });
  }
  return csv.join("\r\n");
}
