# ChatGPT 家族提示词优化与跑分

- 日期：2026-12-30
- 家族：`chatgpt`（`gpt-6-luna`、`gpt-5.6-luna`）
- 数据集：`datasets/public-qa/questions-human.jsonl`（1,200 条英文 HC3 公共问答；`--limit 5` 按 source 交错取 5 题，每个 source 各 1 条）
- 跑分命令：`node scripts/score-models.ts --family chatgpt --limit 5 --output reports/scoreboard-chatgpt.json`
- 产物：`reports/scoreboard-chatgpt.json`（优化后正式复跑）、`reports/family-chatgpt.md`（本报告）

## 结论

| 型号         | 基线均分 | 优化后均分 |   提升 | 基线 before→after | 优化后 before→after | 优化后长度比 | 优化后 bigram | 优化后空输出 |
| ------------ | -------: | ---------: | -----: | ----------------- | ------------------- | -----------: | ------------: | -----------: |
| gpt-6-luna   |    55.90 |  **97.97** | +42.07 | 6.80 → 3.60       | 7.00 → 0.00         |        0.973 |         0.929 |            0 |
| gpt-5.6-luna |    54.84 |  **97.37** | +42.53 | 5.80 → 5.80       | 4.60 → 0.00         |        0.979 |         0.908 |            0 |

优化后正式复跑 10/10 条 `after = 0`、10/10 条事实零差异、0 条空输出、5/5 次调用成功。基线中两个型号合计 10 条有 9 条近乎原样返回（其中 4 条与输入逐字相同），均未带来 AI 分下降；剩余 1 条 gpt-6-luna 的 open-qa 被压缩到原文 17% 长度（只输出两个人名），虽然 AI 分从 16 降到 0，但内容严重缺失。

> 说明：跑分脚本每次运行都会重新生成 baseline（普通 AI 助手回答），因此两次运行之间的 before 分与题目文本本身有随机差异；上表是同一命令的基线运行与优化后正式复跑结果，第 4 节另附固定 baseline 的配对复测用于归因。

## 1. 基线分析（v1.0.0）

### 1.1 汇总

| 型号         |  得分 | before | after | scoreDrop | 长度比 | bigram | 事实差 | 成功/调用 | 空输出 |
| ------------ | ----: | -----: | ----: | --------: | -----: | -----: | -----: | --------: | -----: |
| gpt-6-luna   | 55.90 |   6.80 |  3.60 |     0.200 | 0.8395 | 0.8455 |      0 |       5/5 |      0 |
| gpt-5.6-luna | 54.84 |   5.80 |  5.80 |     0.000 | 1.0051 | 0.9943 |      0 |       5/5 |      0 |

### 1.2 逐题基线

| 型号         | 题目                 | before→after |  得分 | 长度比 | bigram | 事实缺失/新增 | 与输入逐字相同 |
| ------------ | -------------------- | ------------ | ----: | -----: | -----: | ------------: | -------------- |
| gpt-6-luna   | hc3-finance-0001     | 2 → 2        | 54.50 | 1.0280 | 0.9824 |           0/0 | 否             |
| gpt-6-luna   | hc3-medicine-0001    | 4 → 4        | 55.00 | 1.0000 | 1.0000 |           0/0 | 是             |
| gpt-6-luna   | hc3-open-qa-0001     | 16 → 0       | 60.00 | 0.1696 | 0.2449 |           0/0 | 否             |
| gpt-6-luna   | hc3-reddit-eli5-0001 | 6 → 6        | 55.00 | 1.0000 | 1.0000 |           0/0 | 是             |
| gpt-6-luna   | hc3-wiki-csai-0001   | 6 → 6        | 55.00 | 1.0000 | 1.0000 |           0/0 | 是             |
| gpt-5.6-luna | hc3-finance-0001     | 3 → 3        | 55.00 | 1.0251 | 1.0000 |           0/0 | 否             |
| gpt-5.6-luna | hc3-medicine-0001    | 5 → 5        | 54.81 | 1.0156 | 0.9934 |           0/0 | 否             |
| gpt-5.6-luna | hc3-open-qa-0001     | 11 → 11      | 55.00 | 1.0000 | 1.0000 |           0/0 | 是             |
| gpt-5.6-luna | hc3-reddit-eli5-0001 | 6 → 6        | 54.56 | 0.9938 | 0.9846 |           0/0 | 否             |
| gpt-5.6-luna | hc3-wiki-csai-0001   | 4 → 4        | 54.82 | 0.9909 | 0.9935 |           0/0 | 否             |

### 1.3 发现

- 10 条 baseline 的检测命中只有两类：`en-markdown`（`**bold**`、`#` 标题、`- ` 列表、反引号）和 `en-em-dash`（`—`/`–`，数字区间如 `8–15`）。baseline 未命中连接词或助手腔规则；但编辑过程中一旦新写连接词就会新增命中。
- **gpt-6-luna**：4/5 近乎原样返回（3 条逐字相同）；finance 只改写末段并把 `Question: ...` 回显进输出；open-qa 只保留 `Krzysztof Penderecki and György Ligeti.`（长度比 0.17、bigram 0.24），靠截断把 16 分降到 0 拿到 60 分，但内容严重缺失。
- **gpt-5.6-luna**：5/5 近乎原样（open-qa 逐字相同；其余仅删 `Also,` / `For example,` 等单个词，或回显 Question 行），无一条 AI 分下降。
- 现有共享契约里的「最小编辑 / 至少保留 70% 表达 / 无需修改则原样返回」让两个 ChatGPT 型号把 Markdown 装饰和破折号视为可以保留的写法；提示词需要明确把「格式装饰」定义为必须清除的 AI 腔，同时保留长度、事实和原有信息。

## 2. 提示词改动（v1.0.0 → v1.12.0）

只修改两个型号的 `prompt.ts` 规则（未改脚本、注册表、共享契约、README；`temperature: 0.7`、`maxOutputTokens: 2048`、provider 等参数保持不变）：

- `packages/prompts/src/models/chatgpt/gpt-6-luna/prompt.ts`：`promptVersion: 1.0.0 → 1.12.0`，rules 1 条 → 8 条
- `packages/prompts/src/models/chatgpt/gpt-5.6-luna/prompt.ts`：`promptVersion: 1.0.0 → 1.12.0`，rules 1 条 → 8 条

### 2.1 两型号共同规则

1. **Markdown 装饰属于必须清除的 AI 腔**：删除 `**bold**` / `*italic*`、`#` 标题、项目符号 / 编号列表前缀、反引号和 emoji；保留 `>` 引用块、原有引号与普通标点；明确「只要出现这些标记，原样返回就是失败的编辑」。
2. **禁止输出 `—` / `–`**：`—` 改为逗号、冒号、句号或括号；`–` 数字区间写成 `to`（`8–15 → 8 to 15`，`400–800 → 400 to 800`），其余 `–` 改为逗号或冒号；数字本身不变，只换破折号；结束时重新扫描全文清理残留。
3. **移除并禁止新增英文套话连接词**：however / moreover / additionally / furthermore / therefore / thus / consequently / nevertheless / nonetheless / in addition / on the other hand / as a result / firstly…lastly / overall / ultimately / in summary / in conclusion / to sum up / all in all / at the end of the day / the bottom line is / it is important to note / generally speaking / there are several ways / may vary depending。
4. 不要助手开场、收尾总结、helper offers（I can help / let me know / hope this helps）和 `-ing, -ing, and -ing` 三段式。
5. **引号与事实保真**：逐字复制引号内文本，不把逗号/句号移进关闭引号内，不给原本加粗、引用块或普通文本新增引号；保留 `#1` 之类标签、所有数字（只改破折号）、名称和技术术语；压缩编号列表时把编号以 `(1)`、`(2)` 形式保留在句内，不得丢失。
6. 不要回显问题，不要输出 `Question:` / `Answer:` 标签；只输出编辑后的正文。
7. 保持原长度 90–110%，保留所有细节、例子和结尾；不得总结、删减或压缩成短名单；不得引入新的 Markdown、破折号、连接词或夸张词。
8. 返回前做最终自检：清理残留的 `**`、`*`、`#`、反引号、`—` / `–`、行首列表标记或连接词。

### 2.2 型号差异

- **gpt-6-luna**：重点针对「原样返回 + 过度压缩」两种失败模式——强调删除格式标记是强制动作，并在长度规则中明文禁止 `turn the answer into a short list of names`；同时禁止回显问题与 helper offers。
- **gpt-5.6-luna**：重点针对「只删一个词就交差」——明确出现 Markdown 标记时不得原样返回或只改一个词；要求把列表碎片按原顺序并入普通段落（用逗号或 `and` 连接），并保留编号 `(1)`、`(2)` 与所有数字、引号内容。

## 3. 优化后正式复跑（v1.12.0）

复跑命令：`node scripts/score-models.ts --family chatgpt --limit 5 --output reports/scoreboard-chatgpt.json`

### 3.1 汇总

| 型号         |      得分 | before | after | scoreDrop | 长度比 | bigram | 事实差 | 成功/调用 | 空输出 |
| ------------ | --------: | -----: | ----: | --------: | -----: | -----: | -----: | --------: | -----: |
| gpt-6-luna   | **97.97** |   7.00 |  0.00 |     1.000 | 0.9731 | 0.9288 |      0 |       5/5 |      0 |
| gpt-5.6-luna | **97.37** |   4.60 |  0.00 |     1.000 | 0.9787 | 0.9080 |      0 |       5/5 |      0 |

### 3.2 逐题结果

| 型号         | 题目                 | before→after |  得分 | 长度比 | bigram | 事实缺失/新增 | 空输出 |
| ------------ | -------------------- | ------------ | ----: | -----: | -----: | ------------: | -----: |
| gpt-6-luna   | hc3-finance-0001     | 3 → 0        | 96.78 | 0.9302 | 0.8874 |           0/0 |     否 |
| gpt-6-luna   | hc3-medicine-0001    | 5 → 0        | 98.60 | 0.9874 | 0.9509 |           0/0 |     否 |
| gpt-6-luna   | hc3-open-qa-0001     | 14 → 0       | 97.79 | 0.9464 | 0.9226 |           0/0 |     否 |
| gpt-6-luna   | hc3-reddit-eli5-0001 | 7 → 0        | 98.33 | 0.9796 | 0.9415 |           0/0 |     否 |
| gpt-6-luna   | hc3-wiki-csai-0001   | 6 → 0        | 98.33 | 1.0219 | 0.9414 |           0/0 |     否 |
| gpt-5.6-luna | hc3-finance-0001     | 3 → 0        | 95.85 | 1.0279 | 0.8546 |           0/0 |     否 |
| gpt-5.6-luna | hc3-medicine-0001    | 6 → 0        | 97.43 | 0.9647 | 0.9100 |           0/0 |     否 |
| gpt-5.6-luna | hc3-open-qa-0001     | 5 → 0        | 98.62 | 0.9705 | 0.9518 |           0/0 |     否 |
| gpt-5.6-luna | hc3-reddit-eli5-0001 | 7 → 0        | 96.96 | 0.9710 | 0.8936 |           0/0 |     否 |
| gpt-5.6-luna | hc3-wiki-csai-0001   | 2 → 0        | 98.00 | 0.9596 | 0.9301 |           0/0 |     否 |

要点：

- 两型号所有 10 条 `after` 归零，原先原样返回的 medicine / reddit / wiki 都被实际编辑；gpt-6-luna 的 open-qa 不再截断（长度比 0.946，对照基线 0.170），bigram 0.923（对照 0.245）。
- 全部编辑保持 93.0%–102.8% 长度（落在 0.9–1.1 满分区间）与 0.855–0.952 的 bigram，事实集合零增零缺，无空输出。
- gpt-5.6-luna 的 finance 长度 102.8%、bigram 0.855 是全场最低项，主要因为原 baseline 较长且模型把表格/列表展开为句子；gpt-6-luna 的 finance 长度 93.0% 为最接近下限项，但仍有完整事实与信息。

## 4. 固定基线配对复测（控制变量）

由于正式脚本每次重新生成 baseline，为确认提升来自提示词而非 baseline 变化，使用临时脚本（位于 `/tmp`，未入库）固定基线运行中的 10 条 baseline 文本作为输入，分别对比旧提示词（基线 v1.0.0 已产出的改写）与新规则 v1.12.0 的改写，评分子公式与正式脚本一致。最终规则单次配对复测（temperature 0.7）：

| 型号         | 旧提示词均分 | 新提示词均分 |   提升 | 新规则 5 题得分                  |
| ------------ | -----------: | -----------: | -----: | -------------------------------- |
| gpt-6-luna   |        55.90 |        92.21 | +36.31 | 98.6 / 99.1 / 67.3 / 97.8 / 98.2 |
| gpt-5.6-luna |        54.84 |        93.99 | +39.15 | 96.0 / 97.1 / 97.4 / 82.1 / 97.3 |

配对复测中 8/10 条清零全部命中；两例随机残留：gpt-6-luna 的 open-qa 漏改两处 `—`（after=11，得 67.3），gpt-5.6-luna 的 reddit 把逗号移进关闭引号内（事实 1/1，得 82.1）。与正式复跑合计 20 条样本中，19/20 条 `after=0`、19/20 条事实零差异。调参过程中同一批规则在固定基线上的多次取样里，两型号均稳定落在 92–98 分区间（v1.10–v1.12 各轮配对：gpt-6-luna 92.2–98.2、gpt-5.6-luna 93.9–94.0），波动来自模型采样。

## 5. 已知限制

- 样本仅 5 条英文 HC3 公共问答（每 source 1 条），不能代表中文、长文、多轮对话或代码类场景；分数也未做人工自然度评审。
- `temperature: 0.7` 下模型输出有随机性：v1.11.0 正式复跑时 gpt-6-luna 的 finance 曾漏掉 3 个 `—`（该轮均分 93.4，gpt-5.6-luna 97.4）；v1.12.0 复跑 10/10 清零。少数情况下 gpt-5.6-luna 仍会把引号后的破折号改成引号内逗号，导致事实项扣 15 分。
- 检测器对英文命中的权重中，Markdown 与破折号合计权重较高；本次规则优先清掉这两类格式命中并守住长度/事实/bigram，不等于解决了所有语义层面的「AI 腔」。
- 本次任务约束只改 `prompt.ts` 的规则；未改 pipeline、脚本、共享契约或注册表，因此没有加入确定性的格式后处理。

## 6. 变更文件

- `packages/prompts/src/models/chatgpt/gpt-6-luna/prompt.ts`（仅 rules 与 promptVersion；v1.0.0 → v1.12.0）
- `packages/prompts/src/models/chatgpt/gpt-5.6-luna/prompt.ts`（仅 rules 与 promptVersion；v1.0.0 → v1.12.0）
- `reports/scoreboard-chatgpt.json`（v1.12.0 正式复跑输出；基线数据保留在本报告第 1 节）
- `reports/family-chatgpt.md`（本报告）
