# DeepSeek 专属调研：怎么让 DeepSeek 说人话

> 调研基础：同一作者在 `agent-town`（`docs/research/deepseek-voice.md`、spec-005、decision-013）中对 DeepSeek-V4.1-Flash-1017 的调研与真实运行数据；本项目在其基础上做通用化整理，并补充「工具包化」的映射。
> 调研时间：agent-town 调研 2026-12-09；本项目整理 2026-12-10。
> 方法：DeepSeek 官方 API 文档 / 模型页 / GitHub 官方仓库 + DeepSeek Harness（DSH）社区项目 + 中文角色扮演 / 人味插件；agent-town 真实 LLM 输出 895 条基线 + 改造后 177–189 条实测。
> 说明：本次环境 `web_search` 因搜索凭据余额不足（HTTP 402）不可用，未能重新联网核对；以下官方参数事实沿用 agent-town 调研时的记录，使用前请以 DeepSeek 官方文档为准。

## 一、结论摘要

1. **DeepSeek 没有「官方人味 system prompt」可用。** 官方 web/app 不设 system prompt；DeepSeek-R1 官方 README 说明温度 0.5–0.7、不使用 system prompt。V4 时代参数按官方文档场景建议。因此「去 AI 味」需要自己构建**提示词结构 + 生成后代码检测**。
2. **DeepSeek 生态（DSH）已经形成一套成熟的「人味」工程范式**：生成前常驻文风契约 + 代码检测（零 token、可复现）+ 结构指标 + 出站清洗 + 候选 / 重写。代表项目见第二节。
3. **V4.1-Flash-1017 的采样参数事实**（以 agent-town 调研时的官方文档 / 模型页为准）：
   - 支持 thinking / non-thinking，**thinking 默认开启**；口语 / 文风场景应显式关闭。
   - 非 thinking 下 `temperature` 有效（0–2，默认 1.0）；官方 web/app 用 0.6，API 文档建议通用对话 1.3 / 创意写作 1.5（按场景选择）。
   - `deepseek-flash` 非 thinking 下 `top_p` **固定 1.0**（传值被忽略）；thinking 下范围 0.95–1.0。
   - `frequency_penalty` / `presence_penalty` **已废弃**，传了无效 → 去重只能靠 prompt + 生成后检测 / 重写。
4. **DeepSeek 的中文 AI 味不只是词，而是结构**：句长均匀、逗号链、每句完整解释、爱总结升华、爱替对方分析情绪、7×24 客服式温柔、镜像复述。agent-town 实测经典 AI 词≈0，但平均句长 23.8 字、短句率 0.5%、逗号密度 88/千字、问句率 1.1%、角色相似度 0.135——必须从结构与声音层下手。

## 二、DeepSeek 专属项目盘点（DSH 生态为主）

| 项目                                                                                                                                                                        | 定位                                        | 可借鉴点                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [dsh-humanizer](https://github.com/liuwenji007/dsh-humanizer)                                                                                                               | DSH 插件：生成前「人味」风格约束 + 代码检测 | **「判断交给代码、风格交给 system prompt」**；22 条中英规则、0–100 分（`score/(len/200)*10`，长度下限 80，≥40 或命中≥4且≥25 判 AI）；三条事实铁律（不编造 / 不改事实 / 冲突保事实）。                                                             |
| [dsh-prose-forge](https://github.com/LGD-Haichao/dsh-prose-forge)                                                                                                           | DSH 常驻文风契约 + 结构扫描                 | **契约每轮生效**（不是按需润色）；聊天轨短促直给、文件轨完整书面；扫描器除正则外还算四个结构指标：句长变异系数、段落长度变异系数、加粗占比、列表行占比；「真正抓 AI 味的是结构，不是词表」。                                                      |
| [dsh-plugin-baiguangda-style](https://github.com/BroWhitebyte/dsh-plugin-baiguangda-style)                                                                                  | DSH 中文文风机检（4A + 27B）                | A 级回炉：ASCII 直引号、元叙述、「不是…而是…」、黑名单；B 级含句长落差 / 短句率、段首连接词、句号 / 逗号比、连接词单一、总结腔、导读腔、孤证数字；**引号内不计**；**阈值按 444 篇人类语料 p90 标定**。                                            |
| [jingjing_language](https://github.com/Arankira/jingjing_language)                                                                                                          | 出站语言层（AstrBot 插件 / 库）             | `STYLE_RULES`：句子别写完整、可断行省标点、句号可不打、允许废话 / 跑题 / 不知道 / 不接；出站清洗（思考残留、动作旁白、Markdown、句末句号）；人味分 0–100，低于阈值重生成；候选 5 条自评星，严格更好才替换；守嘴护栏（复读 / 元信息 / 冒充看见）。 |
| [dafeiyu-qq-companion](https://github.com/ychenfen/dafeiyu-qq-companion)                                                                                                    | DeepSeek 角色扮演提示词工程                 | **L0 人设 / L1 去 AI 味常驻滤镜 / L2 按需玩法**三层，避免注意力稀释；**数值 + 词表禁令 > 抽象形容词**；`huorengan.md` 七条活人感规则 + 五种 AI 味（镜像复述、心理咨询腔、24/7 客服、即时升华、元关系评论）；日常 IM「≤30 字/条、不用句号」。      |
| [dsh-nexttavern](https://github.com/a86582751/dsh-nexttavern)                                                                                                               | DSH 角色扮演 / 酒馆                         | 文风预设、提示词条目分层、正则后处理；说明「文风预设」应作为可组合层而非整段塞死。                                                                                                                                                                |
| [dsh-persona-select](https://github.com/gosutry/dsh-persona-select) / [dsh-persona-forge](https://github.com/sugarmaster666/dsh-persona-forge)                              | DSH 人设注入 / 角色口吻改写                 | system prompt 注入与角色口吻改写；角色卡 + 预设可切换。                                                                                                                                                                                           |
| [MoyuAINovelCreation](https://github.com/z19910928-afk/MoyuAINovelCreation)                                                                                                 | 中文小说创作                                | 「8 套去 AI 味大师提示词」、文风工作坊思路。                                                                                                                                                                                                      |
| [AI-prompts-writing](https://github.com/huh7i5/AI-prompts-writing) / [Research-Writing-Prompts](https://github.com/dengzhe-hou/Research-Writing-Prompts)                    | 中文写作提示词集（含 DeepSeek 适配）        | 去 AI 味、润色、查证类提示词的组织方式。                                                                                                                                                                                                          |
| [asgeirtj/system_prompts_leaks](https://github.com/asgeirtj/system_prompts_leaks) / [langgptai/awesome-system-prompts](https://github.com/langgptai/awesome-system-prompts) | 泄露 / 收集的系统提示词                     | DeepSeek 官方 web/app 不用 system prompt；官方搜索 / 文件模板；可作为「DeepSeek 默认风格」参照。                                                                                                                                                  |

> 通用 humanizer 项目（blader/humanizer、op7418/Humanizer-zh、Wechat-ggGitHub/chinese-ai-humanizer 等）仍有参考价值，但用户明确要求 DeepSeek / ChatGPT 专属；本项目实现以 DSH / DeepSeek 项目为主。

## 三、DeepSeek 中文「AI 味」特征（按优先级）

### 1. 结构 / 节奏（最高）

- 句长高度均一、逗号链长句；缺少 ≤6 字短句；几乎不用断句 / 省略 / 改口。
- 每轮完整闭合、每段总结、结尾升华 / 金句 / 客服式关怀。
- 先总结再分点、爱用「首先 / 其次 / 最后」「总的来说」。
- 强行三段式 / 三连排比；`不是…而是…`、`不仅…而且…`。

### 2. 语言 / 标点

- AI 高频词：赋能、闭环、抓手、颗粒度、底层逻辑、至关重要、深刻、里程碑、值得注意的是、不可或缺。
- 伪严谨：「在一定程度上」「某种意义上」「具有一定的…性」。
- 书面连接词、导览腔（让我们 / 接下来）、公文腔（建立健全 / 积极推动）。
- 破折号滥用、Markdown / emoji 装饰、英文标点混用。

### 3. 对话特有（agent-town 场景最关键，通用场景同样适用）

- **镜像复述**：换词把对方的话重复一遍再回应。
- **心理咨询腔**：替对方命名情绪（「听起来你很失望」「我能感觉到你焦虑」）。
- **7×24 客服**：永远温柔、耐心、随时待命；不会累 / 烦 / 走神。
- **即时升华**：聊吃饭升华到「人间烟火」；每句都想留金句。
- **元关系评论**：「我们之间总是这么有默契」「和你聊天让我觉得……」。
- 角色声音趋同：同一套「克制、体谅、把话说圆」的腔调；没有口头禅 / 语气词 / 短句差异。
- 不平均回应：真人只抓最在意的细节、可跳过、可答偏、可冷场；AI 会逐项处理每个信息。

## 四、本项目实现映射

| 调研发现                                        | 本项目实现                                                                                                                                         |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 常驻文风契约（prose-forge / dsh-humanizer）     | `packages/prompts/src/providers/deepseek/contract.ts` 的 `getDeepSeekContract(language)`，注入所有生成 / 改写 prompt                               |
| 代码检测 + 0–100 分（dsh-humanizer / sloptrim） | `packages/core/src/detect/`：中英规则 + 权重 + 密度归一化 + 引号豁免 + 短文本下限，`detectAiFlavor()`                                              |
| 结构指标（prose-forge / baiguangda）            | `packages/core/src/metrics/structure.ts`：句长 / 短句率 / 逗号 / 句号 / 问句 / 语气词 / 重复开头 / 连接词单一 / 破折号 / 列表与加粗                |
| 语料标定阈值（baiguangda 444 篇）               | agent-town 895 条输出基线 → deepseek 画像中文目标 avg ≤18、短句 ≥10%、逗号 ≤70/千字、问句 ≥3%、相似度 <0.11；Phase 2 用本项目语料复核              |
| 出站清洗 + 一次重写（jingjing）                 | `packages/core/src/clean/clean.ts` + `packages/rewriter/src/pipeline.ts`：检测不达标最多重写 1 次，计入 `styleRetries`；不做 5 候选（成本 / 延迟） |
| 角色声音卡 / Few-shot                           | prompts 的 `persona` + `sampleLines` 入口：注入声音描述与 1–3 条人类样句（学节奏不照抄）                                                           |
| 数值约束 > 形容词                               | DeepSeek 契约写明 3–22 字、至少 1 句 ≤8 字、逗号 ≤1/句、对话句末不加「。」                                                                         |
| DeepSeek 参数（官方）                           | thinking 关闭；温度 1.1 / 1.0 / 0.95 / 0.9 / 0.85 按场景；不设 top_p / penalty                                                                     |

## 五、agent-town 实测数据（迁移基线）

| 指标           | 改造前（895 条） | 改造后（177–189 条） | 本项目 deepseek 目标 |
| -------------- | ---------------- | -------------------- | -------------------- |
| 平均句长       | 23.8 字          | 10.8–11.5 字         | ≤18                  |
| ≤6 字短句占比  | 0.5%             | 10.4%–21.9%          | ≥10%                 |
| 逗号密度       | 88/千字          | 53.6–57.8/千字       | ≤70                  |
| 问句率         | 1.1%             | 6.6%–9.2%            | ≥3%                  |
| 角色两两相似度 | 0.135            | 0.034–0.078          | <0.11                |
| AI 腔平均分    | 2.5/100          | 0.3–0.6/100          | 接近 0               |
| 结构文风分     | 55               | 92                   | —                    |

说明：以上是 agent-town 特定角色扮演场景的数据，本项目通用场景的句长 / 逗号分布可能不同（长文场景允许更长句子）；目标值作为初始画像，Phase 2 用真实语料按 p90 重新标定。表中「改造前」数字与 `STYLE_PROFILES.deepseek.baseline` / `decision-002` 一致（23.8 / 0.5% / 88 / 1.1% / 0.135）；agent-town 早期调研口径记录的 4.5% / 0.1388 属旧口径，本项目不采用。

## 六、英文实测基线（2026-12-11）

- 样本：`tests/fixtures/corpus/real/deepseek/deepseek-en-sampled.jsonl`，32 条 DeepSeek 英文真实输出，覆盖 chat / post / reply / long-form / thought 五场景。
- 模型 / 日期：`deepseek-v4.1-flash` / 2026-12-11；使用普通助手系统提示、不注入本项目去 AI 味契约，采集模型默认风格。
- 指标（写入 `STYLE_PROFILES.deepseek.englishBaseline`，口径见 `docs/evaluation.md`）：

| 指标              | 实测值            | 通用英文目标 |
| ----------------- | ----------------- | ------------ |
| 平均句长          | 7.99875 词        | ≤22 词       |
| 短句占比（≤5 词） | 35.603125%        | ≥10%         |
| 逗号密度          | 68.0903125/千词   | ≤80/千词     |
| 问句率            | 1.5625%           | ≥2%          |
| 语气词密度        | 0（英文不适用）   | —            |
| 角色两两相似度    | 0（未测量，占位） | <0.11        |

- 解读与限制：英文平均句长 8.0 词明显短于通用目标 22 词、短句率 35.6% 远高于 10%，说明 DeepSeek 英文默认输出以短句 / 碎片为主；该分布与中文目标不可直接比较。`englishBaseline` **只记录**实测值，不参与 `styleScore` / 检测阈值；`roleSimilarity = 0` 是未测量占位，不代表真实相似度。样本为普通助手提示下的默认输出，不代表注入契约后的改写效果；Phase 2 用更大英文语料按 p90 复核。

## 七、参考链接

- DeepSeek 模型与价格（V4.1-Flash-1017 / deepseek-flash）：<https://api-docs.deepseek.com/quick_start/pricing>
- DeepSeek temperature 建议：<https://api-docs.deepseek.com/quick_start/parameter_settings>
- DeepSeek thinking 模式参数限制：<https://api-docs.deepseek.com/guides/thinking_mode>
- DeepSeek Chat Completions 参数（top_p / penalty）：<https://api-docs.deepseek.com/api/create-chat-completion>
- DeepSeek-R1 官方 README（温度 0.5–0.7、无 system prompt）：<https://github.com/deepseek-ai/DeepSeek-R1>
- 上述 DSH / 角色扮演项目链接见第二节表格。

## 八、局限

- 本次未做真实 A/B 生成实验；本项目通过 `pnpm raf -- eval` 与假客户端测试验证，真实效果待 Phase 2 用 API 实测。
- agent-town 的人设「标准话术」不是真实聊天语料，目标基线偏理想化；以方向与相对改善为准。
- DeepSeek 官方未提供「人味提示词」，DSH 项目为社区经验；阈值需在本项目语料上回归。
- 官方参数事实为 agent-town 调研时记录（2026-12-09），本次 `web_search` 不可用，未重新联网核对；`docs/providers.md` 明确「以官方文档为准」。
- GitHub 网络不稳定，个别项目描述以仓库 README 为准；星标数为调研时快照。
