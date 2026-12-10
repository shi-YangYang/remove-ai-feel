# 提示词包 — DeepSeek 与 ChatGPT

提示词包负责「生成方向」：用常驻文风契约、提供方专属反模式、场景数值约束与人类样句，把模型往人的表达上推。检测器负责「结果判断」，两者互不替代。

目录结构（共享接口、内容隔离）：

```text
packages/prompts/src/
├── shared/
│   ├── scenes.ts        # SCENE_DEFAULTS、resolveConstraints、resolveLintLimits
│   └── format.ts        # 提示词片段拼装（分节、编号规则、样句渲染）
├── providers/
│   ├── deepseek/
│   │   ├── contract.ts        # getDeepSeekContract(language)
│   │   ├── anti-patterns.ts   # 中文 / 英文反模式清单
│   │   ├── parameters.ts      # thinking / temperature / maxOutputTokens
│   │   ├── prompts.ts         # build / buildRewrite
│   │   └── index.ts           # DeepSeek PromptPack
│   └── chatgpt/
│       ├── contract.ts        # getChatGPTContract(language)
│       ├── anti-patterns.ts
│       ├── parameters.ts      # reasoningEffort / verbosity / maxOutputTokens
│       ├── prompts.ts
│       └── index.ts           # ChatGPT PromptPack
├── registry.ts          # PROMPT_PACKS、buildHumanizePrompt、buildRewritePrompt
└── index.ts
```

## 共享能力

### 场景

| 场景        | 用途                | 默认约束（软目标）                                                      |
| ----------- | ------------------- | ----------------------------------------------------------------------- |
| `chat`      | 对话 / 即时消息     | ≤60 字、≤3 句、逗号 ≤2、最多 1 个问句、禁 Markdown                      |
| `post`      | 社区动态 / 短帖     | ≤80 字、≤2 句、逗号 ≤2、禁 Markdown                                     |
| `reply`     | 回复他人            | ≤80 字、≤2 句、逗号 ≤2、禁 Markdown                                     |
| `long-form` | 长文 / 文章段落     | ≤600 字、≤12 句、逗号 ≤6、允许段落与句号、允许 Markdown（由调用方决定） |
| `thought`   | 第一人称想法 / 碎念 | ≤60 字、1 句、逗号 ≤1、禁 Markdown                                      |

`resolveConstraints(scene, overrides?)` 返回生效约束；`resolveLintLimits(scene, constraints?)` 把软目标放宽为 lint 硬上限（供 CLI / 重写管线复用），例如 `maxChars × 1.5`、`maxCommas × 2`、`aiScoreLimit 60`（long-form 适当放宽）。

### 提示词结构

`buildHumanizePrompt` 生成的 system 消息一般包含：角色 / 身份 → 常驻文风契约 → 场景写法规则（含数值约束）→ 反模式清单 → 输出格式；user 消息包含：话题 / 上下文 → 人设（可选）→ 受众（可选）→ 人类样句（可选）→ 额外要求。`buildRewritePrompt` 额外把上一轮失败文本、检测 issues（最多 8 条）与「只改表达不改事实」写入，并标注 attempt。

两个提供方的提示词**不共享具体文案**；共享的只有拼装工具与场景默认值。

## DeepSeek 包

- **默认语言**：中文（`zh`），支持英文（`en`）。
- **常驻契约**（≤700 字）：说人话、短句 / 断句、允许不完整与「不知道 / 不接」、先反应不分析、不总结升华、不客服腔 / 咨询腔、不用书面连接词与「不是…而是…」、不用 Markdown / emoji / 旁白、句末不加「。」、事实不变；附数值约束（每句 3–22 字、至少 1 句 ≤8 字、逗号 ≤1/句）。
- **反模式**：小说 / 爽文腔（旁白、动作、心理描写）、总结升华、客服腔、心理咨询腔、元关系评论、书面腔、格式装饰。
- **参数**：

| 场景      | temperature | thinking | maxOutputTokens |
| --------- | ----------- | -------- | --------------- |
| chat      | 1.1         | disabled | 160             |
| post      | 1.0         | disabled | 160             |
| reply     | 0.95        | disabled | 160             |
| long-form | 0.9         | disabled | 1600            |
| thought   | 0.85        | disabled | 120             |

- 不设置 `top_p` / `frequency_penalty` / `presence_penalty`（非 thinking 下无效或已废弃）。

## ChatGPT 包

- **默认语言**：英文（`en`），支持中文（`zh`）。
- **常驻契约**（≤1200 字符）：plain prose、vary sentence length（混入 ≤6 词短句）、take a position、no preamble / no closing offer、no `Certainly / Great question / I hope this helps / Let me know`、no `it's not just X, it's Y`、no rule-of-three triads、no `delve / tapestry / testament / realm / leverage`、no em-dash overuse、no bold headings / bullet lists unless asked、no moralizing / hedging / restating the question、be specific、allow informal fragments。
- **反模式**：助手腔、英文套话、hedging、总结腔、格式装饰、emoji、破折号、宣传词。
- **参数**：

| 场景      | reasoningEffort | verbosity | maxOutputTokens |
| --------- | --------------- | --------- | --------------- |
| chat      | minimal         | low       | 200             |
| post      | minimal         | low       | 200             |
| reply     | minimal         | low       | 200             |
| long-form | low             | low       | 2000            |
| thought   | minimal         | low       | 150             |

- 不设置 `temperature`（推理模型通常不支持 / 忽略；以官方文档为准）。

## 为什么必须分开

| 维度       | DeepSeek                                        | ChatGPT                                           |
| ---------- | ----------------------------------------------- | ------------------------------------------------- |
| 默认语言   | 中文                                            | 英文                                              |
| 主要 AI 味 | 结构 / 节奏：句长均匀、逗号链、客服腔、镜像复述 | 助手模板 + 英文套话 + 格式装饰 + 过度 hedged      |
| 参数抓手   | thinking / temperature                          | reasoningEffort / verbosity                       |
| 数值约束   | 按字（3–22 字、短句 ≤8 字、逗号数）             | 按词（vary sentence length、≤6 词短句）与格式禁令 |

若共用一份提示词：模型专属参数无法表达、反模式互相稀释、中文数值约束对英文输出语义不匹配、升级一个提供方会破坏另一个。详见 `.ai/decisions/decision-003-provider-prompt-packs.md`。

## 版本化与演进

- 每个包 `meta.version` 从 `0.1.0` 起；提示词内容变化时递增，`BuiltPrompt.packVersion` 进入生成结果与 CLI 输出。
- Phase 2 用真实语料做提示词 A/B：同一批任务、同一语料，对比不同 `packVersion` 的检测指标与结构指标。
- 新增提供方：实现 `PromptPack` 接口 + 在 `registry.ts` 登记，详见 `docs/providers.md`。

## 相关文档

- 模型参数映射与密钥配置：[`providers.md`](providers.md)
- 检测规则与评分：[`detection-rules.md`](detection-rules.md)
- API 签名：[`api.md`](api.md)
