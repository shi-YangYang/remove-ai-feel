# GPT-6.x Astra Q&A 三元组（种子集）

## 文件

- `gpt-6.3-astra-qa-triples.jsonl`：20 组，GPT-6.3 Astra
- `gpt-6-astra-qa-triples.jsonl`：3 组，早期 GPT-6 Astra 种子

## 生成

- 模型：`gpt-6.3-astra` / `gpt-6-astra`，Codex CLI，`model_reasoning_effort=low`
- 生成日期：2026-12-13
- 问题与人类回答：来自 C-ReD `question answer` 子集
- 机器回答：由 Codex CLI 调用对应 GPT 模型生成
- 用途：验证「问题 / 人类回答 / 机器回答」三元组结构与改写评测；不是完整基准
- C-ReD 仓库无显式 LICENSE；再分发前请核对上游条款。GPT 回答为本项目生成。
