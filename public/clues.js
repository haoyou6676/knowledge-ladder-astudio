// Page text and highlights have two coordinate systems: PDF line breaks are
// searchable separators, but the <br> in the text layer takes zero DOM offsets.
export function pageText(items) {
  let text = "";
  const breaks = [];
  for (const { str, hasEOL } of items) {
    text += str || "";
    if (hasEOL) {
      breaks.push(text.length);
      text += "\n";
    }
  }
  return { text, breaks };
}
export function anchorFor({ text, breaks = [] }, { start, end }) {
  const project = (pos) => pos - breaks.filter((i) => i < pos).length;
  let raw = text.slice(start, end);
  for (const i of breaks.slice().reverse()) {
    if (i >= start && i < end)
      raw = raw.slice(0, i - start) + raw.slice(i - start + 1);
  }
  const a = project(start),
    b = project(end);
  return { start: a, end: b, raw };
}
// Normalize typographic variants without losing the source offsets. Never
// evaluate a user string as a regexp. Do not join words across ordinary spaces.
function fold(text, keepHyphen = false) {
  let value = "";
  const offsets = [];
  for (let i = 0; i < text.length; i++) {
    let ch = text[i];
    if (ch === "\u00ad") continue;
    if (/[‐‑–—]/.test(ch)) ch = "-";
    if (ch === "-" && /[a-z]/i.test(text[i - 1] || "")) {
      const line = text
        .slice(i + 1, i + 18)
        .match(/^[ \t]*\r?\n[ \t]*(?=[a-z])/i);
      if (line) {
        if (keepHyphen) {
          value += "-";
          offsets.push(i);
        }
        i += line[0].length;
        continue;
      }
    }
    if (/\s/.test(ch)) {
      if (value.endsWith(" ")) continue;
      ch = " ";
    }
    ch = ch.toLowerCase();
    value += ch;
    for (let j = 0; j < ch.length; j++) offsets.push(i);
  }
  return { value, offsets };
}
const word = (ch) =>
  /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}0-9_]/u.test(ch || "");
function preview(text, start, end) {
  const tidy = (t) =>
    t.replace(/([a-z])-\s*\n\s*([a-z])/g, "$1$2").replace(/\s+/g, " ");
  let before = tidy(text.slice(Math.max(0, start - 135), start));
  let after = tidy(text.slice(end, end + 160));
  const cut = before.match(/^.*(?:[。！？]|[.!?]\s+|\bAbstract\s+)/);
  if (cut) before = before.slice(cut[0].length);
  else if (start > 135) before = "…" + before.replace(/^[a-zA-Z]+\s/, "");
  const finish = after.match(/^.*?(?:[。！？]|[.!?](?:\s|$))/);
  if (finish) after = finish[0];
  else if (end + 160 < text.length)
    after = after.replace(/\s[a-zA-Z]+$/, "") + "…";
  return { before, match: tidy(text.slice(start, end)), after };
}
export function findClues(text, term, limit = 2) {
  const key = fold(term).value.trim();
  if (!key) return { count: 0, hits: [] };
  const { value, offsets } = fold(text, key.includes("-"));
  let count = 0,
    at = -1;
  const hits = [];
  while ((at = value.indexOf(key, at + 1)) !== -1) {
    const after = at + key.length;
    if (
      (word(key[0]) && word(value[at - 1])) ||
      (word(key.at(-1)) && word(value[after]))
    )
      continue;
    count++;
    const left = value.slice(Math.max(0, at - 64), at),
      right = value.slice(after, after + 64);
    const cue =
      /(?:\b(?:define|denote|called|termed|known as|refer to)(?: the)?|称为|称作|定义为|所谓)\s*$/u.test(
        left,
      ) ||
      /^\s*(?:,\s*which\s+)?(?:is defined as\b|refers to\b|stands for\b|denotes\b|means\b|is (?:an?|the)\b|指的是|是指|表示|定义为|即为|全称是)/u.test(
        right,
      );
    const acronym =
      /[（(]\s*$/.test(left) && /^\s*[）)]/.test(right) && key.length <= 12;
    const expansion = /\bstands for\s*$/.test(left);
    const score = cue ? 3 : acronym || expansion ? 2 : 1;
    if (hits.length >= limit && score <= hits.at(-1).score) continue;
    const start = offsets[at],
      end = offsets[after - 1] + 1;
    hits.push({
      start,
      end,
      score,
      ...preview(text, start, end),
    });
    hits.sort((a, b) => b.score - a.score);
    if (hits.length > limit) hits.pop();
  }
  return { count, hits };
}
export function relevantKnown(records, context, exclude) {
  return records
    .filter((r) => r.known && !exclude(r.term))
    .sort((a, b) => b.time - a.time)
    .filter((r) =>
      [r.term, r.zh].some(
        (t) => t?.length >= 2 && findClues(context, t, 1).count > 0,
      ),
    )
    .slice(0, 6)
    .map((r) => r.term + (r.zh && r.zh !== r.term ? "（" + r.zh + "）" : ""));
}
