export const papers = [
  {
    title: "Attention Is All You Need",
    author: "Ashish Vaswani, Noam Shazeer, Niki Parmar et al.",
    ref: "NeurIPS 2017",
    url: "https://arxiv.org/abs/1706.03762",
    first: "Self-Attention",
    pages: [
      `<h3>Abstract</h3>
<p>The [Transformer] uses [Self-Attention] to let tokens exchange information directly. Unlike recurrent translation models, it can process multiple positions in parallel and link distant words without passing messages through a chain of intermediate steps.</p>
<h2>1　Model Architecture</h2>
<p>Each encoder layer pairs [Multi-Head Attention] with a feed-forward network. [Positional Encoding] supplies information about word order.</p>
@diagram
<h2>2　Scaled Dot-Product Attention</h2>
<p>Each [Query] is compared with a set of [Key] vectors. After scaling the [Dot Product] scores, [Softmax] converts them into weights for the corresponding [Value] vectors.</p>`,
      `<h2>2.1　From scores to weights</h2><p>For every position, the model constructs a [Query], a [Key] and a [Value]. Larger scores increase the contribution of a value, relative to the other values. The scaling factor depends on the key dimension.</p><div class="formula">Attention(Q, K, V) = softmax<span>( QKᵀ / √dₖ )</span> V</div><p>For example, [Softmax] applied to the scores 0 and ln 3 yields weights 0.25 and 0.75. The resulting [Weighted Sum] favors the second value.</p><h2>2.2　Multiple heads</h2><p>With [Multi-Head Attention], different projections of the same inputs can reveal different relationships. The outputs of the heads are concatenated and projected back to the model dimension.</p><h2>3　Order and masking</h2><p>In the encoder, [Self-Attention] can connect each token to all input positions. In the decoder, a mask prevents a token from using future outputs. [Positional Encoding] gives the model a signal about token order.</p>`,
    ],
  },
  {
    title:
      "BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding",
    author: "Jacob Devlin, Ming-Wei Chang, Kenton Lee, Kristina Toutanova",
    ref: "NAACL 2019",
    url: "https://aclanthology.org/N19-1423/",
    first: "Multi-Head Attention",
    pages: [
      `<h3>Abstract</h3><p>BERT learns contextual representations by reading the text on both sides of a token. Its encoder uses [Multi-Head Attention] to combine several views of a sentence. Each layer uses bidirectional [Self-Attention], so the representation of an ambiguous word can depend on clues that come later.</p><h2>1　Bidirectional context</h2><p>Consider the word “bank” in “she sat on the bank of the river.” Clues to its right distinguish a riverbank from a financial institution. A [Transformer] encoder can use both the earlier verb and the later noun.</p><h2>2　Pre-training</h2><p>In [Masked Language Modeling], the network predicts selected tokens from a corrupted input. This provides a learning signal without a person labeling each sentence. A second training task in the original BERT model concerns sentence pairs.</p><h2>3　Fine-tuning</h2><p>For a downstream classification task, a small output layer can be added and trained along with the encoder. The encoder starts from parameters learned during pre-training.</p>`,
    ],
  },
];
// name | translation | intuitive | technical | advanced | application | prerequisites
const data = `Self-Attention|自注意力机制|读到“小猫喝完牛奶，它睡着了”时，你知道“它”指的是“小猫”。自注意力让每个词在同一句话里寻找线索，借助其他词来理解自己。|同一序列产生查询、键和值。每个位置用查询和各位置的键计算相关性，再按权重汇总值，形成带有上下文的表示。|令 Q=XW_Q、K=XW_K、V=XW_V，输出为 softmax(QKᵀ/√dₖ)V。全连接注意力的分数矩阵大小随序列长度平方增长。|在 Transformer 编码器中，距离很远的两个词也能在一层内直接交换信息，无需逐词传递。|Query,Key,Value,Softmax
Multi-Head Attention|多头注意力机制|就像几位读者同时读一句话，有的留意指代，有的留意动作。最后把各自找到的线索合在一起。|将查询、键、值投影到多组子空间，各自执行注意力运算，拼接后再做一次线性变换。|第 i 个头计算 Attention(QWᵢQ, KWᵢK, VWᵢV)。各头的参数独立，输出沿特征维拼接后右乘 Wᴼ；不同头不一定有明确的分工。|多组投影给编码器提供了并行学习不同关系的机会。|Self-Attention,Vector
Transformer|变换器架构|像让整句话的词同时交流，再把各自收集的线索整理起来，不必从第一个词依次传到最后一个词。|基于注意力和前馈网络的序列架构，原始模型由编码器和解码器组成。|在原始编码器中，各层堆叠多头自注意力和逐位置前馈子层，每个子层配合残差连接和层归一化。|它是本文的核心模型，用注意力替代循环结构，便于并行处理输入。|Self-Attention,Positional Encoding
Query|查询向量|像一张寻物启事，写着当前这个词正在寻找什么线索。|每个位置的表示经过线性投影得到查询，用于和各个键进行匹配。|Q=XW_Q。单个查询与所有键计算缩放点积，得到对应的一行注意力分数。|它决定当前位置向哪些位置索取信息。|Vector,Dot Product
Key|键向量|像书架上的目录标签，供其他词判断这里有没有想找的信息。|把每个位置的表示投影成用于匹配的键，与查询向量计算相关性。|K=XW_K。键与查询的末维必须相同，才能形成 QKᵀ。|键参与打分，与最终被汇总的值分工不同。|Vector,Dot Product
Value|值向量|目录标签帮你找到一本书，值就是你实际读到的内容。|各位置提供的内容向量。它们按注意力权重进行加权求和。|V=XW_V。值的维度不必等于键的维度；权重矩阵与 V 相乘得到输出。|它承载真正传递到当前位置的信息。|Vector,Weighted Sum
Softmax|归一化指数函数|把一组分数换成总和为 1 的份额。分数越高，分到的份额就越大。|先对每个分数取指数，再除以全部指数之和，得到一组非负且总和为 1 的权重。|pᵢ=exp(zᵢ−m)/Σⱼexp(zⱼ−m)，m 为最大分数。减去公共最大值不改变分布，还能降低数值溢出的风险。|把匹配分数转换为每个词贡献的比例，用于混合值向量。|Probability,Exponential
Dot Product|向量点积|两排数字对应相乘再相加，得到一个分数。比如 (1, 2) 与 (3, 4) 的点积是 11。|两个等长向量对应分量乘积的和，受向量方向和长度的共同影响。|q·k=‖q‖‖k‖cos θ。维度增大时，若分量独立且标准化，点积方差会随维度增大。|衡量查询和键的匹配程度，是注意力打分的基础。|Vector
Vector|向量|用一排有序数字描述一个对象，就像用长、宽、高描述一个盒子。|一组按固定顺序排列的数，可以参与加法、数乘等运算。|词表示可视为实向量空间中的点。坐标依赖所选的基，单一分量未必有独立语义。|让模型能用数学运算比较词语并组合信息。|
Weighted Sum|加权求和|按不同的份量混合信息。比如平时成绩占三成，考试占七成。|各项分别乘以相应的权重后求和。|当各权重非负且总和为 1 时，输出位于参与组合的向量的凸包中。|把多个位置的值合成一个表示。|Vector
Probability|概率分布|列出所有可能结果，以及每种结果的可能性，全部加起来是 100%。|有限离散分布给每个结果分配非负概率，总和为 1。|注意力权重在数学上形成离散分布，但不能直接等同于经过校准的预测置信度。|帮助理解为何一行注意力权重的总和为 1。|
Exponential|指数函数|把输入放在指数上。例如 2 的 3 次方是 8，输入再加 1，结果就翻倍。|自然指数函数 exp(x) 始终为正且严格递增。|exp(a+b)=exp(a)exp(b)，因此给所有分数加相同常数不会改变 Softmax 的输出。|将正负分数都转成正数，方便分配权重。|
Positional Encoding|位置编码|给每个词附一张座位号，帮助模型分清“猫追狗”和“狗追猫”。|把位置相关向量加到词表示中，提供顺序信息。|原始 Transformer 用多个频率的正弦和余弦函数编码位置，其相对位移可表示为分频率的线性变换。|没有位置线索时，单纯的全连接自注意力不能直接区分输入的先后顺序。|Vector
Masked Language Modeling|掩码语言建模|像做完形填空，遮住一些词，让模型看着前后文猜出原词。|从输入序列选择一部分位置进行扰动，用双向上下文预测这些位置原来的词元。|训练目标是选中位置原词元的负对数似然之和。并非每个被选中的位置都被替换成掩码。|让 BERT 在训练时学会同时使用左右两侧的线索。|Self-Attention`;
export const glossary = new Map(
  data.split("\n").map((line) => {
    const [term, zh, a, b, c, role, deps] = line.split("|");
    return [
      term,
      {
        term,
        zh,
        levels: [a, b, c],
        role,
        prereqs: deps ? deps.split(",") : [],
      },
    ];
  }),
);
export function sample(term, doc, level, known) {
  const g = glossary.get(term);
  if (!g) return;
  let explanation = g.levels[level],
    role = g.role;
  if (doc === 1) {
    role =
      {
        "Multi-Head Attention":
          "BERT 的编码器同时从多个角度读取左右文，帮助区分 bank 是银行还是河岸。",
        "Self-Attention":
          "这里要关注的是双向性：BERT 能让 bank 同时参考左边的 sat 和右边的 river。",
        Transformer:
          "BERT 采用的是 Transformer 的编码器部分，而不是完整的翻译模型。",
        "Positional Encoding":
          "BERT 使用学习得到的位置嵌入，与原始 Transformer 的正弦方案不同。",
      }[term] || role;
  }
  if (term === "Multi-Head Attention" && known("Self-Attention"))
    explanation = [
      "你已经理解了自注意力。这里把它并排做几次，每次换一副“眼镜”看同一句话，再合并线索。",
      "在你熟悉的自注意力上增加多组独立投影，各头并行运算，再拼接、映射回模型维度。",
      "沿用你已掌握的单头计算。新增的是分头投影和输出融合：Concat(head₁,…,headₕ)Wᴼ。",
    ][level];
  return { ...g, explanation, role, source: "内置导读" };
}
