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
5. **评测**：标注 JSONL 语料输出混淆矩阵、准确率与目标对照，提示词包升级后可对比效果。

## 提供方

DeepSeek 与 ChatGPT 的默认语言、主要 AI 味与参数能力不同，因此提示词包按提供方分目录、独立演进；共享代码只包含接口与拼装工具。

|            | DeepSeek                                                                                                                              | ChatGPT                                                                             |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 默认语言   | 中文（zh）                                                                                                                            | 英文（en）                                                                          |
| 提示词重点 | 中文结构性 AI 腔、数值约束、去客服腔                                                                                                  | 英文助手套话、plain prose、无开场 / 收尾、句长变化                                  |
| 采样参数   | `thinking: disabled`、分场景 `temperature`（chat 1.1 / post 1.0 / reply 0.95 / long-form 0.9 / thought 0.85）；不设 `top_p` / penalty | `reasoning_effort`（minimal）、`verbosity`（low）、`max_tokens`；不设 `temperature` |
| 文风基线   | 基于真实 DeepSeek 输出实测：平均句长 23.8 字 → 目标 ≤18                                                                               | 初始目标，后续用真实语料标定                                                        |

提示词细节见 [`docs/prompt-packs.md`](docs/prompt-packs.md)，模型配置见 [`docs/providers.md`](docs/providers.md)。

## 评测

语料为 JSONL，每行一条：

```json
{
  "id": "zh-ai-001",
  "text": "总的来说，这是一段充满温度的对话。",
  "label": "ai",
  "provider": "deepseek",
  "language": "zh",
  "scene": "chat"
}
```

```bash
pnpm raf -- eval tests/fixtures/corpus/benchmark.jsonl --provider deepseek
pnpm raf -- eval tests/fixtures/corpus/chatgpt.jsonl --provider chatgpt --json
```

输出检测准确率、AI / human 平均分与混淆矩阵；准确率低于 `--min-accuracy`（默认 `0.8`）时退出码 1。详见 [`docs/evaluation.md`](docs/evaluation.md)。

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
