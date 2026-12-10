# Plan — spec-004 评测数据按提供方隔离与重新测试

## 实施方式概述

由一名实施 Agent 完成目录迁移、通用人类文本抽取、脚本/配置/文档/测试更新；协调 Agent 审核重新生成的 benchmark 数字、更新 README、调度独立验收。不重新调用模型，沿用 spec-003 真实快照。

## 涉及模块与文件

| 文件 / 目录                                                  | 改动                                                                                                                                                                            |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/fixtures/corpus/generic/human.jsonl`                  | 新建：30 条通用人类文本（从 `deepseek.jsonl` human 样本抽取、重编号、note 标明 generic）                                                                                        |
| `tests/fixtures/corpus/real/deepseek/`                       | 迁移 `deepseek-sampled.jsonl`、`deepseek-sampled-rewrite.jsonl`、`REAL-DATA-NOTICE.md`；新建 `deepseek-real-vs-generic-human.jsonl`；删除旧 `real/deepseek-real-vs-human.jsonl` |
| `tests/fixtures/corpus/external/chatgpt/`                    | 迁移 `hc3-zh-sample.jsonl` 与 `HC3-NOTICE.md`；删除旧路径                                                                                                                       |
| `scripts/build-real-benchmark.ts` + 测试                     | 默认读 `real/deepseek/deepseek-sampled.jsonl` + `generic/human.jsonl`，输出新评测集；更新提示/帮助                                                                              |
| `scripts/fetch-hc3.ts` + 测试                                | 默认输出 `external/chatgpt/`，NOTICE 路径同步                                                                                                                                   |
| `scripts/rebuild-real-rewrite.ts` / `reports/real-rewrite.*` | 更新 source.corpus 路径（移动 `deepseek-sampled-rewrite.jsonl` 后重建报告，数字不变）                                                                                           |
| `eval/benchmark.config.json`                                 | `deepseek-real` 指向新 generic 评测集并改名；`hc3-external` → `chatgpt-hc3`，路径指向 `external/chatgpt/`，gate false                                                           |
| `reports/benchmark.*`、`docs/assets/eval-deepseek-real.svg`  | 重新生成；必要处更新引用                                                                                                                                                        |
| `docs/evaluation.md`、`docs/research/ai-text-datasets.md`    | 分类规则、目录、数据集来源、复现命令、许可证                                                                                                                                    |
| `tests/fixtures/corpus/real/deepseek/REAL-DATA-NOTICE.md`    | 路径 / 来源同步；generic human 说明；无 HC3 human 混用                                                                                                                          |
| `tests/...`                                                  | 新增分类 / 路径 / 构建测试；更新既有路径断言                                                                                                                                    |
| `constitution/tech-stack.md`                                 | 目录树更新                                                                                                                                                                      |
| `.ai/prompts/implementation-report-spec004.md`               | 实施报告                                                                                                                                                                        |

## 实施顺序

1. 抽取 generic human（30 条）；迁移真实 / 外部文件到提供方目录，更新 NOTICE。
2. 更新 build-real-benchmark、fetch-hc3 与测试；生成 `deepseek-real-vs-generic-human.jsonl`。
3. 更新 benchmark 配置、重建 `reports/real-rewrite.*`（路径）、运行 `pnpm benchmark` 生成报告与图。
4. 更新 docs / research / tech-stack / NOTICE；grep 旧路径清理。
5. `pnpm check` 全绿；协调 Agent 更新 README 数字与描述、调度验收。

## 数据流

```text
real/deepseek/deepseek-sampled.jsonl（30 ai）
generic/human.jsonl（30 human）
  → scripts/build-real-benchmark.ts（provider=deepseek, note=generic human）
  → real/deepseek/deepseek-real-vs-generic-human.jsonl
  → eval/benchmark.config.json → pnpm benchmark → reports/benchmark.* + eval-deepseek-real.svg

external/chatgpt/hc3-zh-sample.jsonl（60 human + 60 ChatGPT）
  → chatgpt-hc3 dataset（report-only，不进 README）
```

## 测试计划

- 分类断言：DeepSeek 目录无 ChatGPT 生成样本（provider / note 检查）、ChatGPT 目录无 DeepSeek 生成样本、generic 全部 label=human 且无模型生成 note。
- build 脚本：默认输入/输出、generic 30 条、id 唯一、字节一致、失败不写 partial、--human-limit 参数。
- fetch 脚本：默认路径、NOTICE 路径、帮助文本。
- benchmark：配置加载、数据集引用存在、gate 语义回归；报告数字与 README 一致。
- 链接 / 旧路径：grep 搜索旧路径（`real/deepseek-real-vs-human`、`external/hc3-zh-sample`）无残留（除历史文档说明）。

## 风险与应对

| 风险                                 | 应对                                                    |
| ------------------------------------ | ------------------------------------------------------- |
| 路径迁移导致断链                     | 全仓 grep + 链接检查 + 测试；文档与脚本默认值同步       |
| 移动真实语料导致报告 source 路径过期 | 重建 real-rewrite 报告（数字不变），测试断言路径        |
| generic human 与既有语料重复 / 混淆  | 重新 id、note 标明来源；分类测试断言 generic 无 AI 文本 |
| benchmark 数字因 human 来源变化      | 如实重新生成并更新 README；不沿用旧数字                 |
| 许可证归属丢失                       | NOTICE 随文件迁移，保留逐子集许可；文档引用新路径       |

## 回滚 / 迁移策略

- 保留 git 历史；迁移失败可恢复旧目录与配置。
- 不重新采样，真实数据内容不变；仅路径 / 组装 / 分类变化。
- 旧混合数据集删除，避免再次混用；如需临时对照可从 git 历史取回。

## 预计文件清单

见上表；另 `specs/spec-004-provider-data-separation/{spec,plan,acceptance}.md`、`.ai/decisions/decision-007-provider-data-separation.md`。
