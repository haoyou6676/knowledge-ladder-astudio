// IDs only. A pasted URL never becomes a fetch destination.
export function arxivId(value) {
  if (typeof value !== "string" || value.length > 240) return null;
  const m = value.trim().match(/^(?:arxiv:\s*|(?:https?:\/\/(?:www\.)?arxiv\.org\/(?:abs|pdf|html)\/)|(?:https:\/\/doi\.org\/)?10\.48550\/arxiv\.)?((?:\d{2}(?:0[1-9]|1[012])\.\d{4,5}|[a-z][a-z.-]{0,25}\/\d{7})(?:v[1-9]\d{0,3})?)(?:\.pdf)?(?:[#?][^\s]*)?$/i);
  return m && !m[1].includes('..') ? m[1].replace(/V(\d+)$/, 'v$1') : null;
}
export const starter = {
  id: '1706.03762v7', title: 'Attention Is All You Need', year: 2017,
  authors: 'Ashish Vaswani, Noam Shazeer, Niki Parmar 等',
};
export function directPaper(id) {
  return id === starter.id || id === '1706.03762' ? { ...starter, id } :
    { id, title: `arXiv:${id}`, authors: '编号直达 · 请在原站核对题名与版本', year: '' };
}
