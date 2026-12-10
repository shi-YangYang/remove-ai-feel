# remove-ai-feel

![remove-ai-feel banner](docs/assets/banner.svg)

[![License: MIT](https://img.shields.io/badge/license-MIT-22c55e.svg)](LICENSE)
[![Node.js >= 24](https://img.shields.io/badge/node-%3E%3D24-339933?logo=node.js&logoColor=white)](package.json)
[![pnpm 12](https://img.shields.io/badge/pnpm-12-F69220?logo=pnpm&logoColor=white)](pnpm-workspace.yaml)
[![CI](https://github.com/shi-YangYang/remove-ai-feel/actions/workflows/ci.yml/badge.svg)](.github/workflows/ci.yml)

Prompt packs, deterministic detection, cleanup and one-shot rewriting that make DeepSeek and ChatGPT sound human.

[简体中文](README.zh-CN.md)

## Table of Contents

- [Install](#install)
- [Usage](#usage)
- [How It Works](#how-it-works)
- [Providers](#providers)
- [Evaluation](#evaluation)
- [API](#api)
- [Contributing](#contributing)
- [License](#license)

## Install

Requires Node.js ≥ 24 and pnpm ≥ 12. The project is currently developed from source; no npm release yet:

```bash
git clone git@github.com:shi-YangYang/remove-ai-feel.git
cd remove-ai-feel
pnpm install
```

Run the test suite and type checks:

```bash
pnpm check        # typecheck + format:check + test
```

## Usage

### CLI

All offline commands work without any API key. `pnpm raf` is a shortcut for `node packages/cli/src/index.ts`.

```bash
# Detect AI flavor from a file or stdin
pnpm raf -- lint draft.txt --provider deepseek
pbpaste | pnpm raf -- lint --provider chatgpt --json

# Structural metrics, style score and target checks
pnpm raf -- score draft.txt --provider deepseek

# Remove Markdown, emoji, stage directions, assistant boilerplate
pnpm raf -- clean draft.txt

# Preview the exact prompt and sampling parameters for a provider
pnpm raf -- prompt --provider deepseek --scene chat --topic "回复朋友约饭" --json

# List prompt packs, default models, env vars and per-scene parameters
pnpm raf -- providers

# Evaluate detection quality on an annotated JSONL corpus
pnpm raf -- eval tests/fixtures/corpus/benchmark.jsonl --provider deepseek
```

Real model rewriting needs a key and incurs API cost. It cleans, detects, and rewrites at most once if the result is still flagged:

```bash
cp .env.example .env     # add DEEPSEEK_API_KEY or OPENAI_API_KEY
pnpm raf -- rewrite draft.txt --provider deepseek --scene chat
pnpm raf -- rewrite --provider chatgpt --language en --dry-run   # preview only, offline
```

### Library

```ts
import { cleanOutbound, detectAiFlavor, lintSpeech } from '@remove-ai-feel/core';

const report = detectAiFlavor('不是因为你不够努力，而是因为方法不对。', {
  provider: 'deepseek',
});
// report.score: number (0–100), report.verdict: 'human' | 'mild' | 'ai'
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
// prompt.system: DeepSeek style contract + anti-patterns + chat constraints
// prompt.parameters: { temperature: 1.1, thinking: 'disabled', ... }
```

```ts
import { createDeepSeekClient, rewriteText } from '@remove-ai-feel/rewriter';

const client = createDeepSeekClient(); // reads DEEPSEEK_API_KEY / base URL / model
const result = await rewriteText({
  provider: 'deepseek',
  scene: 'chat',
  text: '总的来说，这是一段充满温度的对话，希望对你有所帮助。',
  client,
});
// result.text: rewritten text
// result.attempts / result.styleRetries / result.issues / result.aiFlavor
```

Runnable examples (detection, prompt preview, fake-client rewrite) are in [`examples/`](examples/README.md).

## How It Works

The toolkit combines generation-time prompt constraints with post-generation deterministic checks:

1. **Prompt packs (generation-time)**: each provider ships a resident style contract, provider-specific anti-patterns, scene-level numeric constraints and sampling parameters. DeepSeek's pack focuses on Chinese structural habits (`3–22` characters per sentence, at least one ≤ 8 characters, ≤ 1 comma per sentence, no trailing `。`); ChatGPT's pack focuses on English assistant boilerplate and formatting.
2. **Deterministic detector (zero tokens)**: Chinese and English AI-tell rules plus structural metrics (sentence length, short-sentence ratio, comma density, questions, repeated openings, dash/list/bold usage), with quote-content exemption, density normalization and a 0–100 score.
3. **Outbound cleaner**: removes Markdown, emoji, stage directions, assistant preambles/closings, customer-service boilerplate and trailing periods without touching facts.
4. **Rewrite once**: if the cleaned result still fails scenario lint, the pipeline asks the model to rewrite once with the concrete issues attached (`styleRetries`), then returns the last result instead of looping.
5. **Evaluation**: `pnpm benchmark` runs annotated JSONL corpora and writes a confusion matrix, per-scene metrics and a deterministic SVG chart so prompt-pack updates can be compared.

## Providers

DeepSeek and ChatGPT have different default languages, failure modes and parameter capabilities, so their prompt packs live in separate directories and evolve independently. Shared code only contains interfaces and assembly helpers.

|                  | DeepSeek                                                                                                                                     | ChatGPT                                                                               |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Default language | Chinese (`zh`)                                                                                                                               | English (`en`)                                                                        |
| Prompt focus     | Chinese structural AI-tells, numeric constraints, no customer-service tone                                                                   | English assistant boilerplate, plain prose, no preamble/closing, vary sentence length |
| Sampling         | `thinking: disabled`, scene-specific `temperature` (chat 1.1 / post 1.0 / reply 0.95 / long-form 0.9 / thought 0.85); no `top_p` / penalties | `reasoning_effort` (minimal), `verbosity` (low), `max_tokens`; no `temperature`       |

See [`docs/prompt-packs.md`](docs/prompt-packs.md) for prompt content details and [`docs/providers.md`](docs/providers.md) for model configuration.

## Evaluation

![Detection benchmark on the annotated DeepSeek test set](docs/assets/eval-deepseek.svg)

Results on the 60-sample annotated DeepSeek Chinese test set (30 AI / 30 human), generated by `pnpm benchmark`:

| Metric               | Result                                 |
| -------------------- | -------------------------------------- |
| Accuracy             | 100%                                   |
| Precision            | 100%                                   |
| Recall (AI detected) | 100%                                   |
| False positive rate  | 0%                                     |
| F1                   | 100%                                   |
| Mean score           | AI 74.23 / human 1.67                  |
| AI samples           | 30 detected (24 `ai` + 6 `mild`)       |
| Human samples        | 30 classified human, 0 false positives |

```bash
pnpm benchmark   # regenerate reports/benchmark.json, reports/benchmark.md and the chart above
```

The corpus is a hand-curated, annotated rule-coverage test set, not a sample of real-world model traffic: these figures measure agreement with the corpus labels, not generalization to arbitrary text. Full per-scene and per-language metrics, thresholds and corpus schema are in [`reports/benchmark.md`](reports/benchmark.md) and [`docs/evaluation.md`](docs/evaluation.md). This result covers the DeepSeek test set only.

### Real model check

![Real DeepSeek outputs: AI-flavor before and after rewriting](docs/assets/eval-real-rewrite.svg)

To test behavior on non-curated output, 20 responses were sampled from `deepseek-v4.1-flash` with a plain assistant prompt (no style contract) and each was passed through `rewriteText`:

| Metric                  | Before  | After   |
| ----------------------- | ------- | ------- |
| Mean AI-flavor score    | 12.05   | 1.88    |
| Scenario lint pass rate | 40.00%  | 87.50%  |
| Mean sentence length    | 22.9 字 | 20.7 字 |

16 of 20 rewrites succeeded; 4 returned empty output and are recorded as failures (not replaced or hidden). A separate detection check on 30 real outputs vs 30 generic human texts flagged 7/30 model outputs and 0/30 human answers: the rule-based detector is conservative and is not a provenance classifier. Details: [`reports/real-rewrite.md`](reports/real-rewrite.md) and [`reports/benchmark.md`](reports/benchmark.md).

A single-corpus quick check is also available:

```bash
pnpm raf -- eval <corpus.jsonl> --provider deepseek
```

## API

- `@remove-ai-feel/core` — detection, cleaning, metrics, scoring, lint (pure functions, zero dependencies).
- `@remove-ai-feel/prompts` — provider prompt packs, scene constraints, prompt builders.
- `@remove-ai-feel/rewriter` — DeepSeek / ChatGPT clients and the rewrite-once pipeline.
- `@remove-ai-feel/cli` — the `remove-ai-feel` / `raf` command line.

Full export list and signatures: [`docs/api.md`](docs/api.md). Architecture and directory responsibilities: [`docs/architecture.md`](docs/architecture.md). Detection rules and scoring: [`docs/detection-rules.md`](docs/detection-rules.md).

## Contributing

Questions and bug reports are welcome via GitHub Issues. Pull requests are reviewed against `dev`; `dev` is the development branch and `main` is the release branch.

Before opening a PR:

```bash
pnpm typecheck
pnpm test
pnpm format:check
```

Keep pull requests focused and follow the Conventional Commits format.

## License

[MIT](LICENSE) © 2026 小洋
