# Task Handoff — acceptance：spec-001-foundation 独立验收

## Role

Acceptance（独立验收 Agent；不得修改业务代码）

## Goal

独立验收 `specs/spec-001-foundation/`（AC-1 ~ AC-14），产出 `specs/spec-001-foundation/acceptance.md`，Result 只能为 `PASS` / `FAIL`。共享任务：`task-4`（开始前 `team_task_list` → `team_task_get task-4` → claim）。

## Context

`remove-ai-feel` 是新建的去 AI 味工具包（DeepSeek / ChatGPT），本次 Spec 交付四层能力：core 检测 / 清洗 / 指标 / lint、prompts 按提供方提示词包、rewriter 客户端与一次重写管线、CLI 七命令，以及 Agent 结构、文档、语料与测试。实施由三个实施 Agent 完成，报告见 `.ai/prompts/implementation-report-*.md`。你是新的独立验收 Agent，与实施无关。

## Project Mode

NEW

## Spec

- `specs/spec-001-foundation/spec.md`（**逐条核对 AC-1 ~ AC-14、FR-1 ~ FR-12、边界条件、技术约束**）
- `specs/spec-001-foundation/plan.md`
- 相关决策：`.ai/decisions/decision-001` ~ `decision-004`
- 实施报告：`.ai/prompts/implementation-report-core.md`、`implementation-report-prompts.md`、`implementation-report-pipeline-cli.md`

## Relevant Files

必读：`AGENTS.md`（含项目特定配置）、`constitution/mission.md`、`constitution/tech-stack.md`、`.ai/rules/` 全部、`.ai/workflows/acceptance.md`、上述 Spec / Plan / Decision / 实施报告、`packages/*/src/**`、`tests/**`、`docs/**`、`README.md`、`README.zh-CN.md`、根配置、`.github/workflows/ci.yml`。

## Scope

- 可写：`specs/spec-001-foundation/acceptance.md`、`.ai/prompts/implementation-report-acceptance.md`。
- 只读：其余全部文件（**不得修改业务代码、测试、文档、配置**）。

## Out of Scope

- 不修复问题（发现即记录）；不重新实施；不修改冻结契约。
- 不执行 commit / push / 分支切换；不联网；不调用真实模型 API（无密钥，且本次验收不需要）。
- 不创建子 Agent。

## Constraints

- 按 AGENTS.md 第 22 节确定验证范围，核心 Spec 属 S3（跨 4 个 package、公共 API、安全 / 密钥、文档）：可运行全量 `pnpm typecheck`、`pnpm test`、`pnpm format:check`，并做 CLI 冒烟。
- 只记录实际执行的命令与结果；未执行项如实写明。
- 验收重点：
  1. AC 逐项覆盖（含数值门槛：fixtures 准确率、DeepSeek 目标值、ChatGPT 基线与参数差异）。
  2. 契约是否被擅自修改（`git diff` / 文件内容对照冻结 type 文件）。
  3. 是否存在跳过 / 删除用例、放宽断言、测试联网、读取真实密钥。
  4. 公共 API 与 plan.md 契约是否一致；CLI 退出码与 `--json` 是否符合 Spec FR-9。
  5. 文档（README 按 Standard Readme、Banner 相对路径、徽章、七份 docs）与实现是否一致；中英 README 是否一致。
  6. Agent 结构是否完整、Git 是否在 `dev` 分支、无未授权 commit / push。
  7. 安全：无密钥、`.env` 未跟踪、错误信息不泄露密钥。
- 独立判断，不重复实施 Agent 的完整自测；但对关键 AC 需亲自运行命令或阅读断言核实证据。

## Acceptance Criteria

本任务自身完成条件：

- [ ] `specs/spec-001-foundation/acceptance.md` 已写入，Result 为 `PASS` 或 `FAIL`。
- [ ] Spec Coverage 表覆盖 AC-1 ~ AC-14，每项有证据（命令输出 / 文件 / 测试名）。
- [ ] Validation 记录 Risk Level、实际执行的检查与结果。
- [ ] FAIL 时列出可复现问题、影响与必要返工项（按 AC 编号）。
- [ ] `.ai/prompts/implementation-report-acceptance.md` 写入验收报告。

## Commands

```bash
git status --short --branch
pnpm typecheck
pnpm test
pnpm format:check
pnpm raf -- --help
pnpm raf -- providers
pnpm raf -- lint tests/fixtures/corpus/chatgpt.jsonl --provider chatgpt --json
pnpm raf -- score tests/fixtures/corpus/deepseek.jsonl --provider deepseek
pnpm raf -- clean tests/fixtures/corpus/deepseek.jsonl 2>/dev/null | head
pnpm raf -- prompt --provider deepseek --scene chat --topic "测试" --json
pnpm raf -- eval tests/fixtures/corpus/benchmark.jsonl --provider deepseek
pnpm raf -- eval tests/fixtures/corpus/chatgpt.jsonl --provider chatgpt
pnpm raf -- rewrite --provider deepseek --dry-run
# 只查看，不真实调用模型（无密钥时 rewrite 会退出码 2，属预期）
```

## Expected Output

最终消息返回 `# Acceptance Report`（Result / Spec Coverage / Validation / Issues / Regression Risks / Required Rework），并说明：

- 实际运行了哪些命令、结果如何；
- 哪些 AC 通过 / 失败及证据；
- 若 FAIL，按 AC 列出返工项与复现步骤；
- 是否发现契约被修改、测试被削弱、文档与实现不一致、敏感信息泄露。
  然后用 team_task_update 将 task-4 标记 complete（expected_revision 用最新值）。不得修改任何业务代码。
