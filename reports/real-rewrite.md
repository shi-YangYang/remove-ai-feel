# 真实模型输出重写效果 — 去 AI 味前后对比

> 由 `pnpm sample:real --rewrite` 生成；同一输入两次运行产物字节一致（无时间戳 / 随机数）。
> 真实语料是采样时刻的快照，重新采样结果可能不同。

## 来源

- 语料：`tests/fixtures/corpus/real/deepseek/deepseek-sampled-rewrite.jsonl`
- 提供方 / 模型：deepseek / deepseek-v4.1-flash
- 采样标注：real model sampling · deepseek-v4.1-flash · 2026-12-10
- 提示词包版本：0.1.0
- 样本：20 条（成功评估 16 / 失败 4）
- 采样定位：普通助手默认风格（不注入文风契约，采集模型默认输出）
- 采样参数：temperature 1；max_tokens chat 200 / post 200 / reply 200 / long-form 1600 / thought 150；请求间隔 200ms；计划 20 条
- 采样系统提示：你是一个乐于助人的 AI 助手。
- 自定义请求头（仅名称）：x-opencode-session、x-deepseek-harness-session-id、User-Agent（值不入库）
- 参数记录：历史报告重建（未重新调用模型）：按采样计划常量与重建命令补录 --delay-ms / --header 名称

## 汇总

| 指标                          | 改写前                   | 改写后                   | 变化    |
| ----------------------------- | ------------------------ | ------------------------ | ------- |
| AI 腔平均分（越低越好）       | 12.05                    | 1.88                     | -10.17  |
| 判定分布（human / mild / ai） | human 18 · mild 1 · ai 1 | human 16 · mild 0 · ai 0 | —       |
| 平均句长（字/句）             | 22.91                    | 20.67                    | -2.24   |
| 短句占比                      | 12.43%                   | 13.60%                   | +1.17%  |
| 逗号密度（每千字）            | 61.53                    | 64.49                    | +2.96   |
| 文风评分（0–100，越高越好）   | 71.05                    | 71.81                    | +0.76   |
| lint 通过率                   | 40.00%                   | 87.50%                   | +47.50% |
| 平均模型调用次数（改写后）    | —                        | 1.19                     | —       |
| 平均重写次数（改写后）        | —                        | 0.19                     | —       |
| 发生过重写的样本（改写后）    | —                        | 3                        | —       |
| 文本被改写的样本              | —                        | 16                       | —       |
| 经过出站清洗的样本            | —                        | 16                       | —       |

## 样本明细

| 样本                       | 场景      | AI 分（前 → 后） | 文风分（前 → 后） | lint 通过（前 → 后） | 调用次数 | 结果                   |
| -------------------------- | --------- | ---------------- | ----------------- | -------------------- | -------- | ---------------------- |
| real-deepseek-chat-01      | chat      | 0 → 0            | 100.00 → 48.00    | 是 → 是              | 1        | 成功（已改写）         |
| real-deepseek-post-01      | post      | 30 → 0           | 94.00 → 79.00     | 否 → 是              | 1        | 成功（已改写）         |
| real-deepseek-reply-01     | reply     | 0 → 0            | 72.00 → 66.00     | 是 → 是              | 1        | 成功（已改写）         |
| real-deepseek-long-form-01 | long-form | 12 → —           | 71.00 → —         | 否 → —               | —        | 失败：改写结果为空文本 |
| real-deepseek-thought-01   | thought   | 0 → —            | 46.00 → —         | 否 → —               | —        | 失败：改写结果为空文本 |
| real-deepseek-chat-02      | chat      | 15 → 0           | 49.00 → 49.00     | 否 → 是              | 1        | 成功（已改写）         |
| real-deepseek-post-02      | post      | 60 → 0           | 78.00 → 75.00     | 否 → 是              | 1        | 成功（已改写）         |
| real-deepseek-reply-02     | reply     | 0 → —            | 100.00 → —        | 否 → —               | —        | 失败：改写结果为空文本 |
| real-deepseek-long-form-02 | long-form | 5 → 0            | 92.00 → 94.00     | 否 → 是              | 2        | 成功（已改写）         |
| real-deepseek-thought-02   | thought   | 25 → 0           | 39.00 → 79.00     | 是 → 是              | 1        | 成功（已改写）         |
| real-deepseek-chat-03      | chat      | 25 → 25          | 72.00 → 69.00     | 是 → 是              | 1        | 成功（已改写）         |
| real-deepseek-post-03      | post      | 26 → 0           | 73.00 → 50.00     | 否 → 是              | 1        | 成功（已改写）         |
| real-deepseek-reply-03     | reply     | 0 → 0            | 100.00 → 83.00    | 是 → 是              | 1        | 成功（已改写）         |
| real-deepseek-long-form-03 | long-form | 8 → 3            | 50.00 → 83.00     | 否 → 否              | 2        | 成功（已改写）         |
| real-deepseek-thought-03   | thought   | 0 → 0            | 51.00 → 68.00     | 是 → 是              | 1        | 成功（已改写）         |
| real-deepseek-chat-04      | chat      | 0 → —            | 95.00 → —         | 否 → —               | —        | 失败：改写结果为空文本 |
| real-deepseek-post-04      | post      | 28 → 0           | 61.00 → 49.00     | 否 → 是              | 1        | 成功（已改写）         |
| real-deepseek-reply-04     | reply     | 0 → 0            | 66.00 → 84.00     | 是 → 是              | 1        | 成功（已改写）         |
| real-deepseek-long-form-04 | long-form | 7 → 2            | 55.00 → 94.00     | 否 → 否              | 2        | 成功（已改写）         |
| real-deepseek-thought-04   | thought   | 0 → 0            | 57.00 → 79.00     | 是 → 是              | 1        | 成功（已改写）         |

## 失败样本

- `real-deepseek-long-form-01`（long-form）：改写结果为空文本
- `real-deepseek-thought-01`（thought）：改写结果为空文本
- `real-deepseek-reply-02`（reply）：改写结果为空文本
- `real-deepseek-chat-04`（chat）：改写结果为空文本

- 失败样本保留原文，不计入改写后均值；失败数如实记录，不伪造成功。

## 复现

```bash
pnpm sample:real --provider deepseek --count 20 --rewrite \
  --output tests/fixtures/corpus/real/deepseek/deepseek-sampled-rewrite.jsonl \
  --delay-ms 200 \
  --header "x-opencode-session: <值>" \
  --header "x-deepseek-harness-session-id: <值>" \
  --header "User-Agent: <值>"
```

- 该命令按报告记录的真实采样参数重新采样，并覆盖上面的语料；模型输出不保证与快照一致，需要保留快照时先备份或用 `--output` 指向临时路径。
- 请求头只记录名称；`--header` 的值由运行环境提供（OpenCode Go / DSH 归属头的说明见 `docs/providers.md`）。
- 产物：`reports/real-rewrite.json`、`reports/real-rewrite.md`、`docs/assets/eval-real-rewrite.svg`。
- 退出码：0 成功（重写部分失败也返回 0，失败数记入报告）；2 参数 / 配置 / 写盘错误；3 采样请求错误。
- AI 腔分数越低越像人，文风评分与 lint 通过率越高越像人；判定口径见 `docs/evaluation.md`。

> 改写后样本 16 条；AI 腔平均分 12.05 → 1.88。
