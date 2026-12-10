# Task Handoff — benchmark-real：report-only 数据集与真实/外部数据集集成

## Role

Implementation（对既有 benchmark 的小幅扩展；非新 Spec）

## Goal

为 spec-003 集成阶段扩展 benchmark：支持 `gate: false` 的 report-only 数据集；把真实 DeepSeek 评测集与外部 HC3 数据集加入配置并生成产物；测试与文档同步。共享任务：`task-12`（开始前 claim）。

## Context

spec-003 已实现真实采样（30 条 `tests/fixtures/corpus/real/deepseek-sampled.jsonl`）、真实重写报告与 HC3 外部样本（`tests/fixtures/corpus/external/hc3-zh-sample.jsonl`）；协调 Agent 已组装 `tests/fixtures/corpus/real/deepseek-real-vs-human.jsonl`（30 真实 DeepSeek AI + 30 HC3 human）。实测指标：真实集 accuracy 0.6167 / recall 0.2333 / FPR 0（检测器对真实随意输出偏保守）；HC3 外部集 accuracy 0.5 / recall 0 / FPR 0（规则型检测器不覆盖该域，作为交叉验证，不作质量门槛）。

## Project Mode

NEW

## Spec / Decision

- `specs/spec-003-real-data-eval/spec.md`（FR-6、AC-5）
- `specs/spec-003-real-data-eval/plan.md`
- `.ai/decisions/decision-006-real-data-eval.md`
- 既有 benchmark 实现：`packages/cli/src/benchmark/{config,metrics,report,chart}.ts`、`commands/benchmark.ts`、`eval/benchmark.config.json`、`tests/...`

## Scope

可写：`packages/cli/src/benchmark/`、`packages/cli/src/commands/benchmark.ts`、`packages/cli/src/__tests__/`（benchmark 相关）、`eval/`、`reports/`（产物）、`docs/evaluation.md`、`docs/architecture.md`、`.ai/prompts/implementation-report-benchmark-real.md`。

只读：README、语料、core / prompts / rewriter、根 package.json、其他 specs/.ai 文件。

## Requirements

1. **`gate` 字段**：`datasets[].gate?: boolean` 默认 `true`；`gate: false` 时该数据集仍评测、写入 JSON / Markdown（如配置 chart 则出图），但**不参与**总体 `passed` 与退出码（report-only）。JSON 中每个数据集标记 `gate` 与 `reportOnly`（或类似），CLI 摘要注明「仅报告」；配置校验接受该字段（类型 boolean）。
2. **配置新增数据集**：
   - `deepseek-real`：`name: "DeepSeek 真实采样（AI） vs HC3 中文人类回答"`，`corpus: "../tests/fixtures/corpus/real/deepseek-real-vs-human.jsonl"`，`provider: "deepseek"`，`chart: "../docs/assets/eval-deepseek-real.svg"`，`thresholds: { "minAccuracy": 0.55, "minRecall": 0.2, "maxFalsePositiveRate": 0.1 }`，`gate: true`。文档说明这是**真实数据回归基线**（防止退化），不是质量目标；当前实测 0.6167 / 0.2333 / 0。
   - `hc3-external`：`name: "HC3 中文外部测试集（human vs ChatGPT 回答）"`，`corpus: "../tests/fixtures/corpus/external/hc3-zh-sample.jsonl"`，`provider: "chatgpt"`，`gate: false`，无 chart。
3. **报告**：Markdown 摘要表与数据集小节标注 gate / report-only；总体结论只由 gate 数据集决定；外部数据集结果单独列出（不掩盖 0 recall 事实）。
4. **测试**：`gate:false` 未达标不影响 overall passed / exit 0；`gate:true` 未达标仍 exit 1；JSON 字段、CLI 摘要、无 chart 的 report-only 数据集；既有测试保持通过。
5. **运行**：`pnpm benchmark` exit 0，生成 `reports/benchmark.json/.md`、`docs/assets/eval-deepseek.svg`、`docs/assets/eval-deepseek-real.svg`；两次运行字节一致。
6. `pnpm typecheck/test/format:check` 全绿，测试只增不减。

## Out of Scope

- 不修改 README（协调 Agent 写）；不改检测器 / 真实语料 / 采样脚本；不重新采样；不 commit / push；不创建子 Agent。

## Acceptance Criteria

- [ ] `gate` 语义实现并有测试；report-only 数据集不影响退出码。
- [ ] 配置含 `deepseek-real`（gate true，chart）与 `hc3-external`（gate false，无 chart）。
- [ ] `pnpm benchmark` exit 0，产物齐全且两次一致；报告如实展示真实数据集指标与外部 HC3 指标。
- [ ] `pnpm check` 全绿，测试数量 ≥ 449（只增不减）。
- [ ] `docs/evaluation.md` / `docs/architecture.md` 更新 gate 语义、真实数据门槛定位、外部 HC3 用途。
- [ ] 实施报告写入 `.ai/prompts/implementation-report-benchmark-real.md`；task-12 标记 complete。

## Commands

```bash
pnpm typecheck
pnpm test
pnpm format:check
pnpm benchmark
node -e 'const r=require("./reports/benchmark.json"); console.log(JSON.stringify(r,null,2))' | head -80
```
