// A self-description is a reading preference, never an account identifier.
export function readerText(value) {
  return typeof value === 'string' ? value.replace(/\s+/g,' ').trim().slice(0,160) : '';
}
export function likelySentence(text) {
  return text.length > 120 || /[。！？!?；;]|[a-z]\.$/i.test(text) ||
    (text.match(/[\u3400-\u9fff]/g) || []).length >= 10 || text.trim().split(/\s+/).length >= 6;
}
// Keep the selected passage intact even at the 1000 character limit.
export function around(before, term, after) {
  const room = Math.max(0, 1050 - term.length);
  const left = Math.min(before.length, Math.max(Math.floor(room / 2), room - after.length));
  return before.slice(before.length-left) + term + after.slice(0, room-left);
}

// Only use positive self-descriptions to select an example domain; the model
// also sees the unabridged description (including stated gaps) as data.
export function readingStyle(background) {
  const text = readerText(background);
  const basis = text.split(/[，,。；;！!\n]/).map(part =>
    part.split(/还没|没学|不懂|不会|不熟|没有|不了解|未学|没接触|不太|没懂|零基础/)[0]
  ).join(' ');
  const advanced = /研究生|硕士|博士|研究员|高年级|从业|资深|熟悉.*神经网络/.test(basis);
  const depth = advanced && !/入门|初学|零基础|小白|通俗|跨专业/.test(text) ? 1 : 0;
  let example = '';
  if (/机器学习|深度学习|神经网络|人工智能/.test(basis) && depth)
    example = '直接从神经网络或矩阵运算给出一个具体机制对比，说明输入、关系和输出，不用日常比喻。';
  else if (/数组|循环|编程|程序设计|软件工程|计算机|[Pp]ython|[Jj]ava/.test(basis))
    example = '用只有三个元素的数组举一个具体例子，把数组直接写进一句话里（例如“把 The、cat、sat 三个词放进数组 words，循环取第 2 个元素……”），说清取哪个元素、如何处理、对应原句哪一步。整段写成自然中文，不要单独列出方括号清单，不要用箭头，也不要说明你在举例。若原句和数组无关，用读者学过的编程知识作贴切类比，不硬套。';
  else if (/中文系|语法|文学|语言学|英语专业|翻译/.test(basis))
    example = '举一句有歧义的中文短句，用语法或词义分析解释对应关系，不用代码。';
  else if (text) example = '提取读者已学的一项具体知识，用该专业的例子说明，不能假设其掌握明确表示不会的内容。';
  return {depth, example};
}
