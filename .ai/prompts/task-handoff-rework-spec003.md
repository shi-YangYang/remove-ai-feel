# Task Handoff — rework spec-003：报告参数、复现与文档一致性

## Role

Implementation（返工实施 Agent；与首轮实施 Agent 不同）

## Goal

按 `specs/spec-003-real-data-eval/rework.md` 完成 R-1 ~ R-5，修复第 1 轮验收 FAIL；不重新调用模型、不改变已评测快照数字。共享任务：`task-14`（开始前 claim）。

## Context

spec-003 第 1 轮独立验收 FAIL，原因：真实重写报告缺采样参数（AC-3）；报告复现命令路径错误、真实评测集无组装脚本、文档描述不一致（AC-8）。所有真实数据与报告已存在，返工只做数据/报告/脚本/文档修复。

## Project Mode

NEW

## Spec

- `specs/spec-003-real-data-eval/acceptance.md`（FAIL 详情）
- `specs/spec-003-real-data-eval/rework.md`（R-1 ~ R-5）
- `specs/spec-003-real-data-eval/spec.md` / `plan.md`、decision-006

## Scope

可写：`scripts/`、`reports/real-rewrite.json/.md`、`docs/assets/eval-real-rewrite.svg`（仅当渲染器变化需要重建）、`docs/evaluation.md`、`docs/research/ai-text-datasets.md`、`tests/fixtures/corpus/real/`、`.ai/prompts/implementation-report-rework-spec003.md`。

只读：README、core / prompts / cli / rewriter 业务代码、其他语料、eval 配置、根配置、specs 其他文件。

## Out of Scope

- 不重新采样 / 不调用模型 API；不修改 benchmark 配置与产物（除非组装脚本验证生成一致）；不改 README；不 commit / push / 切分支 / 创建子 Agent。

## Requirements

见 `rework.md` R-1 ~ R-5，关键点：

1. **R-1**：`reports/real-rewrite.json.source` 增加 `samplingParameters`（temperature 1、按场景 maxTokens：chat/post/reply 200、long-form 1600、thought 150；systemPrompt「你是一个乐于助人的 AI 助手。」；delayMs 200；headers 名称列表；requestedCount 20）；代码中由真实采样参数写入；用现有 JSON 的样本数据重建 MD/SVG，数字保持不变（12.05→1.88、40%→87.5%、16 成功/4 失败）。
2. **R-2**：渲染器从 `source.corpus` / `provider` / `sampleCount` 生成复现命令，不硬编码；补测试断言实际路径；重建 Markdown。
3. **R-3**：新增 `scripts/build-real-benchmark.ts`（参数 / 默认值见 rework），测试用临时 fixture；运行生成文件并与现有 `tests/fixtures/corpus/real/deepseek-real-vs-human.jsonl` 字节一致（若因字段顺序不同，调整脚本输出与现有文件一致；不要改动既有 benchmark 数字）。
4. **R-4**：修正 `docs/evaluation.md` 两处描述（第 41 行重写语料含义、第 238 行真实指标位置）与 `docs/research/ai-text-datasets.md` 的 HC3 体积 / NOTICE 细节。
5. **R-5**：新增 `tests/fixtures/corpus/real/REAL-DATA-NOTICE.md`（DeepSeek 采样来源 + HC3 medicine human CC BY-NC 归属 + 时间点快照 / 1 字样本 / 截断声明）；`docs/evaluation.md` 披露极短与截断样本限制。不重新采样。

## Constraints

- Node 24 原生 TS、ESM、可擦除语法、相对导入 `.ts`、零依赖；中文注释 / 错误；确定性输出（无时间戳 / 随机）。
- 测试不联网、不读真实密钥；报告 / 文档不得包含密钥。
- `pnpm check` 全绿，测试数 ≥457 只增不减；`pnpm benchmark` 仍 exit 0 且两次字节一致。

## Acceptance Criteria

- [ ] 报告 JSON / MD 含采样参数；复现命令指向 `deepseek-sampled-rewrite.jsonl`，与 `source.corpus` 一致；SVG 与 MD 自洽。
- [ ] `scripts/build-real-benchmark.ts --help` 可用；默认运行生成文件与现有真实评测集字节一致；测试覆盖 limit / 错误路径 / 字段。
- [ ] 文档不一致修正，`REAL-DATA-NOTICE.md` 存在且许可证归属准确；极短 / 截断样本已披露。
- [ ] `pnpm check` 全绿（≥457 测试）；`pnpm benchmark` exit 0、两次产物字节一致。
- [ ] 实施报告写入 `.ai/prompts/implementation-report-rework-spec003.md`；task-14 complete。

## Commands

```bash
pnpm check
node scripts/build-real-benchmark.ts --help
node scripts/build-real-benchmark.ts
cmp tests/fixtures/corpus/real/deepseek-real-vs-human.jsonl /tmp/expected.jsonl  # 如需先备份
pnpm benchmark
node scripts/sample-real.ts --dry-run --count 2
```

## Expected Output

最终消息返回 `# Implementation Report`（Summary / Files Changed / Important Decisions / Validation（Risk Level、实际命令与结果）/ Known Limitations / Remaining Questions），并说明 R-1 ~ R-5 各自处理、报告数字未变、测试数量；然后 `team_task_update` 标记 task-14 complete。不得伪造或重新采样。
