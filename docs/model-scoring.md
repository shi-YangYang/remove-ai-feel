# 多模型跑分机制

## 流程

对公共数据集里的每个问题：

1. 用该型号模型生成一份「普通 AI 助手」回答（baseline）；
2. 用该型号 `models/<family>/<version>/prompt.ts` 的专属编辑提示词改写 baseline；
3. 对改写结果计算四项分数，失败/空输出记 0。

数据集：`datasets/public-qa/questions-human.jsonl`（1,200 条真实问题 + 真人回复，HC3，CC BY-SA 4.0）。默认从 1,200 条中**随机抽 100 条**（固定 seed 20261230，可复现）；可用 `--sample stratified` 按来源分层。

## 公式（0–100）

| 维度        | 权重 | 计算                                                           |
| ----------- | ---: | -------------------------------------------------------------- |
| AI 腔下降   |  45% | `clamp((before-after)/before, 0, 1)`；before=0 且 after=0 记 1 |
| 长度保真    |  20% | 长度比在 0.9–1.1 得 1；偏离按 `1-                              | r-1 | /0.5` 衰减 |
| bigram 重合 |  20% | `clamp((bigram-0.3)/0.7, 0, 1)`                                |
| 事实保真    |  15% | 数字/日期/专名/缩写无缺失、无新增得 1，否则 0                  |

总分 = 45×AI 降幅 + 20×长度 + 20×bigram + 15×事实。

AI 腔分使用 `detectAiFlavor` 的默认画像（用于统一横向比较；不是模型专属检测器）。空输出、HTTP 失败记 0。

## 运行

```bash
node scripts/score-models.ts --family glm --limit 100 --output result/scoreboards/scoreboard-glm.json
# 或全量：
node scripts/score-models.ts --limit 5 --output result/scoreboards/model-scoreboard.raw.json
node scripts/merge-scoreboards.ts   # 合并 result/scoreboards/scoreboard-*.json 为总榜
```

GPT-6.3 Astra 通过本机 Codex CLI 跑分时，使用 `node scripts/codex-batch-score.ts --limit 100 --batch-size 10`，每个请求发送 **10 道题**（baseline / rewrite 各一批），100 题只需 20 次调用，减少请求次数。

脚本自动读取本机 `~/.dsh/.credentials.yaml` 的 `ALI_API_KEY` / `OPENCODE_GO_API_KEY`；也支持同名环境变量。密钥不写入仓库、不打印。

## 模型提示词工程

`packages/prompts/src/models/<family>/<version>/prompt.ts`：家族目录 + 型号目录；每个型号有专属 rules、API id、参数。共享契约只保留最小编辑、70% 表达、90–110% 长度、不新增事实、非空返回。

## 结果

- 各家族：`result/scoreboards/scoreboard-<family>.json` / `result/reports/family-<family>.md`
- 总榜：`result/scoreboards/model-scoreboard.md` / `result/scoreboards/model-scoreboard.json`

## 达标阈值

完整的 5 题跑分 **≥90 视为达标，不再改该型号提示词**；低于 90 才继续优化。全模型汇总见 `result/scoreboards/model-scoreboard-all.md`。
