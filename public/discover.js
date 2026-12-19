import { arxivId, starter, directPaper } from './arxiv.js';

export function discover({modal, dlg, esc, post, papers, switchPaper, openFile}, value, approved) {
  const id = arxivId(value);
  modal('搜论文', `<section id="discover">
    <form><input required maxlength="240" autofocus aria-label="论文标题或编号" placeholder="英文标题、连续关键词或 arXiv 链接" />
      <button class="primary">搜索</button></form>
    <small>标题提交给 DataCite，仅查 arXiv。编号直达不经搜索；点击打开才从 arXiv 获取 PDF。</small>
    <div role="status"></div><div class="results"></div>
    <button data-do="import" class="link">已有 PDF？导入本地论文</button></section>`);
  const panel = dlg.querySelector('#discover'), form = panel.querySelector('form'), field = form.querySelector('input');
  const status = panel.querySelector('[role=status]'), results = panel.querySelector('.results');
  const controller = new AbortController(), signal = controller.signal;
  dlg.addEventListener('close', () => controller.abort(), {once:true});
  function show(items, label) {
    status.textContent = label;
    results.innerHTML = items.map((p, i) => `<article class="paperResult">
      <h3>${esc(p.title)}</h3><div>${esc([p.year,p.authors].filter(Boolean).join(' · '))}</div>
      <div class="paperLinks"><a target="_blank" rel="noopener noreferrer" href="https://arxiv.org/abs/${esc(p.id)}">arXiv:${esc(p.id)} ↗</a>
      <button class="outline" data-index="${i}">打开原文 PDF</button></div></article>`).join('');
    results.onclick = e => {
      const button = e.target.closest('[data-index]');
      if (button) load(items[Number(button.dataset.index)]);
    };
  }
  function load(item, guided = false) {
    const loaded = papers.findIndex(p => p.arxiv === item.id);
      if (loaded >= 0) return switchPaper(loaded);
      run('正在获取原版 PDF…', async () => {
        const res = await fetch('/api/pdf', {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({id:item.id}), signal});
        if (!res.ok) throw Error((await res.json()).error || '获取失败，请重启新版知阶服务。');
        const file = new File([await res.blob()], item.id + '.pdf', {type:'application/pdf'});
        if (!dlg.open || !panel.isConnected || signal.aborted) return;
        status.textContent = '正在本机解析 PDF…';
        await openFile(file, {...item, signal, background:guided ? approved?.background : ''});
      });
  }
  async function run(label, action) {
    if (panel.ariaBusy === 'true') return;
    panel.ariaBusy = 'true';
    for (const el of panel.querySelectorAll('input,button')) el.disabled = true;
    status.className = '';
    status.textContent = label;
    try { await action(); }
    catch (e) {
      status.className = 'warn';
      status.textContent = e instanceof TypeError ? '本机服务未连接，请启动新版知阶。' : e.message;
    } finally {
      panel.ariaBusy = 'false';
      for (const el of panel.querySelectorAll('input,button')) el.disabled = false;
    }
  }
  form.onsubmit = e => {
    e.preventDefault();
    const query = field.value.trim();
    if (!query) return field.focus();
    const direct = arxivId(query);
    status.className = '';
    if (direct) return show([directPaper(direct)], '编号直达 · 未在线核验');
    results.replaceChildren();
    run('正在检索 arXiv 题录…', async () => {
      const { items, via } = await post('papers', {query}, signal);
      show(items, items.length ? `${via} · 显示 ${items.length} 条，请核对作者与年份` : '没有匹配的标题。试试缩短关键词，或粘贴 arXiv 编号。');
    });
  };
  field.value = id || '';
  show([id ? directPaper(id) : starter], id ? '编号直达 · 未在线核验' : '快速打开 · 内置导读对应的原论文');
  if (approved && id && approved.id === id) {
    const item = {...directPaper(id), title:approved.title || directPaper(id).title};
    panel.querySelector('small').textContent = '知阶精讲 · 正在从 arXiv 获取指定论文，关闭可取消。';
    show([item], '');
    load(item, true);
  } else {
    field.focus();
    field.select();
  }
}
