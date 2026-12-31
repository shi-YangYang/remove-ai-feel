# GPT-6.3 Astra / GPT 语料调研与真实改写实验

日期：2026-12-13  
模型：`gpt-6.3-astra`（Codex CLI，`model_reasoning_effort=low`）

## 1. 结论

没有找到公开的、现成的「问题 / 人类回答 / GPT-6.3 Astra 回答」三元组数据集。

公开数据分两类：

1. **人类 vs ChatGPT 对照语料**：HC3、C-ReD 的 ChatGPT 子集等，能提供问题、人类回答、机器回答，但机器侧不是 GPT-6.3 Astra。
2. **GPT-6.x Astra 评测输出**：Hugging Face 上能看到 `programbench`、`FlaneAI/GPT-6Astra-scientific-research`、`christian-hoang-04/bedbench-gpt-6-astra-results` 等结果集，但它们是 benchmark 运行记录，不是「同题人类回答 + GPT-6 Astra 回答」的配对语料。

因此，GPT-6.3 Astra 的 Q / human / AI 三元组需要自己构造。

## 2. 可用数据集对比

| 数据集                      | 问题               | 人类回答 | 机器回答 | 机器模型                                     | 许可 / 备注                                                  |
| --------------------------- | ------------------ | -------- | -------- | -------------------------------------------- | ------------------------------------------------------------ |
| **HC3**                     | 有                 | 有       | 有       | ChatGPT                                      | CC BY-SA 4.0；英文 / 中文；最接近「人类 vs ChatGPT」对照     |
| **C-ReD**                   | 有                 | 有       | 有       | 9 个生成器，含 ChatGPT / DeepSeek-V3 / R1 等 | 128,610 条；5 领域；问答领域最适合构造三元组；无显式 LICENSE |
| **M4**                      | 部分               | 部分     | 有       | 多生成器、多领域                             | 更偏多生成器文本检测；同题人类回答配对不如 HC3 / C-ReD 直接  |
| **GPT-6.x Astra HF 结果集** | 有（benchmark 题） | 无       | 有       | GPT-6.x Astra                                | 评测输出，不是同题人类对照                                   |

### 推荐

- 要 **ChatGPT** 的人类对照：用 HC3。
- 要 **中文、多领域、带人类同题回答**：用 C-ReD 的 `question answer` 领域。
- 要 **GPT-6.3 Astra**：以 C-ReD 的问题和人类回答为底，调用 GPT-6.3 Astra 生成机器回答，构造三元组。

## 3. 已构造的 GPT-6.3 Astra 种子集

文件：

- [`gpt-6.3-astra-qa-triples.jsonl`](../../tests/fixtures/corpus/external/gpt-6-astra/gpt-6.3-astra-qa-triples.jsonl)：20 组，GPT-6.3 Astra
- [`gpt-6-astra-qa-triples.jsonl`](../../tests/fixtures/corpus/external/gpt-6-astra/gpt-6-astra-qa-triples.jsonl)：3 组，早期 GPT-6 Astra 种子
- [`NOTICE.md`](../../tests/fixtures/corpus/external/gpt-6-astra/NOTICE.md)

结构：

```json
{
  "id": "gpt63-astra-v3-001",
  "question": "...",
  "gpt63_answer": "...",
  "human_answer": "...",
  "generator": "gpt-6.3-astra",
  "generation": "codex-cli gpt-6.3-astra low",
  "date": "2026-12-13",
  "language": "zh",
  "source": "C-ReD question answer + GPT-6.3 Astra answer"
}
```

20 组用于验证结构、统计改写效果；不是完整基准。

## 4. GPT-6.3 Astra low 真实改写实验

### 设置

- 输入：C-ReD DeepSeek Q&A 中 13 条 AI 腔分数 ≥3 的回答；
- 提示词：ChatGPT 编辑契约 v2（最小编辑 / 至少保留 70% 表达 / 长度 90–110% / 禁止新增事实）；
- 运行：Codex CLI `codex exec --ephemeral -m gpt-6.3-astra -c model_reasoning_effort=low`；
- 质量门：改写后分数不低于原文时回退原文；
- 事实检查：数字 / 百分比 / 日期 / 引号专名 / 大写缩写；
- 无 fallback、无重试；
- 日期：2026-12-13。

### 结果（当前采用 v2 最小编辑）

有效样本 11 条（2 条 Codex 调用超时，未计入）：

| 指标                                         |    v2 结果 |
| -------------------------------------------- | ---------: |
| 改写前平均分                                 |       8.73 |
| 改写后平均分                                 |   **1.82** |
| 下降 / 原样 / 变差                           | 11 / 0 / 0 |
| 长度保留率                                   |     100.2% |
| bigram 重合率                                |      70.2% |
| 空输出                                       |          0 |
| 质量门回退                                   |          0 |
| 事实缺失 / 新增                              |      0 / 1 |
| 首轮成功（分数下降 + 长度≥90% + bigram≥70%） |     5 / 11 |

逐条指标：[`result/reports/gpt-6.3-prompt-v2.json`](../../result/reports/gpt-6.3-prompt-v2.json)、[`result/reports/gpt-6.3-prompt-v2.md`](../../result/reports/gpt-6.3-prompt-v2.md)。

### 与 v1 对比

| 指标         |     v1 | v2（采用） |
| ------------ | -----: | ---------: |
| 有效样本     |     13 |         11 |
| 改写后平均分 |   0.92 |       1.82 |
| 长度保留     | 103.6% |     100.2% |
| bigram 重合  |  62.5% |      70.2% |
| 首轮成功     |   4/13 |       5/11 |

### 观察

- v2 提高了 bigram（62.5% → 70.2%），长度更接近原文（103.6% → 100.2%）；
- 代价是降分变弱（0.92 → 1.82），但仍 0 条变差、0 空输出；
- 1 条新增事实，需要事实修复 / 质量门兜底；
- 2 条 Codex 调用超时，与提示词无关；
- 当前 DeepSeek 与 ChatGPT 编辑契约都已加入「最小编辑 / 至少保留 70% 表达」。

## 5. 建议的后续

1. 用 C-ReD 的 200 组问题 + 人类回答，批量生成 GPT-6.3 Astra 回答，形成完整三元组；
2. 把「GPT-6.3 Astra」作为独立 provider/profile，不要混入 DeepSeek 语料；
3. 代码层加 bigram 质量门与事实修复，不只依赖提示词；
4. 与 HC3 的 ChatGPT 子集做对照，区分「模型差异」与「提示词差异」。
