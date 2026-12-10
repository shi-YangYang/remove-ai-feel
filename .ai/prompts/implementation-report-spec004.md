# Implementation Report — spec-004 评测语料按提供方隔离与重新测试

## Summary

按 `specs/spec-004-provider-data-separation/{spec.md,plan.md}` 与 `.ai/decisions/decision-007-provider-data-separation.md` 完成评测语料按提供方隔离：

- 新建 `tests/fixtures/corpus/generic/human.jsonl`（30 条通用人类文本，逐条来自人工标注语料的 human 样本，重新编号为 `generic-human-001…030`，无任何模型生成内容）。
- DeepSeek 真实数据迁入 `real/deepseek/`，HC3 / ChatGPT 语料迁入 `external/chatgpt/`；删除旧混合文件 `real/deepseek-real-vs-human.jsonl`。
- 真实评测集重做为 `real/deepseek/deepseek-real-vs-generic-human.jsonl` = 30 条真实 DeepSeek 输出（ai）+ 30 条通用人类文本（human）；不再使用 HC3 human。
- `scripts/build-real-benchmark.ts` 默认输入 / 输出、`scripts/fetch-hc3.ts` 默认路径、采样脚本默认输出、real-rewrite 报告 `source.corpus` 全部同步；组装脚本默认输出 60 条（30/30），字节可复现。
- benchmark 配置：`deepseek-real` 指向新文件并改名；`hc3-external` → `chatgpt-hc3`，指向 `external/chatgpt/`，保持 gate false（report-only）。
- 重新运行 `pnpm benchmark`：exit 0，两次运行四份产物字节一致；更新报告、`docs/assets/eval-deepseek-real.svg` 与 `docs/assets/eval-real-rewrite.svg`。
- 文档 / NOTICE / tech-stack 同步；新增语料隔离与默认路径测试。

未重新采样、未调用模型、未联网下载数据、未新增依赖、未 commit / push / 切分支。

## Files Changed

### 语料与归属

| 文件                                                                       | 改动                                                                                                                                                      |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/fixtures/corpus/generic/human.jsonl`                                | 新增：30 条通用人类文本，`label: human`、`language: zh`、`scene` 保留，`note` 以 `generic human · from curated corpus` 开头；不含 provider / 模型生成内容 |
| `tests/fixtures/corpus/real/deepseek/deepseek-sampled.jsonl`               | 从 `real/` 迁入（内容不变，30 条真实 DeepSeek ai）                                                                                                        |
| `tests/fixtures/corpus/real/deepseek/deepseek-sampled-rewrite.jsonl`       | 从 `real/` 迁入（内容不变，20 条重写评估输入）                                                                                                            |
| `tests/fixtures/corpus/real/deepseek/REAL-DATA-NOTICE.md`                  | 从 `real/` 迁入并重写：DeepSeek 专属目录、generic human 说明、无 HC3 混用、许可证与样本质量披露                                                           |
| `tests/fixtures/corpus/real/deepseek/deepseek-real-vs-generic-human.jsonl` | 新增：由组装脚本生成的 60 条真实评测集（30 ai + 30 human）                                                                                                |
| `tests/fixtures/corpus/external/chatgpt/hc3-zh-sample.jsonl`               | 从 `external/` 迁入（内容不变，120 条 HC3 中文样本）                                                                                                      |
| `tests/fixtures/corpus/external/chatgpt/HC3-NOTICE.md`                     | 从 `external/` 迁入并更新：新路径、提供方隔离说明、CC BY-SA 4.0 / medicine CC BY-NC 4.0 归属保留                                                          |
| 旧文件 `tests/fixtures/corpus/real/deepseek-real-vs-human.jsonl` 等        | 删除：旧混合评测集、旧层级采样 / 重写 / NOTICE、旧层级 HC3 语料与 NOTICE                                                                                  |

### 脚本与测试

| 文件                                        | 改动                                                                                                                                                                              |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/build-real-benchmark.ts`           | 默认读 `real/deepseek/deepseek-sampled.jsonl` + `generic/human.jsonl`，输出 `real/deepseek/deepseek-real-vs-generic-human.jsonl`；human id / note 改为 generic 语义；帮助文本同步 |
| `scripts/build-real-benchmark.test.ts`      | 更新默认值 / 输出断言；覆盖 generic fallback、显式非法 provider、30/30 默认输出与字节一致                                                                                         |
| `scripts/fetch-hc3.ts`                      | 默认输出改为 `external/chatgpt/hc3-zh-sample.jsonl`，NOTICE 默认随输出目录                                                                                                        |
| `scripts/fetch-hc3.test.ts`                 | 默认归属路径断言更新                                                                                                                                                              |
| `scripts/sample-real-config.ts`             | 采样默认输出改为 `real/deepseek/deepseek-sampled.jsonl`，帮助示例同步                                                                                                             |
| `scripts/sample-real-lib.ts`                | `parseCorpusRows` 新增可选 `fallbackProvider`：generic 文本缺省 provider 时按评测画像补齐，显式非法 provider 仍报错                                                               |
| `scripts/sample-real-lib.test.ts`           | 新增 fallback / 非法 provider 测试；更新路径示例                                                                                                                                  |
| `scripts/real-rewrite-eval.test.ts`         | 测试 fixture 路径同步到 `real/deepseek/`                                                                                                                                          |
| `scripts/real-rewrite-report.test.ts`       | 复现命令与 fixture 路径同步到 `real/deepseek/`                                                                                                                                    |
| `scripts/rebuild-real-rewrite.test.ts`      | 测试 fixture 路径同步到 `real/deepseek/`                                                                                                                                          |
| `scripts/corpus-separation.test.ts`         | 新增 6 个分类测试：generic 纯 human、DeepSeek 目录无 ChatGPT 样本、HC3 目录无 DeepSeek 样本、旧路径已删除、benchmark 配置引用存在                                                 |
| `packages/cli/src/benchmark/config.test.ts` | （协调侧授权）仓库配置断言改为新 `deepseek-real` 路径与 `chatgpt-hc3` id                                                                                                          |
| `tests/integration/sample-real.test.ts`     | （协调侧授权）dry-run 不写文件的默认路径断言改为新默认输出路径                                                                                                                    |

### 配置、产物与文档

| 文件                                              | 改动                                                                                                         |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `eval/benchmark.config.json`                      | `deepseek-real` 新路径 / 名称；`hc3-external` → `chatgpt-hc3`、新路径、gate false；`deepseek-zh` 不变        |
| `reports/benchmark.json` / `reports/benchmark.md` | 重新生成：新名称 / id、按提供方分组、无混用；图表路径更新                                                    |
| `docs/assets/eval-deepseek-real.svg`              | 重新生成：真实集名称与 30 AI + 30 generic human                                                              |
| `reports/real-rewrite.json` / `.md`               | 只更新 `source.corpus` 路径并重渲染；数字不变（12.05→1.88、lint 40%→87.5%、16 成功 / 4 失败）                |
| `docs/assets/eval-real-rewrite.svg`               | （协调侧授权）重渲染，图内语料路径同步                                                                       |
| `docs/evaluation.md`                              | 新增分类规则与目录树；更新真实集组成 / 组装方式、`chatgpt-hc3` 定位、路径、局限与 README 数字说明            |
| `docs/research/ai-text-datasets.md`               | HC3 路径迁移；5.4 节改为「提供方隔离」，说明不再复用 HC3 human、DeepSeek 真实集使用 generic human            |
| `docs/providers.md`                               | （协调侧授权）采样示例输出路径同步到 `real/deepseek/`                                                        |
| `docs/architecture.md`                            | （协调侧授权的最小同步）benchmark 数据集组成描述改为「真实 DeepSeek 采样 vs 通用人类文本」+ ChatGPT 语料独立 |
| `constitution/tech-stack.md`                      | 目录树更新为 `generic/`、`real/deepseek/`、`external/chatgpt/`；benchmark 产物说明同步                       |
| `.ai/prompts/implementation-report-spec004.md`    | 本报告                                                                                                       |

## Important Decisions

1. **human 半使用 generic 而非 HC3**：按 decision-007，HC3 属 ChatGPT 对比语料，human 与 ChatGPT 回答整体留在 `external/chatgpt/`；DeepSeek 真实评测集只用通用人类文本。`provider: deepseek` 在 human 样本上仅表示评测画像，`note` 保留 `generic human · from curated corpus` 来源标注。
2. **human id 沿用 `generic-human-001…030`**：与源文件 id 一致，便于从评测集直接追溯 generic 来源；不重新生成无意义的新前缀。
3. **`parseCorpusRows` 增加可选 `fallbackProvider` 而非放宽通用校验**：采样语料仍必须自带合法 provider；只有明确传入 fallback 时才为缺省 provider 的 generic 文本补齐。显式写非法 provider 仍报错。
4. **HC3 NOTICE 手工同步而非重新下载**：不联网、不重新采样；只更新路径 / 隔离说明，保留原许可证、统计与生成日期。
5. **real-rewrite 报告用现有重建工具重渲染**：先更新 `source.corpus`，再运行 `scripts/rebuild-real-rewrite.ts`，确保 MD / SVG 的语料路径同步且指标不变。

## Validation

- Risk Level: **S2**（跨语料目录、脚本默认值、benchmark 配置与生成产物、文档与测试；不改检测逻辑 / 阈值 / 公共契约）。

| 检查                       | 命令 / 方法                                                                                                                                             | 结果                                                                                                             |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 类型检查 + 格式 + 全量测试 | `pnpm check`                                                                                                                                            | **EXIT 0**；Prettier 全部通过；30 个测试文件、**482 tests passed**（spec-003 为 475，净增 7）                    |
| benchmark 退出码与产物     | `pnpm benchmark`                                                                                                                                        | **EXIT 0**；2 个 gate 数据集达标；`chatgpt-hc3` report-only 仅报告                                               |
| benchmark 确定性           | 连续两次 `pnpm benchmark` + `sha256sum -c`                                                                                                              | 四份产物全部 **OK**：`benchmark.json` / `benchmark.md` / `eval-deepseek.svg` / `eval-deepseek-real.svg` 字节一致 |
| 组装脚本默认输出           | `node scripts/build-real-benchmark.ts`，再与运行前备份 `cmp`                                                                                            | EXIT 0；**60 条 = 30 ai + 30 human**；provider 全部 deepseek；60 个唯一 id；**BYTE-IDENTICAL: yes**              |
| fetch 默认路径             | `node scripts/fetch-hc3.ts --help`                                                                                                                      | 输出 `tests/fixtures/corpus/external/chatgpt/hc3-zh-sample.jsonl`，NOTICE 同目录                                 |
| 采样默认路径               | `node scripts/sample-real.ts --dry-run --count 2`                                                                                                       | 输出 `tests/fixtures/corpus/real/deepseek/deepseek-sampled.jsonl`                                                |
| 分类 / 路径测试            | `pnpm exec vitest run scripts/corpus-separation.test.ts scripts/build-real-benchmark.test.ts scripts/fetch-hc3.test.ts scripts/sample-real-lib.test.ts` | 58 tests passed（4 个文件）                                                                                      |
| 旧路径 grep                | handoff 命令 `grep -rn "deepseek-real-vs-human\|external/hc3-zh-sample"`                                                                                | 无功能性残留；仅 `specs/spec-003`、`specs/spec-004`、`.ai` 历史说明与本任务新增的「旧路径已删除」断言            |
| 文档相对链接               | 自写 Python 检查 4 份文档的 Markdown 相对链接                                                                                                           | **0 broken links**                                                                                               |

### 重新测试数字（如实）

| 数据集          | 组成                              | accuracy | recall  | FPR   | 平均分（AI / human） | 结果                                    |
| --------------- | --------------------------------- | -------- | ------- | ----- | -------------------- | --------------------------------------- |
| `deepseek-zh`   | 60 条人工标注                     | 100.00%  | 100.00% | 0.00% | 74.23 / 1.67         | gate PASS                               |
| `deepseek-real` | 30 DeepSeek ai + 30 generic human | 61.67%   | 23.33%  | 0.00% | 13.43 / 1.67         | gate PASS                               |
| `chatgpt-hc3`   | 60 human + 60 ChatGPT 回答        | 50.00%   | 0.00%   | 0.00% | 4.58 / 3.32          | report-only（指标未达标，不影响退出码） |

real-rewrite 汇总数字未变：AI 腔平均分 12.05 → 1.88；lint 通过率 40.00% → 87.50%；16 成功 / 4 失败；20 条样本。

## Known Limitations

1. **README 由协调侧更新**：本任务按 handoff 未修改 README；协调侧已将 `README.md:182` / `README.zh-CN.md:182` 的「HC3 human / HC3 人类回答」改为「generic human texts / 通用人类文本」，数字（7/30、0/30）未变化，复跑 `pnpm check` 仍全绿。
2. 旧路径 grep 仍命中 `specs/spec-003-*`、`specs/spec-004-*`、`.ai/decisions/decision-007`、`.ai/prompts/*` 等历史记录与本任务 `scripts/corpus-separation.test.ts` 的「删除校验」断言；这些不是可执行引用。
3. `packages/cli/src/benchmark/report.test.ts` / `benchmark.test.ts` 内仍有 mock 数据集 id `hc3-external`；它们是通用报告测试的任意样例 id，不引用真实配置或路径，未改动。
4. HC3 NOTICE 未重新下载生成（遵守不联网约束），路径与隔离说明为手工同步；原始统计、许可证与生成日期保持不变。
5. generic human 与 `deepseek.jsonl` 的 human 样本正文复用（按要求抽取并重编号），后续扩充 generic 时需继续保证「无模型生成」标准。
6. `pnpm check` 的可运行前提包含协调侧刚格式化的 `specs/spec-004-*` 文件；本 Agent 未改这两个 Spec 文件。

## Remaining Questions

- 无阻塞问题。Spec-004 范围内工作已完成并通过本地验证；README 已由协调侧同步。
