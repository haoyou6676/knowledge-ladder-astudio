const paths = {
  book: "M12 6Q7 3 2 5v15q5-2 10 0 5-2 10 0V5q-5-2-10 1v14",
  library: "M3 4v16M7 4v16M12 7v13M15 4l6 15",
  upload: "M12 16V3m-5 5 5-5 5 5M4 14v5q0 2 2 2h12q2 0 2-2v-5",
  file: "M6 2h8l5 5v13q0 2-2 2H6q-2 0-2-2V4q0-2 2-2ZM14 2v6h5M8 12h7m-7 4h5",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3h.01",
  down: "m6 9 6 6 6-6",
  left: "m15 5-7 7 7 7",
  right: "m9 5 7 7-7 7",
  minus: "M5 12h14",
  plus: "M5 12h14m-7-7v14",
  expand: "M8 3H3v5m0 8v5h5m8 0h5v-5m0-8V3h-5",
  pointer: "m4 3 16 8-7 2-2 7zM14 14l6 6",
  spark:
    "M10 3c1 6 3 8 9 9-6 1-8 3-9 9-1-6-3-8-9-9 6-1 8-3 9-9ZM19 2v6m-3-3h6M20 17v4m-2-2h4",
  tree: "M9 2h6v5H9zM2 16h6v5H2zm14 0h6v5h-6zM12 7v5m-7 4v-4h14v4",
  clock: "M3 10a9 9 0 1 1 1 7M3 5v5h5m4-3v6l3 2",
  search: "M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0Zm-2 6 6 6",
  bookmark: "M5 21V5q0-2 2-2h10q2 0 2 2v16l-7-5z",
  check: "m4 12 5 5 11-11",
  done: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM7 12l3 3 7-7",
  bulb: "M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9zM10 21h4",
  branch:
    "M5 8a3 3 0 1 1 0-6 3 3 0 0 1 0 6ZM5 22a3 3 0 1 1 0-6 3 3 0 0 1 0 6ZM18 8a3 3 0 1 1 0-6 3 3 0 0 1 0 6ZM5 16V8m1 7c1-5 12 0 12-7",
  external: "M14 3h7v7M21 3 10 14m0-10H5q-2 0-2 2v13q0 2 2 2h13q2 0 2-2v-5",
  close: "M5 5l14 14M5 19 19 5",
  test: "M5 5H3v16h18V5h-2M8 3h8v4H8zM8 14l3 3 5-6",
  copy: "M8 8h13v13H8zM4 16H3V3h13v1",
  ai: "M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3",
  refresh: "M20 10a8 8 0 1 0 0 5m0-11v6h-6",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  pin: "M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
};
export const icon = (k, s = 18) =>
  `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`;
export const diagram = `<figure><svg viewBox="0 0 630 153" role="img" aria-label="缩放点积注意力：查询和键点积，经过缩放、Softmax，再与值结合">
<defs><marker id="end" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5 0 10Z" fill="#596177"/></marker></defs>
<g stroke="#596177" stroke-width="1.5" fill="none" marker-end="url(#end)"><path d="M60 23H84Q94 23 94 33V44Q94 54 104 54H125"/><path d="M60 76H125"/><path d="M60 128H465Q475 128 475 118V89"/><path d="M205 65H236"/><path d="M311 65H340"/><path d="M423 65H443"/><path d="M517 65H555"/></g>
${[
  ["Q", 8, 8, 52, "#e5efff", "#699ada"],
  ["K", 8, 61, 52, "#e2f4ef", "#5eae9f"],
  ["V", 8, 113, 52, "#ffecd8", "#dd9866"],
  ["MatMul", 126, 43, 79, "#fce4da", "#d79275"],
  ["Scale", 237, 43, 74, "#e0edfa", "#82a7cf"],
  ["Softmax", 341, 43, 82, "#e2f3df", "#8eb787"],
  ["MatMul", 444, 43, 73, "#fce4da", "#d79275"],
  ["Output", 556, 43, 68, "#eee6ff", "#a394d8"],
]
  .map(
    ([l, x, y, w, c, b], i) =>
      `<rect x="${x}" y="${y}" width="${w}" height="${i < 3 ? 30 : 44}" rx="6" fill="${c}" stroke="${b}"/><text x="${x + w / 2}" y="${y + (i < 3 ? 20 : 27)}" text-anchor="middle" fill="#25314a" font-family="Georgia" font-size="16">${l}</text>`,
  )
  .join(
    "",
  )}</svg><figcaption>Figure 1: Scaled dot-product attention without masking.</figcaption></figure>`;
export const visual = `<svg class="visual" viewBox="0 0 372 122" role="img" aria-label="示意图：它和小猫之间的联系更强，非真实模型权重"><g fill="none" stroke-linecap="round"><path d="M270 72C266 -8 39 -8 39 72" stroke="#7361ef" stroke-width="3.6"/><path d="M270 72C268 12 114 12 114 72" stroke="#afabfa" stroke-width="1.8"/><path d="M270 72C269 30 193 30 193 72" stroke="#bdbbfc" stroke-width="2"/><path d="M270 72C270 20 333 20 333 72" stroke="#aaa4fb" stroke-width="1.7"/></g><circle cx="39" cy="71" r="4" fill="#7561ef"/><circle cx="270" cy="71" r="4" fill="#7561ef"/>
${["小猫", "喝完", "牛奶", "它", "睡着了"]
  .map((t, i) => {
    const x = [39, 114, 193, 270, 333][i],
      w = [58, 58, 58, 40, 70][i];
    return `<rect x="${x - w / 2}" y="73" width="${w}" height="34" rx="8" fill="${["#ddd8ff", "#fff", "#fff", "#6554e8", "#fff"][i]}" stroke="${i === 3 ? "#6554e8" : i === 0 ? "#bdb2ff" : "#e1e3f1"}"/><text x="${x}" y="95" font-size="15" font-weight="${i % 3 === 0 ? 600 : 400}" text-anchor="middle" fill="${i === 3 ? "#fff" : i === 0 ? "#4e38c3" : "#535b70"}">${t}</text>`;
  })
  .join("")}</svg>`;
