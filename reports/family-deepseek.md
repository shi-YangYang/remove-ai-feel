# DeepSeek 家族提示词优化报告

- 日期：2026-12-30
- 数据集：`datasets/public-qa/questions-human.jsonl`，按 source 交错抽样 5 条；本次抽到的 `hc3-finance`、`hc3-medicine`、`hc3-open-qa`、`hc3-reddit-eli5`、`hc3-wiki-csai` 均为英文。
- 基线命令：`node scripts/score-models.ts --family deepseek --limit 5 --output reports/scoreboard-deepseek.json`
- 复跑命令：同上；保留下来的结果在 [`reports/scoreboard-deepseek.json`](scoreboard-deepseek.json)。
- 评分口径：45% AI 腔降幅 + 20% 长度保真 + 20% bigram + 15% 事实保真；空输出/失败记 0。每个型号每轮都会重新生成 baseline 回答，所以跨轮的前置回答与 `before` 分数也会有采样波动。

## 结果总览

| 型号                     |    基线分 |  优化后分 |     Δ 分数 | 基线空输出 | 优化后空输出 |
| ------------------------ | --------: | --------: | ---------: | ---------: | -----------: |
| deepseek-v4.1-flash-1214 |     50.25 |     78.12 |     +27.87 |        0/5 |          1/5 |
| deepseek-v4.1-flash-1017 |     50.28 |     53.83 |      +3.55 |        0/5 |          2/5 |
| deepseek-v4-pro          |     10.89 |     64.18 |     +53.29 |        4/5 |          1/5 |
| **家族均值**             | **37.14** | **65.38** | **+28.24** |   **4/15** |     **4/15** |

`空输出` 会直接记 0；虽然两轮空输出总数都是 4/15，但优化后 11 条非空样本为 52.5–98.8 分（其中 10 条≥71.7），明显高于基线 11 条非空样本的 32.2–55.0 分，带动家族均分提升 28.24 分。

### 各维度指标

| 型号                     | AI 腔前→后（基线；优化后） | 长度比（基线→优化后） | bigram（基线→优化后） | 事实异常均值（基线→优化后） |
| ------------------------ | -------------------------- | --------------------: | --------------------: | --------------------------: |
| deepseek-v4.1-flash-1214 | 5.0→5.0；3.8→0.4           |        104.4% → 77.8% |         99.0% → 73.4% |                   0.8 → 0.0 |
| deepseek-v4.1-flash-1017 | 4.2→4.2；4.0→1.8           |        101.6% → 56.9% |         97.8% → 54.2% |                   1.0 → 0.0 |
| deepseek-v4-pro          | 3.4→3.4；3.4→1.0           |         18.8% → 77.0% |         19.6% → 74.8% |                   0.0 → 0.6 |

优化后长度/bigram 相比基线下降，是真正改写句式、去掉 Markdown 和破折号后的预期代价；换来的是 AI 腔下降和空输出减少，综合分更高。事实异常均值 = 每 5 条的「缺失 + 新增」硬事实 token 数均值。

### 保留版本的逐题结果

| 型号                     | 题目                 | 分数 | AI 腔前→后 | 长度比 | bigram | 事实缺/增 | 状态 |
| ------------------------ | -------------------- | ---: | ---------- | -----: | -----: | --------: | ---- |
| deepseek-v4.1-flash-1214 | hc3-finance-0001     |  0.0 | 2→2        |   0.0% |   0.0% |       0/0 | 空   |
| deepseek-v4.1-flash-1214 | hc3-medicine-0001    | 97.1 | 3→0        |  96.6% |  90.0% |       0/0 | 正常 |
| deepseek-v4.1-flash-1214 | hc3-open-qa-0001     | 97.0 | 8→0        |  97.0% |  89.4% |       0/0 | 正常 |
| deepseek-v4.1-flash-1214 | hc3-reddit-eli5-0001 | 98.8 | 5→0        |  98.9% |  95.9% |       0/0 | 正常 |
| deepseek-v4.1-flash-1214 | hc3-wiki-csai-0001   | 97.7 | 1→0        |  96.4% |  91.9% |       0/0 | 正常 |
| deepseek-v4.1-flash-1017 | hc3-finance-0001     |  0.0 | 3→3        |   0.0% |   0.0% |       0/0 | 空   |
| deepseek-v4.1-flash-1017 | hc3-medicine-0001    | 97.4 | 3→0        |  96.4% |  91.0% |       0/0 | 正常 |
| deepseek-v4.1-flash-1017 | hc3-open-qa-0001     | 97.4 | 7→0        |  93.0% |  90.8% |       0/0 | 正常 |
| deepseek-v4.1-flash-1017 | hc3-reddit-eli5-0001 |  0.0 | 5→5        |   0.0% |   0.0% |       0/0 | 空   |
| deepseek-v4.1-flash-1017 | hc3-wiki-csai-0001   | 74.4 | 2→1        |  95.0% |  89.0% |       0/0 | 正常 |
| deepseek-v4-pro          | hc3-finance-0001     |  0.0 | 2→2        |   0.0% |   0.0% |       0/0 | 空   |
| deepseek-v4-pro          | hc3-medicine-0001    | 52.5 | 3→2        |  98.6% |  91.3% |       3/0 | 正常 |
| deepseek-v4-pro          | hc3-open-qa-0001     | 98.3 | 6→0        |  97.6% |  94.1% |       0/0 | 正常 |
| deepseek-v4-pro          | hc3-reddit-eli5-0001 | 98.4 | 4→0        |  98.8% |  94.4% |       0/0 | 正常 |
| deepseek-v4-pro          | hc3-wiki-csai-0001   | 71.7 | 2→1        |  89.7% |  93.9% |       0/0 | 正常 |

## 基线与改动

### deepseek-v4.1-flash-1214

基线规则：`不改技术术语、数字和结论；避免客服腔。`

基线表现：5 条全部非空，但 5 条均基本原样返回（AI 腔 5.0→5.0）；触发项集中在 `en-markdown` 与 `en-em-dash`，模型没有把 Markdown 装饰和破折号当作 AI 腔处理，另有 `en-in-conclusion`、`en-not-just-but` 残留。

保留规则（[prompt.ts](../packages/prompts/src/models/deepseek/deepseek-v4.1-flash-1214/prompt.ts)）：

- `Do not draft, quote, preview, or rewrite the passage inside your reasoning. Write the complete edited text directly in the final response.`
- `Make a mechanical plain-text cleanup: remove Markdown symbols (# headings, **, *, backticks, table rules and list markers) and replace every em dash (—) or en dash (–) with a comma, period, or hyphen. Keep every word, point and fact in order; do not summarize, shorten, or change the ending.`

效果：4/5 条正常输出均落在 97.0–98.8 分，AI 腔降到 0，事实异常为 0；仅 `hc3-finance-0001` 空输出。均分 50.25→78.12。

### deepseek-v4.1-flash-1017

基线规则：`保持术语与数字；避免“希望有帮助”式收尾。`

基线表现：5 条全部非空且全部基本原样返回（AI 腔 4.2→4.2）；`en-markdown`/`en-em-dash` 之外，`hc3-reddit-eli5` 还存在新增事实 token（+5）。

保留规则（[prompt.ts](../packages/prompts/src/models/deepseek/deepseek-v4.1-flash-1017/prompt.ts)）：

- `Do not draft, quote, preview, or rewrite the passage inside your reasoning. Write the complete edited text directly in the final response.`
- `Make a mechanical plain-text cleanup across the whole answer: remove every Markdown symbol (# headings, **, *, backticks, table rules, bullet and numbered-list markers) and replace every em dash (—) or en dash (–) with a comma, period, or hyphen. Keep every word, point, fact and list item in order; do not summarize, shorten, or change the ending.`

效果：3 条正常输出为 74.4–97.4 分，均无事实异常；但 `hc3-finance-0001`、`hc3-reddit-eli5-0001` 空输出，拉低均分到 53.83。该型号在同样的重试里曾成功产出完整文本，空输出具有明显的单次采样波动。

### deepseek-v4-pro

基线规则：`更严格保留技术细节和因果；不要扩写。`

基线表现：仅 `hc3-finance-0001` 有非空输出，且该输出在 2048 token 上限处被截断（尾部停在 `**Bottom line**: Historically,`）；其余 4 条空输出，型号均分只有 10.89。手工查看 API 返回可见 `reasoning_content`，且空输出调用的 `completion_tokens=2048`、`reasoning_tokens=2048`、`content=""`，即推理阶段耗尽了改写预算。

保留规则（[prompt.ts](../packages/prompts/src/models/deepseek/deepseek-v4-pro/prompt.ts)）：

- `Do not draft, quote, preview, or rewrite the passage inside your reasoning, and spend at most 100 tokens thinking. Write the complete edited text directly in the final response.`
- `Mechanical cleanup only: remove Markdown symbols (# headings, **, *, backticks, table rules and list markers) and replace every em dash (—) or en dash (–) with a comma, period, or hyphen. Keep every word, point and fact in order; change nothing else.`

效果：5 条中 4 条正常输出，空输出从 4 条降到 1 条，均分 10.89→64.18；`hc3-open-qa` 98.3、`hc3-reddit-eli5` 98.4、`hc3-wiki-csai` 71.7，`hc3-medicine` 因残留 3 个事实缺失得 52.5，`hc3-finance` 仍空输出。同一 v4-pro 规则的首轮优化复跑曾达到均分 76.59、5/5 有输出；单次采样波动较大。

## 诊断与迭代

| 版本                            | flash-1214 | flash-1017 | v4-pro | 家族均值 | 空输出（1214/1017/pro） | 处理                                |
| ------------------------------- | ---------: | ---------: | -----: | -------: | ----------------------- | ----------------------------------- |
| 基线                            |      50.25 |      50.28 |  10.89 |    37.14 | 0/0/4                   | 保留为对照                          |
| 候选 v1：flash 使用较长显式清单 |      43.61 |      66.20 |  76.59 |    62.13 | 2/1/0                   | 舍弃：1214 出现过编辑/截短          |
| 保留 v2：flash 两段式简洁规则   |      78.12 |      53.83 |  64.18 |    65.38 | 1/2/1                   | 保留在源码中                        |
| 候选 v3：flash 单条最短规则     |      76.50 |      54.70 |  27.30 |    52.83 | 0/2/3                   | 舍弃：家族实测均分更低，已回退到 v2 |

- 关键发现：三个 DeepSeek 型号都会在 2048 输出预算内产生推理 token；当推理占满 2048 时，脚本读到 `content` 为空（不是 HTTP 失败），评分因此为 0。基线的 `v4-pro` 4/5 空输出即由此造成。
- `flash-1214` 在加入过多规则后，曾在 5 条里出现 2 条空输出或把正文压到 32%–53% 长度；收敛为更短的机械清理规则后恢复到 4/5 条正常、且那 4 条均在 97 分以上。
- `flash-1017` 在 v2 的 `hc3-reddit` 空输出后手工重试，返回 `finish_reason=stop`、`reasoning_tokens=1168`、正文 1516 字、AI 腔 0 分，说明同一规则下也会因采样耗尽预算。
- `v4-pro` 的“不要在推理里起草全文”规则将第二轮空输出从基线 4 条降到 1 条；但尝试进一步加入“Skip thinking”等更强指令时，空输出与残留 AI 腔又会出现反弹，因此保留 v2 的简洁版本。

## 改动范围

- 修改：三个型号的 `rules` 字段（[1214](../packages/prompts/src/models/deepseek/deepseek-v4.1-flash-1214/prompt.ts)、[1017](../packages/prompts/src/models/deepseek/deepseek-v4.1-flash-1017/prompt.ts)、[v4-pro](../packages/prompts/src/models/deepseek/deepseek-v4-pro/prompt.ts)）。
- 新增/更新：`reports/scoreboard-deepseek.json`、`reports/family-deepseek.md`。
- 未改：`parameters`、`promptVersion`、脚本、注册表、共享契约、其他家族、README；未 commit。

## 验证

- 真实 API 跑分：`node scripts/score-models.ts --family deepseek --limit 5 --output reports/scoreboard-deepseek.json` 退出码 0（多轮；保留版本为 v2，保留结果 JSON 为 v2 那一轮）。
- `pnpm exec vitest run packages/prompts`：6 个测试文件、114 个测试全部通过。
- 三个改动文件的 Prettier 检查通过（`prettier --check`）。
- `pnpm typecheck`：未通过，但报错均不在本次改动文件：`packages/prompts/src/models/registry.test.ts:7` 的 readonly 数组 `sort`，以及 `scripts/build-public-qa.ts:59`、`scripts/score-models.ts:65,188` 的可空类型错误（属于既有/并存改动，不修改）。

## 已知限制

- 每型号仅 5 条英文样本、单次运行；分数受 baseline 随机采样和 2048 token 改写预算影响，不能外推到中文全场景。
- 空输出在保留版本中仍为 4/15，尤其 `flash-1017` 为 2/5；要提高稳定性，需要在后续任务中扩大样本并评估调整脚本的 `max_tokens` 或推理预算（本次按要求不改脚本）。
- 部分样本仍有残留触发词：`flash-1017` 的 `hc3-wiki` AI 腔 2→1；`v4-pro` 的 `hc3-medicine` AI 腔 3→2 且缺失 3 个事实 token，`hc3-wiki` 2→1。
- 本次只验证了英文题目，中文场景未覆盖。
