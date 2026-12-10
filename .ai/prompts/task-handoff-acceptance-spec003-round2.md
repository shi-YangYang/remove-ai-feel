# Task Handoff — acceptance round 2：spec-003 返工复验

## Role

Acceptance（第 2 轮独立验收 Agent；不得复用第 1 轮 `agent-1`，不得修改业务代码 / 语料 / README / 文档）

## Goal

复验 spec-003 第 1 轮 FAIL 的返工结果，按 AC-1 ~ AC-9 全量核查并更新 `specs/spec-003-real-data-eval/acceptance.md`，写 `.ai/prompts/implementation-report-acceptance-spec003-round2.md`。共享任务：`task-15`（开始前 claim）。

## Context

第 1 轮验收 FAIL 的阻塞项：

- AC-3：真实重写报告缺采样参数；
- AC-8：报告复现命令路径错误、真实评测集无可复现组装脚本、文档描述不一致。

返工见 `specs/spec-003-real-data-eval/rework.md`，报告 `.ai/prompts/implementation-report-rework-spec003.md`：新增 `source.samplingParameters`、复现命令从 source 生成、新增 `scripts/build-real-benchmark.ts`（与现有语料字节一致）、修正 docs、新增 `REAL-DATA-NOTICE.md` 并披露极短 / 截断样本。测试 475。

## Project Mode

NEW

## Spec

- `specs/spec-003-real-data-eval/spec.md`（AC-1 ~ AC-9）
- `specs/spec-003-real-data-eval/acceptance.md`（第 1 轮 FAIL 详情）
- `specs/spec-003-real-data-eval/rework.md`
- `.ai/decisions/decision-006-real-data-eval.md`
- 实施报告：`implementation-report-sampling.md`、`implementation-report-dataset-research.md`、`implementation-report-benchmark-real.md`、`implementation-report-rework-spec003.md`

## Relevant Files

全部 spec-003 相关代码 / 脚本 / 语料 / 产物 / 文档 / README；重点 `scripts/real-rewrite-report.ts`、`scripts/build-real-benchmark.ts`、`reports/real-rewrite.json/.md`、`docs/assets/eval-real-rewrite.svg`、`docs/evaluation.md`、`docs/research/ai-text-datasets.md`、`tests/fixtures/corpus/real/**`、`README*`、`eval/benchmark.config.json`、`reports/benchmark.*`。

## Scope

可写：`specs/spec-003-real-data-eval/acceptance.md`、`.ai/prompts/implementation-report-acceptance-spec003-round2.md`。其余只读。

## Out of Scope

- 不修改代码 / 语料 / README / 文档；不重新采样 / 不调用模型；不联网（验收命令均离线）；不 commit / push / 切分支 / 创建子 Agent。

## Constraints

- 全量 `pnpm check`（应为 29 文件 / 475 测试）；`pnpm benchmark` 两次；`node scripts/build-real-benchmark.ts` + `cmp`；`pnpm sample:real --dry-run`；`pnpm fetch:hc3 --help`。
- 重点复验第 1 轮 Required Rework：
  1. R-1：`reports/real-rewrite.json.source.samplingParameters` 含 temperature / maxTokensByScene / systemPrompt / delayMs / headers / requestedCount / note；数字保持 12.05→1.88、40→87.5、16/4；MD/SVG 展示参数；历史补录说明不伪装运行时。
  2. R-2：`reports/real-rewrite.md` 复现命令指向 `deepseek-sampled-rewrite.jsonl`，provider / count 来自 source；渲染器测试断言，无硬编码路径。
  3. R-3：`scripts/build-real-benchmark.ts --help`；默认运行生成 60 条且与现有真实评测集字节一致；测试覆盖 limit / 错误 / 字段。
  4. R-4：`docs/evaluation.md` 重写语料含义与真实指标位置描述准确；`docs/research/ai-text-datasets.md` HC3 体积 / NOTICE 细节正确。
  5. R-5：`tests/fixtures/corpus/real/REAL-DATA-NOTICE.md` 含 DeepSeek 采样来源、HC3 medicine CC BY-NC、快照 / 极短 / 截断声明；docs 披露。
- 回归：AC-1/2/4/5/6/7 仍成立；真实检测低指标与 4 条重写失败仍如实记录；README 中英与 reports 数字一致、无 ChatGPT 未实测结果；密钥扫描无泄漏；冻结契约与既有无关键测试未被削弱。
- 只记录实际执行结果；FAIL 按 AC / R 列出可复现问题。

## Acceptance Criteria

- [ ] `acceptance.md` 更新为第 2 轮 Result（PASS / FAIL），含 AC-1 ~ AC-9 覆盖表、R-1 ~ R-5 核验、实际命令与结果、Issues / Regression Risks / Required Rework；保留第 1 轮 FAIL 历史摘要。
- [ ] `.ai/prompts/implementation-report-acceptance-spec003-round2.md` 写入复验报告。

## Commands

```bash
git status --short --branch
pnpm check
pnpm benchmark
cp reports/benchmark.json /tmp/b2.json && pnpm benchmark >/dev/null && cmp /tmp/b2.json reports/benchmark.json
cp tests/fixtures/corpus/real/deepseek-real-vs-human.jsonl /tmp/real.jsonl && node scripts/build-real-benchmark.ts && cmp /tmp/real.jsonl tests/fixtures/corpus/real/deepseek-real-vs-human.jsonl
node -e 'const r=require("./reports/real-rewrite.json"); console.log(JSON.stringify(r.source.samplingParameters,null,2)); console.log(r.summary.before.avgAiScore, r.summary.after.avgAiScore)'
sed -n '/## 复现/,/p.delay/p' reports/real-rewrite.md
pnpm sample:real --dry-run --count 2
grep -rInE 'sk-[A-Za-z0-9]{20,}|Bearer [A-Za-z0-9]{20,}' --exclude-dir=node_modules --exclude-dir=.git . | head
```

## Expected Output

最终消息返回 `# Acceptance Report`（Result / Spec Coverage / Validation / Issues / Regression Risks / Required Rework），说明第 1 轮阻塞项是否真正修复、证据与复现命令；然后 `team_task_update` 将 task-15 标记 complete。不得修改业务代码或伪造结果。
