import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { arxivId, directPaper, starter } from './public/arxiv.js';
import { searchPapers } from './literature.mjs';

const origin = 'http://127.0.0.1:17635';
const titleKey = s => s.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
export async function resolvePaper(input, search = searchPapers) {
  if (typeof input !== 'string' || !input.trim() || input.length > 240)
    throw Error('请提供 1–240 字的公开论文题名或 arXiv 编号。');
  const query = input.trim().replace(/^《(.+)》$/u, '$1').trim();
  const id = arxivId(query);
  if (id) return { paper: directPaper(id) };
  if (titleKey(query) === titleKey(starter.title)) return { paper: starter };
  let items;
  try { ({items} = await search(query)); }
  catch (e) {
    if (e.name === 'TimeoutError' || e.message === 'fetch failed' || e instanceof SyntaxError)
      throw Error('检索暂不可用，请改用 arXiv 编号或链接。');
    throw e;
  }
  const matches = items.filter(p => titleKey(p.title) === titleKey(query));
  if (matches.length === 1) return { paper: matches[0] };
  return {status: items.length ? 'choose' : 'not_found', items: matches.length ? matches : items};
}

async function running() {
  let res;
  try { res = await fetch(origin+'/api/status', {signal:AbortSignal.timeout(1200),redirect:'error'}); }
  catch (e) {
    if (e.cause?.code === 'ECONNREFUSED') return false;
    throw Error('阅读器端口未响应。请检查本机 17635 端口。');
  }
  const status = await res.json().catch(()=>null);
  if (!res.ok || status?.app !== 'knowledge-ladder' || status.guided !== true || status.sentence !== true)
    throw Error('17635 不是新版知阶。请先自行关闭旧阅读器服务再重试。');
  return true;
}
async function spawnHidden(command, args) {
  const proc = spawn(command, args, {cwd:fileURLToPath(new URL('.', import.meta.url)),
    windowsHide:true, stdio:'ignore', detached:true, shell:false});
  await once(proc,'spawn');
  proc.unref();
}
export async function readerLink(paper, background) {
  if (!await running()) {
    await spawnHidden(process.execPath, ['server.mjs','--idle-exit']);
    for (let i=0; i<30; i++) {
      await sleep(160);
      if (await running()) break;
      if (i===29) throw Error('本机阅读器启动超时，请双击启动知阶后重试。');
    }
  }
  const res = await fetch(origin+'/api/guide', {method:'POST',redirect:'error',
    headers:{'content-type':'application/json'},signal:AbortSignal.timeout(3000),
    body:JSON.stringify({id:paper.id, title:paper.title, background})});
  const {key,error} = await res.json();
  if (!res.ok || !/^[a-f0-9]{32}$/.test(key)) throw Error(error || '生成精讲入口失败');
  return `${origin}/#guide=${key}`;
}
export async function openLocal(url) {
  if (process.platform !== 'win32' || !/^http:\/\/127\.0\.0\.1:17635\/(?:#guide=[a-f0-9]{32})?$/.test(url))
    throw Error('仅允许打开本机知阶页面');
  // Explorer parses '=' in a fragment as an option on some Windows builds.
  const system = join(process.env.SystemRoot, 'System32');
  const proc = spawn(join(system,'rundll32.exe'), ['url.dll,FileProtocolHandler',url],
    {cwd:system, windowsHide:true, stdio:'ignore', shell:false});
  proc.unref();
  const timeout = new AbortController();
  const exited = once(proc, 'exit', {signal:timeout.signal});
  const timer = setTimeout(() => timeout.abort(), 2500);
  try {
    const [code] = await exited;
    if (code !== 0) throw Error('未能请求默认浏览器');
  } catch(e) {
    if (e.name !== 'AbortError') throw e;
  } finally { clearTimeout(timer); }
}
export async function openPaper(input, background) {
  const result = await resolvePaper(input);
  if (!result.paper) return result;
  const {id,title} = result.paper;
  const url = await readerLink(result.paper, background);
  const info = {id, title, source:`https://arxiv.org/abs/${id}`, reader:`${origin}/#arxiv=${id}`};
  if (process.platform === 'win32') {
    try {
      await openLocal(url);
      return {...info,status:'launch_requested',note:'已请求在本机浏览器打开精讲，PDF 下载和解析以页面为准。'};
    } catch { /* Manual fallback. */ }
  }
  return {...info,status:'manual',note:'请点击 reader 入口，在知阶中打开 PDF。'};
}
