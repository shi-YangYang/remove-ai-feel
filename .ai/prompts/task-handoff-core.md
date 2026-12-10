# Task Handoff — core：去 AI 味核心引擎

## Role

Implementation

## Goal

在 `packages/core/` 内实现 `@remove-ai-feel/core`：中英 AI 腔检测、出站清洗、结构指标、文风评分与目标对照、lint，全部为可单测纯函数、零运行时依赖；测试全绿、scoped 类型检查通过。共享任务：`task-1`（开始前 `team_task_list` → `team_task_get task-1` → claim）。

## Context

`remove-ai-feel` 是新初始化的去 AI 味工具包（DeepSeek / ChatGPT）。`agent-town` 项目（同一作者，路径 `/Users/yang/project/agent-town`）已实现并真实评测过 DeepSeek 文风层，本任务以 `apps/server/src/llm/style.ts` 为蓝本迁移并通用化。用户明确授权直接参考 / copy。重要决策：`.ai/decisions/decision-002-core-detection-from-agent-town.md`、`decision-004-rewrite-once-pipeline.md`。

## Project Mode

NEW

## Spec

- `specs/spec-001-foundation/spec.md`（FR-1 ~ FR-4、边界条件、AC-2/AC-3/AC-4）
- `specs/spec-001-foundation/plan.md`（「core」实现细节 + 公共接口契约）
- 冻结契约：`packages/core/src/types.ts`（**只读**，公共类型不得修改）
- 参考实现：`/Users/yang/project/agent-town/apps/server/src/llm/style.ts`、`/Users/yang/project/agent-town/apps/server/src/llm/__tests__/style.test.ts`、`/Users/yang/project/agent-town/docs/research/deepseek-voice.md`、`/Users/yang/project/agent-town/specs/spec-005-deepseek-voice/spec.md`

## Relevant Files

必读：`AGENTS.md`、`constitution/mission.md`、`constitution/tech-stack.md`、`.ai/rules/`（全部）、本交接、上述 Spec/Decision/参考文件、`packages/core/src/types.ts`、`packages/core/package.json`、`packages/core/tsconfig.json`。

预计新建（写作用域 `packages/core/`）：

```text
packages/core/src/constants.ts
packages/core/src/profiles.ts
packages/core/src/detect/{rules-zh,rules-en,rules,detect}.ts
packages/core/src/clean/clean.ts
packages/core/src/metrics/{sentences,structure,similarity,score}.ts
packages/core/src/lint/lint.ts
packages/core/src/index.ts（替换现有占位，重新导出 types + 上述公共 API）
packages/core/src/**/*.test.ts（测试可就近放在模块目录）
```

可按需要拆分子文件，但公共 API 必须与 plan.md「公共接口契约」一致。`src/types.ts` 已存在，**不得修改**。

## Scope

- 可写：`packages/core/` 下除 `src/types.ts` 外的文件。
- 可写：`.ai/prompts/implementation-report-core.md`（实施报告，按 AGENTS.md 第 14 节格式）。
- 只读：仓库其他目录、其他 package、根配置、`docs/`、`constitution/`、`specs/`、`.ai/` 其他文件、agent-town 仓库。

## Out of Scope

- prompts / rewriter / cli / 根配置 / 文档。
- 不修改冻结契约 `src/types.ts`；如确需变更，停止并报告协调 Agent。
- 不做真实网络请求，不新增运行时依赖，不改 Git 分支、不 commit / push。

## Constraints

- TypeScript 7 严格模式、ESM、Node 24 原生 TS：只用可擦除语法，禁止 `enum` / `namespace` / 参数属性；相对导入必须带 `.ts` 扩展名；类型导入用 `import type`。
- 零运行时依赖，只用 Node 内建模块（本任务基本不需要）。
- 遵循 `constitution/tech-stack.md` 与 `.ai/rules/backend-design.md`（职责清晰、纯函数、可测试）。
- 规则表与公式迁移自 `agent-town style.ts`，但按要求通用化：
  - `AI_TELL_PATTERNS` 拆为 `ZH_AI_TELL_RULES`（≥20 条，保留原 id / 权重 / pattern / example，可微调）+ `EN_AI_TELL_RULES`（≥14 条英文规则）；`AI_TELL_RULES` 为两者合并；规则含 `language: 'zh' | 'en'`。
  - 删除 agent-town 的产品概念（organization / line 场景、角色 / 组织文本）；保留检测、清洗、指标算法。
  - 评分公式：`rawWeight = Σ weight × min(matches,2)`；`density = rawWeight / max(visibleLength, minLength) × 100`；`score = min(100, round(density × 2))`；可见长度 ≤4 时分数上限 10；判定用 `profile.detection`（deepseek: mild 30 / ai 55 / minLength 40；chatgpt: mild 28 / ai 50 / minLength 120）。
  - `detectLanguage`：汉字数 ≥ 拉丁词数×2 → `zh`；拉丁词数 ≥ 汉字数×2 → `en`；否则 `mixed`。中英规则都参与检测，引号内内容剥离后计数。
  - `STYLE_PROFILES.deepseek` 中文目标：avg ≤18、short ≥0.10、commas ≤70、question ≥0.03、roleSimilarity <0.11、emDash ≤6、bullet ≤0.05；基线 agent-town 实测值（见 plan / research 文档）。`chatgpt` 中文目标同结构值但 `baseline: null` + notes 标注待标定；两者 `englishTargets`：avg ≤22（词）、short ≥0.10（≤5 词）、commas ≤80/千词、question ≥0.02、emDash ≤4/千字符、bullet ≤0.05、similarity <0.11。
  - `structureMetrics` 单位随主导语言切换：中文句长按字、分母千汉字；英文句长按词、分母千词；emDash / bullet / bold 按千字符统计。`splitSentences` 兼容中英句末标点与换行。
  - 清洗新增英文助手开场 / 收尾清理；`CleanOptions` 各项默认开启，`trailingPeriod` 默认 true，`keepLineBreaks` 默认 false。
- 公共 API 名称与签名严格按 plan.md；`src/index.ts` 必须导出 `types.ts` 全部类型 + 全部公共函数 / 常量。
- 测试要求：规则表完整性（id 唯一、权重 >0、language 合法）、干净文本 human、典型 AI 腔命中（中文至少 10 条规则各命中一次、英文至少 8 条）、引号豁免、极短文本不误判、中英混排语言判定、评分边界（0/100、短文本上限）、清洗各分支（Markdown/emoji/旁白/客服/英文开场收尾/句末句号/包裹引号/空结果）、结构指标手工样本断言、相似度、styleScore / evaluateStyleTargets 通过与否、lintSpeech 各 issue 码、lintConversation 批次检查、needsStyleRetry。测试不得联网。

## Acceptance Criteria

- [ ] `pnpm exec tsc -p packages/core/tsconfig.json` 通过（scoped 类型检查）。
- [ ] `pnpm exec vitest run packages/core` 全部通过，无 skip / only。
- [ ] `packages/core/src/index.ts` 导出 plan.md 契约中全部符号；其他 package 可 `import { detectAiFlavor } from '@remove-ai-feel/core'`。
- [ ] 中英规则数量与关键字段符合上文；规则 id 与 agent-town 对齐（中文），英文规则覆盖 plan 列出的类别。
- [ ] 检测、清洗、指标、评分、lint 行为符合 Spec FR-1 ~ FR-4 与边界条件。
- [ ] 不修改 `src/types.ts`、不新增依赖、不联网、无密钥。
- [ ] 实施报告写入 `.ai/prompts/implementation-report-core.md`，如实记录验证命令与结果。

## Commands

```bash
pnpm exec tsc -p packages/core/tsconfig.json
pnpm exec vitest run packages/core
# 全部完成后可选：pnpm typecheck（其他 package 可能仍在施工，失败不视为本任务失败，但需说明）
```

## Expected Output

完成后在最终消息中返回 `# Implementation Report`，包含 Summary / Files Changed / Important Decisions / Validation（Risk Level: S2，实际命令与结果）/ Known Limitations / Remaining Questions。明确说明是否修改了冻结契约、是否新增依赖、测试实际数量与通过情况。若无法完成，如实报告阻塞点，不得伪造通过。
