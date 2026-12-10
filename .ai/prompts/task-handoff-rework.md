# Task Handoff — rework：spec-001 第 1 轮返工

## Role

Implementation（返工实施 Agent；与首轮实施 Agent 不同）

## Goal

按 `specs/spec-001-foundation/rework.md` 完成 R-1 ~ R-4，使上一轮验收 FAIL 项全部修复，并写 `.ai/prompts/implementation-report-rework.md`。共享任务：`task-5`（开始前 claim）。

## Context

`remove-ai-feel` 的 spec-001 已由三个实施 Agent 完成并通过大部分验收，但独立验收（`.ai/prompts/implementation-report-acceptance.md`）判定 FAIL：多文件输入失败隔离未实现（Spec 边界条件）、README 英文简介超长（AC-10）、文档与实现存在数值 / 命名 / 时机不一致（AC-11）。本任务只做这些返工，不触碰已通过的行为。

## Project Mode

NEW

## Spec

- `specs/spec-001-foundation/spec.md`（边界条件「多文件输入」、AC-10、AC-11、AC-14）
- `specs/spec-001-foundation/plan.md`
- `specs/spec-001-foundation/acceptance.md`（Issues 1–9、Required Rework 1–4）
- `specs/spec-001-foundation/rework.md`（R-1 ~ R-4 明确要求）
- 相关 Decision：`.ai/decisions/decision-001` ~ `decision-004`（不得改变已定行为）

## Relevant Files

必读：`AGENTS.md`、`constitution/`、`.ai/rules/`、`.ai/workflows/implementation.md`、上述 Spec/Rework/Acceptance、三份实施报告、`packages/cli/src/io.ts` 与 `commands/{lint,clean,score}.ts`、`packages/cli/src/__tests__/cli.test.ts`、`packages/rewriter/src/index.ts`、`docs/` 相关文档、README。

## Scope

可写：

- `packages/cli/`（仅多文件失败隔离所需的最小改动 + 测试）
- `README.md`、`README.zh-CN.md`
- `docs/`（detection-rules、research/deepseek、api、providers 等一致性修正）
- `constitution/tech-stack.md`（`profiles/` → `profiles.ts`）
- `.ai/prompts/implementation-report-rework.md`

只读：`packages/core/`、`packages/prompts/`、`packages/rewriter/src/` 业务代码（R-4 决策为保留导出并补文档，不改代码）、冻结 `types.ts`、根配置、`specs/` 已有文件、`.ai/` 其他文件、CI。
不得修改 `specs/spec-001-foundation/acceptance.md` 与历史实施报告（由新的验收 Agent 更新验收结果）。

## Out of Scope

- 不改 core / prompts / rewriter 行为与公共契约；不新增依赖；不联网；不调用真实模型 API。
- 不扩大重构、不顺手改无关代码、不改阈值与提示词。
- 不 commit / push / 切分支；不创建子 Agent。

## Constraints

- R-1：`lint` / `clean` / `score` 逐文件读取处理；不可读文件 stderr 中文报错（路径 + 原因）并继续；退出码取最严重值（2 > 1 > 0）；`--json` 保留成功结果并带错误清单；单文件 / stdin 行为不变；补测试（human + missing + ai → 两条输出、stderr、exit 2；全部可读用例保留）。
- R-2：`README.md` 英文简介 <120 字符且单行，例如 113 字符版本；不破坏 Banner / 徽章 / 目录 / 语言互链。
- R-3：只改文档，不改实现。统一以 `STYLE_PROFILES` 与实现为准：基线问句率 0.011、相似度 0.135；研究文档与 detection-rules 表的「4.5% / 0.1388」需改为与实现一致或明确标注研究旧口径与实现基线的区别，不能同表矛盾；`docs/api.md` 缺密钥为创建客户端时同步抛；`constitution/tech-stack.md` 用 `profiles.ts`；`docs/providers.md` ChatGPT chat 示例 `max_tokens: 200`；README 表格字段名 `max_tokens`；修正 README.md:127 措辞。
- R-4：保留 `createOpenAICompatibleClient` / `DEFAULT_TIMEOUT_MS` 导出，在 `docs/api.md` 补充说明（含用途与稳定性定位），不改代码。
- TypeScript/ESM/Node 24 约束、中文注释、`.ts` 扩展名导入、零运行时依赖均继续遵守。

## Acceptance Criteria

- [ ] 多文件含不可读文件时：stdout 保留可读文件结果、stderr 报错、退出码 2；单文件 / stdin 行为不变；`--json` 结构合法且包含结果与错误；新增测试覆盖 failure / mixed / all-ok 三类。
- [ ] `README.md` 一行简介 <120 字符（`[...line].length < 120`）且为单行；中英结构、Banner、徽章、命令一致。
- [ ] R-3 列出的文档不一致全部修正，且不再引入新的数字 / 命名 / 时机偏差；本地链接可达。
- [ ] `pnpm typecheck`、`pnpm test`、`pnpm format:check`、`pnpm check` 全绿；测试数量 ≥ 原 304（只增不减），无 skip/only。
- [ ] `eval` 三份语料仍满足 recall ≥0.8 / FPR ≤0.2；core / prompts / rewriter 测试未受影响。
- [ ] 实施报告写入 `.ai/prompts/implementation-report-rework.md`，如实记录验证命令与结果。

## Commands

```bash
pnpm typecheck
pnpm test
pnpm format:check
pnpm check
# 多文件失败隔离冒烟（可读 + 不可读 + 可读）
printf '嗯 行\n' > /tmp/raf-human.txt; printf '总的来说，希望对你有所帮助。\n' > /tmp/raf-ai.txt
node packages/cli/src/index.ts lint /tmp/raf-human.txt /tmp/raf-missing.txt /tmp/raf-ai.txt; echo "exit=$?"
node packages/cli/src/index.ts lint /tmp/raf-human.txt /tmp/raf-missing.txt /tmp/raf-ai.txt --json
pnpm raf -- eval tests/fixtures/corpus/benchmark.jsonl --provider deepseek
```

## Expected Output

最终消息返回 `# Implementation Report`（Summary / Files Changed / Important Decisions / Validation（Risk Level S2，实际命令与结果）/ Known Limitations / Remaining Questions），并说明 R-1 ~ R-4 各自如何处理、测试新增情况、文档改了哪些文件；然后 `team_task_update` 将 task-5 标记 complete。不得伪造未运行的检查。
