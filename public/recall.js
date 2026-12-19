import { findClues } from "./clues.js";
// Exact matching only. Offsets refer to the displayed string, not PDF bytes.
export function checkQuote(context, quote) {
  if (
    typeof context !== "string" ||
    !context.trim() ||
    context.length > 12000 ||
    typeof quote !== "string" ||
    !quote.trim() ||
    quote.length > 1000
  )
    throw Error("请提供非空片段（最多 12000 字符）与摘录（最多 1000 字符）");
  const positions = [];
  let count = 0;
  for (
    let i = context.indexOf(quote);
    i !== -1;
    i = context.indexOf(quote, i + 1)
  ) {
    count++;
    if (positions.length < 3)
      positions.push({ start: i, end: i + quote.length });
  }
  return {
    matched: count > 0,
    count,
    positions,
    scope:
      "仅核对所给片段中的连续字符，区分大小写和空白。最多列出前三处，UTF-16 偏移从 0 起、结束位置不含在内。匹配不代表论点正确。",
  };
}

// Keep the selected occurrence even if another occurrence looks more like a definition.
export function passage(before, match, after) {
  const left = before.slice(-200),
    right = after.slice(0, 240);
  const boundary = left.match(/^.*(?:[。！？]|[.!?]\s+)/su);
  const stop = right.match(/^.*?(?:[。！？]|[.!?](?=\s|$))/su);
  return {
    before: left.slice(boundary?.[0].length || 0).trimStart(),
    match,
    after: (stop?.[0] ?? right).trimEnd(),
  };
}

// Keep whitespace intact in exports, including pasted code fences.
function fenced(text) {
  const delimiter = "`".repeat(
    Math.max(3, ...(text.match(/`+/g) || []).map((s) => s.length + 1)),
  );
  return `${delimiter}text\n${text}\n${delimiter}`;
}
export function readingNote({
  origin,
  path,
  answer,
  quote,
  checked,
  includeQuote,
  cues = [],
}) {
  const safe = (s) =>
    String(s || "")
      .replace(/\s+/g, " ")
      .replace(/([\\`*_[\]<>!|#])/g, "\\$1");
  const lines = [
    "# 知阶 · 回到原句",
    safe(origin),
    "## 我的复述",
    safe(answer) || "（未填写文字）",
  ];
  if (includeQuote && checked)
    lines.push("## 我选的依据（显示片段中逐字匹配）", fenced(quote));
  else lines.push(checked ? "摘录已匹配，未附原句。" : "未提供已匹配的摘录。");
  if (cues.length)
    lines.push(
      "## 措辞自查（非自动判分）",
      ...cues.map((c) =>
        safe(
          c.id === "percent"
            ? "核对原文百分比与百分点，注意相对变化率的分母。"
            : c.title + "：" + c.why,
        ),
      ),
    );
  lines.push("## 由浅入深回看", "以下是讲解卡，不是原文。复述未经自动判分。");
  for (const x of path)
    lines.push(
      `### ${safe(x.term)} · ${safe(x.source)}`,
      safe(x.explanation),
      safe(x.role),
    );
  return lines.join("\n\n") + "\n";
}

// Isolate a repeated term or a term with an explicitly selected definition.
// No generated paraphrase, no assumption that two occurrences are different senses.
export function focusSentence(
  context,
  term,
  snippet,
  selectedDefinition = false,
) {
  if (!snippet || !term?.trim()) return "";
  const sentence = (snippet.before + snippet.match + snippet.after).trim();
  const full = context.replace(/\s+/g, " ").trim().toLowerCase();
  const part = sentence.replace(/\s+/g, " ").toLowerCase();
  const key = term.trim().toLowerCase();
  const offset = full.indexOf(part);
  // A capped fragment is not necessarily a sentence (titles, e-mails, long clauses).
  if (
    offset < 0 ||
    part.includes("…") ||
    part.includes("@") ||
    (offset > 0 && !/[。！？.!?]$/.test(full.slice(0, offset).trimEnd())) ||
    (offset + part.length < full.length && !/[。！？.!?]$/.test(part)) ||
    part.length - key.length < 6 ||
    findClues(part, key, 1).count !== 1 ||
    (!selectedDefinition && findClues(full, key, 1).count < 2)
  )
    return "";
  return sentence;
}

// Extra context is optional. Keep the exact substring for preview and never
// include a neighboring sentence just because an abbreviation matched.
export function candidateExcerpt(text, d) {
  if (text.slice(d.start, d.end) !== d.raw) return "";
  const part = passage(
    text.slice(Math.max(0, d.start - 200), d.start),
    d.raw,
    text.slice(d.end, d.end + 240),
  );
  // If the window ends inside a long sentence, don't present a clipped
  // definition as complete. The shorter name-only path is still available.
  const left = text.slice(0, d.start - part.before.length).trimEnd();
  const right = text.slice(d.end + part.after.length).trimStart();
  if (
    (left && !/[。！？.!?]$/u.test(left)) ||
    (right && !/[。！？.!?]$/u.test(part.after))
  )
    return "";
  const excerpt = part.before + part.match + part.after;
  return excerpt.length <= 360 && excerpt.length > d.raw.length + 4
    ? excerpt
    : "";
}
export function readingContext(context, d) {
  if (!d) return context;
  const extra =
    d.includeExcerpt && d.excerpt
      ? `全称所在片段：「${d.excerpt}」。如有明确定义，保留计算口径、分母及时间范围。`
      : "";
  const hint = `读者选定的全称候选（第${d.page}页）：${d.longForm}。${extra}请以划词处语境为准：`;
  const budget = 1050 - hint.length;
  const offset = Math.max(0, Math.floor((context.length - budget) / 2));
  return hint + context.slice(offset, offset + budget);
}
