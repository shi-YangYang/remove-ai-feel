# remove-ai-feel

![remove-ai-feel Banner](docs/assets/banner.svg)

[![License: MIT](https://img.shields.io/badge/license-MIT-22c55e.svg)](LICENSE)
[![Node.js >= 24](https://img.shields.io/badge/node-%3E%3D24-339933?logo=node.js&logoColor=white)](package.json)
[![pnpm 12](https://img.shields.io/badge/pnpm-12-F69220?logo=pnpm&logoColor=white)](pnpm-workspace.yaml)
[![CI](https://github.com/shi-YangYang/remove-ai-feel/actions/workflows/ci.yml/badge.svg)](.github/workflows/ci.yml)

让 DeepSeek 与 ChatGPT 说人话：提供方专属提示词包 + 确定性检测 + 出站清洗 + 一次重写 + 评测。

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

需要 Node.js ≥ 24、pnpm ≥ 12。当前以源码方式开发使用，尚未发布 npm 包：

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
pnpm raf -- eval tests/fixtures/corpus/benchmark.jsonl --provider deepseek
```

真实模型改写需要密钥并产生 API 费用：先生成、清洗、检测，仍不达标时最多重写一次：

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
// result.attempts / result.styleRetries / result.issues / result.aiFlavor
```

可运行示例（检测清洗、提示词预览、假客户端重写）见 [`examples/`](examples/README.md)。

## 工作原理

本项目把「生成前提示词约束 + 生成后确定性检测 + 一次重写 + 评测」组合起来：

1. **提示词包（生成前）**：每个提供方有独立的常驻文风契约、反模式、场景数值约束与采样参数。DeepSeek 侧重中文结构习惯（每句 3–22 字、至少 1 句 ≤8 字、逗号 ≤1/句、句末不加「。」）；ChatGPT 侧重英文助手套话与格式装饰。
2. **确定性检测（零 token）**：中英 AI 腔规则 + 结构指标（句长、短句率、逗号密度、问句、重复开头、破折号 / 列表 / 加粗），支持引号内豁免、密度归一化与 0–100 分。
3. **出站清洗**：去除 Markdown、emoji、旁白 / 动作、助手开场与收尾、客服套话、句末句号，不改变事实。
4. **最多重写一次**：清洗后仍不满足场景 lint 时，把具体问题交给模型重写一次（`styleRetries`），仍不达标则返回最后一次结果，不无限循环。
5. **评测**：`pnpm benchmark` 批量运行标注 JSONL 语料，输出混淆矩阵、分组指标与确定性 SVG 结果图，提示词包升级后可对比效果。

## 提供方

DeepSeek 与 ChatGPT 的默认语言、主要 AI 味与参数能力不同，因此提示词包按提供方分目录、独立演进；共享代码只包含接口与拼装工具。

|            | DeepSeek                                                                                                                              | ChatGPT                                                                             |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 默认语言   | 中文（zh）                                                                                                                            | 英文（en）                                                                          |
| 提示词重点 | 中文结构性 AI 腔、数值约束、去客服腔                                                                                                  | 英文助手套话、plain prose、无开场 / 收尾、句长变化                                  |
| 采样参数   | `thinking: disabled`、分场景 `temperature`（chat 1.1 / post 1.0 / reply 0.95 / long-form 0.9 / thought 0.85）；不设 `top_p` / penalty | `reasoning_effort`（minimal）、`verbosity`（low）、`max_tokens`；不设 `temperature` |

提示词细节见 [`docs/prompt-packs.md`](docs/prompt-packs.md)，模型配置见 [`docs/providers.md`](docs/providers.md)。

## 评测

目标是**去 AI 味改写**，不是判断文本作者身份。检测器只作为 AI 腔表面特征的自查工具保留。

### 真实文本改写检查（C-ReD）

输入为开源中文基准 [C-ReD](https://github.com/HeraldofLight/C-ReD)（ACL 2026 Findings）中 50 条 DeepSeek-V3 文本，覆盖作文、新闻、影评、论文、问答五个领域（各 10 条），并配有同题人类回答。对已经像人的文本（AI 腔分数 ≤ 2 且无 lint 问题）直接跳过，只改写有 AI 腔的文本；改写后若长度低于原文 75% 或字符 bigram 重合低于 30%，再执行一次保真修复。

| 指标               |  全部 50 条 | 有 AI 腔子集（17） | 人类同题参考 |
| ------------------ | ----------: | -----------------: | -----------: |
| AI 腔平均分        | 2.48 → 1.64 |    **7.18 → 4.41** |            — |
| 下降 / 原样 / 变差 | 10 / 38 / 2 |         10 / 7 / 0 |            — |
| 平均句长（字）     | 35.4 → 31.9 |                  — |         41.7 |
| 短句占比           | 0.6% → 1.7% |                  — |         1.6% |
| 长度保留率         |       94.6% |                89% |            — |
| 字符 bigram 重合率 |       82.2% |                60% |            — |

50 条中 26 条本来已经干净、直接跳过（零模型调用）；7 条改写触发保真修复。2 条变差的是短新闻，AI 分反而升了 2–3 分；不是所有文本都适合盲目改写。

加上 `--fallback-model deepseek-v4-pro` 后，同一批有 AI 腔子集从 7.18 降到 **1.12**（16/17 下降、0 变差），但内容保留降到长度 85%、bigram 39%，10 条改写低于保真阈值。fallback 是「质量换成本 / 细节」的取舍，不是免费提升。

C-ReD 没有显式许可证，因此原始文本**不随仓库分发**；以上是本地评测的聚合结果。方法与引用见 [`docs/research/cred-rewrite-eval.md`](docs/research/cred-rewrite-eval.md)。

### 辅助：规则覆盖检测

规则检测器是文风自查工具，不是通用 AIGC 检测器。在 60 条人工标注 DeepSeek 语料上，它按构造达到 100%：

![人工标注 DeepSeek 测试集检测结果](docs/assets/eval-deepseek.svg)

| 指标       | 结果                                |
| ---------- | ----------------------------------- |
| 准确率     | 100%                                |
| 精确率     | 100%                                |
| AI 检出率  | 100%                                |
| 人类误报率 | 0%                                  |
| F1         | 100%                                |
| 平均分     | AI 74.23 / human 1.67               |
| AI 样本    | 30 条全部检出（24 `ai` + 6 `mild`） |
| 人类样本   | 30 条全部判为 human，0 误报         |

```bash
pnpm benchmark   # 重新生成 reports/benchmark.json、reports/benchmark.md 与上图
```

该语料是规则覆盖测试集，不是真实模型流量。把它放到 C-ReD 的 10,982 条 DeepSeek-V3 文本上，同样规则只检出 1 条 AI（0.009%），人类误报 28/10,997（0.25%）：它不具备通用 AIGC 检测能力。完整指标与语料格式见 [`reports/benchmark.md`](reports/benchmark.md) 与 [`docs/evaluation.md`](docs/evaluation.md)。

单份语料的快速检查仍可使用：

```bash
pnpm raf -- eval <corpus.jsonl> --provider deepseek
```

## API

- `@remove-ai-feel/core`：检测、清洗、结构指标、评分、lint（纯函数、零依赖）。
- `@remove-ai-feel/prompts`：提供方提示词包、场景约束、提示词构建。
- `@remove-ai-feel/rewriter`：DeepSeek / ChatGPT 客户端与「一次重写」管线。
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
