# Decision-001：技术栈与 pnpm workspace 结构（Node 原生 TS、零运行时依赖）

## Context

`remove-ai-feel` 是从空白仓库初始化的新项目，目标是把 agent-town 的 DeepSeek 文风层经验沉淀为可复用工具包，并同时服务 DeepSeek 与 ChatGPT。项目将长期维护规则、提示词包与 CLI，需要：严格类型、可单测、零运行时依赖、provider 提示词目录隔离、清晰的多包边界。

当前环境：Node 24（原生 TypeScript 类型擦除可用）、pnpm 12、TypeScript 7、Vitest 5；用户已有项目 agent-town 采用 pnpm workspace + TypeScript + Vitest，但以 `tsx` 运行 TS。

## Decision

1. 采用 pnpm workspace monorepo，四个 package：`@remove-ai-feel/core`、`@remove-ai-feel/prompts`、`@remove-ai-feel/rewriter`、`@remove-ai-feel/cli`。
2. TypeScript 7 严格模式 + ESM；Node.js >= 24 原生运行 TypeScript（`erasableSyntaxOnly`，源码相对导入使用 `.ts` 扩展名），不引入 tsx / ts-node。
3. 测试用 Vitest 5；类型检查 `tsc --noEmit`；格式检查 Prettier 3；CI 为 GitHub Actions（install → typecheck → format:check → test）。
4. 运行时零第三方依赖：HTTP 使用全局 `fetch`，参数解析使用 `node:util` 的 `parseArgs`，文件 / 路径使用 `node:fs` / `node:path`。
5. 当前不产出构建产物，包 `exports` 直接指向 `src/index.ts`；发布 npm 前在 roadmap Phase 3 引入构建（届时保持公共 API 不变并补 d.ts）。

## Reason

- Node 24 原生 TS 让「库 + CLI」无需任何构建工具即可运行，减少工程复杂度与依赖面；`erasableSyntaxOnly` 提前约束语法，避免未来构建时返工。
- 四个 package 的边界与职责天然对应「检测 → 提示词 → 管线 → 用户入口」，便于分别测试与后续被 DSH 插件 / MCP / 其他应用按需消费。
- 零运行时依赖符合安全、体积与可嵌入性要求，也避免供应链风险；CLI 需求简单，无需 commander 等框架。
- Vitest + tsc + Prettier 与用户既有工程习惯一致，学习与维护成本低。

## Alternatives

- **单包仓库**（`src/core` + `src/prompts` + `src/cli`）：更少配置，但 provider 提示词、核心引擎、CLI 的边界容易在演进中变模糊，且无法按包消费；不采纳。
- **引入 tsup / unbuild 构建**：当前阶段增加配置与依赖、且无发布需求；延后到 Phase 3。
- **使用 tsx 运行 TypeScript**：Node 24 已原生支持且无需额外依赖；仅在其他 Node 版本需要时作为兜底方案再评估。
- **使用 Zod / commander / dotenv**：功能简单且可用 Node 内建能力覆盖；不引入。

## Consequences

- 开发与 CI 无需构建步骤，测试直接跑源码；但发布 npm 前必须补构建与包导出检查（Phase 3 的明确任务）。
- 源码导入必须写 `.ts` 扩展名、禁止 enum / namespace 等不可擦除语法，新贡献者需遵循（`constitution/tech-stack.md` 已写明）。
- 跨包契约集中在两个 `types.ts`，变更需协调；`pnpm typecheck` 是全仓库单一 tsconfig，不做 project references（规模小，收益不足）。
- 零运行时依赖意味着英文分词、HTTP 重试等能力需自行实现；当前保持最小实现，按 Spec 范围控制。
