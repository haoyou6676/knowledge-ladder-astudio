// Sentence-level reading prompts, not truth labels. All matches are exact
// UTF-16 ranges in the caller's text. No network, model or saved drafts.
const rules = [
  {
    id: "null",
    title: "未达显著 ≠ 没有效果",
    cue: /\b(?:no (?:statistically )?significant (?:difference|effect|change|improvement|association)s?|not (?:statistically )?significant|did not (?:reach|achieve) (?:statistical )?significance|failed to reject the null|non[- ]?significant)\b|(?:未发现|未观察到|未见|无)(?:统计学)?显著(?:性)?(?:差异|影响|关联|改善)|(?:差异|结果|变化|效应)(?:在统计上)?(?:不显著|无统计学意义)|未达(?:到)?(?:统计学)?显著(?:性)?/iu,
    risk: /完全相同|毫无(?:差异|影响|作用)|(?:完全|根本|绝对)?(?:没有|无)(?:任何)?(?:差异|区别|影响|效果|作用)|(?:一定|完全|绝对)?无效|等效|\b(?:identical|equivalent|ineffective|no (?:effect|difference)(?:s)?)\b/iu,
    why: "未达显著性不等于已经证实没有差异或已经证实等效。看效应量、区间和样本量，再问研究能排除多大的差异。",
  },
  {
    id: "association",
    title: "相关 ≠ 因果",
    cue: /\b(?:associated with|correlat(?:ed|es?) with|(?:association|correlation|link)s? between|linked to|correlation|association)\b|(?:正|负|显著)?相关(?:性)?(?!文献|工作|研究|资料|论文|人员|内容|知识)|(?:存在|呈|有)关联/iu,
    risk: /导致|造成|促使|引起|使得|带来|因果关系|\b(?:caus(?:e[sd]?|ing)|leads? to|results? in|drives?)\b/iu,
    why: "先核对作者说的是存在关联，还是未观察到关联。再看时间顺序、研究设计和可能同时影响两者的第三个因素。",
  },
  {
    id: "hedge",
    title: "可能性 ≠ 确定性",
    cue: /\b(?:may(?!\s+\d)|might|could|suggests?|appears? to|potentially|possibly)\b|可能|或许|提示|有望/iu,
    risk: /必然|肯定|一定(?:会|能|可以|导致|有效)|证明了?|证实了?|确保|必定|\b(?:proves?|always|certainly|definitely|guarantees?)\b/iu,
    why: "作者给结论留了余地。保留“可能”或“提示”，再检查这是实验结果、机制猜想，还是后续研究建议。",
  },
  {
    id: "scope",
    title: "局部结果 ≠ 普遍规律",
    cue: /\b(?:in (?:this|our|a single|one) (?:sample|cohort|dataset|school|study|experiment|setting)|on (?:this|our|a single|one) (?:dataset|benchmark|test set)|among (?:the )?\d+ (?:students|participants|users)|under (?:these|laboratory) conditions)\b|在(?:本次|该|这一|这个|本|单一)(?:研究|实验|样本|数据集|队列|测试集|学校|条件)(?:中|下|上)?|仅限于/iu,
    risk: /所有|任何|普遍(?:适用|有效|成立)|全部|人人|无论|\b(?:all|every|everyone|universally|any dataset)\b/iu,
    why: "样本、数据集和实验条件限定了这句话的适用范围。要推广到其他对象，还要找独立验证。",
  },
  {
    id: "comparison",
    title: "比较对象不能省",
    cue: /\b(?:compared (?:with|to)|relative to|outperforms?|better than|higher than|lower than|versus|vs)\b|相比于?|优于|高于|低于/iu,
    risk: /最优|最好|领先所有|全面超越|\b(?:best|all other|state[- ]of[- ]the[- ]art)\b/iu,
    why: "核对具体基线、指标和测试条件。胜过一个对手，不等于在所有任务或所有指标上最优。",
  },
];
// Flag phrases, not sentences. Suppress obvious negated or hedged examples.
function riskyPhrase(text, re) {
  for (const m of text.matchAll(new RegExp(re.source, "giu"))) {
    const before = text
      .slice(0, m.index)
      .split(/[，。！？；,;.!?]/u)
      .at(-1);
    if (/不$/u.test(before)) continue;
    if (
      /(?:不能|无法|不足以|不等于|并非|并不|不一定|尚未|没有证据|不意味着|未必|不构成|不表示|不能据此|不说明|不代表|未能|不可|未证明|不可能|不会|不是|不应|并未|不能说|不能推出|难以|\b(?:not|no|cannot|can't|never|without|doesn't|isn't)\b)[^，。；]{0,24}$/iu.test(
        before,
      )
    )
      continue;
    return span(m);
  }
}
const span = (m) => ({
  start: m.index,
  end: m.index + m[0].length,
  match: m[0],
});
// Adapted from the AStudio/Spark prototype: keep original UTF-16 spans,
// allow singular/line-wrapped units, and never match the prefix of percentile.
function mixedUnits(text) {
  const re = /(?<![\d.])[-+−]?(?:\d+(?:\.\d+)?|\.\d+)\s*(?:(percentage[\s-]+points?\b|percent[\s-]+points?\b|个?百分点)|percent\b|[%％])/giu;
  let first, isPoints;
  for (const m of text.matchAll(re)) {
    if (!first) {
      first = span(m);
      isPoints = Boolean(m[1]);
    } else if (isPoints !== Boolean(m[1])) return [first, span(m)];
  }
  return null;
}
const format = (x) => Number(x.toFixed(4)).toString();
// Explicit endpoints with two percent signs only; no inferring units from p-values.
const change =
  /(?:\bfrom|从|由)\s*(\d{1,3}(?:\.\d{1,4})?)\s*[%％]\s*(?:to\b|(?:上升|下降|提高|提升|增加|降低|增长)?[至到])\s*(\d{1,3}(?:\.\d{1,4})?)\s*[%％]/iu;
// A vs B is a contrast, not a time series. Require two explicit rates,
// tolerate short group labels, and show the assumed denominator to the reader.
const contrast =
  /(?<![\w.,+−–\-])(\d{1,3}(?:\.\d{1,4})?)\s*[%％](?:\s+(?:for|in)(?:\s+[a-z-]+){1,6})?\s*(?:\b(?:versus|vs\.?|compared (?:with|to))\s+|对比\s*)(\d{1,3}(?:\.\d{1,4})?)\s*[%％]/iu;
function percentage(m, answer, across = false) {
  const a = Number(m[across ? 2 : 1]),
    b = Number(m[across ? 1 : 2]);
  const delta = (Math.round(b * 10000) - Math.round(a * 10000)) / 10000;
  const relative = a === 0 ? null : (delta / a) * 100;
  const move = delta > 0 ? "上升" : delta < 0 ? "下降" : "变化";
  const diff = format(Math.abs(delta));
  const why =
    (across
      ? `先确认两组指标口径一致。左侧减右侧：${b}% − ${a}% = ${format(delta)} 个百分点。`
      : `${b}% − ${a}%：${move} ${diff} 个百分点。`) +
    (relative === null
      ? "基准为 0，不能计算相对变化率。"
      : `以${across ? "右侧 " : " "}${a}% 为基准，相对${across ? "差异" : "变化率"}为 ( ${b} − ${a} ) ÷ ${a} × 100% ≈ ${format(relative)}%。`) +
    (across ? " 组间差异不代表随时间变化。" : "");
  const risk = riskyPhrase(
    answer,
    /(?:提升|提高|增加|增长|降低|下降|减少|上升|高|低|(?:increase|decrease)[ds]? by)\s*(?:了|约)?\s*\d+(?:\.\d+)?\s*[%％]/iu,
  );
  return {
    id: "percent",
    title: "百分比与百分点",
    ...span(m),
    why,
    comparisonMode: across ? "left-minus-right" : "end-minus-start",
    points: delta,
    relativePercent: relative === null ? null : Number(format(relative)),
    ...(risk &&
    delta !== 0 &&
    a !== 100 &&
    Number(risk.match.match(/\d+(?:\.\d+)?/)[0]) === Math.abs(delta)
      ? { risk }
      : {}),
  };
}
export function reviewClaim(context, answer = "") {
  if (
    typeof context !== "string" ||
    !context.trim() ||
    context.length > 1000 ||
    typeof answer !== "string" ||
    answer.length > 600
  )
    throw Error("请提供 1–1000 字的原句和不超过 600 字的复述");
  const cues = [];
  for (const { id, title, cue, risk, why } of rules) {
    const m = context.match(cue);
    if (!m) continue;
    const suspect = riskyPhrase(answer, risk);
    cues.push({
      id,
      title,
      ...span(m),
      why,
      ...(suspect ? { risk: suspect } : {}),
    });
  }
  const units = mixedUnits(context);
  if (units) {
    const [first, other] = units;
    cues.push({
      id: "mixed-units",
      title: "百分比和百分点同时出现",
      ...first,
      other,
      why: `「${first.match}」与「${other.match}」的单位不同。先核实百分比是实际水平还是相对变化，基准又是多少。口径不明时，不能直接相减或算倍数。`,
    });
  } else if (context.match(/[%％]/gu)?.length === 2) {
    const endpoints = context.match(change), m = endpoints || context.match(contrast);
    if (m && Number(m[1]) <= 100 && Number(m[2]) <= 100)
      cues.push(percentage(m, answer, !endpoints));
  }
  cues.sort((a, b) => a.start - b.start || b.end - a.end);
  return {
    cues,
    scope:
      "仅检查输入片段，每类显示首处线索。risk 是复述中的待核对词，不是判错。偏移为 UTF-16 左闭右开。未命中不等于正确。",
  };
}
