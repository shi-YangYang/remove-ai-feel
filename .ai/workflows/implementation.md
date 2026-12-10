# Workflow — 实施

## 输入（必读）

1. `AGENTS.md`（含项目特定配置）、`constitution/mission.md`、`constitution/tech-stack.md`。
2. `.ai/rules/` 全部规则（后端 / 前端按任务分别遵循）。
3. 当前 Spec 的 `spec.md`、`plan.md`，相关 Decision，任务交接 `.ai/prompts/task-handoff-*.md`。
4. 只读参考：`agent-town` 仓库中的 `apps/server/src/llm/style.ts`、`prompts.ts`、`specs/spec-005-deepseek-voice/`、`docs/research/deepseek-voice.md`（同一作者，允许迁移）。

## 步骤

1. 确认写作用域：只修改交接中列出的目录 / 文件；`packages/*/src/types.ts` 等冻结契约、根配置、其他 package、文档与 Agent 结构默认只读，需要变更时停止并报告协调 Agent。
2. 阅读现有代码、测试与契约，确认既有约定；不重复实现已有能力。
3. 按 Plan 顺序实施；每完成一个逻辑单元就补充对应测试。代码注释与文档使用中文，标识符使用英文。
4. 本地验证按风险级别执行（AGENTS.md 第 22 节）：优先运行本 package 的测试与类型检查；不得把未运行写成通过。
5. 自检：无调试残留、无密钥、无无关改动；文件职责单一；错误处理与边界条件符合 Spec。
6. 返回 Implementation Report（AGENTS.md 第 14 节），如实记录验证命令与结果、已知限制、待确认问题。

## 禁止

- 不做最终验收（由独立验收 Agent 负责）。
- 不绕过协调 Agent 作重大产品 / 接口决策。
- 不修改本任务范围外的模块、不升级无关依赖、不顺手重构。
- 不新增运行时第三方依赖；不发起真实网络请求（测试通过注入假 fetch / 假客户端）。
