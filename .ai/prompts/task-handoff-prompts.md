# Task Handoff — prompts：DeepSeek / ChatGPT 提示词包

## Role

Implementation

## Goal

在 `packages/prompts/` 内实现 `@remove-ai-feel/prompts`：DeepSeek 与 ChatGPT 两套独立提示词包（契约 / 反模式 / 场景约束 / 采样参数）、共享拼装工具、注册表与 `buildHumanizePrompt` / `buildRewritePrompt`；测试全绿、scoped 类型检查通过。共享任务：`task-2`（开始前 `team_task_list` → `team_task_get task-2` → claim）。

## Context

`remove-ai-feel` 是新初始化的去 AI 味工具包，核心要求之一是「目录结构符合行业规范，DeepSeek 与 ChatGPT 的提示词可能略有不同」。本任务按提供方拆目录，共享接口不共享内容，详见 `.ai/decisions/decision-003-provider-prompt-packs.md`。

参考实现（同一作者，允许迁移）：`/Users/yang/project/agent-town/apps/server/src/llm/prompts.ts`（DeepSeek 契约注入、数值化约束、反模式）、`apps/server/src/llm/style.ts` 中的 `DEEPSEEK_STYLE_CONTRACT`、`apps/server/src/llm/voice.ts`（声音卡思路，本任务只保留 persona / sampleLines 入口）、`/Users/yang/project/agent-town/specs/spec-005-deepseek-voice/spec.md`、`/Users/yang/project/agent-town/docs/research/deepseek-voice.md`。

## Project Mode

NEW

## Spec

- `specs/spec-001-foundation/spec.md`（FR-5、FR-6、边界条件、AC-5）
- `specs/spec-001-foundation/plan.md`（「prompts」实现细节 + 公共接口契约 + 数据流）
- 冻结契约：`packages/prompts/src/types.ts`（**只读**，公共类型不得修改；其中已含 `SceneLintLimits`）
- 依赖：`packages/core/src/types.ts`（`ProviderId`、`StyleScene`、`LintIssue` 等类型；core 包正在并行实施，只使用类型，不依赖 core 运行时实现）

## Relevant Files

必读：`AGENTS.md`、`constitution/mission.md`、`constitution/tech-stack.md`、`.ai/rules/`、本交接、Spec/Decision/参考文件、`packages/prompts/src/types.ts`、`packages/prompts/package.json`、`packages/prompts/tsconfig.json`、`packages/core/src/types.ts`。

预计新建（写作用域 `packages/prompts/`）：

```text
packages/prompts/src/shared/{scenes,format}.ts
packages/prompts/src/providers/deepseek/{contract,anti-patterns,parameters,prompts,index}.ts
packages/prompts/src/providers/chatgpt/{contract,anti-patterns,parameters,prompts,index}.ts
packages/prompts/src/registry.ts
packages/prompts/src/index.ts（替换现有占位）
packages/prompts/src/**/*.test.ts
```

`src/types.ts` 已存在，**不得修改**。

## Scope

- 可写：`packages/prompts/` 下除 `src/types.ts` 外的文件。
- 可写：`.ai/prompts/implementation-report-prompts.md`（实施报告）。
- 只读：其他 package、根配置、`docs/`、`constitution/`、`specs/`、`.ai/` 其他文件、agent-town 仓库。

## Out of Scope

- core / rewriter / cli / 文档 / 根配置。
- 不修改冻结契约；不在 prompts 内实现检测 / 清洗逻辑（那是 core 的职责）。
- 不联网、不调用模型、不新增运行时依赖、不改 Git 分支、不 commit / push。

## Constraints

- TypeScript 7 严格模式、ESM、Node 24 原生 TS：只用可擦除语法，禁止 `enum` / `namespace` / 参数属性；相对导入带 `.ts` 扩展名；类型导入用 `import type`。
- 只从 `@remove-ai-feel/core` 导入**类型**（`import type { ProviderId, StyleScene, LintIssue } from '@remove-ai-feel/core'`）；不依赖 core 的运行时导出（core 正在并行施工）。
- 公共 API 严格按 plan.md：`SCENE_DEFAULTS`、`resolveConstraints`、`resolveLintLimits`、`PROMPT_PACKS`、`getPromptPack`、`listPromptPacks`、`buildHumanizePrompt`、`buildRewritePrompt`，并从 `src/index.ts` 导出 `types.ts` 全部类型。
- 两套提示词内容要求：

**DeepSeek（默认 zh，支持 en）**

- `contract.ts`：`getDeepSeekContract(language)` 返回 ≤700 字中文契约 / 等价英文；覆盖：说人话、短句断句、允许不完整与「不知道 / 不接」、先反应不分析、不总结升华、不客服腔 / 咨询腔、不用书面连接词与「不是…而是…」、不用 Markdown / emoji / 旁白、句末不加「。」、事实不变；附数值约束（每句 3–22 字、至少 1 句 ≤8 字、逗号 ≤1/句）。英文版需保留「中文 AI 腔症状对英文输出同样成立」的说明。
- `anti-patterns.ts`：中文反模式清单（小说 / 爽文腔、总结升华、客服腔、咨询腔、元关系评论、书面腔、格式装饰），英文版等价；名称可与 core 检测规则对应。
- `parameters.ts`：thinking `disabled`；temperature 按场景 chat 1.1 / post 1.0 / reply 0.95 / long-form 0.9 / thought 0.85；`maxOutputTokens` 按场景给出；notes 说明「非 thinking 下 top_p 固定 1.0、penalty 已废弃，因此不设置」。
- `prompts.ts`：`build` 生成 system（身份 / 契约 / 场景写法规则 / 反模式 / 输出格式）+ user（话题 / 人设 / 受众 / few-shot 样句 / 额外要求）；`buildRewrite` 把待改写文本、issues（最多 8 条）、attempt 与「只改表达不改事实」写清楚；长文（long-form）允许段落与句号、禁分点与总结腔。

**ChatGPT（默认 en，支持 zh）**

- `contract.ts`：英文契约（≤1200 字符）：plain prose、vary sentence length（混入 ≤6 词短句）、take a position、no preamble / no closing offer、no "Certainly / Great question / I hope this helps / Let me know"、no "it's not just X, it's Y"、no rule-of-three triads、no "delve / tapestry / testament / realm / leverage"、no em-dash overuse、no bold headings / bullet lists unless asked、no moralizing / hedging / restating the question、be specific、allow informal fragments；中文版等价翻译并点名中文 AI 腔症状。
- `anti-patterns.ts`：英文反模式清单（assistant tone、cliché、hedging、summary、format、emoji、dash、hype 等）；中文版等价。
- `parameters.ts`：`reasoningEffort: 'minimal'`（long-form 可 'low'）、`verbosity: 'low'`、`maxOutputTokens` 按场景；**不设置 temperature**，notes 说明推理模型不支持 / 以官方文档为准。
- `prompts.ts`：输出格式要求与 DeepSeek 包不同（英文场景规则），但接口一致。

**共享**

- `SCENE_DEFAULTS`：chat 60 字 / 3 句 / 逗号 2；post 80 / 2 / 2；reply 80 / 2 / 2；long-form 600 / 12 / 6；thought 60 / 1 / 1；含 `noMarkdown`、`maxQuestions` 合理默认（long-form noMarkdown 默认 false，其余 true）。
- `resolveConstraints(scene, overrides?)` 返回生效约束（minSentences 等缺失时不强制）；`resolveLintLimits(scene, constraints?)` 返回 lint 硬上限（如 maxChars × 1.5、maxCommas × 2、aiScoreLimit 60，long-form 放宽），供 CLI / rewriter 复用。
- 场景中文标签 / 说明放 shared；中英 output requirement 明确（ChatGPT 不要求 JSON）。
- 测试至少覆盖：两包 meta（version 0.1.0、defaultLanguage、languages）、契约长度与关键字、两 provider 反模式差异、五场景约束生效、constraints 覆盖、zh/en 切换、persona / sampleLines / audience / extraInstructions 注入、buildRewritePrompt 含待改写文本与 issues、参数差异断言（DeepSeek 有 temperature + thinking 且无 top_p / penalty；ChatGPT 有 reasoningEffort + verbosity 且无 temperature）、`listPromptPacks` 两包版本、`resolveLintLimits` 各场景上限。

## Acceptance Criteria

- [ ] `pnpm exec tsc -p packages/prompts/tsconfig.json` 通过。
- [ ] `pnpm exec vitest run packages/prompts` 全部通过，无 skip / only。
- [ ] 公共 API 与 plan.md 一致；`src/index.ts` 导出 types 全部类型 + 上述函数 / 常量。
- [ ] DeepSeek / ChatGPT 目录各自独立，契约与反模式内容真实可区分（非复制改名），参数差异有测试断言。
- [ ] 支持 zh / en 与五种场景、生成 / 改写两种提示词。
- [ ] 不修改 `src/types.ts`、不新增依赖、不联网、无密钥。
- [ ] 实施报告写入 `.ai/prompts/implementation-report-prompts.md`。

## Commands

```bash
pnpm exec tsc -p packages/prompts/tsconfig.json
pnpm exec vitest run packages/prompts
```

## Expected Output

最终消息返回 `# Implementation Report`：Summary / Files Changed / Important Decisions / Validation（Risk Level: S2，实际命令与结果）/ Known Limitations / Remaining Questions。明确说明两包差异、默认语言与参数选择、是否修改冻结契约、测试数量与结果。无法完成时如实报告，不得伪造通过。
