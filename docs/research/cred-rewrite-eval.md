# C-ReD DeepSeek Q&A 子集：评测数据与结果说明

## 目的

仓库的评测数据只保留 **C-ReD `question answer` 领域的 DeepSeek 子集**（decision-010）。早期的人工构造语料、项目自采样输出、HC3 外部样本与五领域小样本改写结果都已删除：它们来源混杂、规模有限，无法作为稳定的对照基线。

本文件说明当前数据集的来源、结构、检测自查结果、改写评测方法与复现方式。所有数字都是「该数据 + 该规则版本」的快照，由 `pnpm benchmark` 重新生成。

## 数据来源与抽样

- 数据集：**C-ReD: A Comprehensive Chinese Benchmark for AI-Generated Text Detection Derived from Real-World Prompts**（ACL 2026 Findings）
- 论文：<https://arxiv.org/abs/2604.11796>
- 仓库：<https://github.com/HeraldofLight/C-ReD>
- 子集文件：`benchmark data/question answer/` 下的
  - `CReD_question_answer_deepseek-v3.csv`
  - `CReD_question_answer_deepseek-r1.csv`
  - `CReD_question_answer_human.csv`

抽样规则（确定性，不按结果挑选）：

1. 按原始 CSV 顺序读取 DeepSeek-V3 / DeepSeek-R1 回答，各取前 100 条；
2. 用 `original_id = human.id` 匹配同题人类回答；无法配对的样本跳过并记录；
3. 原始文本不改写，只做字段重命名与 id 生成；
4. 输出 200 组三元组；每组展开为 AI / human 两行，共 400 行 benchmark。

C-ReD 仓库当前**没有显式 LICENSE**。本仓库只保存 200 组抽样、引用与 [`CRED-NOTICE.md`](../../tests/fixtures/corpus/external/cred/CRED-NOTICE.md)；再分发、商用或衍生使用前请自行核对原仓库 / 论文作者的要求。

## 数据集结构

文件：

```text
tests/fixtures/corpus/external/cred/
├── deepseek-qa-triples.jsonl    # 200 组：question / deepseek_answer / human_answer
├── deepseek-qa-benchmark.jsonl  # 400 行：AI / human 各 200
└── CRED-NOTICE.md               # 来源、抽样、许可证与引用
```

三元组字段：`id`（`cred-qa-<pair_id>`）、`pair_id`（`v3-001…v3-100` / `r1-001…r1-100`）、`question`、`question_title`、`deepseek_answer`、`human_answer`、`generator`（`deepseek-v3` / `deepseek-r1`）、`language`（`zh`）、`source`（`C-ReD/question answer`）、`original_id`。

benchmark 字段：`id`（`cred-qa-<pair_id>-ai` / `-human`）、`text`、`label`（`ai` / `human`）、`provider`（`deepseek`）、`language`（`zh`）、`scene`（`reply`）、`note`（来源 + pair + original_id）。

结构约束：

- 三元组 `id` / `pair_id` 唯一；benchmark 行 `id` 唯一；
- AI / human 行通过 `id` 前缀（`cred-qa-<pair_id>-ai/-human`）与三元组关联，文本分别等于对应的 `deepseek_answer` / `human_answer`；
- 同一 human 回答同题服务 V3 / R1 两条 AI 回答：200 行 human 对应 100 段不同文本；
- AI 文本不重复；human 文本按同题各出现 2 次；
- `provider=deepseek` 表示生成方；human 行只表示评测画像，不是 DeepSeek 生成。

## 检测自查结果（`cred-deepseek-qa`，report-only）

对 400 行逐条运行规则检测器（`provider=deepseek`）：

| 指标                 | 结果    | 说明                           |
| -------------------- | ------- | ------------------------------ |
| 准确率               | 49.50%  | AI / human 各 200 行           |
| 精确率 / F1          | 0 / 0   | 检出样本中无真正 AI 样本       |
| AI 检出率（recall）  | 0.00%   | 200 条 DeepSeek 回答不命中规则 |
| human 误报率（FPR）  | 1.00%   | 200 条人类回答中 2 条被判 mild |
| 平均 AI 腔分         | 2.88    | AI 行                          |
| 平均人类文本分       | 3.72    | human 行                       |
| 混淆矩阵（ai 行）    | 200/0/0 | human / mild / ai              |
| 混淆矩阵（human 行） | 198/2/0 | human / mild / ai              |

解读：

- 规则型检测器在真实社区问答文本上几乎不命中 DeepSeek 回答，说明它只能做「显式 AI 腔表面特征」自查，不是通用 AIGC 检测器；
- 低 recall 不影响改写主任务：改写仍按检测结果决定是否处理，但评测结论不宣称检测能力；
- 该数据集在 `eval/benchmark.config.json` 中为 `gate: false`（report-only），避免把真实数据的低指标变成 CI 失败；报告仍完整写出指标与混淆矩阵。

## 改写评测方法与阈值

- **输入**：C-ReD 三元组中的 DeepSeek-V3 / R1 回答；同题 human 回答只作为结构与节奏参考，不参与改写。
- **改写栈**：编辑提示词 + `deepseek-v4.1-flash-1017`（含空输出 / 保真兜底）。数据生成模型（V3 / R1）与改写栈不同，结果描述**提示词 + 改写器**，不代表 V3 / R1 的回答质量。
- **管线**：`rewriteText` 执行「检测 → 清洗 → 一次 lint 重写」；AI 腔分数 ≤ 2 且无 lint 问题时跳过（零模型调用），避免把已经像人的文本改出新 AI 腔。
- **保真修复**：改写后长度 < 75% 或字符 bigram 重合 < 30% 时，追加一次保真修复调用；修复提示明确「长度至少 75%、重合至少 30%、补回被删细节」。
- **原样返回**：首次输出与原文完全相同时，带「从头重写、开头必须不同、保留细节与结尾、长度不少于原文 70%」提示重试一次。
- **可选 fallback**：`--fallback-model` 在主模型原样返回或分数未降时用备用模型从原文再改一次，取 AI 分更低者；默认不启用。
- **指标**：改写前后 AI 腔均分、平均句长、短句占比、长度保留率、字符 bigram 重合率、lint 通过率、原样 / 空输出 / 失败数。
- **产物**：改写需要真实模型调用，结果只写本地报告（默认 `samples/rewrite/real-rewrite.*`），**不提交仓库**；仓库不保留自采样或改写结果数据集。采样输出默认写入 `samples/`，已被 `.gitignore` 忽略。

早期基于五领域小样本的改写数字已随语料与提示词更新删除，不再作为当前结论；如需数值，按 [`docs/evaluation-protocol.md`](../evaluation-protocol.md) 在本地重新运行并记录模型、日期、参数与全部失败样本。

## 复现

```bash
# 检测自查（离线、确定性、report-only）
pnpm benchmark

# 改写评测（需要密钥；本地运行，输出不提交）
pnpm sample:real --provider deepseek --count 20 --rewrite
```

复现要求：记录 C-ReD 数据版本、抽样规则、模型与日期；遵守原仓库条款，不把完整 C-ReD 或改写输出提交到本仓库。

## 引用

```bibtex
@inproceedings{qing2026CReD,
  title={{C}-{R}e{D}: A Comprehensive Chinese Benchmark for {AI}-Generated Text Detection Derived from Real-World Prompts},
  author={Qing, Chenxi and Wu, Junxi and Liu, Zheng and Qiu, Yixiang and Yu, Hongyao and Chen, Bin and Wu, Hao and Xia, Shu-Tao},
  booktitle={Findings of the Association for Computational Linguistics: ACL 2026},
  pages={42703--42733},
  year={2026}
}
```
