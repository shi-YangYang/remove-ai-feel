# Workflow — 验收

## 输入（必读）

1. `AGENTS.md`（含项目特定配置）、`constitution/` 相关文件。
2. 当前 Spec 的 `spec.md`、`plan.md`、各实施 Agent 的 Implementation Report、相关 diff 与测试。
3. `.ai/rules/` 全部规则、相关 Decision。

## 步骤

1. 逐条核对 Spec 验收标准（AC-1 ~ AC-14），形成覆盖表；不接受「看起来没问题」，需要可核验证据（命令输出、文件内容、测试断言）。
2. 检查实现是否遵守技术约束与目录规则：契约是否被擅自修改、是否改无关代码、是否新增依赖、是否使用不可擦除语法。
3. 按风险级别执行验证（AGENTS.md 第 22 节）：`pnpm typecheck`、`pnpm test`、`pnpm format:check`，以及针对 Spec 关键行为的定向测试 / CLI 冒烟；必要时亲自运行 CLI。
4. 审查测试质量：是否覆盖 Spec 关键行为，是否存在被删除 / 跳过的用例，断言是否被放宽，fixtures 是否真实标注。
5. 输出 `specs/spec-001-foundation/acceptance.md`：Result 只能为 `PASS` / `FAIL`；FAIL 时列出可复现的问题与必要返工项；不修改业务代码。

## 禁止

- 验收 Agent 不修改业务代码（可运行测试、读取文件、运行 CLI）。
- 不以「测试通过」代替 Spec 覆盖检查；也不机械重复全部检查。
