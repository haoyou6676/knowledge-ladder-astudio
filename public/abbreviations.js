// Match explicit English initialisms, not likely meanings from a dictionary.
// All coordinates point into the original UTF-16 page, never the display name.
export const isAbbreviation = (s) => /^[A-Z]{2,12}$/.test(s);
const connector = new Set(
  "of the in by for from and as with to on at".split(" "),
);
const boundary = (ch) => /[\p{Script=Latin}0-9_]/u.test(ch || "");
const tidy = (raw) =>
  raw
    .replace(/[-‐‑][ \t]*\r?\n[ \t]*(?=[a-z])/g, "")
    .replace(/\s+/g, " ")
    .trim();
const gap = /^[\s‐‑-]*$/;

// Match from the bracket outwards. A connector can itself supply an initial
// (e.g. Internet of Things) or be skipped (e.g. BERT's "from").
function expansion(chunk, term, backward, enclosed) {
  const words = [
    ...chunk.matchAll(/[A-Za-z]+(?:[-‐‑][ \t]*\r?\n[ \t]*[a-z]+)*/g),
  ];
  if (backward) words.reverse();
  let edge = backward ? chunk.length : 0;
  let states = new Set([0]);
  for (const w of words) {
    const lo = w.index,
      hi = lo + w[0].length;
    if (!gap.test(backward ? chunk.slice(hi, edge) : chunk.slice(edge, lo)))
      return;
    const next = new Set();
    for (const k of states) {
      if (k && connector.has(w[0].toLowerCase())) next.add(k);
      if (w[0][0].toUpperCase() !== term[backward ? term.length - 1 - k : k])
        continue;
      if (k + 1 === term.length) {
        if (enclosed && chunk.slice(hi).trim()) continue;
        if (backward && !lo && chunk.length === 256) continue;
        const start = backward ? lo : words[0].index,
          end = backward ? words[0].index + words[0][0].length : hi;
        const longForm = tidy(chunk.slice(start, end));
        if (longForm.length > term.length * 2) return { start, end, longForm };
      } else next.add(k + 1);
    }
    if (!next.size) return;
    states = next;
    edge = backward ? lo : hi;
  }
}

export function* definitions(text, term) {
  if (!isAbbreviation(term)) return;
  let pos = -1;
  while ((pos = text.indexOf(term, pos + 1)) !== -1) {
    const after = pos + term.length;
    if (boundary(text[pos - 1]) || boundary(text[after])) continue;
    const tail = text.slice(after, after + 300);
    const open = text.slice(Math.max(0, pos - 16), pos).match(/[（(]\s*$/);
    const close = tail.match(/^\s*[）)]/);
    const inverse = tail.match(/^\s*[（(]([^()（）]{2,256})[）)]/);
    const cue = tail.match(/^\s*(?:,\s*which\s+)?stands\s+for\s+/i);
    let base, pairEnd, chunk, quote;
    const backward = !!(open && close);
    if (backward) {
      let stop = pos - open[0].length;
      const quoted = text
        .slice(Math.max(0, stop - 16), stop)
        .match(/[”’"']\s*$/);
      if (quoted) {
        quote = { "”": "“", "’": "‘" }[quoted[0][0]] || quoted[0][0];
        stop -= quoted[0].length;
      }
      base = Math.max(0, stop - 256);
      chunk = text.slice(base, stop);
      pairEnd = after + close[0].length;
    } else if (inverse) {
      chunk = inverse[1];
      pairEnd = after + inverse[0].length;
      base = pairEnd - 1 - chunk.length;
    } else if (cue) {
      base = after + cue[0].length;
      chunk = text.slice(base, base + 256);
    } else continue;
    const span = expansion(chunk, term, backward, !!inverse);
    if (!span) continue;
    const longStart = base + span.start,
      longEnd = base + span.end;
    const start = backward ? longStart - (quote ? 1 : 0) : pos,
      end = pairEnd ?? longEnd;
    if (quote && text[start] !== quote) continue;
    yield {
      longForm: span.longForm,
      longStart,
      longEnd,
      start,
      end,
      raw: text.slice(start, end),
    };
  }
}

// Keep the earliest location for each spelling. Never choose between senses.
export function collectDefinitions(pairs, limit = 6, previous = []) {
  const candidates = [...previous],
    seen = new Set(previous.map((d) => d.longForm.toLowerCase()));
  for (const pair of pairs) {
    const key = pair.longForm.toLowerCase();
    if (seen.has(key)) continue;
    if (candidates.length >= limit) return { candidates, truncated: true };
    seen.add(key);
    candidates.push(pair);
  }
  return { candidates, truncated: false };
}
