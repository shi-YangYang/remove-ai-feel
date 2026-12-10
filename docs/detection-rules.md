# 检测规则与评分

检测器负责「结果判断」：把文本判定为 `human` / `mild` / `ai`，并给出 0–100 分、命中规则、结构指标，供清洗、重写与评测使用。全部为确定性代码，零 token、可复现。

## 检测流程

```text
输入文本
  → detectLanguage：剥离成对引号内容后，按汉字数 / 拉丁词数判定 zh / en / mixed
  → 对同语言规则（zh 规则与 en 规则可同时命中，mixed 时两者都参与）逐条正则匹配
  → rawWeight = Σ weight × min(matchCount, 2)
  → density = rawWeight / max(visibleLength, profile.detection.minLength) × 100
  → score = min(100, round(density × 2))
  → 短文本（visibleLength ≤ 4）分数上限 10
  → verdict = score ≥ verdictAi ? 'ai' : score ≥ verdictMild ? 'mild' : 'human'
```

- **引号豁免**：`「」『』“”‘’""` 内的内容在扫描前剥离，避免把引用台词误判为 AI 腔；未闭合引号按普通字符保留。
- **可见长度**：去掉空白后的字符数（标点计入），与 dsh-humanizer 的长度归一化口径一致。
- **短文本下限**：按提供方画像的 `minLength` 做密度归一化，避免「嗯」「行」等短句被重罚。
- **规则语言**：检测只使用与文本语言匹配的规则——`zh` 规则在判定为 `zh` / `mixed` 时参与，`en` 规则在判定为 `en` / `mixed` 时参与，避免中文规则误扫英文缩写。
- **提供方阈值**：`detectAiFlavor(text, { provider })` 使用对应画像的 `verdictMild` / `verdictAi` / `minLength`；缺省 deepseek。

## 中文规则（22 条，迁移自 agent-town）

| id                  | 名称                                           | 类别              | 权重 |
| ------------------- | ---------------------------------------------- | ----------------- | ---- |
| `empty-filler`      | 空转填充词（其实 / 说实话 / 不得不说）         | empty-talk        | 3    |
| `pseudo-rigor`      | 伪严谨（一定程度上 / 某种意义上）              | pseudo-rigor      | 7    |
| `written-connector` | 书面连接词（首先 / 其次 / 此外 / 总之）        | written-connector | 7    |
| `summary-tone`      | 总结腔（总的来说 / 说到底 / 这一切）           | summary           | 9    |
| `elevation`         | 升华 / 金句（人间烟火 / 岁月静好 / 愿…）       | elevation         | 8    |
| `negation-parallel` | 否定平行（不是…而是… / 不仅…而且…）            | negation          | 11   |
| `triple-parallel`   | 三连排比                                       | parallel          | 5    |
| `guide-tone`        | 导览腔（让我们 / 接下来 / 一起来看看）         | guide             | 7    |
| `service-tone`      | 客服腔（有什么可以帮您 / 祝您…）               | service           | 9    |
| `therapist-tone`    | 心理咨询腔（听起来你… / 我能感觉到…）          | therapist         | 9    |
| `meta-relationship` | 元关系评论（我们之间 / 和你聊天让我…）         | meta-relationship | 6    |
| `meta-ai`           | 元话语 / AI 自指（作为 AI / 作为一个语言模型） | meta-ai           | 10   |
| `emotion-narration` | 情绪解释 / 小说旁白（心里一沉 / 缓缓地说）     | narration         | 8    |
| `stage-direction`   | 整行动作旁白（（他笑了笑） / \*叹气\*）        | stage-direction   | 10   |
| `markdown-decor`    | Markdown 装饰（加粗 / 标题 / 列表 / 行内代码） | format            | 6    |
| `emoji`             | emoji 装饰                                     | emoji             | 6    |
| `dash`              | 破折号（—— / —）                               | dash              | 5    |
| `official-tone`     | 公文腔（建立健全 / 积极推动 / 抓手）           | official          | 7    |
| `enumeration`       | 分点列举（第一，…第二，… / 1. 2.）             | enumeration       | 6    |
| `marketing-hype`    | 宣传腔（令人难忘 / 充满活力 / 不容错过）       | hype              | 6    |
| `mirror-echo`       | 镜像复述（你刚才说…对吗 / 我理解你的意思）     | mirror            | 4    |
| `false-intimacy`    | 假装亲近（我懂你 / 我完全明白你的感受）        | meta-relationship | 4    |

> 规则 id、权重、正则、示例与 agent-town `AI_TELL_PATTERNS` 对齐，便于对照历史评测；通用化时去掉了角色 / 组织领域概念。

## 英文规则（19 条）

| id                      | 名称                                                        | 类别              | 权重 |
| ----------------------- | ----------------------------------------------------------- | ----------------- | ---- |
| `en-assistant-preamble` | 助手开场白（Certainly / Great question / Let's dive in）    | assistant-tone    | 10   |
| `en-closing-offer`      | 助手收尾语（I hope this helps / Let me know if…）           | assistant-tone    | 9    |
| `en-as-an-ai`           | AI 自指（As an AI language model）                          | meta-ai           | 10   |
| `en-delve-cliche`       | 陈词滥调动词（delve / deep dive）                           | cliche            | 8    |
| `en-important-words`    | 大词 / 空泛形容词（tapestry / testament / vibrant）         | cliche            | 7    |
| `en-not-just-but`       | 否定平行（not just X, but Y）                               | negation          | 11   |
| `en-not-about-it`       | 「不是…而是…」英文变体（It's not about X, it's about Y）    | negation          | 9    |
| `en-in-conclusion`      | 总结套话（In conclusion / Overall / To sum up）             | summary           | 9    |
| `en-written-transition` | 书面连接词（Firstly / Moreover / Furthermore）              | written-connector | 7    |
| `en-hedging`            | 模糊限定（arguably / potentially / it's important to note） | hedging           | 6    |
| `en-rule-of-three`      | 三段式排比                                                  | triad             | 5    |
| `en-em-dash`            | 破折号（— / --）                                            | dash              | 5    |
| `en-markdown`           | Markdown 装饰（加粗 / 标题 / 列表）                         | format            | 6    |
| `en-numbered-list`      | 编号列表（1. 2. 3.）                                        | format            | 6    |
| `en-emoji`              | emoji 装饰                                                  | emoji             | 6    |
| `en-restating-question` | 复述问题（So you're asking…）                               | mirror            | 5    |
| `en-moralizing`         | 鸡汤说教（At the end of the day / Remember…）               | cliche            | 5    |
| `en-hype`               | 宣传 / 夸张词（game-changer / cutting-edge）                | hype              | 6    |
| `en-assistant-tone`     | 英文助手口吻（I'd be happy to / You're absolutely right）   | assistant-tone    | 8    |

> 英文规则为本项目新增（agent-town 未覆盖），阈值属初始经验值，Phase 2 用真实语料标定。

## 提供方画像与判定阈值

| 画像       | minLength | mild       | ai         | 说明                               |
| ---------- | --------- | ---------- | ---------- | ---------------------------------- |
| `deepseek` | 40 字符   | score ≥ 30 | score ≥ 55 | 沿用 agent-town 实测口径           |
| `chatgpt`  | 120 字符  | score ≥ 28 | score ≥ 50 | 英文文本更长、阈值初始设定，待标定 |

`STYLE_PROFILES` 还包含中文 / 英文目标与基线：

| 项目                  | deepseek 中文目标 | deepseek 中文基线（agent-town 实测） | chatgpt 英文目标 |
| --------------------- | ----------------- | ------------------------------------ | ---------------- |
| 平均句长              | ≤18 字            | 23.8 字                              | ≤22 词           |
| 短句占比              | ≥10%（≤6 字）     | 0.5%                                 | ≥10%（≤5 词）    |
| 逗号密度              | ≤70/千字          | 88/千字                              | ≤80/千词         |
| 问句率                | ≥3%               | 1.1%                                 | ≥2%              |
| 破折号密度            | ≤6/千字符         | —                                    | ≤4/千字符        |
| 列表行占比            | ≤5%               | —                                    | ≤5%              |
| 角色 / 文本两两相似度 | <0.11             | 0.135                                | <0.11            |

> 基线以 `STYLE_PROFILES.deepseek.baseline` 为准（23.8 字 / 0.5% / 88/千字 / 1.1% / 0.135，与 `decision-002` 一致）；agent-town 早期调研口径记录的 4.5% / 0.1388 属旧口径，本项目不采用，避免同一张表与实现画像出现两套数字。

ChatGPT 中文输出沿用 deepseek 中文结构目标；`chatgpt` 画像 `baseline: null`，明确表示尚未标定，不伪造实测数据。

## 结构指标

`structureMetrics(texts)` 输入一组文本（对话批次、消息列表或单条文本数组），输出：

- **语言与基数**：`language`、`messages`、`totalChars`、`hanChars`、`latinWords`。
- **句长**：`sentenceCount`、`avgSentenceLength`（中文按字 / 英文按词）、`sentenceLengthStdDev`。
- **短句**：`shortSentenceRatio`（中文 ≤6 字 / 英文 ≤5 词）。
- **标点**：`commasPerKilo`、`periodsPerKilo`（中文每千汉字 / 英文每千词，`periodsPerKilo` 同时统计 `。` 与英文 `.`，缩写与小数会被计入但影响很小）、`emDashPerKilo`（每千字符）。
- **对话性**：`questionRatio`、`particlesPerKilo`（语气词，每千汉字）。
- **重复与单调**：`repeatOpeningRatio`（开头两字 / 词重复的句子占比）、`connectorMonotony`（最高频书面连接词占比）。
- **格式**：`bulletRatio`（含列表标记的非空行占比）、`boldRatio`（含加粗标记的非空行占比）。

> **mixed 口径**：中英混排（`language: 'mixed'`）时无主导语言，结构指标按字符口径（同中文）统计，不做加权混合；这是近似处理，已在实现注释与画像 notes 中说明。空文本 `detectLanguage` 返回 `zh`（0 比 0 时落入中文分支），但 `detectAiFlavor` 对空文本直接返回 `human` / 0 分。

`styleScore` 从 100 分起按结构指标偏离目标扣分（仅用于趋势与告警，不作为唯一质量目标）；`evaluateStyleTargets` 逐项输出 PASS/FAIL，供 CLI `score` 与评测使用。

## 出站清洗

`cleanOutbound` 在检测前执行（生成管线）或由 `clean` 命令单独调用：

- 去代码块围栏、图片 / 链接 / 加粗 / 行内代码 / 标题 / 列表 / 引用等 Markdown 装饰；
- 去 emoji 与装饰符号；
- 去整行动作旁白、括注、思考残留；只删除首尾成对的动作旁注，不误删句内正常括号；
- 去中英文客服套话；
- 去英文助手开场（`Certainly!`、`Sure, here's...` 等）与收尾（`I hope this helps`、`Let me know if...` 等）；
- 去包裹整段文本的成对引号、句末「。」（`trailingPeriod` 默认开，long-form 可关闭；只去中文「。」，英文 `.` 保留以避免破坏正常书写）；
- 默认把多行压成单行（`keepLineBreaks` 可保留）；清洗后为空返回空串，由调用方回退原文。

## lint 问题码

| code                                                                                                                                    | 级别  | 含义                                       |
| --------------------------------------------------------------------------------------------------------------------------------------- | ----- | ------------------------------------------ |
| `empty`                                                                                                                                 | error | 内容为空                                   |
| `too_long`                                                                                                                              | error | 可见字数超过场景上限                       |
| `too_many_commas`                                                                                                                       | error | 逗号数超过上限                             |
| `too_many_questions`                                                                                                                    | error | 问句数超过上限（场景允许时）               |
| `ai_flavor`                                                                                                                             | error | AI 腔分数达到上限                          |
| `customer_service` / `written_connector` / `meta_commentary` / `narrative` / `summary` / `negation_parallel` / `guide` / `format_decor` | error | 命中对应规则组                             |
| `repeated_opening`                                                                                                                      | error | 多条句子同一开头 ≥3 次                     |
| `batch_avg_too_long`                                                                                                                    | error | 整段平均句长超上限                         |
| `batch_repeated_opening`                                                                                                                | error | 整段重复开头比例过高                       |
| `batch_no_short_line`                                                                                                                   | warn  | 整段缺少 ≤N 字短句                         |
| `batch_avg_too_short`                                                                                                                   | warn  | 整段句长过短、碎片化（另一个方向的机器腔） |
| `batch_too_choppy`                                                                                                                      | warn  | 短句占比过高                               |
| `batch_connector_monotony`                                                                                                              | warn  | 连接词过于单一                             |

error 触发重写（最多一次），warn 只记录。

`lintSpeech` 在未显式传参时按场景放宽默认阈值：`long-form` 逗号上限 6、AI 腔上限 75；`thought` 逗号上限 3、AI 腔上限 65；显式传入的选项优先。`lintConversation` 的批次阈值在英文文本下随口径切换（平均句长 22 词、短句 5 词），显式选项优先。

## 与 agent-town 的差异

- 去掉了 `organization` / `line` 等产品场景，统一为 `chat / post / reply / long-form / thought`；
- 新增 19 条英文规则与英文指标口径；
- 新增 ChatGPT 画像（初始目标，无实测基线）；
- `cleanOutbound` 新增英文助手开场 / 收尾清理；
- 保留原评分公式、引号豁免、短文本下限与中文目标，便于对照历史评测。

## 如何新增规则

1. 在 `packages/core/src/detect/rules-zh.ts` 或 `rules-en.ts` 增加规则（唯一 id、名称、类别、语言、权重、正则、示例）。
2. 补单测：命中示例、干净文本不误报、引号内豁免。
3. 若影响分数阈值，同步 `STYLE_PROFILES` 与 `docs/evaluation.md` 中的目标说明。
4. 在语料中加入对应样本，运行 `pnpm raf -- eval` 与全量测试回归。
5. 规则变更属重要行为变化，按 `AGENTS.md` 记录 Decision 并更新 Spec / 文档。
