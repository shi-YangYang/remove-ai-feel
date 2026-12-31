# Results

所有测试产物统一放在 `result/`。

## 逐题问答：`result/raw/<family>/<model>.jsonl`

13 个模型 × 1,200 道公共题 = **15,600 条**逐题记录，每条包含：

- `question`、`human_reply`
- `baseline_answer`、`rewritten_answer`
- `before` / `after` / `score`
- `lengthRatio` / `bigram` / `factMissing` / `factAdded` / `empty` / `error`

缺失的模型/结果不再补；已有文件保持原样。

## 目录

```text
result/
├── raw/<family>/<model>.jsonl   # 逐题问答与指标
├── scoreboards/                 # 总榜、家族分数明细
├── reports/                     # 家族报告、GPT-6.3 批量、矩阵
├── benchmark/                   # 检测 benchmark
└── README.md
```

- `result/scoreboards/model-scoreboard-all.md`：全模型总表（含 ≥90 达标标记）
- `result/scoreboards/model-scoreboard-full.md`：当前 1200 题快照
- `result/reports/gpt-6.3-batch.json`：GPT-6.3 100 题批量指标
