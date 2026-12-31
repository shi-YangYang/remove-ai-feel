# Test results

所有测试产物统一放在 `result/`。

## 逐题问答：`result/raw/<family>/<model>.jsonl`

当前包含 **13 个模型 × 1,200 道公共题 = 15,600 条**逐题记录。每条记录包含：

```json
{
  "id": "hc3-finance-0001",
  "family": "deepseek",
  "model": "deepseek-v4.1-flash-1214",
  "question": "原始问题",
  "human_reply": "真人回复",
  "baseline_answer": "模型原始回答（普通 AI 助手提示）",
  "rewritten_answer": "该型号编辑提示词改写后的回答",
  "before": 3.0,
  "after": 0.0,
  "score": 91.2,
  "lengthRatio": 0.98,
  "bigram": 0.95,
  "factMissing": 0,
  "factAdded": 0,
  "empty": false,
  "error": null
}
```

- 缺失的模型/测试结果不再补；已有文件保持原样。
- `result/raw` 是逐题原始结果；`result/model-scoreboard*.md/json`、`family-*.md`、`scoreboard-*.json` 是聚合结果与报告。
- `result/gpt63-batch.json` 是 GPT-6.3 Astra 的 100 题批量跑分（10 题/请求），只保存逐题指标，没有单独保存问答文本。
- 全量运行因 Ali 配额/GPT 批量耗时暂停；每个模型记录的是当前已完成的题，未完成部分没有伪造。

## 目录

```text
result/
├── README.md
├── raw/<family>/<model>.jsonl   # 逐题问答
├── model-scoreboard*.md/json    # 总榜
├── family-*.md                  # 家族专项报告
├── scoreboard-*.json            # 各家族明细
├── model-matrix.*               # 13 型号真实调用矩阵
├── gpt63-batch*.json/md         # GPT-6.3 批量跑分
└── benchmark.*                  # 检测 benchmark
```
