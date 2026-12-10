# Implementation Report — core：去 AI 味核心引擎

## Summary

在 `packages/core/` 内完成 `@remove-ai-feel/core` 全部公共 API（plan.md「公共接口契约」）：

- **检测**：中文规则 22 条（迁移自 agent-town `AI_TELL_PATTERNS`，保留 id / 权重 / 正则 / 示例）+ 英文规则 19 条（新增，覆盖英文 AI 腔类别）；引号豁免、语言判定（zh / en / mixed）、密度归一化、0–100 分、提供方阈值（deepseek mild 30 / ai 55 / minLength 40；chatgpt mild 28 / ai 50 / minLength 120）、极短文本保护。
- **清洗**：`cleanOutbound` 去 Markdown / emoji / 整行旁白 / 思考残留 / 中英文客服套话 / 英文助手开场与收尾 / 包裹引号 / 句末「。」，保留句内正常括号与语义；各项可由 `CleanOptions` 分别关闭。
- **指标与评分**：中英结构指标（句长 / 短句率 / 逗号与句号密度 / 问句率 / 语气词 / 重复开头 / 连接词单一 / 破折号 / 列表与加粗占比）、char-bigram 余弦相似度、`styleScore`、`evaluateStyleTargets`（7 项目标检查）、`STYLE_PROFILES`（deepseek 实测基线、chatgpt 基线 null 且标注待标定）。
- **lint**：`lintSpeech`（超长 / 逗号 / 问句 / AI 腔 / 8 个场景规则组 / 重复开头，long-form 与 thought 放宽默认阈值）、`needsStyleRetry`、`lintConversation`（逐句 + 批次结构检查，默认阈值随中英口径切换）。

公共类型 `src/types.ts` 未修改；未新增依赖；未联网；测试 107 个全部通过，scoped tsc 通过。

## Files Changed

写作用域内（`packages/core/`）：

| 文件                                        | 说明                                                                                                              |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `packages/core/src/constants.ts`            | `PROVIDER_IDS` / `STYLE_SCENES` / `TEXT_LANGUAGES` 常量                                                           |
| `packages/core/src/profiles.ts`             | `STYLE_PROFILES` / `getStyleProfile`：deepseek（agent-town 实测基线）、chatgpt（baseline null、notes 标注待标定） |
| `packages/core/src/shared/regex.ts`         | 内部工具：全局正则副本、命中计数、示例提取（不对外导出）                                                          |
| `packages/core/src/detect/text.ts`          | `stripQuotedContent` / `visibleLength`                                                                            |
| `packages/core/src/detect/language.ts`      | `detectLanguage` 与汉字 / 拉丁词计数工具                                                                          |
| `packages/core/src/detect/rules-zh.ts`      | `ZH_AI_TELL_RULES`（22 条，迁移 + `language: 'zh'`）                                                              |
| `packages/core/src/detect/rules-en.ts`      | `EN_AI_TELL_RULES`（19 条，英文 AI 腔规则）                                                                       |
| `packages/core/src/detect/rules.ts`         | `AI_TELL_RULES` 合并视图、按语言取规则、规则索引                                                                  |
| `packages/core/src/detect/detect.ts`        | `detectAiFlavor`（规则 + 引号豁免 + 密度归一化 + 判定）                                                           |
| `packages/core/src/clean/clean.ts`          | `cleanOutbound`（Markdown / emoji / 旁白 / 客服 / 助手套话 / 引号 / 句末标点）                                    |
| `packages/core/src/metrics/sentences.ts`    | `splitSentences` 与句长 / 开头 / 词数工具                                                                         |
| `packages/core/src/metrics/structure.ts`    | `structureMetrics`（中英口径切换）                                                                                |
| `packages/core/src/metrics/similarity.ts`   | `charBigramCosine` / `averagePairwiseSimilarity`                                                                  |
| `packages/core/src/metrics/score.ts`        | `styleScore` / `evaluateStyleTargets`                                                                             |
| `packages/core/src/lint/lint.ts`            | `lintSpeech` / `needsStyleRetry` / `lintConversation`                                                             |
| `packages/core/src/index.ts`                | 替换占位实现：导出 types 与全部公共函数 / 常量                                                                    |
| `packages/core/src/detect/detect.test.ts`   | 32 个用例：常量、规则表完整性、语言判定、引号豁免、密度 / 阈值 / 边界、中英逐规则命中                             |
| `packages/core/src/clean/clean.test.ts`     | 29 个用例：Markdown、emoji、旁白、客服、英文助手、引号与句末、选项开关、空结果                                    |
| `packages/core/src/metrics/metrics.test.ts` | 27 个用例：句子切分、中英结构指标手工断言、相似度、画像、评分与目标对照                                           |
| `packages/core/src/lint/lint.test.ts`       | 19 个用例：各 issue code、场景放宽、引号豁免、英文 lint、批次检查、阈值覆盖                                       |

写作用域外（仅本报告）：`.ai/prompts/implementation-report-core.md`。

## Important Decisions

1. **规则迁移与通用化**：中文 22 条规则保留 agent-town 的 id / weight / pattern / example，仅新增 `language: 'zh'`，并修正 `false-intimacy` 中的重复分支（`你(说|说)得对` → `你说得对`）。英文规则按英文 AI 腔特征新写 19 条（assistant-tone / cliche / hedging / triad 等），不是中文规则的翻译；`AI_TELL_RULES` 为两者只读合并视图。
2. **规则生效范围**：主导语言 zh 只跑中文规则、en 只跑英文规则、mixed 两套规则都跑；检测语言缺省用 `detectLanguage`（先剥离成对引号内容再按「汉字数 ≥ 拉丁词数×2 → zh；反向 → en；否则 mixed」判定）。
3. **评分公式与阈值**：严格按 plan 实现 `rawWeight = Σ weight × min(matches,2)`、`effectiveLength = max(visibleLength, minLength)`、`score = min(100, round(density × 倍率))`（默认倍率 2）、可见长度 ≤4 分数上限 10；判定阈值来自 `STYLE_PROFILES[provider].detection`。`minLength` / `scoreMultiplier` 可由 `DetectOptions` 覆盖。
4. **结构指标单位**：中文句长按可见字、密度分母为千汉字；英文句长按词、分母为千词；mixed 无主导语言，按字符口径统计并在 `language` 字段标注 `mixed`。破折号按千字符、列表 / 加粗按非空行占比（`bulletRatio` / `boldRatio` 为含对应标记的行占比），句号密度中英都统计 `。` 与 `.`。
5. **`styleScore` 通用化**：不再硬编码中文 5 项，而是按「提供方画像 + 文本语言」选目标（英文文本用 `englishTargets`），保留 agent-town 的扣分权重与上限（avg 30 / 短句 25 / 逗号 20 / 问句 10 / 重复开头 10），并新增破折号、列表、角色相似度扣分；结果夹紧 0–100。`evaluateStyleTargets` 输出 7 项检查（角色相似度要求严格小于目标）。
6. **清洗选项语义**：除 `keepLineBreaks` 默认 false 外全部默认开启；`stageDirections` 统一控制旁白 / 括注 / 思考残留；`serviceClichés` 控制中英文客服套话；`assistantPreamble` 控制英文助手开场白与收尾语（`Certainly` / `Sure, here's…` / `I hope this helps` / `Let me know if…` / `Feel free to…` / `Here is…` / `Below is…`）；`wrappingQuotes`、`trailingPeriod`（只去中文「。」）、`emoji`、`markdown` 各自独立。清洗后为空返回空串，管线回退原文的语义由调用方负责。
7. **lint 场景组**：8 个组（客服腔 / 书面连接词 / 元评论 / 旁白 / 总结升华 / 否定平行 / 导览 / 格式装饰），组内规则 id 同时映射中文与英文规则，引号内内容不参与组规则判定；long-form 默认放宽逗号数 6、AI 腔上限 75，thought 默认放宽逗号数 3、AI 腔上限 65（显式传参优先）。
8. **lintConversation**：逐句 `lintSpeech` + 批次检查（`batch_avg_too_long` / `batch_no_short_line` / `batch_avg_too_short` / `batch_too_choppy` / `batch_repeated_opening` / `batch_connector_monotony`）；英文文本默认阈值随口径切换（平均 22 词、短句 5 词），显式选项优先；`metrics` 与 `structureMetrics(texts)` 同源。

## Validation

- Risk Level: **S2**（新增核心库多模块、公共 API、被其他 package 依赖）
- Checks Performed（实际执行命令与结果）：
  - `pnpm exec tsc -p packages/core/tsconfig.json` → **exit 0**（无输出）
  - `pnpm exec vitest run packages/core` → **Test Files 4 passed (4)，Tests 107 passed (107)**，无 skip / only
  - `pnpm exec prettier --check packages/core` → **All matched files use Prettier code style!**
  - `pnpm exec tsc -p packages/prompts/tsconfig.json` → **exit 0**（附加证据：prompts 包可正常通过 workspace 依赖消费 core 的类型）
- 静态核对：`src/types.ts` 未修改（仅新增其余文件）；无 `enum` / `namespace` / 参数属性 / `import =`；源码内相对导入均带 `.ts` 扩展名；无 `fetch` / 网络请求 / 密钥读取；未新增依赖、未改动根配置与其他 package。
- 结果：**通过**。

## Known Limitations

- **chatgpt 画像未标定**：中文目标沿用通用人类写作结构值、英文目标为通用经验值，`baseline: null` 并在 notes 标注「待真实语料标定」；Phase 2 需用真实语料 p90 复核。
- **规则检测是正则 + 结构启发式**：英文部分规则（如 `however`、`crucial`、`important to note`）在正式人类写作中可能误报；中文规则沿用 agent-town 已评测版本，但通用 HTML / 长文场景仍需语料回归。
- **英文句号密度**：`periodsPerKilo` 统计英文 `.`，缩写与小数会被计入（当前语料影响很小），口径已写入代码注释，待 `docs/detection-rules.md` 同步。
- **`boldRatio` 定义**：实现为「含加粗标记的非空行占比」（与 `bulletRatio` 同分母），非「加粗字符数占比」；`docs/detection-rules.md` 需按此说明。
- **mixed 指标口径**：mixed 文本按字符口径（同中文）统计，不做加权混合；与「主导语言口径」的严格语义存在近似，已在注释说明。
- **英文句末句号保留**：`trailingPeriod` 只去中文「。」（按 types.ts 注释与 Spec FR-2 的表述），英文 `.` 不删除，避免破坏英文正常书写。
- **`detectLanguage('')` 返回 zh**：公式在 0 比 0 时落入 `汉字数 ≥ 拉丁词数×2` 分支；空文本检测仍返回 human / 0 分，不影响行为，已由测试固定。
- 真实 API 联调、语料评测准确率由 task-3（rewriter / CLI / 语料）与协调 Agent 集成验证，core 本身不联网。

## Remaining Questions

- 无阻塞问题。
- 待协调 Agent 在 `docs/detection-rules.md` 同步以下实现口径：mixed 指标按字符统计、`bulletRatio` / `boldRatio` 为行占比、英文 `periodsPerKilo` 统计 `.`、long-form / thought 的 lint 默认放宽值、chatgpt 阈值待标定。
