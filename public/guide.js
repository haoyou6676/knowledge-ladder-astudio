// Page numbers refer to the v7 PDF, not the short teaching rewrite.
export const tour = [
  [1, '摘要', '翻译必须逐词读完吗？',
    '在 river bank 和 bank loan 里，bank 是“河岸”还是“银行”？你得看旁边的词。过去常用的循环网络要沿着句子逐步传递信息。Transformer 让输入中每个位置直接参考其他位置，训练时能并行处理。',
    '去摘要找 recurrence 和 convolutions。作者移除了这两类结构，并不是说整张网络里只剩注意力。',
    '训练能并行，是否意味着译文能一次全部生成？', '不能。这篇论文的解码器生成时仍依赖已生成的词。下一讲看它如何避免偷看答案。'],
  [3, '图 1 · §3.1', '谁读原文，谁写译文？',
    '沿图 1 从下往上看：左边编码器把输入变成带有上下文的信息。右边解码器根据已写出的译文和左侧的信息预测下一个词。左右之间的箭头，就是译文回看原文的路径。',
    '在右侧找到 Masked Multi-Head Attention。训练时即使整句答案都在，遮罩也会挡住未来的位置。',
    '遮罩是不是为了遮住外语原文？', '不是。这里挡住的是目标序列里尚未生成的部分，翻译时仍然可以参考整句源语言。'],
  [4, '公式 1 · §3.2.1', 'Q、K、V 各在做什么？',
    '把 Q 想成你要查的问题，K 是每份资料的索引，V 是资料的内容。Q 和每个 K 做点积得到分数，再缩放、用 softmax 转成权重，最后按权重混合 V。',
    '对照公式最右侧的 V。假设两个权重是 0.8 和 0.2，两个值是 10 和 30，输出就是 0.8×10 + 0.2×30 = 14。',
    '为什么在 softmax 之前除以 √dₖ？', '在文中给出的独立、零均值、单位方差假设下，点积的方差随维度增大。缩放能避免分数过大，让 softmax 不易落入梯度极小的区域。'],
  [5, '§3.2.2–3.2.3', '多头是在重复算八遍吗？',
    '不是。每个头用各自学到的投影，把同一批输入变成不同的 Q、K、V，分别计算注意力。然后把各头输出拼接，再投影回去。这样模型可以同时从不同角度提取信息。',
    '找到 h = 8。在文中基础配置里，每头的键和值是 64 维。它不是把八套 512 维的注意力直接堆起来。',
    '可以断定一个头管语法、另一个头管语义吗？', '不可以。不同投影给了分工的可能，并没有事先为每个头规定语言学职责。'],
  [6, '§3.5', '模型怎么区分“猫追狗”和“狗追猫”？',
    '这两句话用词一样，顺序却改变了意思。拿掉循环和卷积后，作者给每个位置一组不同的数，把这组位置编码加到词向量上，让模型有机会利用顺序。',
    '看正弦和余弦公式：位置变了，编码也会变。不同维度的波长不同，好比几根走速不同的钟针。',
    '位置编码与词向量是拼接还是相加？', '本文是相加。因此两者维度需要相同，向量宽度不会翻倍。'],
  [8, '表 2 · §6.1', '28.4 是翻译正确率吗？',
    '不是。28.4 是大模型在 WMT 2014 英译德任务上的 BLEU 分数。BLEU 衡量生成译文与参考译文的匹配情况，不能解释为每 100 句有 28.4 句翻译正确。',
    '先在表 2 看 EN-DE 列，再找到 Transformer (big) 行。比较模型时，要对齐语种、数据集和评价方式，不要把跨任务分数直接相减。',
    '能据此说 Transformer 在所有任务上都优于循环网络吗？', '不能。更准确的复述是：作者报告了特定翻译基准上的改进，并分析了训练成本。推广到其他任务需要新的证据。'],
];
export function pagePassage(raw) {
  const text = raw.replace(/([a-z])-\s*\n\s*([a-z])/g,'$1$2').replace(/\s+/g,' ').trim();
  const abstract = /(?:\bAbstract\b|摘\s*要)\s*[:：.—–-]?\s*/i.exec(text);
  const body = abstract ? text.slice(abstract.index + abstract[0].length).split(/\b(?:1\.?\s+)?Introduction\b|关键词|\bKeywords\b/i)[0] : text;
  return {label:abstract ? '摘要候选' : '页首片段', text:body.trim().slice(0,1000)};
}

export function tourHtml(i, btn, esc) {
  const [n,ref,title,body,tip,q,a] = tour[i];
  const steps = tour.map(([num,section,heading],k) =>
    btn('step', `<b>0${k+1}</b><span>${esc(heading)}</span><small>P${num}</small>`, 'guideRow'+(i===k?' active':''), k)).join('');
  return `<div class="guide"><div class="line"><strong>知阶精讲 · ${i+1} / ${tour.length}</strong> <span class="space"></span>${btn('sourcePage',`${ref} · 第 ${n} 页 ↗`,'link',n)}</div>
    <h2>${title}</h2><p>${body}</p><div class="guideTip"><b>对照原文</b>${tip}</div>
    <details><summary>${q}</summary><p>${a}</p></details>
    <div class="line">${i ? btn('step','上一讲','outline',i-1) : ''}<span class="space"></span>${i+1<tour.length ? btn('step',`下一讲 · ${tour[i+1][1]} →`,'primary',i+1) : btn('step','回到第一讲','outline',0)}</div>
    <h3>精讲目录</h3>${steps}<p class="muted">知阶编写 · 对应 arXiv v7，例子为教学说明，引用请核对原文。划选左侧文字可以继续提问。</p></div>`;
}
