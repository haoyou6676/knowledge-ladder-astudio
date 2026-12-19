const KEY = "ladder-study-v1";
export function loadStudy(storage) {
  try {
    const rows = JSON.parse(
      (storage ?? globalThis.localStorage).getItem(KEY) || "[]",
    );
    return Array.isArray(rows) ? rows.filter(valid) : [];
  } catch {
    return [];
  }
}
export function valid(r) {
  return (
    !!r &&
    ["plain", "ladder"].includes(r.condition) &&
    Number.isSafeInteger(r.seconds) &&
    r.seconds > 0 &&
    typeof r.task === "string" &&
    r.task.trim().length > 0 &&
    Number.isInteger(r.score) &&
    +r.score >= 0 &&
    +r.score <= 3
  );
}
export function saveStudy(rows, storage) {
  try {
    (storage ?? globalThis.localStorage).setItem(
      KEY,
      JSON.stringify(rows.slice(-200)),
    );
    return true;
  } catch {
    return false;
  }
}
export function summarize(rows, task) {
  rows = rows.filter(
    (r) => valid(r) && (task === undefined || r.task === task),
  );
  return ["plain", "ladder"].map((condition) => {
    const a = rows.filter((r) => r.condition === condition);
    return {
      condition,
      n: a.length,
      seconds: a.length
        ? Math.round(a.reduce((s, r) => s + +r.seconds, 0) / a.length)
        : null,
      score: a.length
        ? Math.round(
            (100 * a.reduce((s, r) => s + +r.score, 0)) / (3 * a.length),
          )
        : null,
    };
  });
}
export function csv(rows) {
  const q = (v) => {
    const text = String(v ?? "");
    const prefix =
      /^\s*[=+@\-＝＋＠－]/u.test(text) || /^[\t\r\n]/.test(text) ? "'" : "";
    return '"' + prefix + text.replaceAll('"', '""') + '"';
  };
  return [
    "condition,participant,seconds,score,task,note,createdAt",
    ...rows.map((r) =>
      [
        r.condition,
        r.participant,
        r.seconds,
        r.score,
        r.task,
        r.note,
        r.createdAt,
      ]
        .map(q)
        .join(","),
    ),
  ].join("\r\n");
}
