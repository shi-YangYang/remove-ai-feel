# ChatGPT 专属调研：英文 / 中文输出的 AI 味从哪来

> 调研基础：公开资料与社区经验整理（OpenAI 文档、常见「AI 味」讨论、humanizer 类项目），加上同一作者在 `agent-town` 对 DeepSeek 的实测经验做对照；**本项目尚未对 ChatGPT 做真实语料量化**，因此本文只作为 Phase 1 初始依据，阈值与结论须在 Phase 2 用真实输出标定。
> 调研时间：2026-12-10。方法：文献 / 社区资料整理 + 模型行为经验；本次环境 `web_search` 不可用（HTTP 402），未做联网检索，链接为已知官方文档入口。

## 一、结论摘要

1. **ChatGPT 的「AI 味」以英文套话与格式习惯最突出**：`delve`、`tapestry`、`it's not just X, it's Y`、`In conclusion`、`Certainly!`、`I hope this helps`、`Let me know if...`、三段式排比、不必要的列表与加粗、破折号、过度 hedged 的「It's important to note」。中文输出也带有类似结构（总结升华、首先/其次、客服腔）。
2. **ChatGPT 与 DeepSeek 的失败模式不同**：DeepSeek 中文更偏「结构节奏」（句长均匀、逗号链、镜像复述、客服式温柔）；ChatGPT 英文更偏「模板化助手腔」与「格式装饰」。因此不能共用同一份提示词与同一套阈值。
3. **参数能力不同**：ChatGPT 新一代推理模型使用 `reasoning_effort`（minimal/low/medium/high）与 `verbosity`（low/medium/high）控制推理与输出长度；部分推理模型**不支持 / 忽略 `temperature`**，具体以官方文档与所用模型为准。因此 ChatGPT 提示词包不设置 temperature，而用 reasoningEffort / verbosity / maxOutputTokens。
4. **ChatGPT 官方不会给出「去 AI 味」的提示；社区 humanizer 方案多为词表 + 风格指令**，对结构性 AI 味（句长、总结、列表化）效果有限。本项目主张：提示词写数值与反模式 + 代码检测结构指标 + 出站清洗 + 一次重写。

## 二、ChatGPT 常见英文 AI 腔特征（初始清单）

### 1. 助手腔 / 对话模板（最高优先级）

- 开场：`Certainly!`、`Sure!`、`Of course!`、`Great question!`、`Absolutely!`、`Here's a breakdown...`、`Let's dive in.`
- 收尾：`I hope this helps!`、`Let me know if you have any questions.`、`Feel free to ask.`、`Happy to help!`
- 元话语：`As an AI language model...`、`I don't have personal experience, but...`
- 过度赞同：`You're absolutely right!`、`That's a great point!`、`I love that idea!`

### 2. 高频 AI 词与短语

- `delve` / `delving`、`deep dive`、`tapestry`、`testament`、`vibrant`、`bustling`、`realm`、`landscape`、`beacon`、`leverage`、`utilize`、`foster`、`navigate`、`robust`、`seamless`、`holistic`、`pivotal`、`crucial`、`paradigm`、`game-changer`。
- 伪严谨：`it's important to note`、`it's worth noting`、`needless to say`、`in many ways`、`arguably`、`potentially`。
- 总结腔：`In conclusion`、`Overall`、`All in all`、`To sum up`、`In summary`。

### 3. 句式模板

- 否定平行：`It's not just X, it's Y` / `not merely... but...`。
- 三连排比（rule of three）：三个并列形容词 / 短语（`simple, powerful, and intuitive`）。
- 首先其次：`Firstly... Secondly... Moreover... Furthermore... Additionally...`。
- 每段一个 `**Bold heading**` + 项目符号列表，即使不需要。

### 4. 格式与标点

- 过度 Markdown：加粗、标题、列表、代码块包裹普通文本。
- emoji 装饰（✨🚀✅）、破折号（em dash）密集。
- 中英标点混用、每句都完整主谓宾、结尾强行升华。

### 5. 中文输出（ChatGPT 写中文时）

- 与 DeepSeek 类似：总结升华、客服腔、心理咨询腔、「首先/其次/总的来说」、分点列举、Markdown 装饰。
- ChatGPT 中文更常见的「翻译腔」：英文句式直译、连接词生硬、`不仅…而且…` 这类书面结构。

## 三、与 DeepSeek 的差异（本项目提示词必须分开的依据）

| 维度       | DeepSeek                                                  | ChatGPT                                                                    |
| ---------- | --------------------------------------------------------- | -------------------------------------------------------------------------- |
| 默认语言   | 中文                                                      | 英文                                                                       |
| 主要 AI 味 | 结构 / 节奏：句长均匀、逗号链、客服腔、镜像复述、角色趋同 | 助手模板 + 英文套话 + 格式装饰 + 过度 hedged                               |
| 参数抓手   | thinking 关闭、temperature 分场景；top_p / penalty 无效   | `reasoning_effort`、`verbosity`、`maxOutputTokens`；推理模型无 temperature |
| 提示词重点 | 中文数值约束（3–22 字、短句、逗号、句末句号）、中文反模式 | 英文反模式清单、no preamble / closing、vary sentence length、plain prose   |
| 典型场景   | 中文对话 / 角色 / 社区内容                                | 英文写作 / 邮件 / 产品文案 / 中英混合                                      |

## 四、本项目实现映射

| 调研发现         | 本项目实现                                                                                                                                                                                     |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 助手腔与收尾模板 | `packages/prompts/src/providers/chatgpt/anti-patterns.ts` 明确 `Certainly / Great question / I hope this helps / Let me know` 禁令；`packages/core/src/clean/clean.ts` 出站清除英文开场 / 收尾 |
| 英文 AI 词与句式 | `packages/core/src/detect/rules-en.ts` 的英文规则（delve / tapestry / not just but / In conclusion / transition stack / hedging / em-dash / markdown / emoji 等）                              |
| 格式装饰         | 清洗去 Markdown / 加粗 / 列表 / emoji；提示词禁止不必要的列表与加粗；指标统计 bulletRatio / boldRatio                                                                                          |
| 结构问题         | `structureMetrics` 的英文口径（句长按词、短句 ≤5 词、破折号密度、列表占比）；提示词要求 vary sentence length + 至少一句短句                                                                    |
| 参数差异         | `packages/prompts/src/providers/chatgpt/parameters.ts`：reasoningEffort（minimal，long-form 可 low）、verbosity（low）、maxOutputTokens；不设置 temperature                                    |
| 中文输出         | ChatGPT 包提供中文契约与反模式版本，检测仍复用中文规则；默认语言 en，可通过 `--language zh` 切换                                                                                               |

## 五、初始目标（待标定）

ChatGPT 尚无本项目实测基线与语料，以下为**初始目标**，Phase 2 用真实输出重新标定：

- 英文：平均句长 ≤22 词；≤5 词短句占比 ≥10%；破折号 ≤4/千字符；列表行占比 ≤5%；问句率 ≥2%。
- 中文：沿用 deepseek 中文结构目标（avg ≤18 字、短句 ≥10%、逗号 ≤70/千字、问句 ≥3%）。
- 检测自查：C-ReD DeepSeek Q&A benchmark 只作 report-only 规则覆盖记录；改写评测以 AI 腔分数、结构指标与保真指标为主。
- 提示词包版本从 `0.1.0` 起，每次内容变更递增并在评测记录中保留 `packVersion`。

## 六、参考入口

- OpenAI API 文档（模型、参数、reasoning_effort / verbosity）：<https://platform.openai.com/docs>
- OpenAI Chat Completions API 参考：<https://platform.openai.com/docs/api-reference/chat>
- OpenAI Cookbook（提示词与模型行为实践）：<https://cookbook.openai.com>
- 社区 humanizer 项目（英文）：<https://github.com/blader/humanizer>、<https://github.com/op7418/Humanizer-zh>

## 七、局限

- 本次未对 ChatGPT 输出做真实采样与量化；英文阈值基于通用人类写作经验与社区经验，属于「初始目标」，不是实测基线。
- ChatGPT 模型与参数能力随版本变化（推理模型是否支持 temperature、verbosity 的适用范围等），`docs/providers.md` 明确「以官方文档为准」，客户端参数映射集中在一处便于调整。
- 本次 `web_search` 不可用（HTTP 402），参考链接为已知官方入口，未核对最新页面内容。
- 中英文 AI 腔判断存在主观性；本项目以代码规则 + 标注语料 + 可复核指标为准，不追求「检测器分数」本身。
