# Plan — spec-003 真实模型采样与外部测试集评测

## 实施方式概述

分两条并行工作流：

1. `sampling-agent`：扩展 rewriter 客户端自定义请求头 → 新增 `scripts/sample-real.ts`（真实采样 + `--rewrite` 前后对比报告 / SVG）→ 测试；协调 Agent 用环境变量密钥实际运行采样与重写评估。
2. `dataset-research-agent`：调研公开测试集 → 新增 `scripts/fetch-hc3.ts` → 从 hf-mirror 下载 HC3 中文小样本并转换 / 归属 → 测试与调研文档。

两条完成后，协调 Agent 组装真实评测集、更新 benchmark 配置与报告、运行 benchmark、更新 README / docs，再由独立验收 Agent 复验。

## 涉及模块与文件

| 模块 / 文件                                                                                  | 改动                                                                         |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `packages/rewriter/src/types.ts`                                                             | `HttpClientOptions` 增加 `headers?: Record<string, string>`                  |
| `packages/rewriter/src/clients/openai-compatible.ts`                                         | 合并自定义请求头；保持 Authorization / Content-Type 默认值可被显式覆盖的规则 |
| `packages/rewriter/src/clients/*.test.ts`                                                    | 自定义头合并 / 覆盖 / 不泄露测试                                             |
| `scripts/sample-real.ts`                                                                     | 新建：真实采样 + 可选重写效果评估 + 报告 / SVG                               |
| `scripts/sample-real-lib.ts`（如需拆分）                                                     | 话题库、参数解析、聚合纯函数                                                 |
| `package.json`                                                                               | 增加 `"sample:real"` 脚本                                                    |
| `tests/integration/sample-real.test.ts`（或 scripts 内测试）                                 | 假 fetch / 假客户端测试                                                      |
| `scripts/fetch-hc3.ts`                                                                       | 新建：镜像下载 + 抽取 + 转换 JSONL + 许可证归属                              |
| `tests/fixtures/corpus/real/deepseek-sampled.jsonl`                                          | 真实运行产物（提交）                                                         |
| `tests/fixtures/corpus/real/deepseek-real-vs-human.jsonl`                                    | 真实 AI + HC3 human 组装（提交，由协调 Agent 生成）                          |
| `tests/fixtures/corpus/external/hc3-zh-sample.jsonl` + `HC3-NOTICE.md`                       | 外部数据样本与归属（提交）                                                   |
| `reports/real-rewrite.json` / `.md`、`docs/assets/eval-real-rewrite.svg`                     | 真实运行产物                                                                 |
| `reports/benchmark.*`、`docs/assets/eval-deepseek.svg`、`docs/assets/eval-deepseek-real.svg` | benchmark 产物（重新生成）                                                   |
| `eval/benchmark.config.json`                                                                 | 增加真实数据集（出图）与外部 HC3 数据集（仅报告）                            |
| `docs/research/ai-text-datasets.md`                                                          | 新建：公开测试集调研                                                         |
| `docs/evaluation.md`、`docs/providers.md`、`README*`                                         | 更新真实采样 / 外部集 / 结果                                                 |
| `specs/spec-003-real-data-eval/`、`.ai/decisions/decision-006-*`                             | 规格与决策                                                                   |

## 实施顺序

1. 协调 Agent 创建 spec-003 / decision-006 / 任务交接，并行派出两个实施 Agent。
2. sampling-agent 完成客户端 headers、采样脚本、重写评估与测试。
3. dataset-research-agent 完成调研文档、HC3 fetch 脚本、样本与测试。
4. 协调 Agent：
   - 用 `DEEPSEEK_*` 环境变量（来自本机可用配置，不写入仓库）实际运行 `pnpm sample:real`（约 30 条）与 `--rewrite`（约 15–20 条），生成真实语料与重写报告 / 图；
   - 运行 `pnpm fetch:hc3`（或 node 脚本）生成 HC3 样本；
   - 组装真实评测集；更新 `eval/benchmark.config.json`；运行 `pnpm benchmark` 生成全部产物；
   - 更新 README（真实 DeepSeek 结果图；无 ChatGPT 未采样结果）、docs、AGENTS / tech-stack；
   - `pnpm check` 全绿。
5. 新的独立验收 Agent 按 AC-1 ~ AC-9 复验；FAIL 则返工后新验收。

## 真实采样设计

- 环境变量（标准名，不新增项目私有变量）：`DEEPSEEK_API_KEY` / `DEEPSEEK_BASE_URL` / `DEEPSEEK_MODEL`；ChatGPT 用 `OPENAI_*`（本环境不可用）。
- 归属头：通过 `--header "name: value"` 传入（脚本不内置任何密钥）；文档说明 OpenCode Go / DSH 需要 `x-opencode-session`、`x-deepseek-harness-session-id`、`User-Agent`。
- 话题库：5 场景 × ≥4 话题（共 ≥20 条），系统提示为「乐于助人的 AI 助手」（用于获得真实模型默认风格），不注入任何去 AI 味契约；temperature 1.0，max_tokens 按场景。
- 采样结果 JSONL 字段：`id / text / label: "ai" / provider / language / scene / note`（note 记录真实采样模型名与日期，不含密钥）。
- `--rewrite`：对每条采样结果调用 `rewriteText`（同 provider / scene，maxRetries 默认 1），聚合 before / after；输出明细与汇总；失败样本计数并如实记录。
- 成本控制：`--count` 上限 100，默认 20；真实运行使用 30 条采样 + 20 条重写。

## 外部数据集调研设计

候选（至少覆盖，按 hf-mirror / GitHub API 可获取元数据）：

| 数据集                     | 语言    | 标签                  | 许可证（调研时确认） | 备注               |
| -------------------------- | ------- | --------------------- | -------------------- | ------------------ |
| HC3                        | 中 / 英 | human vs ChatGPT 回答 | CC BY-SA 4.0         | 已接入中文子集样本 |
| CHEAT                      | 中 / 英 | AI 生成文本检测       | 学术使用             | ACL 2023，跨域     |
| M4 / MGTBench              | 英      | 多模型生成 vs 人类    | 学术使用             | 多模型、多域       |
| TuringBench                | 英      | 人 vs 机器            | 学术使用             | 多生成器           |
| GPT-wiki-intro             | 英      | 人类 vs GPT 生成      | 学术 / HF            | 大规模             |
| RAID                       | 英      | 多模型、多攻击        | 学术使用             | 鲁棒性基准         |
| SemEval-2024 Task 8        | 多语    | 机器生成文本检测      | 学术使用             | 多语、多模型       |
| HART / DeFakeTextDetect 等 | 英      | 人 vs 机器            | 学术使用             | 补充               |

- 元数据通过 `https://hf-mirror.com/api/datasets/<id>` 与 GitHub API 获取；不可直连 HuggingFace。
- HC3 中文子集：下载 `medicine.jsonl` / `open_qa.jsonl`（约 3MB / 3MB，非 LFS），按 `--limit 30` 每类抽取 30 对 → 120 条样本（60 human + 60 ChatGPT），转 JSONL（`label: human|ai`，`provider: chatgpt`，`language: zh`，`source` 写入 note），附 `HC3-NOTICE.md`（来源、许可证、修改说明）。仓库体积控制 < 500KB。
- 外部 HC3 数据集结果只进 `reports/benchmark.md` / `docs/`，**不放进 README 图表**（保留用户「ChatGPT 未实测不展示」要求；HC3 的 AI 类为外部 ChatGPT 语料，仅作交叉验证）。

## 数据流

```text
真实采样：环境变量 + --header → OpenAI 兼容客户端（自定义头）→ DeepSeek 输出
  → tests/fixtures/corpus/real/deepseek-sampled.jsonl（label=ai）
  →（--rewrite）rewriteText → reports/real-rewrite.json/.md + docs/assets/eval-real-rewrite.svg

外部数据：hf-mirror HC3 中文 JSONL → scripts/fetch-hc3.ts 抽取/转换
  → tests/fixtures/corpus/external/hc3-zh-sample.jsonl + HC3-NOTICE.md

组装：sampled(ai) + HC3 human → tests/fixtures/corpus/real/deepseek-real-vs-human.jsonl
  → eval/benchmark.config.json（真实数据集：出图；HC3 数据集：仅报告）
  → pnpm benchmark → reports/benchmark.* + docs/assets/eval-deepseek-real.svg
  → README Evaluation（真实 DeepSeek 结果）
```

## 接口约定

```ts
// rewriter 客户端新增（向后兼容）
interface HttpClientOptions {
  headers?: Record<string, string>; // 自定义请求头；显式覆盖同名默认头
}

// scripts/sample-real.ts
// 用法：node scripts/sample-real.ts --provider deepseek --count 30 --output <path>
//   [--rewrite] [--header "name: value"]... [--delay-ms 200] [--dry-run]
// 退出码：0 成功；2 参数 / 配置 / 写盘错误；3 模型请求错误

// scripts/fetch-hc3.ts
// 用法：node scripts/fetch-hc3.ts --output <path> [--mirror https://hf-mirror.com]
//   [--categories medicine,open_qa] [--limit 30] [--notice <path>]
// 退出码：0 成功；2 参数 / 下载 / 转换错误（不写 partial 文件）
```

## 测试计划

- rewriter：自定义头合并 / 覆盖 / 不被日志泄露；现有客户端测试保持通过。
- 采样：参数解析与上限、dry-run 不联网、假 fetch（成功 / 缺密钥 / HTTP 错误）、写盘、密钥不出现在输出；`--rewrite` 聚合用假客户端验证 before/after 计算与失败计数。
- HC3：本地 fixture（小 JSONL 字符串）转换断言字段 / 标签 / 去重 / limit / 许可证文件写入；下载错误路径用不可达 mirror 断言 exit 2 且无 partial。
- benchmark：新增数据集配置可加载、两条产物路径可写、真实配置引用文件存在；既有测试全绿。
- 质量门禁：`pnpm typecheck` / `pnpm test` / `pnpm format:check` / `pnpm check`。

## 风险与应对

| 风险                                   | 应对                                                                        |
| -------------------------------------- | --------------------------------------------------------------------------- |
| 采样端点不稳定 / 需要归属头            | 客户端支持自定义头；失败重试 1 次后如实报错，不伪造数据                     |
| 密钥泄露                               | 只读环境变量、不打印、不写文件；报告 / 测试断言不含密钥形状                 |
| 真实采样随机性导致结果波动             | 固定产物提交，报告记录模型与日期；不承诺重采一致；README 说明样本量有限     |
| HC3 下载体积 / 许可证                  | 只取 120 条小样本 + 归属文件；不下载 full / LFS 大文件                      |
| 外部 ChatGPT 语料被误认为 ChatGPT 实测 | 外部数据集只在报告 / 文档，不进 README 图表与结论                           |
| 真实输出 AI 味弱导致检测指标低         | 如实报告；采样提示使用普通助手风格以代表真实默认输出，README 说明样本量有限 |
| 重写成本 / 延迟                        | 采样 30 条 + 重写 20 条上限；按场景短输出                                   |
| 网络限制（HF 直连 / OpenAI 不可达）    | 使用 hf-mirror 与 OpenCode Go 端点；文档记录环境限制                        |

## 回滚 / 迁移策略

- 全部为新增脚本 / 语料 / 报告 / 配置 dataset 追加，不改变既有行为；如失败可移除新增 dataset 与 README 小节，既有 benchmark 仍可用。
- 真实语料与报告可重新生成（需密钥 / 网络）；文档记录命令。
- 外部 HC3 样本可删除且不影响核心功能（配置移除 dataset 即可）。

## 预计文件清单

```text
packages/rewriter/src/types.ts、clients/openai-compatible.ts、clients/*.test.ts
scripts/sample-real.ts、scripts/fetch-hc3.ts、scripts/*.test.ts（或 tests）
package.json（sample:real / fetch:hc3 脚本）
tests/fixtures/corpus/real/deepseek-sampled.jsonl、deepseek-real-vs-human.jsonl
tests/fixtures/corpus/external/hc3-zh-sample.jsonl、HC3-NOTICE.md
reports/real-rewrite.json、reports/real-rewrite.md、docs/assets/eval-real-rewrite.svg
reports/benchmark.json/.md、docs/assets/eval-deepseek.svg、docs/assets/eval-deepseek-real.svg
eval/benchmark.config.json
docs/research/ai-text-datasets.md、docs/evaluation.md、docs/providers.md、README.md、README.zh-CN.md
specs/spec-003-real-data-eval/、.ai/decisions/decision-006-*
```
