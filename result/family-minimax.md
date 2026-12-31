# MiniMax 家族优化报告（task-45）

- 日期：2026-12-30
- 模型：`minimax-m3`（family `minimax`，provider `opencode-go`）
- 数据集：`datasets/public-qa/questions-human.jsonl` 前 5 条（每来源 1 条，1200 条数据集全部为英文：finance / medicine / open_qa / reddit_eli5 / wiki_csai）
- 评分命令：`node scripts/score-models.ts --family minimax --limit 5 --output reports/scoreboard-minimax.json`（脚本自动读取 `~/.dsh` 凭据，未打印密钥）
- 修改范围：仅 `packages/prompts/src/models/minimax/minimax-m3/prompt.ts` 的 `rules` 与 `promptVersion`；`parameters`（temperature 0.7 / maxOutputTokens 2048）、脚本、注册表、共享契约、README 均未改动，未 commit。

## 1. 结论

| 指标                      | 基线（prompt 1.0.0） | 最终版（prompt 1.6.0）首轮 | 最终版第二轮 |
| ------------------------- | -------------------: | -------------------------: | -----------: |
| 平均分                    |                 60.9 |                   **83.4** |         80.6 |
| before → after（AI 腔分） |            4.4 → 4.2 |                  4.4 → 0.4 |    5.8 → 1.0 |
| 平均长度比                |                1.009 |                      0.957 |        0.972 |
| 平均 bigram               |                0.997 |                      0.945 |        0.951 |
| 空输出条数                |                    0 |                          0 |            0 |

- 首轮较基线 **+22.5 分**；同版本第二轮 80.6 分，说明单轮存在采样波动（见 §7）。
- 5 条中 4 条正常改写：其中 3 条 AI 腔分降到 0、1 条仅残留一个 `Overall`（after 1）；4 条事实差异均为 0/0（medicine / open-qa / reddit / wiki）。
- 唯一低分条 `hc3-finance-0001` 是脚本硬编码 2048 `max_tokens` 下模型长思考截断导致：baseline 本身就是一段 7 千字符的 "We need answer…" 思考草稿。最终规则对它触发“超长/草稿原样返回”降级，但仍因 2048 输出上限被截断（39.7 分）。
- 固定基线对照（同一批 baseline 只换规则）里最终规则 5 条平均 86.4，4 条正常文本为 97.5–99.4。

## 2. 基线分析（prompt 1.0.0）

| 问题                 | before→after |     分数 |    长度比 |    bigram | facts 缺失/新增 | 观察                                                                     |
| -------------------- | ------------ | -------: | --------: | --------: | --------------: | ------------------------------------------------------------------------ |
| hc3-finance-0001     | 1→0          |     84.6 |     1.048 |     0.985 |         10 / 12 | rewritten 是另一段 "We need edit…" 截断思考稿（7523 字符），不是有效编辑 |
| hc3-medicine-0001    | 3→3          |     55.0 |     0.998 |     1.000 |           0 / 0 | 只把 `although` 改成 `though`，其余原样                                  |
| hc3-open-qa-0001     | 10→10        |     55.0 |     1.000 |     1.000 |           0 / 0 | 与 baseline 逐字相同                                                     |
| hc3-reddit-eli5-0001 | 5→5          |     55.0 |     1.000 |     1.000 |           0 / 0 | 与 baseline 逐字相同                                                     |
| hc3-wiki-csai-0001   | 3→3          |     55.0 |     1.000 |     1.000 |           0 / 0 | 与 baseline 逐字相同                                                     |
| **平均**             | **4.4→4.2**  | **60.9** | **1.009** | **0.997** |               — | empty 0                                                                  |

### 2.1 think 块与“空输出”

- 直接探测 `POST /chat/completions`（`minimax-m3`，`reasoning_effort: low`）确认：`choices[0].message.content` 形如 `<think>…</think>\n\n正文`，`usage.completion_tokens_details.reasoning_tokens` 计入 completion 预算。
- 评分脚本 `chat()` 会剥离**闭合的** `<think>…</think>`；若剥离后为空但存在 think 标签，则把 think 文本去掉标签后**当成正文兜底**。
- 因此“empty=0”不等于模型正常输出：当思考超过 2048 `max_tokens` 未闭合（`finish_reason=length`）时，整段思考草稿被当作正文。
  - 基线 finance 即如此：baseline 7181 字符、rewritten 7523 字符，均以 `We need answer…` / `We need edit…` 开头，尾部被截断在句子中间。
  - 试错轮 V4 中 4 条 baseline 也是截断思考稿（固定 baseline 提示不受型号规则影响，属采样随机性）。
- 真正 `content` 为空计为 empty 的情况在最终版两轮均为 0。

### 2.2 长度与 bigram

- 基线 4/5 条“原样返回”：长度比=1.0、bigram=1.0，但因为 `scoreDrop=0`，恒得 `20 + 20 + 15 = 55` 分。高分来自“没改”的保真项，并不代表去 AI 味成功。
- 模型原规则只有一句“避免口号式收尾、泛泛评价和鸡汤”，且共享契约同时要求“最小编辑；确实无需修改则原样返回”，MiniMax 据此几乎不动文本。
- 改写后（最终首轮）长度比 0.95–0.99、bigram 0.91–0.99，既拿到 `scoreDrop`（45 分）又保住长度（20）与 bigram（≈16–19）分。

### 2.3 事实与检测命中

- 基线事实：finance 10/12（思考稿内部变动），其余 4 条 0/0。
- 检测器命中全部来自格式/套话（不是语义）：`en-markdown`（`**` 加粗、`#` 标题、列表 `-`）、`en-em-dash`（`—`/`–`）、少量 `en-in-conclusion`（`Overall`）与 `en-written-transition`（`However`/`Therefore`）。
  - finance：em-dash×15、markdown×20（但思考稿正文极长，密度低，score 1）
  - medicine：markdown×10 → 3
  - open-qa：em-dash×1 + markdown×1 → 10
  - reddit：markdown×9 → 5
  - wiki：in-conclusion×1 + em-dash×2 + markdown×35 → 3
- 这些是“机械可做”的编辑，不需要重写语义，正是最终规则的落点。

## 3. 最终规则（prompt 1.6.0）

只改 `packages/prompts/src/models/minimax/minimax-m3/prompt.ts` 的 `rules`（1 条 → 9 条，中英各一份）和 `promptVersion` `1.0.0 → 1.6.0`：

1. **只输出编辑后的正文，忽略 Question 段**：只编辑“待编辑原文”与“用户问题”之间的文字，在原文结尾停止，不复述/不回答用户问题、不写推理/计划/自检。对应基线 reddit 曾把 “Question: …” 复制到结尾导致新增 4–5 个事实、长度 1.18–1.24。
2. **只做机械替换、不要分析**：删 `**` 加粗、`#` 标题、行首列表符号和 emoji（列表并成普通句）；`—`/`–` 换成逗号/句号，数字范围用 `to`；把 `Overall / In conclusion / However / Therefore / Moreover / Furthermore / crucial / vital / robust / seamless` 换成日常词；打破三段式排比。
3. **必须真实编辑、不能原样返回**，否则模型沿用共享“原样返回”条款造成 4 条 55 分。
4. **示例**：`Overall, **this is crucial** — it is robust. → This is important, and it is strong.`（中文规则也给同一英文示例，少思考照做）。
5. **超长/草稿例外**：原文超过 5000 字符，或明显是笔记/草稿/思考稿时，不分析、不编辑，直接原样返回。这是针对 2048 输出上限下长思考截断的降级策略；`hc3-finance-0001` 的基线是 6.8–7.0 千字符思考稿。
6. **事实与长度保真**：数字、百分比、日期、引号内文字、专名、大写缩写逐字保留；事实、例子、结论、结尾不变；长度 90–110%。

## 4. 最终结果（1.6.0）

### 4.1 首轮真实跑分（保留为 `reports/scoreboard-minimax.json`）

| 问题                 | before→after |     分数 |    长度比 |    bigram | facts 缺失/新增 | 备注                                                                                    |
| -------------------- | ------------ | -------: | --------: | --------: | --------------: | --------------------------------------------------------------------------------------- |
| hc3-finance-0001     | 1→1          |     39.7 |      0.93 |      0.99 |           8 / 2 | 触发超长/草稿例外原样返回；原文 6838 字符，输出被 2048 截到 6330；仍含 markdown/em-dash |
| hc3-medicine-0001    | 3→0          |     98.6 |      0.97 |      0.95 |           0 / 0 | 正常改写                                                                                |
| hc3-open-qa-0001     | 9→0          |     98.5 |      0.95 |      0.95 |           0 / 0 | 正常改写                                                                                |
| hc3-reddit-eli5-0001 | 6→0          |     97.4 |      0.97 |      0.91 |           0 / 0 | 正常改写                                                                                |
| hc3-wiki-csai-0001   | 3→1          |     83.0 |      0.97 |      0.93 |           0 / 0 | 漏掉句首一个 `Overall`（en-in-conclusion，weight 9）                                    |
| **平均**             | **4.4→0.4**  | **83.4** | **0.957** | **0.945** |               — | empty 0                                                                                 |

### 4.2 同版本第二轮（复现性与波动）

| 问题                 | before→after |     分数 |    长度比 |    bigram | facts 缺失/新增 | 备注                                                  |
| -------------------- | ------------ | -------: | --------: | --------: | --------------: | ----------------------------------------------------- |
| hc3-finance-0001     | 1→1          |     39.4 |      0.91 |      0.98 |           6 / 4 | 例外原样返回仍被截断                                  |
| hc3-medicine-0001    | 5→0          |     98.8 |      0.98 |      0.96 |           0 / 0 | 正常改写                                              |
| hc3-open-qa-0001     | 11→0         |     99.1 |      0.97 |      0.97 |           0 / 0 | 正常改写                                              |
| hc3-reddit-eli5-0001 | 9→3          |     83.2 |      0.98 |      0.94 |           0 / 0 | 漏一个小写 `overall`（weight 9 → 3 分）               |
| hc3-wiki-csai-0001   | 3→1          |     82.6 |      1.02 |      0.91 |           0 / 0 | 漏一个 `therefore`（en-written-transition，weight 7） |
| **平均**             | **5.8→1.0**  | **80.6** | **0.972** | **0.951** |               — | empty 0                                               |

## 5. 版本试错轨迹（均为真实脚本跑分）

| promptVersion | 规则思路                                                        |            均分 | 关键现象 / 取舍                                                                   |
| ------------- | --------------------------------------------------------------- | --------------: | --------------------------------------------------------------------------------- |
| 1.0.0         | 原始 1 条规则                                                   |            60.9 | 4/5 原样；finance 为思考稿但被判 84.6                                             |
| 1.1.0         | 长版中英规则（~1600 字符，强调逐项保留）                        |            59.1 | 长文本思考爆炸：reddit 输出 9.29 倍、wiki 3.85 倍（截断思考稿），facts 0/64、0/86 |
| 1.2.0         | 压缩到 ~700 字符，“少想直改”                                    |            86.2 | 4 条正常；reddit 末尾复制 Question +4 facts → 74.7；finance 截断思考稿 → 63.2     |
| 1.3.0         | 加“不要回答原文里的问题/不要数词数”                             |            73.8 | reddit 9.03 倍思考稿、wiki facts 1/1；规则越长越容易触发截断                      |
| 1.4.0         | 极简 2 条（去长度强调）                                         |            52.5 | 该轮 baseline 4/5 为截断思考稿（固定 baseline 提示的采样随机性），样本被污染      |
| 1.5.0         | 1.2.0 + 不复述问题、边读边改                                    |            85.5 | 5 条 after 全 0；reddit 仍追加 Question → 73.6；finance 截断 → 59.0               |
| **1.6.0**     | 机械替换 + 示例 + Question 边界 + 数字范围 `to` + 超长/草稿例外 | **83.4 / 80.6** | **最终保留**：正常 4 条 83–99 分，4 条 facts 0/0；finance 例外被 2048 截断        |
| 1.7.0         | 1.6.0 + “所列词无论大小写每处都换”                              |            80.2 | reddit 98.2（修好），但 wiki 输出中途被截（长度 0.51，72.7）→ 回退 1.6.0          |

说明：每轮脚本都会用固定通用提示重新生成 baseline，MiniMax 的思考长度随机性很大（同一问题有时 900 字符正常答案，有时 9 千字符截断思考稿），因此单轮总分波动明显；这也是没有保留单轮 86.2 的 1.2.0、而保留行为更可控的 1.6.0 的原因。

## 6. 固定基线对照（诊断脚本，仅 /tmp，不入库）

为把“规则效果”和“baseline 随机性”分开，用 `/tmp/minimax_try.mjs` 固定 1.5.0 那一轮的 5 条 baseline 文本与相同请求参数（temperature 0.7、max_tokens 2048、reasoning_effort low、相同 prompt 构建器），只替换候选 rules 做真实调用：

| 候选                  | 规则要点                                      |  finance | medicine |  open-qa |   reddit |     wiki |                                                       平均 |
| --------------------- | --------------------------------------------- | -------: | -------: | -------: | -------: | -------: | ---------------------------------------------------------: |
| D                     | 纯英文机械替换 + 示例 + 事实条                |     15.3 |     33.6 |     99.4 |     97.8 |     96.7 |                                                       68.6 |
| E                     | 中英双语机械替换 + 示例                       |     39.9 |     83.0 |     99.4 |     97.7 |     96.2 |                                                       83.2 |
| **G（= 最终 1.6.0）** | **E + 数字范围 `to` + 超长/草稿原样返回例外** | **39.8** | **98.0** | **99.4** | **97.5** | **97.5** |                                                   **86.4** |
| H                     | 例外改为“只删 Markdown/破折号后照抄”          |     26.6 |        — |        — |        — |     33.6 | 失败：模型重新分析，finance 与 wiki 都 2048 reasoning 截断 |
| J                     | 例外里明确“不写 `<think>`”                    |     39.5 |        — |        — |        — |        — |                 仅测 finance：reasoning 2047 截断，比 G 差 |

补充（同固定基线，单行/部分行测试）：

- A（1.5.0 规则）：finance 39.9、reddit 73.0（reddit 仍复制 Question）。
- B（双语机械 + 示例但缺事实条）：finance 84.6（截断思考稿碰巧低分，不可用）、reddit 82.3（facts 缺失 3/新增 2）。
- F（E + 数字范围 `to`，无例外）：finance 37.8、medicine 97.8、reddit 97.5。
- G 中 finance reasoning tokens 从 F 的 2047 降到约 102（例外原样返回生效），但 6994 字符原文仍超过 2048 输出 token 上限，只复制出约 6730 字符，因此仍 `finish_reason=length`。

## 7. 限制、风险与后续建议

1. **脚本对 MiniMax 的 2048 上限是首轮低分主因**：`scripts/score-models.ts` 对 `minimax-m3` baseline 用 2048 `max_tokens`（其他模型 8192），rewrite 所有模型硬编码 2048，并传 `reasoning_effort: low`。MiniMax 的 reasoning tokens 计入 completion，长输入时思考耗尽预算 → 未闭合 `<think>` 被脚本兜底当正文。本任务禁止改脚本，只通过规则规避/降级。
2. **规则例外是降级而非根治**：>5000 字符或明显草稿/思考稿原样返回，意味着这类输入不会去 AI 味。若产品需要长文改写，应在调用层提高 `max_tokens`/控制 reasoning 并解析 `finish_reason` 后，再移除该例外。未修改任何脚本。
3. **采样波动**：同版本两轮 83.4 / 80.6；固定基线对照下正常文本 97–99 分更稳定。报告中所有分数均来自真实调用，未伪造或选择性报告（两轮与关键试错均列出）。
4. **遗漏替换**：模型偶尔漏替换单个 `Overall`/`overall`/`therefore`（各丢 9/7 权重），导致 after 1–3 分。1.7.0 尝试加“大小写/位置全覆盖”后 reddit 修好但 wiki 思考变长被截半，已回退 1.6.0；可考虑在评测/调用层做确定性二次处理而非继续加长 prompt。
5. **验证范围**：只跑了本家族 5 条公共 QA；未做全量 1200 条、多语言或生产语料回归。中文侧规则与英文同源但本轮 5 条均为英文，中文效果未实测。
6. **文件状态**：仅修改 `packages/prompts/src/models/minimax/minimax-m3/prompt.ts`，新增/更新 `reports/family-minimax.md` 与 `reports/scoreboard-minimax.json`（1.6.0 首轮真实结果）；未改脚本/注册表/共享契约/README，未 commit/push。起始工作区已有的未跟踪 `scripts/score-models.ts` 是任务提供脚本，未触碰。

## 8. 本地验证

- `./node_modules/.bin/vitest run packages/prompts/src/models/registry.test.ts`：5 passed（exit 0）。
- `./node_modules/.bin/prettier --check packages/prompts/src/models/minimax/minimax-m3/prompt.ts`：All matched files use Prettier code style（exit 0）。
- `./node_modules/.bin/tsc -p tsconfig.json --noEmit`：失败，但全部为未改动文件的既有错误——`packages/prompts/src/models/registry.test.ts(7,32)`（readonly string[] 上调用 sort）、`scripts/build-public-qa.ts(59,7)`、`scripts/score-models.ts(65,42)`、`scripts/score-models.ts(188,17)`；`minimax-m3/prompt.ts` 无类型错误。
- `pnpm` 不在当前 PATH，以上使用仓库本地 `node_modules/.bin` 二进制。
