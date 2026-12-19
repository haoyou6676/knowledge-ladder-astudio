import { openLocal } from "./open-paper.mjs";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const url = "http://127.0.0.1:17635";
const check = async () => {
  try {
    return (
      (
        await (
          await fetch(url + "/api/status", {
            signal: AbortSignal.timeout(1000),
            redirect: "error",
          })
        ).json()
      ).app === "knowledge-ladder"
    );
  } catch {
    return false;
  }
};
if (process.argv.includes("--config")) {
  writeFileSync(
    new URL("./mcp.local.json", import.meta.url),
    JSON.stringify(
      {
        mcpServers: {
          "knowledge-ladder": {
            command: process.execPath,
            args: [fileURLToPath(new URL("./mcp.mjs", import.meta.url))],
          },
        },
      },
      null,
      2,
    ),
  );
} else if (process.argv.includes('--attention')) {
  const { openPaper } = await import('./open-paper.mjs');
  const result = await openPaper('1706.03762v7');
  if (result.status === 'manual') { console.error(result.reader); process.exitCode = 1; }
} else {
  const running = await check();
  if (!running) await import("./server.mjs");
  if (await check()) await openLocal(url + "/");
  else console.error("无法连接本地阅读器。");
}
