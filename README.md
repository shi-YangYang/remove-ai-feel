# remove-ai-feel

![remove-ai-feel banner](docs/assets/banner.svg)

[![License: MIT](https://img.shields.io/badge/license-MIT-22c55e.svg)](LICENSE)
[![Node.js >= 24](https://img.shields.io/badge/node-%3E%3D24-339933?logo=node.js&logoColor=white)](package.json)
[![pnpm 12](https://img.shields.io/badge/pnpm-12-F69220?logo=pnpm&logoColor=white)](pnpm-workspace.yaml)
[![CI](https://github.com/shi-YangYang/remove-ai-feel/actions/workflows/ci.yml/badge.svg)](.github/workflows/ci.yml)

Prompt packs, deterministic detection, cleanup, editor-prompt rewriting and quality gates that make DeepSeek and ChatGPT sound human.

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
// result.attempts / result.styleRetries / result.issues / result.aiFlavor / result.qualityGateApplied
```

Runnable examples (detection, prompt preview, fake-client rewrite) are in [`examples/`](examples/README.md).

## How It Works

The toolkit combines generation-time prompt constraints with post-generation deterministic checks:

1. **Prompt packs**: each provider ships a resident style contract, provider-specific anti-patterns, scene-level constraints and sampling parameters. Rewriting uses a separate editor contract v2: minimal edits, at least 70% of the original wording retained, length 90–110%, no new facts or examples.
2. **Deterministic detector (zero tokens)**: Chinese and English AI-tell rules plus structural metrics (sentence length, short-sentence ratio, comma density, questions, repeated openings, dash/list/bold usage), with quote-content exemption, density normalization and a 0–100 score.
3. **Outbound cleaner**: removes Markdown, emoji, stage directions, assistant preambles/closings, customer-service boilerplate and trailing periods without touching facts.
4. **Bounded edit + quality gate**: the editor prompt handles the rewrite. By default there are no style retries; empty or unchanged outputs recover once, and a low-fidelity / fact-loss edit gets one repair pass. If the rewritten AI score is not lower than the input, the original text is returned (`no_improvement`). A normal rewrite uses 1 model call; the maximum is 3.
5. **Deterministic fact check**: numbers, percentages, dates, quoted names and uppercase abbreviations are compared before and after; missing or added facts trigger one repair and are reported as `fact_loss` / `fact_gain`.
6. **Evaluation**: `pnpm benchmark` runs annotated JSONL corpora and writes a confusion matrix, per-scene metrics and deterministic JSON/Markdown reports so prompt-pack updates can be compared.

## Providers

DeepSeek and ChatGPT have different default languages, failure modes and parameter capabilities, so their prompt packs live in separate directories and evolve independently. Shared code only contains interfaces and assembly helpers.

|                  | DeepSeek                                                                                                                                     | ChatGPT                                                                               |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Default language | Chinese (`zh`)                                                                                                                               | English (`en`)                                                                        |
| Prompt focus     | Chinese structural AI-tells, numeric constraints, no customer-service tone                                                                   | English assistant boilerplate, plain prose, no preamble/closing, vary sentence length |
| Sampling         | `thinking: disabled`, scene-specific `temperature` (chat 1.1 / post 1.0 / reply 0.95 / long-form 0.9 / thought 0.85); no `top_p` / penalties | `reasoning_effort` (minimal), `verbosity` (low), `max_tokens`; no `temperature`       |

See [`docs/prompt-packs.md`](docs/prompt-packs.md) for prompt content details and [`docs/providers.md`](docs/providers.md) for model configuration.

## Rewrite Models

| Rewrite path  | Model                                              | Notes                                          |
| ------------- | -------------------------------------------------- | ---------------------------------------------- |
| DeepSeek API  | `deepseek-v4.1-flash` (1214 snapshot)              | default API path; editor prompt + quality gate |
| GPT-6.3 Astra | `gpt-6.3-astra`, Codex CLI, `reasoning_effort=low` | direct rewrite; no Flash pre-pass              |

The GPT-6.3 path is run through Codex CLI and does not use Flash to pre-generate or pre-rewrite. Both paths share the editor contract and the code-level quality / fact gates.

## Multi-model matrix

Model prompt engineering lives in one tree, `packages/prompts/src/models/<family>/<version>/prompt.ts`. Shared editor rules live in `models/shared.ts`; every model version keeps its own rules, API id and parameters.

| Family   | Model versions                                                            |
| -------- | ------------------------------------------------------------------------- |
| GLM      | `glm-5.4`, `glm-5.3`, `glm-5.3-flash`                                     |
| DeepSeek | `deepseek-v4.1-flash-1214`, `deepseek-v4.1-flash-1017`, `deepseek-v4-pro` |
| Qwen     | `qwen4-max`, `qwen3.8-max`, `qwen3.8-flash`, `qwen3.7-plus`               |
| MiniMax  | `minimax-m3`                                                              |
| ChatGPT  | `gpt-6-luna`, `gpt-5.6-luna`                                              |

The Ali subscription provides GLM, DeepSeek and Qwen; OpenCode Go provides GLM-5.3-Flash, MiniMax and GPT. All 13 models were called through their real endpoints; the 2-question matrix ran 26 calls with 26/26 HTTP success and 1 empty output (GLM-5.4). See [`docs/models.md`](docs/models.md) and [`reports/model-matrix.md`](reports/model-matrix.md).

### Scoreboard

Each model gets 5 public questions (stratified by source): generate a baseline assistant answer, then rewrite it with that model version's own prompt. The 0–100 score is 45% AI-score drop, 20% length fidelity, 20% bigram, 15% fact fidelity; empty/error rows score 0.

| Family   | Baseline | After per-model rules |
| -------- | -------: | --------------------: |
| GLM      |     42.5 |              **88.1** |
| DeepSeek |     37.1 |              **65.4** |
| Qwen     |     49.9 |              **97.3** |
| MiniMax  |     60.9 |              **83.4** |
| ChatGPT  |     55.4 |              **97.7** |

![Model scoreboard table](docs/assets/eval-models.svg)

**Score rule:** a complete 5-question score **≥90 means done — no further prompt changes**; below 90 stays in optimization. The all-model table (including GPT-6.3 Astra's 100-question batch score and the current 1200-question snapshot valid counts) is in [`reports/model-scoreboard-all.md`](reports/model-scoreboard-all.md).

Full ranking: [`reports/model-scoreboard.md`](reports/model-scoreboard.md). Family details: [`reports/family-glm.md`](reports/family-glm.md), [`family-deepseek.md`](reports/family-deepseek.md), [`family-qwen.md`](reports/family-qwen.md), [`family-minimax.md`](reports/family-minimax.md), [`family-chatgpt.md`](reports/family-chatgpt.md). Protocol: [`docs/model-scoring.md`](docs/model-scoring.md).

```bash
corepack pnpm models:score -- --family qwen --limit 100
corepack pnpm models:merge
```

The shared public dataset is **1,200 real question + human-reply pairs** from HC3 (CC BY-SA 4.0), 240 per source across finance, medicine, open_qa, reddit_eli5 and wiki_csai. It contains no model answers and is shared by every model version: [`datasets/public-qa/questions-human.jsonl`](datasets/public-qa/questions-human.jsonl), [`NOTICE.md`](datasets/public-qa/NOTICE.md).

```bash
corepack pnpm models                 # list model families / versions
corepack pnpm models:real -- --limit 2   # real calls against the public dataset
```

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
| GPT-6.3 Astra Q&A triples (separate)              |   20 |

![C-ReD DeepSeek Q&A evaluation set](docs/assets/eval-cred-dataset.svg)

The answers in the dataset were generated by **DeepSeek-V3** and **DeepSeek-R1**. The rewrite experiment uses the **editor prompt** plus **`deepseek-v4.1-flash`** (1214 snapshot) as the rewriting stack. Dataset generator and rewrite stack are different; the results describe the **prompt + rewriter**, not the quality of V3/R1 answers.

Files: [`deepseek-qa-triples.jsonl`](tests/fixtures/corpus/external/cred/deepseek-qa-triples.jsonl), [`deepseek-qa-benchmark.jsonl`](tests/fixtures/corpus/external/cred/deepseek-qa-benchmark.jsonl). Source, sampling and citation: [`CRED-NOTICE.md`](tests/fixtures/corpus/external/cred/CRED-NOTICE.md).

### Protocol

- `pnpm benchmark` evaluates the 400-row benchmark and writes [`reports/benchmark.json`](reports/benchmark.json) and [`reports/benchmark.md`](reports/benchmark.md): accuracy, precision, recall, FPR, score distribution, confusion matrix and per-group metrics.
- Rewrite evaluation uses the same C-ReD questions with DeepSeek answers as input, measures before/after AI-flavor score, sentence structure, length retention and character-bigram overlap, and records every sample.
- Clean text is skipped; rewrites below the fidelity threshold receive one repair pass; optional `--fallback-model` is reported as a separate condition.

### Measured run

A real rewrite run on 50 C-ReD DeepSeek Q&A answers (25 generated by DeepSeek-V3 + 25 by DeepSeek-R1; rewritten with the editor prompt + `deepseek-v4.1-flash` (1214 snapshot), 2026-12-21):

| Metric                       |          All 50 | AI-flavored subset (13) |
| ---------------------------- | --------------: | ----------------------: |
| Mean AI-flavor score         | 2.34 → **0.80** |         9.00 → **3.08** |
| Improved / unchanged / worse |      9 / 41 / 0 |               9 / 4 / 0 |
| Length retained              |           99.5% |                   98.0% |
| Character-bigram overlap     |           98.6% |                   94.6% |

![Rewrite effect on 13 AI-flavored answers](docs/assets/eval-rewrite.svg)

![Fidelity: length vs bigram overlap](docs/assets/eval-fidelity.svg)

37 clean answers were skipped with zero model calls; 13 AI-flavored answers were edited. The editor prompt keeps the original structure and facts; `maxRetries=0` disables style retries, the quality gate returns the original when the score does not improve, and empty or unchanged outputs get one recovery call with one repair pass for low-fidelity rewrites. Full per-sample metrics: [`reports/cred-qa-rewrite-1214.json`](reports/cred-qa-rewrite-1214.json), [`reports/cred-qa-rewrite-1214.md`](reports/cred-qa-rewrite-1214.md).

### GPT-6.3 Astra run (prompt v2)

A separate run uses the v2 minimal-edit prompt and `gpt-6.3-astra` through Codex CLI at `reasoning_effort=low`, with no Flash pre-pass. 13 AI-flavored C-ReD answers were attempted; 11 returned valid output.

| Metric                       | GPT-6.3 Astra v2 |
| ---------------------------- | ---------------: |
| Mean AI-flavor score         |  8.73 → **1.82** |
| Improved / unchanged / worse |       11 / 0 / 0 |
| Length retained              |           100.2% |
| Character-bigram overlap     |            70.2% |
| Empty outputs                |                0 |
| Fact missing / added         |            0 / 1 |
| First-pass success           |           5 / 11 |

Report: [`reports/gpt63-prompt-v2.md`](reports/gpt63-prompt-v2.md). Dataset seed: [`gpt63-astra-qa-triples.jsonl`](tests/fixtures/corpus/external/gpt6-astra/gpt63-astra-qa-triples.jsonl). Research notes: [`docs/research/gpt-6-astra.md`](docs/research/gpt-6-astra.md).

### Reproduce

```bash
pnpm benchmark
pnpm raf -- eval tests/fixtures/corpus/external/cred/deepseek-qa-benchmark.jsonl --provider deepseek
```

## API

- `@remove-ai-feel/core` — detection, cleaning, metrics, scoring, lint (pure functions, zero dependencies).
- `@remove-ai-feel/prompts` — provider prompt packs, scene constraints, prompt builders.
- `@remove-ai-feel/rewriter` — DeepSeek / ChatGPT clients, editor-prompt rewrite pipeline, quality and fact gates.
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
