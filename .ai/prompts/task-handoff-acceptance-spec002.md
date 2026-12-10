# Task Handoff — acceptance spec-002：评测基准与 README 结果

## Role

Acceptance（独立验收 Agent；不得修改业务代码、语料、README、文档）

## Goal

对抗 remove-ai-feel spec-002 的交付做独立验收：配置驱动 benchmark 机制、一键入口、结果产物、语料扩充与 README 结果展示是否真实、可复现、符合 Spec。产出 `specs/spec-002-eval-benchmark/acceptance.md` 与 `.ai/prompts/implementation-report-acceptance-spec002.md`。共享任务：`task-9`（开始前 claim）。

## Context

用户要求建立 evaluation 机制与入口、一键批量测试、本次产出一张结果图放 README；ChatGPT 尚未实测，README 暂不展示其测试结果但代码先支持。spec-001 已完成并独立验收 PASS。本 Spec 由 `benchmark-agent`（机制实现）与 `dataset-agent`（语料扩充）并行实施，协调 Agent 运行 `pnpm benchmark` 生成真实产物并更新 README。

## Project Mode

NEW

## Spec

- `specs/spec-002-eval-benchmark/spec.md`（AC-1 ~ AC-10、FR-1 ~ FR-10、边界条件）
- `specs/spec-002-eval-benchmark/plan.md`（图表规格、测试计划）
- `.ai/decisions/decision-005-benchmark-mechanism.md`
- 实施报告：`.ai/prompts/implementation-report-benchmark.md`、`implementation-report-dataset.md`
- 交接：`.ai/prompts/task-handoff-benchmark.md`、`task-handoff-dataset.md`

## Relevant Files

必读：`AGENTS.md`、`constitution/`、`.ai/rules/`、`.ai/workflows/acceptance.md`、上述 Spec / Plan / Decision / 报告、`eval/benchmark.config.json`、`packages/cli/src/benchmark/`、`packages/cli/src/commands/benchmark.ts`、`packages/cli/src/cli.ts`、根 `package.json`、`reports/benchmark.json`、`reports/benchmark.md`、`docs/assets/eval-deepseek.svg`、`docs/evaluation.md`、`docs/architecture.md`、`tests/fixtures/corpus/{deepseek,benchmark}.jsonl`、README 中英。

## Scope

- 可写：`specs/spec-002-eval-benchmark/acceptance.md`、`.ai/prompts/implementation-report-acceptance-spec002.md`。
- 只读：其余全部（不得修改业务代码、测试、语料、文档、README、配置）。

## Out of Scope

- 不修复问题、不重新生成产物（可运行命令核对，但不得提交式修改仓库产物；如运行会改写产物，先备份到临时目录对比后恢复——优先用只读 / 临时配置方式验证）。
- 不联网、不调用真实模型、不 commit / push / 切分支、不创建子 Agent。

## Constraints

- 验证范围 S2：全量 `pnpm typecheck` / `pnpm test` / `pnpm format:check` / `pnpm check`；亲自运行 `pnpm benchmark`；CLI 错误路径；README 与产物一致性。
- 重点：
  1. AC-1：`pnpm benchmark` 生成三个产物、exit 0；内容与评测结果一致（JSON 指标 / Markdown 表 / SVG 文本可对应）。
  2. AC-2：指标实现正确（人工构造样本手算对照，审阅单测覆盖 accuracy / precision / recall / FPR / F1 / 混淆矩阵 / 分布）。
  3. AC-3：非法配置 / 空语料 / 重复 id → exit 2 且不写 partial 产物；阈值不达标 → exit 1 且产物写出（用临时配置与临时输出目录验证，避免污染仓库）。
  4. AC-4：多数据集 / 多 provider 代码路径经测试覆盖；**README 结果图与数字只含 DeepSeek 实测数据，不得出现 ChatGPT 未实测结果**（检查中英 README 文本与图 SVG 内容）。
  5. AC-5：SVG 含数据集规模、五项指标、混淆矩阵、分数分布、生成命令；XML 转义；两次 `pnpm benchmark` 产物一致（diff）。
  6. AC-6：README Evaluation 节引用 `docs/assets/eval-deepseek.svg`、指标数字与产物一致、注明数据集规模与局限；中英一致；图能按相对路径加载。
  7. AC-7：deepseek 语料 60 条（30/30）、id 唯一、benchmark 为并集、corpus 测试通过。
  8. AC-8：全部质量门禁通过，测试数量只增不减（spec-001 为 314）。
  9. AC-9：`docs/evaluation.md` / `docs/architecture.md` 更新且与实现一致。
  10. AC-10：本验收结论；同时检查是否擅自修改 core / prompts / rewriter / 冻结契约 / 既有测试断言。
- 只记录实际执行结果；FAIL 按 AC 列出可复现问题与返工项。

## Acceptance Criteria

- [ ] `acceptance.md` 含 Result（PASS / FAIL）、AC-1 ~ AC-10 覆盖表与证据、Validation（Risk Level、实际命令与结果）、Issues / Regression Risks / Required Rework。
- [ ] 至少包含：`pnpm benchmark` 实际运行结果、产物 diff 一致性、README 数字与产物对照、错误路径 exit 码、测试数量、语料统计。
- [ ] `.ai/prompts/implementation-report-acceptance-spec002.md` 写入复验报告。

## Commands

```bash
git status --short --branch
pnpm typecheck
pnpm test
pnpm format:check
pnpm check
pnpm benchmark
git diff --stat reports/ docs/assets/eval-deepseek.svg
node -e 'const r=require("./reports/benchmark.json"); console.log(JSON.stringify(r,null,2))' | head -80
# 重复运行一致性（先保存副本再比较）
cp reports/benchmark.json /tmp/bench-1.json && cp docs/assets/eval-deepseek.svg /tmp/bench-1.svg
pnpm benchmark >/dev/null && cmp /tmp/bench-1.json reports/benchmark.json && cmp /tmp/bench-1.svg docs/assets/eval-deepseek.svg
# 错误路径（临时配置 + 临时输出目录，不污染仓库）
node packages/cli/src/index.ts benchmark --config /tmp/invalid-benchmark.json; echo "exit=$?"
node packages/cli/src/index.ts benchmark --help
# README 与产物一致性
grep -n "eval-deepseek" README.md README.zh-CN.md
grep -ni "chatgpt" README.md README.zh-CN.md
```

## Expected Output

最终消息返回 `# Acceptance Report`（Result / Spec Coverage / Validation / Issues / Regression Risks / Required Rework），说明每条 AC 的证据、是否发现 README 与产物不一致或 ChatGPT 未实测结果泄露、测试数量与 benchmark 实际指标；然后 `team_task_update` 将 task-9 标记 complete。不得修改业务代码或伪造结果。
