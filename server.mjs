import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { engine, explain, lesson, card, stop } from "./engine.mjs";
import { getPdf, searchPapers } from "./literature.mjs";
const port = 17635,
  host = "127.0.0.1:" + port,
  origin = "http://" + host;
import { arxivId } from './public/arxiv.js';
import {readerText} from './public/reader.js';
const pending = new Map(), guides = new Map();
let directCode;
let lastUse = Date.now();
if (process.argv.includes('--idle-exit')) {
  setInterval(() => {
    if (Date.now() - lastUse > 2 * 3600000) server.close(() => { stop(); process.exit(); });
  }, 60000).unref();
}
const mime = {
  html: "text/html; charset=utf-8",
  css: "text/css",
  mjs: "text/javascript; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  wasm: "application/wasm",
  svg: "image/svg+xml",
};
const server = createServer(async (req, res) => {
  const send = (v, status = 200) => {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
    });
    res.end(JSON.stringify(v));
  };
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; font-src 'self' blob: data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
  );
  if (
    req.headers.host !== host ||
    (req.headers.origin && req.headers.origin !== origin)
  )
    return send({}, 403);
  lastUse = Date.now();
  const path = req.url.split("?")[0];
  try {
    if (req.method === "GET") {
      if (path === "/api/status")
        return send({ app: "knowledge-ladder", engine, guided: true, sentence: true, direct: true });
      const key = path === "/" ? "index.html" : path.slice(1);
      if (!/^[\w./-]+$/.test(key) || key.includes("..") || key.startsWith("/"))
        return send({}, 404);
      const file = await readFile(new URL("./public/" + key, import.meta.url));
      res.writeHead(200, {
        "Content-Type":
          mime[key.split(".").pop()] || "application/octet-stream",
      });
      return res.end(file);
    }
    if (
      req.method !== "POST" ||
      req.headers["content-type"] !== "application/json"
    )
      return send({}, 403);
    let text = "";
    req.setEncoding("utf8");
    for await (const x of req) {
      text += x;
      if (text.length > 20000) return send({}, 413);
    }
    const a = JSON.parse(text);
    // Only the local launcher issues tickets. No HTTP handler launches a program.
    if (path === '/api/guide') {
      if (req.headers.origin) return send({}, 403);
      if (!a.id || arxivId(a.id) !== a.id) throw Error('无效 arXiv 编号');
      if (guides.size >= 16) throw Error('待打开的论文太多，请稍后再试');
      const key = randomBytes(16).toString('hex');
      guides.set(key, {id:a.id, background:readerText(a.background), title:typeof a.title === 'string' ? a.title.slice(0,500) : '', expires:Date.now()+90000});
      setTimeout(() => guides.delete(key), 90000).unref();
      return send({key});
    }
    if (path === '/api/guide/redeem') {
      const approved = guides.get(a.key);
      guides.delete(a.key);
      if (!approved || Date.now() >= approved.expires) return send({error:'精讲入口已使用或过期，请重新发起精读。'}, 404);
      return send({id:approved.id, title:approved.title, background:approved.background});
    }
    if (path === "/api/papers" || path === "/api/pdf") {
      const controller = new AbortController();
      res.on("close", () => controller.abort());
      const search = path === "/api/papers";
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(search ? 18000 : 45000)]);
      try {
        if (search) return send(await searchPapers(a.query, fetch, signal));
        const bytes = await getPdf(a.id, fetch, signal);
        res.writeHead(200, { "Content-Type": "application/pdf", "Content-Length": bytes.length });
        return res.end(bytes);
      } catch (e) {
        if (res.destroyed) return;
        if (signal.aborted || e.message === "fetch failed" || e instanceof SyntaxError)
          return send({error: "暂时无法连接论文来源，请检查网络或使用本地导入。"}, 502);
        throw e;
      }
    }
    if (path === "/api/explain") {
      const controller = new AbortController();
      res.on("close", () => controller.abort());
      return send(await explain(a, controller.signal));
    }
    // The browser owns a private poll/cancel handle. Only the local MCP
    // receives the separate reply ID, so a late answer cannot hit another tab.
    const direct = path === '/api/direct/start';
    if (direct || path === '/api/share') {
      const active = pending.get(directCode);
      if (direct && active && Date.now() < active.expiresAt)
        return send({error:'已有选区等待讲解，请先取消原窗口的等待，或使用备用接力码。'}, 409);
      if (pending.size >= 16) throw Error('讲解任务已满，请稍后重试');
      const code = randomBytes(direct ? 16 : 6).toString('hex');
      const expiresAt = Date.now() + 300000;
      const slot = { task: lesson(a), read: false, expiresAt };
      if (direct) {
        slot.taskId = randomBytes(8).toString('hex');
        directCode = code;
      }
      pending.set(code, slot);
      setTimeout(() => pending.delete(code), 300000).unref();
      return send({code, expiresAt});
    }
    if (path === '/api/direct/read' || path === '/api/direct/answer') {
      if (req.headers.origin || req.headers['x-knowledge-ladder'] !== 'mcp') return send({}, 403);
      const slot = pending.get(directCode);
      if (!slot || Date.now() >= slot.expiresAt)
        return send({error:'没有待讲解的选区。请在知阶划选并点击「授权本次精讲」，保持窗口打开。'}, 404);
      if (slot.result) return send({error:'该选区已经回传，请勿重复提交。'}, 409);
      if (path === '/api/direct/read') {
        slot.read = true;
        return send({...slot.task, taskId: slot.taskId});
      }
      if (!slot.read || a.taskId !== slot.taskId)
        return send({error:'原任务已取消或已更换，未写入新选区。'}, 409);
      slot.result = card(a);
      return send({ok:true});
    }
    const slot = pending.get(a.code);
    if (!slot || Date.now() >= slot.expiresAt)
      return send({ error: '任务已过期或已取消' }, 404);
    if (slot.taskId && path !== '/api/poll' && path !== '/api/cancel') return send({}, 403);
    if (path === "/api/read") {
      slot.read = true;
      return send(slot.task);
    }
    if (path === "/api/answer" && !slot.result) {
      slot.result = card(a);
      return send({ ok: true });
    }
    if (path === "/api/poll") {
      if (slot.result) pending.delete(a.code);
      return send(slot.result || { read: slot.read });
    }
    if (path === "/api/cancel") {
      pending.delete(a.code);
      return send({ ok: true });
    }
    return send({}, 404);
  } catch (e) {
    return send(
      { error: e.code === "ENOENT" ? "文件不存在" : e.message },
      e.code === "ENOENT" ? 404 : 400,
    );
  }
});
server.on("error", () => {
  console.error("端口 17635 已使用，请检查已启动的知阶窗口。");
  process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () =>
  console.log(
    "知阶 · " +
      origin +
      "  " +
      (engine || "示例与 AStudio 模式") +
      "  | 按 Ctrl+C 停止",
  ),
);
for (const event of ["SIGINT", "SIGTERM"])
  process.on(event, () => {
    stop();
    process.exit();
  });
