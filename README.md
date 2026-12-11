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

The goal is **de-AI rewriting**, not AI-text provenance detection. Detection is kept as an auxiliary self-check for surface AI tells.

### Real-text rewrite check (C-ReD)

Inputs are 50 DeepSeek-V3 texts from the open-source Chinese benchmark [C-ReD](https://github.com/HeraldofLight/C-ReD) (ACL 2026 Findings), 10 each from composition, news, film review, paper and Q&A, paired with human answers to the same prompts. Clean texts (AI-flavor score ≤ 2 and no lint issues) are left untouched; only AI-flavored texts are rewritten. The pipeline also runs a fidelity repair pass when the rewrite keeps less than 75% of the original length or less than 30% of its character bigrams.

| Metric                       | All 50 texts | AI-flavored subset (17) | Human reference |
| ---------------------------- | -----------: | ----------------------: | --------------: |
| Mean AI-flavor score         |  2.48 → 1.64 |         **7.18 → 4.41** |               — |
| Improved / unchanged / worse |  10 / 38 / 2 |              10 / 7 / 0 |               — |
| Mean sentence length (chars) |  35.4 → 31.9 |                       — |            41.7 |
| Short-sentence ratio         |  0.6% → 1.7% |                       — |            1.6% |
| Length retained              |        94.6% |                     89% |               — |
| Character-bigram overlap     |        82.2% |                     60% |               — |

26/50 inputs were already clean and skipped (zero model calls); 7 rewrites triggered the fidelity repair. The 2 worse cases are short news items whose AI score rose by 2–3 points; the rewrite is not applied blindly to every text.

With `--fallback-model deepseek-v4-pro`, the same run drops the AI-flavored subset from 7.18 to **1.12** (16/17 improved, 0 worse), but content retention falls to 85% length and 39% bigram overlap, and 10 rewrites end below the fidelity threshold. The fallback is a quality/cost trade-off, not a free win.

C-ReD has no explicit license, so its raw texts are **not bundled** in this repository; the numbers above are aggregate results from a local evaluation. Method and citation: [`docs/research/cred-rewrite-eval.md`](docs/research/cred-rewrite-eval.md).

### Auxiliary: rule-coverage detection

The rule detector is a style checker, not a general AIGC detector. On the 60-sample hand-curated DeepSeek corpus it reaches 100% by construction:

![Detection benchmark on the annotated DeepSeek test set](docs/assets/eval-deepseek.svg)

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

This corpus is a rule-coverage set, not a sample of real-world model traffic. On C-ReD's 10,982 DeepSeek-V3 texts the same rules detect 1 AI sample (0.009%) with 28/10,997 human false positives (0.25%): they do not generalize to arbitrary AI text. Full metrics and corpus schema: [`reports/benchmark.md`](reports/benchmark.md) and [`docs/evaluation.md`](docs/evaluation.md).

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
