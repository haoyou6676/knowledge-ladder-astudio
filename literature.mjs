import { arxivId, directPaper } from './public/arxiv.js';
const headers = { 'User-Agent': 'KnowledgeLadder/0.12 (local research reader)' };
const norm = s => s.trim().replace(/\s+/g, ' ').toLowerCase();
async function bounded(response, max) {
  if (!response.ok || !response.body) throw Error(response.status === 429 ? '检索源限流，请稍后重试或使用编号。' : `来源暂不可用（${response.status}），请核对编号或稍后再试。`);
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > max) throw Error('文件或检索结果过大，请从原站下载后本地导入。');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
function describe(p) {
  return { ...p, source: `https://arxiv.org/abs/${p.id}`, pdf: `https://arxiv.org/pdf/${p.id}`,
    reader: `http://127.0.0.1:17635/#arxiv=${p.id}` };
}
export async function searchPapers(input, request = fetch, signal = AbortSignal.timeout(18000)) {
  const query = typeof input === 'string' ? input.trim() : '';
  if (!query || query.length > 240) throw Error('请提供 1–240 字的标题、关键词或 arXiv 编号。');
  const id = arxivId(query);
  if (id) return { via: '编号直达', items: [describe(directPaper(id))] };
  if (/^(?:https?:|www\.|arxiv:|10\.\d+\/|\d{4}\.\d+)/i.test(query)) throw Error('仅支持 arXiv 链接、编号或 arXiv DOI。其他来源请用标题搜索。');
  const terms = query.match(/[\p{L}\p{N}]+/gu);
  if (!terms) throw Error('请输入标题关键词。');
  const url = new URL('https://api.datacite.org/dois');
  url.search = new URLSearchParams({ prefix: '10.48550', query: `titles.title:"${terms.join(' ')}"`, sort: 'relevance', 'page[size]': '20', 'fields[dois]': 'titles,creators,publicationYear' });
  const response = await request(url, { headers, redirect:'error', signal });
  const { data } = JSON.parse((await bounded(response, 2*1024*1024)).toString());
  if (!Array.isArray(data)) throw Error('检索结果异常，请改用编号。');
  const items = [];
  for (const entry of data) {
    const a = entry?.attributes, title = a?.titles?.[0]?.title;
    const key = arxivId(entry?.id);
    if (!key || !/^10\.48550\/arxiv\./i.test(entry.id) || typeof title !== 'string' || !title.trim()) continue;
    const people = Array.isArray(a.creators) ? a.creators : [];
    const authors = people.slice(0,3).map(c => [c?.givenName, c?.familyName].filter(Boolean).join(' ') || c?.name).filter(Boolean).join(', ').slice(0,200);
    items.push(describe({id:key, title:title.slice(0,500), year:Number(a.publicationYear)||'', authors:authors + (people.length > 3 ? ' 等' : '')}));
  }
  items.sort((a,b) => Number(norm(b.title) === norm(query)) - Number(norm(a.title) === norm(query)));
  return { via: 'DataCite · arXiv', items: items.slice(0,8) };
}
export async function getPdf(id, request = fetch, signal = AbortSignal.timeout(45000)) {
  if (!id || arxivId(id) !== id) throw Error('请提供有效的 arXiv 编号。');
  const response = await request(`https://arxiv.org/pdf/${id}`, {headers, redirect:'error', signal});
  const bytes = await bounded(response, 45*1024*1024);
  if (bytes.subarray(0,5).toString() !== '%PDF-') throw Error('原站未返回 PDF，请在详情页核对。');
  return bytes;
}
