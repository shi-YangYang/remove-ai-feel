# 多模型真实调用矩阵

- 日期：2026-12-30
- 数据集：datasets/public-qa/questions-human.jsonl（前 2 条/模型）
- 总调用：26；HTTP 成功：26；空输出：1

| 家族     | 型号                     | 订阅        | API 模型                 | HTTP 成功 | 空输出 | 平均延迟 |
| -------- | ------------------------ | ----------- | ------------------------ | --------: | -----: | -------: |
| glm      | glm-5.4                  | ali         | glm-5.4                  |       2/2 |      1 | 17176 ms |
| glm      | glm-5.3                  | ali         | glm-5.3                  |       2/2 |      0 |  6814 ms |
| glm      | glm-5.3-flash            | opencode-go | glm-5.3-flash            |       2/2 |      0 |  3706 ms |
| deepseek | deepseek-v4.1-flash-1214 | ali         | deepseek-v4.1-flash-1214 |       2/2 |      0 |  3275 ms |
| deepseek | deepseek-v4.1-flash-1017 | ali         | deepseek-v4.1-flash-1017 |       2/2 |      0 |  2863 ms |
| deepseek | deepseek-v4-pro          | ali         | deepseek-v4-pro          |       2/2 |      0 | 30697 ms |
| qwen     | qwen4-max                | ali         | qwen4-max                |       2/2 |      0 | 12284 ms |
| qwen     | qwen3.8-max              | ali         | qwen3.8-max              |       2/2 |      0 | 40195 ms |
| qwen     | qwen3.8-flash            | ali         | qwen3.8-flash            |       2/2 |      0 | 25393 ms |
| qwen     | qwen3.7-plus             | ali         | qwen3.7-plus             |       2/2 |      0 | 18371 ms |
| minimax  | minimax-m3               | opencode-go | minimax-m3               |       2/2 |      0 |  6918 ms |
| chatgpt  | gpt-6-luna               | opencode-go | gpt-6-luna               |       2/2 |      0 |  2431 ms |
| chatgpt  | gpt-5.6-luna             | opencode-go | gpt-5.6-luna             |       2/2 |      0 |  3079 ms |

说明：每个型号使用 `models/<family>/<version>/prompt.ts` 的编辑提示词，输入为公共数据集的 `question + human_reply`，输出为模型编辑后的回答；结果保存在 `reports/model-matrix.json`。
