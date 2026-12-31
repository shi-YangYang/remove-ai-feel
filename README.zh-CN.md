# remove-ai-feel

![remove-ai-feel Banner](docs/assets/banner.svg)

[![License: MIT](https://img.shields.io/badge/license-MIT-22c55e.svg)](LICENSE)
[![Node.js >= 24](https://img.shields.io/badge/node-%3E%3D24-339933?logo=node.js&logoColor=white)](package.json)
[![pnpm 12](https://img.shields.io/badge/pnpm-12-F69220?logo=pnpm&logoColor=white)](pnpm-workspace.yaml)
[![CI](https://github.com/shi-YangYang/remove-ai-feel/actions/workflows/ci.yml/badge.svg)](.github/workflows/ci.yml)

面向 DeepSeek、GPT 等模型的去 AI 味提示词包、检测、清洗与改写工具。

[English](README.md)

## 目录

- [安装](#安装)
- [使用](#使用)
- [工作原理](#工作原理)
- [模型](#模型)
- [评测](#评测)
- [API](#api)
- [贡献](#贡献)
- [许可证](#许可证)

## 安装

需要 Node.js ≥ 24、pnpm ≥ 12，从源码安装：

```bash
git clone git@github.com:shi-YangYang/remove-ai-feel.git
cd remove-ai-feel
pnpm install
pnpm check
```

## 使用

所有离线命令都不需要 API 密钥。`pnpm raf` 等价于 `node packages/cli/src/index.ts`。

```bash
pnpm raf -- lint draft.txt --provider deepseek
pnpm raf -- clean draft.txt
pnpm raf -- score draft.txt --provider deepseek
pnpm raf -- providers
pnpm raf -- models
pnpm raf -- benchmark
```

配置模型后改写：

```bash
cp .env.example .env
pnpm raf -- rewrite draft.txt --provider deepseek
pnpm raf -- rewrite --provider chatgpt --language en --dry-run
```

```ts
import { detectAiFlavor, cleanOutbound } from '@remove-ai-feel/core';

const report = detectAiFlavor('不是因为你不够努力，而是因为方法不对。', {
  provider: 'deepseek',
});

const cleaned = cleanOutbound('**总结**：很高兴为您服务，希望有帮助！😄');
```

## 工作原理

- **模型提示词工程** — `packages/prompts/src/models/<family>/<version>/prompt.ts`，每个型号独立规则、API id 与参数。
- **编辑提示词** — 最小编辑；保留 70%+ 表达、90–110% 长度和原文事实。
- **确定性检测** — 中英文 AI 腔规则与结构指标，0–100 分。
- **出站清洗** — 去 Markdown、emoji、旁白和助手套话，不改事实。
- **质量门** — 默认不做风格重试；空输出/原样返回恢复一次；低保真或事实缺失修复一次；分数未下降则回退原文。
- **评测** — 公共数据集、基线回答、型号专属编辑、四项评分，逐题记录在 [`result/`](result/README.md)。

## 模型

| 家族     | 型号                                                                      |
| -------- | ------------------------------------------------------------------------- |
| GLM      | `glm-5.4`、`glm-5.3`、`glm-5.3-flash`                                     |
| DeepSeek | `deepseek-v4.1-flash-1214`、`deepseek-v4.1-flash-1017`、`deepseek-v4-pro` |
| Qwen     | `qwen4-max`、`qwen3.8-max`、`qwen3.8-flash`、`qwen3.7-plus`               |
| MiniMax  | `minimax-m3`                                                              |
| ChatGPT  | `gpt-6-luna`、`gpt-5.6-luna`、`gpt-6.3-astra`                             |

说明见 [`docs/models.md`](docs/models.md)。GPT-6.3 Astra 通过 Codex CLI、`reasoning_effort=low` 运行；数据集请求每次发送 10 道题。

## 评测

公共数据集：**1,200 条真实问题 + 真人回复**，来自 HC3（CC BY-SA 4.0），所有模型版本共用：[`datasets/public-qa/questions-human.jsonl`](datasets/public-qa/questions-human.jsonl)。

评分：45% AI 腔降幅 + 20% 长度保真 + 20% bigram + 15% 事实保真（0–100）。完整的 5 题跑分 **≥90 视为达标，不再改提示词**。

![模型跑分总榜](docs/assets/eval-models.zh.svg)

逐题问答：[`result/raw/`](result/raw)。评分说明：[`docs/model-scoring.md`](docs/model-scoring.md)。总榜：[`result/scoreboards/model-scoreboard-all.md`](result/scoreboards/model-scoreboard-all.md)。

```bash
corepack pnpm models:score -- --family qwen --limit 100
corepack pnpm models:merge
```

## API

- `@remove-ai-feel/core`：检测、清洗、指标、评分、lint。
- `@remove-ai-feel/prompts`：提示词包、模型版本注册表、提示词构建。
- `@remove-ai-feel/rewriter`：模型客户端、编辑改写管线、质量与事实门。
- `@remove-ai-feel/cli`：`remove-ai-feel` / `raf` 命令行。

完整 API：[`docs/api.md`](docs/api.md)；架构：[`docs/architecture.md`](docs/architecture.md)；评测协议：[`docs/evaluation-protocol.md`](docs/evaluation-protocol.md)。

## 贡献

问题与 Bug 反馈请通过 GitHub Issues；PR 指向 `dev`，`main` 为发布分支；目录与命名规范见 [`CONTRIBUTING.md`](CONTRIBUTING.md)。

## 许可证

[MIT](LICENSE) © 小洋
