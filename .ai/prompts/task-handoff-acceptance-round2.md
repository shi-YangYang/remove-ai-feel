# Task Handoff — acceptance round 2：spec-001 返工后复验

## Role

Acceptance（第 2 轮独立验收 Agent；不得复用第 1 轮 `acceptance-agent`，也不得修改业务代码）

## Goal

对 spec-001 第 1 轮 FAIL 后的返工结果做独立复验，按 AC-1 ~ AC-14 全量核查（重点：多文件失败隔离、AC-10 README 简介、AC-11 文档一致性、R-1 ~ R-4），更新 `specs/spec-001-foundation/acceptance.md` 为复验结果（PASS / FAIL），并写 `.ai/prompts/implementation-report-acceptance-round2.md`。共享任务：`task-6`（开始前 claim）。

## Context

第 1 轮验收（见 `specs/spec-001-foundation/acceptance.md` 历史结果与 `.ai/prompts/implementation-report-acceptance.md`）判定 FAIL，阻塞项：

1. 多文件输入未逐文件处理与失败隔离（Spec 边界条件）；
2. README.md 英文简介 122 字符 > 120（AC-10）；
3. 文档与实现存在可复现不一致（AC-11）；
4. 次要：rewriter 额外导出未文档化、缺多文件失败隔离测试。

返工要求见 `specs/spec-001-foundation/rework.md`，返工实施报告见 `.ai/prompts/implementation-report-rework.md`。你的职责是独立判断返工是否真正解决，而不是复述报告。

## Project Mode

NEW

## Spec

- `specs/spec-001-foundation/spec.md`（AC-1 ~ AC-14、边界条件、FR-1 ~ FR-12）
- `specs/spec-001-foundation/plan.md`
- `specs/spec-001-foundation/rework.md`
- `specs/spec-001-foundation/acceptance.md`（第 1 轮 FAIL 详情，复验时覆盖为第 2 轮结果并保留历史摘要）
- `.ai/prompts/implementation-report-rework.md`（返工报告）
- 相关 Decision：`.ai/decisions/decision-001` ~ `decision-004`
- 首轮实施报告：`.ai/prompts/implementation-report-core.md` / `-prompts.md` / `-pipeline-cli.md`

## Relevant Files

`AGENTS.md`、`constitution/`、`.ai/rules/`、`.ai/workflows/acceptance.md`、上述 Spec / 报告、`packages/`、`tests/`、`docs/`、README、根配置、CI。

## Scope

- 可写：`specs/spec-001-foundation/acceptance.md`、`.ai/prompts/implementation-report-acceptance-round2.md`。
- 只读：其余全部（不得修改业务代码、测试、文档、配置）。

## Out of Scope

- 不修复问题；不重新实施；不改冻结契约；不 commit / push / 切分支；不联网、不调用真实模型；不创建子 Agent。

## Constraints

- 验证范围 S3：可全量 `pnpm install --frozen-lockfile`、`pnpm typecheck`、`pnpm test`、`pnpm format:check`、`pnpm check`，并做 CLI / eval / 多文件失败隔离冒烟。
- 重点复验：
  1. **多文件失败隔离**：`lint human.txt missing.txt ai.txt` 与 `clean` / `score` 类似场景 → 可读文件结果仍输出、stderr 含中文错误、退出码取最严重值（2）；`--json` 保留成功结果与错误；单文件 / stdin 行为不变；新增测试存在且断言充分。
  2. **AC-10**：README.md 英文简介按字符数（`[...line].length < 120`）且单行；Banner / 4 徽章 / 中英结构 / 命令一致。
  3. **AC-11**：逐项核对第 1 轮 Issues 3–8 的修正（detection-rules 基线、研究文档、api.md 错误时机、tech-stack profiles.ts、providers ChatGPT 示例 token、README 字段命名与措辞、rewriter 额外导出说明）；不得出现新的不一致。
  4. AC-1 ~ AC-9、AC-12、AC-13 回归：全量测试与 eval 三语料数值（recall ≥0.8 / FPR ≤0.2）、无 skip/only、无真实网络/密钥、冻结契约未改、Agent 结构完整、Git 仍在 `dev` 且无未授权 commit/push。
  5. 测试数量只增不减（原 304），无删除 / 跳过 / 放宽断言。
- 只记录实际执行结果；FAIL 时按 AC / 问题列出可复现步骤与必要返工项。

## Acceptance Criteria

- [ ] `specs/spec-001-foundation/acceptance.md` 更新为第 2 轮结果，Result 为 `PASS` 或 `FAIL`；覆盖 AC-1 ~ AC-14 与 Spec 边界条件。
- [ ] Validation 记录 Risk Level、实际命令与结果（含多文件复现、eval 数值）。
- [ ] `.ai/prompts/implementation-report-acceptance-round2.md` 写入复验报告。
- [ ] 若 FAIL：列出可复现问题、影响与返工项；不修改业务代码。

## Commands

```bash
git status --short --branch
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm format:check
pnpm check

# 多文件失败隔离（可读 + 不可读 + 可读）
printf '嗯 行\n' > /tmp/raf-human.txt; printf '总的来说，希望对你有所帮助。\n' > /tmp/raf-ai.txt
node packages/cli/src/index.ts lint /tmp/raf-human.txt /tmp/raf-missing.txt /tmp/raf-ai.txt; echo "exit=$?"
node packages/cli/src/index.ts lint /tmp/raf-human.txt /tmp/raf-missing.txt /tmp/raf-ai.txt --json; echo "exit=$?"
node packages/cli/src/index.ts clean /tmp/raf-human.txt /tmp/raf-missing.txt; echo "exit=$?"
node packages/cli/src/index.ts score /tmp/raf-human.txt /tmp/raf-missing.txt; echo "exit=$?"

# CLI 与 eval 回归
pnpm raf -- --help
pnpm raf -- providers
pnpm raf -- eval tests/fixtures/corpus/benchmark.jsonl --provider deepseek
pnpm raf -- eval tests/fixtures/corpus/chatgpt.jsonl --provider chatgpt
pnpm raf -- rewrite --provider deepseek --dry-run
```

## Expected Output

最终消息返回 `# Acceptance Report`（Result / Spec Coverage / Validation / Issues / Regression Risks / Required Rework），并说明第 1 轮阻塞项是否真正修复、证据与复现命令；然后 `team_task_update` 将 task-6 标记 complete。不得修改业务代码或伪造运行结果。
