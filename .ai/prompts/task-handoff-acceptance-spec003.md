# Task Handoff — acceptance spec-003：真实采样与外部测试集评测

## Role

Acceptance（独立验收 Agent；不得修改业务代码、语料、README、文档、配置）

## Goal

独立验收 spec-003：真实模型采样、真实重写效果、HC3 外部样本接入、benchmark 真实/外部数据集与 README 真实结果，逐条核对 AC-1 ~ AC-9，产出 `specs/spec-003-real-data-eval/acceptance.md` 与 `.ai/prompts/implementation-report-acceptance-spec003.md`。共享任务：`task-13`（开始前 claim）。

## Context

用户要求用真实模型采样、调研更多测试集并继续测试。实施结果：

- `scripts/sample-real.ts` 从环境变量读取密钥、经 OpenCode Go（DSH 归属头）真实采样 DeepSeek：`tests/fixtures/corpus/real/deepseek-sampled.jsonl`（30 条，普通助手风格）；`--rewrite` 生成 `tests/fixtures/corpus/real/deepseek-sampled-rewrite.jsonl`、`reports/real-rewrite.*`、`docs/assets/eval-real-rewrite.svg`（20 条：16 成功 / 4 空输出失败）。
- `scripts/fetch-hc3.ts` 从 hf-mirror 下载 HC3-Chinese 小样本：`tests/fixtures/corpus/external/hc3-zh-sample.jsonl`（120 条，60 human + 60 ChatGPT）与 `HC3-NOTICE.md`（逐子集许可：medicine CC BY-NC 4.0、open_qa CC BY-SA 4.0）。
- `docs/research/ai-text-datasets.md` 调研 10 个公开数据集。
- benchmark 扩展 `gate`/report-only：真实数据集 `deepseek-real`（30 真实 DeepSeek AI + 30 HC3 human，gate true，回归基线 0.55/0.2/0.1，实测 accuracy 0.6167 / recall 0.2333 / FPR 0）与外部 `hc3-external`（gate false，实测 0.5/0/0）；产物 `reports/benchmark.*`、`docs/assets/eval-deepseek-real.svg`。
- README 中英 Evaluation 展示人工标注集检测结果 + 真实输出重写前后对比图与数字；真实检测低指标与外部 HC3 结果只在文档 / 报告，不展示 ChatGPT 未实测结论。

## Project Mode

NEW

## Spec / Decision

- `specs/spec-003-real-data-eval/spec.md`（AC-1 ~ AC-9）
- `specs/spec-003-real-data-eval/plan.md`
- `.ai/decisions/decision-005-benchmark-mechanism.md`、`decision-006-real-data-eval.md`
- 实施报告：`.ai/prompts/implementation-report-sampling.md`、`implementation-report-dataset-research.md`、`implementation-report-benchmark-real.md`
- 交接：`.ai/prompts/task-handoff-sampling.md`、`task-handoff-dataset-research.md`、`task-handoff-benchmark-real.md`

## Relevant Files

`AGENTS.md`、`constitution/`、`.ai/rules/`、`.ai/workflows/acceptance.md`、上述 Spec/Plan/Decision/报告、`scripts/sample-real*.ts`、`scripts/fetch-hc3.ts`、`scripts/real-rewrite-*.ts`、`packages/rewriter/src/clients/*`、`packages/cli/src/benchmark/*`、`eval/benchmark.config.json`、`reports/**`、`docs/assets/*.svg`、`tests/fixtures/corpus/real/**`、`tests/fixtures/corpus/external/**`、`docs/research/ai-text-datasets.md`、`docs/evaluation.md`、`docs/providers.md`、README。

## Scope

可写：`specs/spec-003-real-data-eval/acceptance.md`、`.ai/prompts/implementation-report-acceptance-spec003.md`。只读其余全部。

## Out of Scope

- 不修改代码 / 语料 / 文档 / README / 配置；不重新采样 / 不调用模型；不 commit / push / 切分支 / 创建子 Agent；不联网（验收不需要网络；如需验证下载脚本，用 `--help` / 本地 fixture 测试即可）。

## Constraints

- 验证范围 S2：全量 `pnpm check`、`pnpm benchmark`（两次确定性）、`pnpm sample:real --dry-run`、`pnpm fetch:hc3 --help`、CLI / 报告数值核对、密钥扫描。
- 重点核验：
  1. **真实语料真实性**：30 条真实采样文本存在、字段合法、note 含模型与日期；不是人工冒充；重写语料 20 条；采样脚本 dry-run 不联网；真实采样命令记录在报告 / 文档且不含密钥。
  2. **密钥安全**：全仓库（含 reports、语料、docs、.ai）无真实 API key / Bearer token；`--header` 只用于归属头；错误信息不泄露；`.env` 未入库。
  3. **重写报告与图**：`reports/real-rewrite.json/.md` 与 `docs/assets/eval-real-rewrite.svg` 存在且数值一致（AI 12.05→1.88、lint 40%→87.5%、16 成功 / 4 失败）；失败样本保留原文、未伪造；图表可加载。
  4. **外部数据许可证**：HC3-NOTICE 归属、来源 URL、逐子集许可（medicine CC BY-NC、open_qa CC BY-SA）、修改说明；样本 120 条字段合法；调研文档 ≥8 数据集、来源与环境可达性可核对，未核实项已标注。
  5. **benchmark**：gate/report-only 语义；`pnpm benchmark` exit 0；两次产物字节一致；真实/外部指标与报告、README 数字一致；真实检测低指标（0.6167/0.2333/0）与 HC3（0.5/0/0）如实记录，未粉饰。
  6. **README**：中英 Evaluation 包含真实重写图与数字、仅 DeepSeek；无 ChatGPT 未实测结果；README 链接可达、图可加载；数字与 reports 一致。
  7. **质量门禁**：`pnpm typecheck/test/format:check/check` 全绿；测试数 457（≥449 只增不减）；无 skip/only；无真实网络测试。
  8. **冻结契约 / 范围**：core/prompts 冻结契约未被改；既有测试仅允许因新增 gate 等合理同步，不得删除 / 跳过 / 放宽；检查 core/prompts/rewriter 未被无关修改（rewriter 仅 headers 扩展）。
- 只记录实际执行结果；FAIL 按 AC 列出可复现问题与返工项。

## Acceptance Criteria

- [ ] `acceptance.md` 含 Result（PASS / FAIL）、AC-1 ~ AC-9 覆盖表与证据、Validation（Risk Level、实际命令与结果）、Issues / Regression Risks / Required Rework。
- [ ] 至少包含：真实采样条数与真实性证据、密钥扫描结果、重写与外部数据数值、benchmark 两次一致性、README 与报告一致性、测试数量。
- [ ] `.ai/prompts/implementation-report-acceptance-spec003.md` 写入验收报告。

## Commands

```bash
git status --short --branch
pnpm check
pnpm benchmark
cp reports/benchmark.json /tmp/b1.json && cp reports/benchmark.md /tmp/b1.md && pnpm benchmark >/dev/null && cmp /tmp/b1.json reports/benchmark.json && cmp /tmp/b1.md reports/benchmark.md
pnpm sample:real --dry-run --count 2
pnpm fetch:hc3 --help
node -e 'const r=require("./reports/real-rewrite.json"); console.log(r.before.avgAiScore, r.after.avgAiScore, r.after.failedCount)'
grep -rInE 'sk-[A-Za-z0-9]{20,}|Bearer [A-Za-z0-9]{20,}' --exclude-dir=node_modules --exclude-dir=.git . | head
grep -n "eval-real-rewrite\|deepseek-real\|ChatGPT" README.md README.zh-CN.md
```

## Expected Output

最终消息返回 `# Acceptance Report`（Result / Spec Coverage / Validation / Issues / Regression Risks / Required Rework），说明每条 AC 的证据、真实数据与重写失败是否如实、密钥是否安全、README 是否只展示实测 DeepSeek 结果；然后 `team_task_update` 将 task-13 标记 complete。不得修改业务代码或伪造结果。
