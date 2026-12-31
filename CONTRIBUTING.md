# Contributing

## Development

```bash
node --version   # >= 24
pnpm install
pnpm check       # typecheck + format:check + tests
```

Development branch: `dev`. Release branch: `main`. Keep pull requests focused and include verification.

## Repository conventions

- Package directories: lowercase plural under `packages/` (`core`, `prompts`, `rewriter`, `cli`).
- TypeScript files: `kebab-case.ts`; tests: `kebab-case.test.ts`.
- Directories: lowercase `kebab-case`; collections are plural (`datasets`, `examples`, `scripts`, `tests`, `docs`). The `result/` directory is the user-facing exception and stays singular.
- Model prompt engineering: `packages/prompts/src/models/<family>/<model-id>/prompt.ts`; folder name equals the model id (for example `glm-5.4`, `deepseek-v4.1-flash-1214`).
- Configuration: `config/*.json`; no config files in source directories.
- Datasets: `datasets/public-qa/`; fixtures: `tests/fixtures/`.
- Results: `result/raw/` for per-question records; `result/scoreboards/`, `result/reports/`, `result/benchmark/` for aggregates.
- Do not commit `.env`, credentials, generated build output, `node_modules`, local agent/governance files, or temporary logs.
- Do not commit test output outside `result/`; generated results must be reproducible.
