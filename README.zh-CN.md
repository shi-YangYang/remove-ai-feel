# remove-ai-feel

![remove-ai-feel Banner](docs/assets/banner.svg)

[![License: MIT](https://img.shields.io/badge/license-MIT-22c55e.svg)](LICENSE)
[![Node.js >= 24](https://img.shields.io/badge/node-%3E%3D24-339933?logo=node.js&logoColor=white)](package.json)
[![pnpm 12](https://img.shields.io/badge/pnpm-12-F69220?logo=pnpm&logoColor=white)](pnpm-workspace.yaml)
[![CI](https://github.com/shi-YangYang/remove-ai-feel/actions/workflows/ci.yml/badge.svg)](.github/workflows/ci.yml)

让 DeepSeek 与 ChatGPT 说人话：提供方专属提示词包 + 确定性检测 + 出站清洗 + 编辑提示词改写 + 质量门 + 评测。

[English](README.md)

## 目录

- [安装](#安装)
- [用法](#用法)
- [工作原理](#工作原理)
- [提供方](#提供方)
- [评测](#评测)
- [API](#api)
- [贡献](#贡献)
- [许可证](#许可证)

## 安装

需要 Node.js ≥ 24、pnpm ≥ 12。从源码安装：

```bash
git clone git@github.com:shi-YangYang/remove-ai-feel.git
cd remove-ai-feel
pnpm install
```

运行类型检查、格式检查与测试：

```bash
pnpm check        # typecheck + format:check + test
```

## 用法

### 命令行

所有离线命令都不需要 API 密钥。`pnpm raf` 等价于 `node packages/cli/src/index.ts`。

```bash
# 从文件或 stdin 检测 AI 味
pnpm raf -- lint draft.txt --provider deepseek
pbpaste | pnpm raf -- lint --provider chatgpt --json

# 结构指标、文风评分与目标对照
pnpm raf -- score draft.txt --provider deepseek

# 去除 Markdown、emoji、旁白、助手套话
pnpm raf -- clean draft.txt

# 预览某提供方在特定场景下使用的完整提示词与采样参数
pnpm raf -- prompt --provider deepseek --scene chat --topic "回复朋友约饭" --json

# 查看提示词包、默认模型、环境变量与各场景参数
pnpm raf -- providers

# 在标注语料上评测检测效果
pnpm raf -- eval tests/fixtures/corpus/external/cred/deepseek-qa-benchmark.jsonl --provider deepseek
```

真实模型改写需要密钥并产生 API 费用：用编辑提示词改写，干净文本跳过，空输出 / 原样返回恢复一次，低保真修复一次；默认不做风格重试：

```bash
cp .env.example .env     # 填入 DEEPSEEK_API_KEY 或 OPENAI_API_KEY
pnpm raf -- rewrite draft.txt --provider deepseek --scene chat
pnpm raf -- rewrite --provider chatgpt --language en --dry-run   # 只预览，不联网
```

### 作为库使用

```ts
import { cleanOutbound, detectAiFlavor, lintSpeech } from '@remove-ai-feel/core';

const report = detectAiFlavor('不是因为你不够努力，而是因为方法不对。', {
  provider: 'deepseek',
});
// report.score: 0–100 分，report.verdict: 'human' | 'mild' | 'ai'
// report.hits: [{ ruleId: 'negation-parallel', name: '否定平行（不是…而是…）', ... }]

const cleaned = cleanOutbound('**总结**：很高兴为您服务，希望有帮助！😄');
const issues = lintSpeech('首先，我们需要明确目标；其次，拆解步骤。', {
  maxChars: 80,
  provider: 'deepseek',
});
```

```ts
import { buildHumanizePrompt } from '@remove-ai-feel/prompts';

const prompt = buildHumanizePrompt({
  provider: 'deepseek',
  scene: 'chat',
  language: 'zh',
  topic: '回复朋友约饭',
  persona: '说话短、有点懒，不解释',
  sampleLines: ['行 那明天下午', '我看看啊'],
});
// prompt.system: DeepSeek 常驻契约 + 反模式 + chat 场景约束
// prompt.parameters: { temperature: 1.1, thinking: 'disabled', ... }
```

```ts
import { createDeepSeekClient, rewriteText } from '@remove-ai-feel/rewriter';

const client = createDeepSeekClient(); // 读取 DEEPSEEK_API_KEY / base URL / model
const result = await rewriteText({
  provider: 'deepseek',
  scene: 'chat',
  text: '总的来说，这是一段充满温度的对话，希望对你有所帮助。',
  client,
});
// result.text: 改写后的文本
// result.attempts / result.styleRetries / result.issues / result.aiFlavor / result.qualityGateApplied
```

可运行示例（检测清洗、提示词预览、假客户端重写）见 [`examples/`](examples/README.md)。

## 工作原理

本项目把「生成前提示词约束 + 生成后确定性检测 + 编辑 + 质量门 + 评测」组合起来：

1. **提示词包**：每个提供方有独立的常驻文风契约、反模式、场景约束与采样参数。改写使用独立的编辑契约 v2：最小编辑，至少保留原文 70% 表达，长度 90–110%，不新增事实与例子。
2. **确定性检测（零 token）**：中英 AI 腔规则 + 结构指标（句长、短句率、逗号密度、问句、重复开头、破折号 / 列表 / 加粗），支持引号内豁免、密度归一化与 0–100 分。
3. **出站清洗**：去除 Markdown、emoji、旁白 / 动作、助手开场与收尾、客服套话、句末句号，不改变事实。
4. **有界编辑 + 质量门**：改写由编辑提示词完成。默认不做风格重试；空输出 / 原样返回恢复一次，低保真 / 事实缺失修复一次；改写后 AI 分不低于原文时回退原文（`no_improvement`）。正常 1 次模型调用，最多 3 次。
5. **确定性事实检查**：对比数字、百分比、日期、引号专名与大写缩写；缺失或新增触发一次修复，并记录 `fact_loss` / `fact_gain`。
6. **评测**：`pnpm benchmark` 批量运行标注 JSONL 语料，输出混淆矩阵、分组指标与确定性 JSON / Markdown 报告，提示词包升级后可对比效果。

## 提供方

DeepSeek 与 ChatGPT 的默认语言、主要 AI 味与参数能力不同，因此提示词包按提供方分目录、独立演进；共享代码只包含接口与拼装工具。

|            | DeepSeek                                                                                                                              | ChatGPT                                                                             |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 默认语言   | 中文（zh）                                                                                                                            | 英文（en）                                                                          |
| 提示词重点 | 中文结构性 AI 腔、数值约束、去客服腔                                                                                                  | 英文助手套话、plain prose、无开场 / 收尾、句长变化                                  |
| 采样参数   | `thinking: disabled`、分场景 `temperature`（chat 1.1 / post 1.0 / reply 0.95 / long-form 0.9 / thought 0.85）；不设 `top_p` / penalty | `reasoning_effort`（minimal）、`verbosity`（low）、`max_tokens`；不设 `temperature` |

提示词细节见 [`docs/prompt-packs.md`](docs/prompt-packs.md)，模型配置见 [`docs/providers.md`](docs/providers.md)。

## 改写模型

| 路径          | 模型                                               | 说明                               |
| ------------- | -------------------------------------------------- | ---------------------------------- |
| DeepSeek API  | `deepseek-v4.1-flash`（1214 快照）                 | 默认 API 路径；编辑提示词 + 质量门 |
| GPT-6.3 Astra | `gpt-6.3-astra`，Codex CLI，`reasoning_effort=low` | 直接改写；不用 Flash 预生成        |

GPT-6.3 路径通过 Codex CLI 运行，不用 Flash 预生成或预改写。两条路径共用编辑契约与代码层质量 / 事实门。

## 多模型矩阵

模型提示词工程统一放在 `packages/prompts/src/models/<family>/<version>/prompt.ts`，共享编辑规则在 `models/shared.ts`；每个型号保留自己的规则、API 模型 id 与参数。

| 家族     | 型号                                                                      |
| -------- | ------------------------------------------------------------------------- |
| GLM      | `glm-5.4`、`glm-5.3`、`glm-5.3-flash`                                     |
| DeepSeek | `deepseek-v4.1-flash-1214`、`deepseek-v4.1-flash-1017`、`deepseek-v4-pro` |
| Qwen     | `qwen4-max`、`qwen3.8-max`、`qwen3.8-flash`、`qwen3.7-plus`               |
| MiniMax  | `minimax-m3`                                                              |
| ChatGPT  | `gpt-6-luna`、`gpt-5.6-luna`                                              |

Ali 订阅提供 GLM、DeepSeek、Qwen；OpenCode Go 提供 GLM-5.3-Flash、MiniMax、GPT。13 个型号都已真实调用；2 题矩阵共 26 次调用，HTTP 26/26 成功、1 条空输出（GLM-5.4）。说明见 [`docs/models.md`](docs/models.md)，结果见 [`reports/model-matrix.md`](reports/model-matrix.md)。

### 跑分总榜

每个型号取 5 道公共题（按来源分层）：先生成普通 AI 回答作为基线，再用该型号自己的编辑提示词改写。0–100 分由 45% AI 腔降幅、20% 长度保真、20% bigram、15% 事实保真组成；空输出 / 失败记 0。

| 家族     | 基线 | 型号规则优化后 |
| -------- | ---: | -------------: |
| GLM      | 42.5 |       **88.1** |
| DeepSeek | 37.1 |       **65.4** |
| Qwen     | 49.9 |       **97.3** |
| MiniMax  | 60.9 |       **83.4** |
| ChatGPT  | 55.4 |       **97.7** |

![模型跑分总榜](docs/assets/eval-models.zh.svg)

**判定规则：完整的 5 题跑分 ≥90 视为达标，不再继续改提示词；低于 90 才继续优化。** 含 GPT-6.3 Astra 100 题批量分、1200 题当前快照有效题数的全模型表见 [`reports/model-scoreboard-all.md`](reports/model-scoreboard-all.md)。

总榜：[`reports/model-scoreboard.md`](reports/model-scoreboard.md)。家族明细：[`reports/family-glm.md`](reports/family-glm.md)、[`family-deepseek.md`](reports/family-deepseek.md)、[`family-qwen.md`](reports/family-qwen.md)、[`family-minimax.md`](reports/family-minimax.md)、[`family-chatgpt.md`](reports/family-chatgpt.md)。评分说明：[`docs/model-scoring.md`](docs/model-scoring.md)。

```bash
corepack pnpm models:score -- --family qwen --limit 100
corepack pnpm models:merge
```

公共数据集为 **1,200 条真实问题 + 真人回复**（HC3，CC BY-SA 4.0），finance / medicine / open_qa / reddit_eli5 / wiki_csai 五个来源各 240 条，不含模型回答，所有模型版本共用：[`datasets/public-qa/questions-human.jsonl`](datasets/public-qa/questions-human.jsonl)、[`NOTICE.md`](datasets/public-qa/NOTICE.md)。

```bash
corepack pnpm models                 # 列出模型家族 / 型号
corepack pnpm models:real -- --limit 2   # 用公共数据集真实调用
```

## 评测

评测遵循 **DREP v1.1**（De-AI Rewrite Evaluation Protocol）：数据集定义、配置冻结、改写指标、规则覆盖自查、保真检查与产物记录。完整协议见 [`docs/evaluation-protocol.md`](docs/evaluation-protocol.md)。

### 数据集

评测语料为 [C-ReD](https://github.com/HeraldofLight/C-ReD)（ACL 2026 Findings）问答领域的 **DeepSeek 专用子集**：

| 项目                                  | 数量 |
| ------------------------------------- | ---: |
| 问题 / DeepSeek 回答 / 人类回答三元组 |  200 |
| DeepSeek-V3 三元组                    |  100 |
| DeepSeek-R1 三元组                    |  100 |
| benchmark 行数（AI + human）          |  400 |
| GPT-6.3 Astra 问答三元组（独立）      |   20 |

![C-ReD DeepSeek Q&A 评测集](docs/assets/eval-cred-dataset.zh.svg)

数据集中的回答由 **DeepSeek-V3** 和 **DeepSeek-R1** 生成；改写实验使用的是**编辑提示词 + `deepseek-v4.1-flash`（1214 快照）**。数据生成模型与改写栈不是同一个，结果描述的是**提示词 + 改写器**的效果，不代表 V3 / R1 的回答质量。

文件：[`deepseek-qa-triples.jsonl`](tests/fixtures/corpus/external/cred/deepseek-qa-triples.jsonl)、[`deepseek-qa-benchmark.jsonl`](tests/fixtures/corpus/external/cred/deepseek-qa-benchmark.jsonl)。来源、抽样与引用见 [`CRED-NOTICE.md`](tests/fixtures/corpus/external/cred/CRED-NOTICE.md)。

### 协议

- `pnpm benchmark` 评测 400 行 benchmark，输出 [`reports/benchmark.json`](reports/benchmark.json) 与 [`reports/benchmark.md`](reports/benchmark.md)：accuracy、precision、recall、FPR、分数分布、混淆矩阵与分组指标。
- 改写评测用同一批 C-ReD 问题与 DeepSeek 回答作为输入，统计改写前后 AI 腔分数、句子结构、长度保留率与字符 bigram 重合率，并保留每条样本。
- 干净文本跳过；低于保真阈值的改写执行一次修复；可选 `--fallback-model` 作为独立条件记录。

### 实测结果

在 50 条 C-ReD DeepSeek Q&A 回答上做真实改写（DeepSeek-V3 生成 25 条 + DeepSeek-R1 生成 25 条；改写栈为编辑提示词 + `deepseek-v4.1-flash`（1214 快照），2026-12-21）：

| 指标               |      全部 50 条 | 有 AI 腔子集（13） |
| ------------------ | --------------: | -----------------: |
| AI 腔平均分        | 2.34 → **0.80** |    9.00 → **3.08** |
| 下降 / 原样 / 变差 |      9 / 41 / 0 |          9 / 4 / 0 |
| 质量门回退         |               4 |                  4 |
| 长度保留率         |           99.5% |              98.0% |
| 字符 bigram 重合率 |           98.6% |              94.6% |

![13 条有 AI 腔回答的改写效果](docs/assets/eval-rewrite.zh.svg)

![保真：长度保留与 bigram 重合](docs/assets/eval-fidelity.zh.svg)

37 条干净回答零模型调用跳过，13 条有 AI 腔回答改写。编辑提示词保留原文结构与事实；默认 `maxRetries=0` 不做风格重试，质量门在分数未下降时回退原文，空输出 / 原样返回恢复一次，低保真改写执行一次修复。逐条指标见 [`reports/cred-qa-rewrite-1214.json`](reports/cred-qa-rewrite-1214.json)、[`reports/cred-qa-rewrite-1214.md`](reports/cred-qa-rewrite-1214.md)。

### GPT-6.3 Astra 实测（v2 提示词）

独立运行：v2 最小编辑提示词 + `gpt-6.3-astra`，Codex CLI `reasoning_effort=low`，不用 Flash 预生成。13 条有 AI 腔的 C-ReD 回答中 11 条有效。

| 指标               | GPT-6.3 Astra v2 |
| ------------------ | ---------------: |
| AI 腔平均分        |  8.73 → **1.82** |
| 下降 / 原样 / 变差 |       11 / 0 / 0 |
| 长度保留率         |           100.2% |
| 字符 bigram 重合率 |            70.2% |
| 空输出             |                0 |
| 事实缺失 / 新增    |            0 / 1 |
| 首轮成功           |           5 / 11 |

报告：[`reports/gpt63-prompt-v2.md`](reports/gpt63-prompt-v2.md)。数据种子：[`gpt63-astra-qa-triples.jsonl`](tests/fixtures/corpus/external/gpt6-astra/gpt63-astra-qa-triples.jsonl)。调研：[`docs/research/gpt-6-astra.md`](docs/research/gpt-6-astra.md)。

### 复现

```bash
pnpm benchmark
pnpm raf -- eval tests/fixtures/corpus/external/cred/deepseek-qa-benchmark.jsonl --provider deepseek
```

## API

- `@remove-ai-feel/core`：检测、清洗、结构指标、评分、lint（纯函数、零依赖）。
- `@remove-ai-feel/prompts`：提供方提示词包、场景约束、提示词构建。
- `@remove-ai-feel/rewriter`：DeepSeek / ChatGPT 客户端、编辑改写管线、质量与事实门。
- `@remove-ai-feel/cli`：`remove-ai-feel` / `raf` 命令行。

完整导出与签名见 [`docs/api.md`](docs/api.md)；架构与目录职责见 [`docs/architecture.md`](docs/architecture.md)；检测规则与评分见 [`docs/detection-rules.md`](docs/detection-rules.md)。

## 贡献

问题与 Bug 欢迎通过 GitHub Issues 反馈。Pull Request 以 `dev` 为开发分支、`main` 为发布分支。

提交 PR 前请执行：

```bash
pnpm typecheck
pnpm test
pnpm format:check
```

请保持 Pull Request 聚焦，并遵循 Conventional Commits 格式。

## 许可证

[MIT](LICENSE) © 2026 小洋
