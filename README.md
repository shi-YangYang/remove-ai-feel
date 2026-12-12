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

Requires Node.js ≥ 24 and pnpm ≥ 12. Install from source:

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
pnpm raf -- eval tests/fixtures/corpus/external/cred/deepseek-qa-benchmark.jsonl --provider deepseek
```

Real model rewriting needs a key and incurs API cost. It edits with the editor prompt, skips clean text, recovers empty/unchanged output once, and repairs low-fidelity edits once; style retries are off by default:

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

1. **Prompt packs (generation-time)**: each provider ships a resident style contract, provider-specific anti-patterns, scene-level constraints and sampling parameters. DeepSeek's pack focuses on Chinese structural habits; ChatGPT's pack focuses on English assistant boilerplate and formatting. Rewriting uses a separate editor contract: keep the original structure and facts, edit only AI-sounding sentences, and return the edited text.
2. **Deterministic detector (zero tokens)**: Chinese and English AI-tell rules plus structural metrics (sentence length, short-sentence ratio, comma density, questions, repeated openings, dash/list/bold usage), with quote-content exemption, density normalization and a 0–100 score.
3. **Outbound cleaner**: removes Markdown, emoji, stage directions, assistant preambles/closings, customer-service boilerplate and trailing periods without touching facts.
4. **Edit with bounded fallbacks**: the editor prompt handles the rewrite. By default there are no style retries; empty or unchanged outputs recover once, and a low-fidelity edit gets one repair pass. The pipeline never loops indefinitely.
5. **Evaluation**: `pnpm benchmark` runs annotated JSONL corpora and writes a confusion matrix, per-scene metrics and deterministic JSON/Markdown reports so prompt-pack updates can be compared.

## Providers

DeepSeek and ChatGPT have different default languages, failure modes and parameter capabilities, so their prompt packs live in separate directories and evolve independently. Shared code only contains interfaces and assembly helpers.

|                  | DeepSeek                                                                                                                                     | ChatGPT                                                                               |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Default language | Chinese (`zh`)                                                                                                                               | English (`en`)                                                                        |
| Prompt focus     | Chinese structural AI-tells, numeric constraints, no customer-service tone                                                                   | English assistant boilerplate, plain prose, no preamble/closing, vary sentence length |
| Sampling         | `thinking: disabled`, scene-specific `temperature` (chat 1.1 / post 1.0 / reply 0.95 / long-form 0.9 / thought 0.85); no `top_p` / penalties | `reasoning_effort` (minimal), `verbosity` (low), `max_tokens`; no `temperature`       |

See [`docs/prompt-packs.md`](docs/prompt-packs.md) for prompt content details and [`docs/providers.md`](docs/providers.md) for model configuration.

## Evaluation

Evaluation follows **DREP v1.1** (De-AI Rewrite Evaluation Protocol): dataset definition, frozen configuration, rewrite metrics, rule-coverage self-check, fidelity checks and recorded artifacts. Full protocol: [`docs/evaluation-protocol.md`](docs/evaluation-protocol.md).

### Dataset

The evaluation corpus is a DeepSeek-only subset of [C-ReD](https://github.com/HeraldofLight/C-ReD) (ACL 2026 Findings), from its question-answer domain:

| Item                                              | Size |
| ------------------------------------------------- | ---: |
| Question / DeepSeek answer / human answer triples |  200 |
| DeepSeek-V3 triples                               |  100 |
| DeepSeek-R1 triples                               |  100 |
| Benchmark rows (AI + human)                       |  400 |

![C-ReD DeepSeek Q&A evaluation set](docs/assets/eval-cred-dataset.svg)

The answers in the dataset were generated by **DeepSeek-V3** and **DeepSeek-R1**. The rewrite experiment uses the **editor prompt** plus **`deepseek-v4.1-flash-1017`** as the rewriting stack. Dataset generator and rewrite stack are different; the results describe the **prompt + rewriter**, not the quality of V3/R1 answers.

Files: [`deepseek-qa-triples.jsonl`](tests/fixtures/corpus/external/cred/deepseek-qa-triples.jsonl), [`deepseek-qa-benchmark.jsonl`](tests/fixtures/corpus/external/cred/deepseek-qa-benchmark.jsonl). Source, sampling and citation: [`CRED-NOTICE.md`](tests/fixtures/corpus/external/cred/CRED-NOTICE.md).

### Protocol

- `pnpm benchmark` evaluates the 400-row benchmark and writes [`reports/benchmark.json`](reports/benchmark.json) and [`reports/benchmark.md`](reports/benchmark.md): accuracy, precision, recall, FPR, score distribution, confusion matrix and per-group metrics.
- Rewrite evaluation uses the same C-ReD questions with DeepSeek answers as input, measures before/after AI-flavor score, sentence structure, length retention and character-bigram overlap, and records every sample.
- Clean text is skipped; rewrites below the fidelity threshold receive one repair pass; optional `--fallback-model` is reported as a separate condition.

### Measured run

A real rewrite run on 50 C-ReD DeepSeek Q&A answers (25 generated by DeepSeek-V3 + 25 by DeepSeek-R1; rewritten with the editor prompt + `deepseek-v4.1-flash-1017`, 2026-12-11):

| Metric                       |          All 50 | AI-flavored subset (13) |
| ---------------------------- | --------------: | ----------------------: |
| Mean AI-flavor score         | 2.34 → **1.52** |         9.00 → **5.85** |
| Improved / unchanged / worse |      6 / 44 / 0 |               6 / 7 / 0 |
| Length retained              |           99.7% |                   98.7% |
| Character-bigram overlap     |           97.2% |                   89.1% |

![Rewrite effect on 13 AI-flavored answers](docs/assets/eval-rewrite.svg)

![Fidelity: length vs bigram overlap](docs/assets/eval-fidelity.svg)

37 clean answers were skipped with zero model calls; 13 AI-flavored answers were edited. The editor prompt keeps the original structure and facts; `maxRetries=0` disables style retries, while empty or unchanged outputs get one recovery call and low-fidelity rewrites get one repair pass. Full per-sample metrics: [`reports/cred-qa-rewrite.json`](reports/cred-qa-rewrite.json), [`reports/cred-qa-rewrite.md`](reports/cred-qa-rewrite.md).

### Reproduce

```bash
pnpm benchmark
pnpm raf -- eval tests/fixtures/corpus/external/cred/deepseek-qa-benchmark.jsonl --provider deepseek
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
