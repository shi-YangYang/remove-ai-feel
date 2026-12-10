# Implementation Report — packages/prompts：DeepSeek / ChatGPT 提示词包

## Summary

在 `packages/prompts/` 内完成 `@remove-ai-feel/prompts` 的实施：DeepSeek 与 ChatGPT 两套**内容独立**、接口统一的提示词包（常驻契约 / 反模式 / 场景写法规则 / 采样参数 / 生成与改写构建），以及共享的场景默认值、约束解析、lint 硬上限与提示词拼装工具。

- 公共 API 与 `specs/spec-001-foundation/plan.md` 完全一致：`SCENE_DEFAULTS`、`resolveConstraints`、`resolveLintLimits`、`PROMPT_PACKS`、`getPromptPack`、`listPromptPacks`、`buildHumanizePrompt`、`buildRewritePrompt`，并从 `src/index.ts` 导出 `types.ts` 全部类型。
- 两包均支持 `zh` / `en` 与 `chat` / `post` / `reply` / `long-form` / `thought` 五种场景，以及生成 / 改写两种提示词；默认语言分别为 `zh` / `en`，版本均为 `0.1.0`。
- 两包差异是真实内容差异，不是复制改名：DeepSeek 是中文优先的数值化结构约束 + thinking 关闭 + 分场景 temperature（不设 top_p / penalty）；ChatGPT 是英文优先的契约与英文反模式词表（`delve`、`it's not just X, it's Y`、`I hope this helps` 等）+ `reasoningEffort` / `verbosity`，不设 temperature。
- 冻结契约 `packages/prompts/src/types.ts` 未修改；未新增依赖、未联网、未切换分支、未 commit / push、未修改其他 package / 根配置 / 文档。

## Files Changed

新增（均在写作用域 `packages/prompts/` 内）：

| 文件                                                                                                                                                                 | 职责                                                                                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/shared/scenes.ts`                                                                                                                                               | `SCENE_DEFAULTS`（chat 60/3/2、post 80/2/2、reply 80/2/2、long-form 600/12/6、thought 60/1/1，含 `noMarkdown` / `maxQuestions` 默认）、场景中英标签与说明、`resolveConstraints`、`resolveLintLimits`（软目标 ×1.5 / ×2 放宽，long-form AI 分上限 70）                                                                                   |
| `src/shared/format.ts`                                                                                                                                               | 跨提供方拼装工具：片段拼接、列表、语言指令、数值约束摘要、few-shot 样句、`第 n 轮未通过` 问题清单（error 优先 / 最多 8 条）、反模式渲染、话题 / 人设 / 受众 / 额外要求区块                                                                                                                                                              |
| `src/providers/deepseek/contract.ts`                                                                                                                                 | `getDeepSeekContract(zh/en)`：中文契约 535 字（≤700），覆盖说人话、短句断句、允许不知道 / 不接、先反应不分析、不总结升华、不客服腔 / 咨询腔、不书面腔 / 不是…而是…、不用 Markdown / emoji / 旁白、句末不加「。」、事实不变，附 3–22 字 / ≤8 字 / 逗号 ≤1 每句的数值约束；英文版保留「中文 AI 腔症状对英文输出同样成立」说明             |
| `src/providers/deepseek/anti-patterns.ts`                                                                                                                            | 中文 9 类结构型反模式（小说 / 爽文腔、总结升华、客服腔、心理咨询腔、元关系评论、镜像复述、书面腔、格式装饰、公文 / 宣传腔）+ 等价英文版                                                                                                                                                                                                 |
| `src/providers/deepseek/parameters.ts`                                                                                                                               | thinking `disabled`；temperature chat 1.1 / post 1.0 / reply 0.95 / long-form 0.9 / thought 0.85；分场景 `maxOutputTokens`；notes 说明 top_p 固定 1.0、penalty 已废弃故不设置                                                                                                                                                           |
| `src/providers/deepseek/prompts.ts`                                                                                                                                  | `build` = system（身份 / 语言 / 场景 / 契约 / 场景数值规则 / 反模式 / 输出格式）+ user（话题 / 人设 / 受众 / 样句 / 额外要求）；`buildRewrite` 追加待改写文本、issues、attempt 与只改事实要求；long-form 明确允许分段与句号、禁止分点 / 标题 / 总结段                                                                                   |
| `src/providers/deepseek/index.ts`                                                                                                                                    | 组装 `deepseekPromptPack: PromptPack`（meta / parametersFor / build / buildRewrite）                                                                                                                                                                                                                                                    |
| `src/providers/chatgpt/contract.ts`                                                                                                                                  | `getChatGPTContract(en/zh)`：英文契约 1135 字符（≤1200），覆盖 plain prose、句长变化（≤6 词短句）、take a position、无开场 / 收尾服务语、禁 `delve` / `tapestry` 等套话、禁 `it's not just X, it's Y` / rule-of-three / `In conclusion`、禁破折号滥用 / 加粗标题 / 分点、禁说教与重述、允许口语碎片；中文版等价翻译并点名中文 AI 腔症状 |
| `src/providers/chatgpt/anti-patterns.ts`                                                                                                                             | 英文 9 类反模式（助手开场、收尾服务语、套话词、对比句式、三连排比、模糊限定、总结重述、格式装饰、说教 / 鸡汤）+ 等价中文版                                                                                                                                                                                                              |
| `src/providers/chatgpt/parameters.ts`                                                                                                                                | `reasoningEffort` 默认 minimal（long-form low）、`verbosity` 固定 low、分场景 `maxOutputTokens`；**不设置 temperature**，notes 说明推理模型限制（以官方文档为准）                                                                                                                                                                       |
| `src/providers/chatgpt/prompts.ts`                                                                                                                                   | 与 DeepSeek 同接口，但使用英文优先的场景写法规则与 plain prose 输出格式；改写提示用 `Round n check failed` 与英文「change wording only」要求；不要求 JSON                                                                                                                                                                               |
| `src/providers/chatgpt/index.ts`                                                                                                                                     | 组装 `chatgptPromptPack: PromptPack`                                                                                                                                                                                                                                                                                                    |
| `src/registry.ts`                                                                                                                                                    | `PROMPT_PACKS`、`getPromptPack`、`listPromptPacks`、`buildHumanizePrompt`、`buildRewritePrompt`（按 provider 分发、补全默认语言与 `packVersion` / `parameters`）                                                                                                                                                                        |
| `src/index.ts`                                                                                                                                                       | 公共入口：`export * from './types.ts'` + 上述 8 个运行时 API（内部工具不对外）                                                                                                                                                                                                                                                          |
| `src/shared/scenes.test.ts`、`src/shared/format.test.ts`、`src/providers/deepseek/deepseek.test.ts`、`src/providers/chatgpt/chatgpt.test.ts`、`src/registry.test.ts` | 5 个测试文件、90 个用例                                                                                                                                                                                                                                                                                                                 |

只写（未改内容）：`.ai/prompts/implementation-report-prompts.md`（本报告）。

未修改：`packages/prompts/src/types.ts`（冻结契约）、`packages/prompts/package.json`、`packages/prompts/tsconfig.json`、其他 package、根配置、`docs/`、`constitution/`、`specs/`、`.ai/` 其他文件。

## Important Decisions

1. **共享「软目标 / 硬上限」分层**：`SCENE_DEFAULTS` 只放提示词软目标；`resolveConstraints` 合并覆盖值（`0` / `false` 也是有效覆盖，缺失字段不强制）；`resolveLintLimits` 在软目标上放宽（字数 ×1.5、逗号 ×2、AI 分 60，long-form 70）供 CLI / 重写管线直接传给 `lintSpeech`，避免两边阈值漂移。
2. **共享接口不共享内容**：`shared/` 只有场景默认值与拼装工具；契约、反模式、参数、场景写法全部放在 `providers/<provider>/` 内各自维护，符合 decision-003。
3. **改写问题清单口径**：`issues` 转成「第 n 轮未通过」时 n = `attempt - 1`（首次重写 attempt=2 对应第 1 轮），最多 8 条、error 优先、保持原顺序；`attempt` 同时写入 system 与 user，便于审计重写链路。
4. **参数差异用类型 + 测试双重保证**：`ProviderParameters` 不含 top_p / penalty 字段，DeepSeek 参数对象不设这些键；ChatGPT 参数对象不设 `temperature`。测试用 `'top_p' in params` / `toHaveProperty` 断言，而非只断言「有 temperature」。
5. **公共入口收敛**：`src/index.ts` 只导出 plan.md 约定的 8 个运行时 API 与 types；测试用动态 `import()` 断言运行时导出键集合，防止内部工具泄漏成公共 API。
6. **数值约束优先于形容词**：提示词中直接写「3–22 字」「至少 1 句 ≤8 字」「逗号 ≤2/句」「最多 3 句」「600 字」等可执行数字，由 `SCENE_DEFAULTS` + `constraints` 覆盖动态生成，避免手工复制出错。

## Validation

- Risk Level: **S2**（新增 package 内多模块实现与公共 API，影响 prompts → rewriter / cli 的消费边界；不涉及根配置、数据库、认证或网络）。
- Checks Performed:

```bash
pnpm exec tsc -p packages/prompts/tsconfig.json
# 退出码 0，无输出

pnpm exec vitest run packages/prompts
# Test Files  5 passed (5)
# Tests       90 passed (90)（scenes 16 / format 19 / deepseek 20 / chatgpt 19 / registry 16）
# 无 skip / only / todo（grep 确认）

pnpm exec prettier --check packages/prompts/src/shared packages/prompts/src/providers \
  packages/prompts/src/registry.ts packages/prompts/src/index.ts
# All matched files use Prettier code style!
```

- 关键断言覆盖：两包 meta（`0.1.0` / `defaultLanguage` / `languages`）、契约长度与关键字（DeepSeek zh 535≤700、ChatGPT en 1135≤1200）、两包反模式差异、五场景约束与覆盖、zh/en 切换、persona / sampleLines / audience / extraInstructions 注入、`buildRewritePrompt` 含失败文本与 issues、DeepSeek `temperature`+`thinking` 且无 `top_p`/`penalty`、ChatGPT `reasoningEffort`+`verbosity` 且无 `temperature`、`listPromptPacks` 版本、`resolveLintLimits` 各场景上限。
- Result: **PASS（本任务范围内 scoped tsc + vitest + 格式检查全部通过）**。

## Known Limitations

- 未联网、未调用真实模型：提示词效果未做 A/B 或真实生成验证；ChatGPT 参数能力与英文反模式清单依据 `.ai/decisions/decision-003`、交接文件与 agent-town 调研整理，使用前应以 DeepSeek / OpenAI 官方文档为准。
- 中英两版契约与反模式内容有意重复维护；后续修改提示词时需同时更新两版并递增 `meta.version`（当前 `0.1.0`），否则 A/B 对比会失真。
- 场景数值（如 long-form 600 字 / 12 句、thought 60 字）来自交接约定与 agent-town 经验阈值，尚未用本项目真实语料标定（属 roadmap Phase 2）。
- 未执行根级 `pnpm typecheck` / `pnpm test`：core / rewriter / cli 正在并行施工，且 cli / rewriter 的 workspace 链接尚未生成；按交接要求只做本包 scoped 验证，根级由协调 Agent 集成阶段统一执行。

## Remaining Questions

- 无阻塞问题。
- 跨范围提示（未擅自处理，供协调 Agent 集成时参考）：当前根 `node_modules` 未链接 `@remove-ai-feel/prompts`，`packages/cli`、`packages/rewriter` 也尚无 `node_modules`；pipeline-cli 任务开始前需先执行 `pnpm install` 生成 workspace 链接，否则其 `pnpm exec tsc` 可能无法解析 `@remove-ai-feel/prompts`。
- 提示词包内容属于经验规则，若 Phase 2 语料标定后需要调整契约数值或反模式词表，应通过新 Decision 与版本递增处理，而非静默修改。
