# remove-ai-feel

![remove-ai-feel banner](docs/assets/banner.svg)

[![License: MIT](https://img.shields.io/badge/license-MIT-22c55e.svg)](LICENSE)
[![Node.js >= 24](https://img.shields.io/badge/node-%3E%3D24-339933?logo=node.js&logoColor=white)](package.json)
[![pnpm 12](https://img.shields.io/badge/pnpm-12-F69220?logo=pnpm&logoColor=white)](pnpm-workspace.yaml)
[![CI](https://github.com/shi-YangYang/remove-ai-feel/actions/workflows/ci.yml/badge.svg)](.github/workflows/ci.yml)

De-AI prompt packs, detection, cleanup and bounded rewriting for DeepSeek, GPT and other LLMs.

[简体中文](README.zh-CN.md)

## Table of Contents

- [Install](#install)
- [Usage](#usage)
- [How It Works](#how-it-works)
- [Models](#models)
- [Evaluation](#evaluation)
- [API](#api)
- [Contributing](#contributing)
- [License](#license)

## Install

Requires Node.js ≥ 24 and pnpm ≥ 12. Install from source:

```bash
git clone git@github.com:shi-YangYang/remove-ai-feel.git
cd remove-ai-feel
pnpm install
pnpm check
```

## Usage

All offline commands work without an API key. `pnpm raf` is a shortcut for `node packages/cli/src/index.ts`.

```bash
pnpm raf -- lint draft.txt --provider deepseek
pnpm raf -- clean draft.txt
pnpm raf -- score draft.txt --provider deepseek
pnpm raf -- providers
pnpm raf -- models
pnpm raf -- benchmark
```

Rewrite with a configured model:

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

## How It Works

- **Model prompt engineering** — `packages/prompts/src/models/<family>/<version>/prompt.ts`; each version has its own rules, API model id and parameters.
- **Editor prompt** — minimal-edit rewrite; keeps 70%+ wording, 90–110% length and the original facts.
- **Deterministic detection** — Chinese/English AI-tell rules and structural metrics, 0–100 score.
- **Outbound cleanup** — removes Markdown, emoji, stage directions and assistant boilerplate without changing facts.
- **Quality gate** — no style retries; empty/unchanged output recovers once; low-fidelity or fact-loss edit repairs once; if the score does not improve, the original is returned.
- **Evaluation** — public dataset, baseline generation, model-specific edit, four-part scoring and full per-question records in [`result/`](result/README.md).

## Models

| Family   | Versions                                                                  |
| -------- | ------------------------------------------------------------------------- |
| GLM      | `glm-5.4`, `glm-5.3`, `glm-5.3-flash`                                     |
| DeepSeek | `deepseek-v4.1-flash-1214`, `deepseek-v4.1-flash-1017`, `deepseek-v4-pro` |
| Qwen     | `qwen4-max`, `qwen3.8-max`, `qwen3.8-flash`, `qwen3.7-plus`               |
| MiniMax  | `minimax-m3`                                                              |
| ChatGPT  | `gpt-6-luna`, `gpt-5.6-luna`, `gpt-6.3-astra`                             |

Details: [`docs/models.md`](docs/models.md). GPT-6.3 Astra runs through Codex CLI with `reasoning_effort=low`; dataset requests use 10 questions per call.

## Evaluation

Public dataset: **1,200 real question + human-reply pairs** from HC3 (CC BY-SA 4.0), shared by all model versions — [`datasets/public-qa/questions-human.jsonl`](datasets/public-qa/questions-human.jsonl).

Score: 45% AI-score reduction + 20% length fidelity + 20% bigram overlap + 15% fact fidelity (0–100). A complete 5-question score **≥90 is done — no further prompt changes**.

![Model scoreboard](docs/assets/eval-models.svg)

Per-question results for every model: [`result/raw/`](result/raw). Protocol and commands: [`docs/model-scoring.md`](docs/model-scoring.md). Full scoreboard: [`result/scoreboards/model-scoreboard-all.md`](result/scoreboards/model-scoreboard-all.md).

```bash
corepack pnpm models:score -- --family qwen --limit 100
corepack pnpm models:merge
```

## API

- `@remove-ai-feel/core` — detection, cleaning, metrics, scoring, lint.
- `@remove-ai-feel/prompts` — prompt packs, model version registry, prompt builders.
- `@remove-ai-feel/rewriter` — model clients, editor rewrite pipeline, quality and fact gates.
- `@remove-ai-feel/cli` — `remove-ai-feel` / `raf` command line.

Full API: [`docs/api.md`](docs/api.md). Architecture: [`docs/architecture.md`](docs/architecture.md). Evaluation protocol: [`docs/evaluation-protocol.md`](docs/evaluation-protocol.md).

## Contributing

Questions and bug reports are welcome via GitHub Issues. Pull requests target `dev`; `main` is the release branch. See [`CONTRIBUTING.md`](CONTRIBUTING.md) for repository conventions.

## License

[MIT](LICENSE) © 小洋
