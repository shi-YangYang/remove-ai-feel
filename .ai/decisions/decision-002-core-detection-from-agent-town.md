# Decision-002：核心检测器迁移自 agent-town，并扩展中英双语与提供方画像

## Context

用户在任务中明确要求参考 `agent-town` 的去 AI 化做法并可直接 copy（同一作者）。agent-town spec-005 / decision-013 已实现并真实评测过一套 DeepSeek 专属文风层：

- `apps/server/src/llm/style.ts`：22 条中文 AI 腔规则、引号豁免、密度归一化、0–100 分、出站清洗、结构指标、角色相似度、`eval:style` 评测；
- 真实数据：895 条旧输出 avg 句长 23.8 字、短句 0.5%、逗号 88/千字、问句率 1.1%、角色相似度 0.135；改造后 avg 10.8–11.5、短句 10%–22%、逗号 54–58、相似度 0.034–0.078。

本项目面向通用工具包（不绑定 agent-town 的角色 / 组织领域），且目标提供方包含 ChatGPT（英文场景为主）。需要决定迁移范围、通用化方式与阈值来源。

## Decision

1. **检测、清洗、指标、评分以 agent-town `style.ts` 为蓝本迁移**：保留规则 id、权重、评分公式、引号豁免、短文本下限、结构指标口径，确保可对照与复用历史经验。
2. **通用化改造**：去除角色 / 组织 / 对话计划等产品概念；场景统一为 `chat | post | reply | long-form | thought`；`SpeechScene` 原 organization / line 场景取消；声音卡（voice.ts）不进入 core，只以 `persona` / `sampleLines` 提示词入口保留类似能力。
3. **扩展英文检测**：新增 ≥14 条英文 AI 腔规则（助手开场白 / 收尾语 / as an AI / delve / not just but / In conclusion / 书面连接词 / hedging / 破折号 / markdown / emoji / 宣传词等），与中文规则并存；检测语言按汉字与拉丁词占比自动判定。
4. **提供方画像分离**：`STYLE_PROFILES.deepseek` 使用 agent-town 实测基线与中文目标（avg ≤18、短句 ≥10%、逗号 ≤70/千字、问句 ≥3%、相似度 <0.11）；`STYLE_PROFILES.chatgpt` 中文目标同结构但 `baseline: null`，明确标注「初始目标，待真实语料标定」；两者各自提供英文目标与检测阈值。
5. **指标单位随语言切换**：中文句长按字、分母千汉字；英文句长按词、分母千词；破折号 / 列表 / 加粗按千字符统计。所有口径写入 `docs/detection-rules.md`。

## Reason

- 用户明确授权复用其既有实现，迁移可避免重复踩坑；agent-town 的真实前后对比数据是目前最可靠的阈值依据。
- 通用工具包若保留产品耦合会让 core 无法复用；保留规则与公式、去掉领域概念是成本最低的合理路径。
- ChatGPT 侧缺少可核实的本项目实测语料，伪造基线会误导后续标定，因此显式标为待标定。
- 中英规则分文件、指标按语言切换，避免用中文规则机械翻译英文（英文 AI 腔有独立高频特征）。

## Alternatives

- **直接复制 `style.ts` 原样使用**：含 agent-town 领域类型（SeedPersona、SpeechScene organization/line）与 1133 行单文件，无法作为通用包；不采纳。
- **只保留中文、英文交给外部工具**：违背「同时解决 DeepSeek 与 ChatGPT」目标；不采纳。
- **重新设计一套全新规则**：放弃已被真实评测验证的经验，成本高、风险大；不采纳。
- **用 LLM 做检测**：不可复现、有成本、慢；不采纳，沿用确定性代码检测。

## Consequences

- core 初始规则规模较大（中文 ≥20 + 英文 ≥14），需持续维护；规则 id 与 agent-town 对齐，便于对照历史评测。
- 英文阈值初期较粗（基于通用人类写作经验），Phase 2 必须用真实语料标定；文档与画像 notes 已标注。
- 迁移后的清洗 / 指标与 agent-town 存在轻微差异（新增英文清理、语言切换口径），`docs/detection-rules.md` 记录差异。
- agent-town 后续对 `style.ts` 的改进不会自动同步，需要人工评估是否回流。
