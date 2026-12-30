# 多模型真实调用矩阵

- 日期：2026-12-30
- 数据集：datasets/public-qa/questions-human.jsonl（前 1 条）

| 家族     | 型号                     | 订阅        | API 模型                 | 成功 | 空输出 | 平均延迟 |
| -------- | ------------------------ | ----------- | ------------------------ | ---: | -----: | -------: |
| glm      | glm-5.4                  | ali         | glm-5.4                  |  1/1 |      0 |  7713 ms |
| glm      | glm-5.3                  | ali         | glm-5.3                  |  1/1 |      0 |  4356 ms |
| glm      | glm-5.3-flash            | opencode-go | glm-5.3-flash            |  1/1 |      0 |  4040 ms |
| deepseek | deepseek-v4.1-flash-1214 | ali         | deepseek-v4.1-flash-1214 |  1/1 |      0 |  1921 ms |
| deepseek | deepseek-v4.1-flash-1017 | ali         | deepseek-v4.1-flash-1017 |  1/1 |      0 |  2523 ms |
| deepseek | deepseek-v4-pro          | ali         | deepseek-v4-pro          |  1/1 |      0 | 23673 ms |
| qwen     | qwen4-max                | ali         | qwen4-max                |  1/1 |      0 |  4201 ms |
| qwen     | qwen3.8-max              | ali         | qwen3.8-max              |  1/1 |      0 |  7399 ms |
| qwen     | qwen3.8-flash            | ali         | qwen3.8-flash            |  1/1 |      0 |  8653 ms |
| qwen     | qwen3.7-plus             | ali         | qwen3.7-plus             |  1/1 |      0 | 15386 ms |
| minimax  | minimax-m3               | opencode-go | minimax-m3               |  1/1 |      0 |  5550 ms |
| chatgpt  | gpt-6-luna               | opencode-go | gpt-6-luna               |  1/1 |      0 |  3597 ms |
| chatgpt  | gpt-5.6-luna             | opencode-go | gpt-5.6-luna             |  1/1 |      0 |  3575 ms |

说明：每个型号使用 `models/<family>/<version>/prompt.ts` 的编辑提示词，输入为公共数据集的 `question + human_reply`，输出为模型编辑后的回答；结果保存在 `reports/model-matrix.json`。
