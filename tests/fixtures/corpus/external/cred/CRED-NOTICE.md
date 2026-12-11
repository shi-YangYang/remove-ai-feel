# C-ReD DeepSeek Q&A 子集归属与使用说明（CRED-NOTICE）

## 来源

- 数据集：**C-ReD: A Comprehensive Chinese Benchmark for AI-Generated Text Detection Derived from Real-World Prompts**（ACL 2026 Findings）
- 论文：<https://arxiv.org/abs/2604.11796>
- 仓库：<https://github.com/HeraldofLight/C-ReD>
- 子集：`benchmark data/question answer/` 中的
  - `CReD_question_answer_deepseek-v3.csv`
  - `CReD_question_answer_deepseek-r1.csv`
  - `CReD_question_answer_human.csv`

## 抽样与转换

- 从 DeepSeek-V3 / DeepSeek-R1 文件各取前 **100** 条能与 human 文件按 `original_id = human.id` 配对的样本。
- 共 **200 组三元组**：`question`（原 prompt / question_title）、`deepseek_answer`、`human_answer`。
- `deepseek-qa-benchmark.jsonl` 将每组展开为两行：AI 行与 human 行，共 **400 行**；AI/human 行通过 `id` 前缀（`cred-qa-<pair_id>-ai/-human`）与三元组关联。
- 原始文本未改写；只做抽样、字段重命名与 id 生成。
- 示例 id：`cred-qa-v3-001`、`cred-qa-r1-001`；benchmark 行 id 追加 `-ai` / `-human`。

## 许可证

- C-ReD 仓库当前**没有显式 LICENSE 文件**；本仓库只保存 200 组抽样与引用，未声明额外授权。
- 再分发、商用或衍生使用前，请自行核对并遵守 C-ReD 仓库 / 论文作者的要求。
- 引用：

```bibtex
@inproceedings{qing2026CReD,
  title={{C}-{R}e{D}: A Comprehensive Chinese Benchmark for {AI}-Generated Text Detection Derived from Real-World Prompts},
  author={Qing, Chenxi and Wu, Junxi and Liu, Zheng and Qiu, Yixiang and Yu, Hongyao and Chen, Bin and Wu, Hao and Xia, Shu-Tao},
  booktitle={Findings of the Association for Computational Linguistics: ACL 2026},
  pages={42703--42733},
  year={2026}
}
```

## 用途

- 仅用于本项目 benchmark / 检测自查与改写评测；
- 不作为通用 AIGC 检测结论；
- 不包含用户隐私或项目自造文本。
