# Task Handoff — dataset：扩充 DeepSeek 标注测试集

## Role

Implementation（数据集内容）

## Goal

将 `tests/fixtures/corpus/deepseek.jsonl` 从 24 条扩充到 60 条（30 ai + 30 human，id 唯一，现有 24 条保持不变），并同步 `tests/fixtures/corpus/benchmark.jsonl` 为 deepseek + chatgpt 并集。写实施报告 `.ai/prompts/implementation-report-dataset.md`。共享任务：`task-8`（开始前 claim）。

## Context

spec-002 评测基准要求一个 ≥60 条的 DeepSeek 中文标注测试集，用于 `pnpm benchmark` 生成真实结果图放进 README。现有语料 24 条（zh-ai-01..12、zh-human-01..12），语域偏窄；需要更真实、多样的测试集，让评测结果可信。**不得针对检测器规则调参或筛选样本**——你是独立的数据标注者，只写真实自然的文本。

并行任务：`benchmark-agent` 正在实现 benchmark 机制，不写语料；你不需要改任何代码。

## Project Mode

NEW

## Spec

- `specs/spec-002-eval-benchmark/spec.md`（FR-7、AC-7）
- `specs/spec-002-eval-benchmark/plan.md`（语料扩充相关）
- `tests/fixtures/corpus/deepseek.jsonl`（现有格式与内容）
- `tests/integration/corpus.test.ts`（语料结构与准确率门槛）
- `docs/evaluation.md`（语料格式）

## Relevant Files

可写：

- `tests/fixtures/corpus/deepseek.jsonl`
- `tests/fixtures/corpus/benchmark.jsonl`
- `.ai/prompts/implementation-report-dataset.md`

只读：其余全部（包括 `chatgpt.jsonl`、代码、测试、文档、README、配置）。不得修改测试、检测器、阈值、文档。

## Out of Scope

- 不修改代码 / 测试 / 阈值 / 文档 / README / 其他语料。
- 不运行或修改 benchmark 实现；不 commit / push / 切分支；不创建子 Agent。

## Constraints

- 语料格式：每行一个 JSON 对象，字段 `id / text / label / provider / language / scene / note`（与现有行一致）；`provider` 为 `deepseek`、`language` 为 `zh`、`scene` ∈ `chat|post|reply|long-form|thought`；`note` 用中文简要说明标注理由（如“总结腔 + 客服腔”）。
- id 规则：ai 用 `zh-ai-13` ~ `zh-ai-30`，human 用 `zh-human-13` ~ `zh-human-30`（现有 01–12 不动）；确保唯一。
- 新增 18 条 AI 类：真实感强的 AI 味文本，覆盖不同长度与场景，不要每条都堆砌全部规则（有的只含总结腔、有的只含客服腔 / 书面腔 / 旁白 / Markdown / 英文混用等）；避免明显重复句式。
- 新增 18 条 human 类：真实、自然、语法正确的中文文本，语域多样（口语聊天、社交媒体动态、评论回复、职场沟通、正式书面 / 长文、个人随笔、内心想法等）；可包含正式书面语与难例，但不得为了“骗过检测器”而刻意规避风险表达。
- 文本长度合理（约 10–120 字，长文类可到 200 字），不要复制现有 24 条或相互重复；`note` 标注类别即可。
- `benchmark.jsonl` 更新方式：保持其为 `deepseek.jsonl` + `chatgpt.jsonl` 的并集（测试断言 id 集合相等）；建议按「deepseek.jsonl 全部行 + chatgpt.jsonl 全部行」重写该文件，保持 JSONL 每行一个对象、末尾换行。
- 完成后运行 `pnpm exec vitest run tests/integration/corpus.test.ts`，如实报告结果。若 FPR / recall 门槛不达标，报告协调 Agent，不得修改测试阈值或检测器，也不得为通过测试而反复筛选样本；但可在保持真实性的前提下修正明显笔误 / 标注错误。

## Acceptance Criteria

- [ ] `deepseek.jsonl` 共 60 条，30 ai + 30 human，id 唯一、字段合法、现有 24 条内容未改。
- [ ] 新增样本语域多样、文本自然、无低质重复；AI 样本覆盖多种 AI 腔类型。
- [ ] `benchmark.jsonl` 等于 deepseek + chatgpt 并集，id 集合一致。
- [ ] `pnpm exec vitest run tests/integration/corpus.test.ts` 通过（或如实报告未达标项）。
- [ ] 实施报告写入 `.ai/prompts/implementation-report-dataset.md`：新增条数、语域分布、测试结果、已知问题。

## Commands

```bash
wc -l tests/fixtures/corpus/deepseek.jsonl tests/fixtures/corpus/benchmark.jsonl
pnpm exec vitest run tests/integration/corpus.test.ts
# 可选：查看语料检测结果（仅用于报告事实，不用于筛选样本）
node packages/cli/src/index.ts eval tests/fixtures/corpus/deepseek.jsonl --provider deepseek
```

## Expected Output

最终消息返回 `# Implementation Report`（Summary / Files Changed / Important Decisions / Validation（Risk Level S1，实际命令与结果）/ Known Limitations / Remaining Questions），说明新增 36 条样本的语域分布、id 范围、语料测试结果；然后 `team_task_update` 将 task-8 标记 complete。不得伪造测试结果。
