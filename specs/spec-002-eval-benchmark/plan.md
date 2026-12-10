# Plan — spec-002 评测基准：一键配置、批量测试与结果图

## 实施方式概述

在 CLI 包内新增独立的 `benchmark` 模块与命令，复用现有语料解析与 `detectAiFlavor`；以 `eval/benchmark.config.json` 作为一键配置；产物写入 `reports/` 与 `docs/assets/`。并行扩充 DeepSeek 标注测试集，最后由协调 Agent 实际运行、审核结果并更新 README（仅 DeepSeek 实测结果）。

## 涉及模块与文件

| 模块 / 文件                                         | 改动                                                             |
| --------------------------------------------------- | ---------------------------------------------------------------- |
| `packages/cli/src/benchmark/config.ts`              | 新建：配置读取与严格校验、相对路径解析                           |
| `packages/cli/src/benchmark/metrics.ts`             | 新建：评测与聚合纯函数（混淆矩阵、五项指标、分数分布、分组）     |
| `packages/cli/src/benchmark/chart.ts`               | 新建：确定性 SVG 结果图生成（XML 转义、主题色）                  |
| `packages/cli/src/benchmark/report.ts`              | 新建：JSON / Markdown 产物生成与目录写出                         |
| `packages/cli/src/benchmark/index.ts`               | 新建：模块公共入口                                               |
| `packages/cli/src/commands/benchmark.ts`            | 新建：CLI 命令（`--config` / `--json` / `--help`），退出码 0/1/2 |
| `packages/cli/src/cli.ts`                           | 注册 `benchmark` 命令、帮助与用法                                |
| `packages/cli/src/__tests__/cli.test.ts` 或新增测试 | 命令级进程内测试（真实配置 + 临时输出）                          |
| `packages/cli/src/benchmark/*.test.ts`              | 指标 / 配置 / 图表 / 报告单测                                    |
| `eval/benchmark.config.json`                        | 新建：一键配置（本次只含 deepseek 数据集）                       |
| 根 `package.json`                                   | 增加 `"benchmark"` 脚本                                          |
| `reports/benchmark.json`、`reports/benchmark.md`    | 运行产物（提交仓库）                                             |
| `docs/assets/eval-deepseek.svg`                     | 运行产物（README 引用）                                          |
| `tests/fixtures/corpus/deepseek.jsonl`              | 扩充至 ≥60 条（30 ai / 30 human）                                |
| `tests/fixtures/corpus/benchmark.jsonl`             | 同步并集视图                                                     |
| `docs/evaluation.md`、`docs/architecture.md`        | 文档更新                                                         |
| `README.md`、`README.zh-CN.md`                      | Evaluation 节插入结果图与指标；由协调 Agent 在真实运行后更新     |

## 实施顺序

1. 协调 Agent 创建 spec-002 / decision-005 与任务交接，冻结本计划。
2. 并行：
   - `benchmark-agent`：实现 benchmark 模块、命令、配置、测试与 `docs/evaluation.md` / `docs/architecture.md` 更新；
   - `dataset-agent`：扩充 deepseek / benchmark 语料（不针对检测器调参）。
3. 协调 Agent 运行 `pnpm benchmark` 生成真实产物，审阅 SVG 与 JSON / Markdown，必要时修复实现问题（退回实施 Agent）。
4. 协调 Agent 更新中英 README Evaluation 节（仅 DeepSeek 实测；ChatGPT 未实测不展示结果），运行 `pnpm check`。
5. 新的独立验收 Agent 按 AC 复验；PASS 后交付。

## 数据流

```text
eval/benchmark.config.json
  → 读取并校验（config.ts）
  → 对每个 dataset：读取 JSONL → parseCorpus → detectAiFlavor 逐条
  → metrics.ts 聚合（指标 / 混淆矩阵 / 分布 / 分组 / 阈值）
  → report.ts 写 reports/benchmark.json + reports/benchmark.md
  → chart.ts 为配置了 chart 的数据集生成 SVG
  → CLI 控制台摘要 + 退出码（全部达标 0 / 有未达标 1 / 错误 2）
```

## 接口约定

```ts
// benchmark/config.ts
export interface BenchmarkDatasetConfig {
  id: string;
  name: string;
  corpus: string;          // 已解析为绝对路径
  provider: ProviderId;
  chart?: string;          // 已解析为绝对路径
  thresholds?: BenchmarkThresholds;
}
export interface BenchmarkConfig {
  title: string;
  datasets: BenchmarkDatasetConfig[];
  outputs: { json: string; markdown: string };  // 绝对路径
  configDir: string;
  configPath: string;
}
export async function loadBenchmarkConfig(configPath: string): Promise<BenchmarkConfig>;

// benchmark/metrics.ts
export interface BenchmarkDatasetResult {
  id; name; provider; total; ai; human;
  accuracy; precision; recall; falsePositiveRate; f1;
  avgAiScore; avgHumanScore;
  confusion: { ai: Record<AiFlavorVerdict, number>; human: Record<...> };
  scoreDistribution: { bins: number[]; ai: number[]; human: number[] };
  byScene: Record<string, { total; accuracy; recall; falsePositiveRate }>;
  byLanguage: Record<string, ...>;
  thresholds: BenchmarkThresholds;
  passed: boolean;
}
export function evaluateDataset(samples, dataset): BenchmarkDatasetResult;
export function evaluateBenchmark(samplesByDataset): BenchmarkDatasetResult[];

// benchmark/chart.ts
export function renderBenchmarkChart(result: BenchmarkDatasetResult, options?: { width?: number; height?: number }): string;

// benchmark/report.ts
export function renderBenchmarkJson(results): unknown;
export function renderBenchmarkMarkdown(results): string;
export async function writeBenchmarkArtifacts(config, results): Promise<void>;
```

阈值默认值：`minAccuracy 0.85`、`minRecall 0.8`、`maxFalsePositiveRate 0.2`；配置可覆盖。退出码：全部数据集 `passed` → 0，否则 1；配置 / 语料 / 写出错误 → 2。

图表规格（供实现与验收对照）：

- 尺寸约 1040×560，深色背景 `#0b1220`，主题色青 `#22d3ee`、绿 `#34d399`、紫 `#a78bfa`、红 `#f87171`；
- 顶部：标题（配置 title）+ 数据集名 / 样本量（ai / human）；
- 左：五项指标（accuracy / precision / recall / FPR / F1）水平条形图并标注数值（百分比）；
- 中：2×3 混淆矩阵热力块（label × human/mild/ai，标注计数）；
- 右：AI vs human 分数分布直方图（0–100，10 桶，两色）；
- 底部：`Generated by pnpm benchmark · remove-ai-feel` 脚注；文本 XML 转义；无时间戳 / 随机值。

## 测试计划

- 单测：metrics（人工构造样本断言五项指标 / 混淆矩阵 / 分布 / 分组）、config（合法 / 缺字段 / 类型错误 / 非法 JSON / 相对路径）、chart（关键数字与标签、XML 转义、两次输出一致）、report（JSON / Markdown 结构）。
- CLI 测试：`runCli(['benchmark','--config', tempConfig])` 用临时语料 + 临时输出目录；断言产物存在、内容一致、exit 0；阈值不达标 exit 1 且产物写出；非法配置 / 空语料 exit 2 且不写 partial 产物；`--json` 输出结构。
- 集成：真实 `eval/benchmark.config.json` 可加载、引用文件存在、`chart` 路径可写（在临时目录运行时覆盖输出）；真实语料 corpus 测试保持全绿。
- 测试不得写入仓库被跟踪文件（真实配置的产物由协调 Agent 手动运行生成并提交）。

## 风险与应对

| 风险                                           | 应对                                                                                         |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 语料扩充后 FPR 超 20% 导致既有 corpus 测试失败 | dataset-agent 不针对检测器调参；若失败，报告协调 Agent 按真实结果决定（不擅自改阈值 / 测试） |
| 图表实现复杂、手写 SVG 易错                    | 纯函数 + 关键数字 / 转义 / 确定性断言；协调 Agent 渲染审阅                                   |
| 结果过于完美（100%）显得不可信                 | README 同时说明数据集规模、标注方式与局限；不虚构、不隐藏指标                                |
| 路径解析歧义                                   | 统一以配置文件目录解析相对路径，文档与测试锁定                                               |
| 产物在 CI / 测试中被改写                       | 测试只用临时目录；真实产物仅 `pnpm benchmark` 手动生成                                       |
| README 展示 ChatGPT 未实测结果                 | 配置只含 DeepSeek；README 明确「ChatGPT 提示词包已提供但未实测，不列入结果」                 |

## 回滚 / 迁移策略

- 新增模块与配置，不改现有公共契约；如 benchmark 失败可移除命令注册与根脚本而不影响既有功能。
- 语料扩充保持既有 id 与现有 24 条不变，只追加；如需回滚可删除新增行并恢复 benchmark 并集。
- 产物文件可再生：`pnpm benchmark` 覆盖写入，git 可回退。

## 预计文件清单

```text
packages/cli/src/benchmark/{config,metrics,chart,report,index}.ts
packages/cli/src/benchmark/{config,metrics,chart,report}.test.ts
packages/cli/src/commands/benchmark.ts
packages/cli/src/cli.ts（注册）
packages/cli/src/__tests__/cli.test.ts（新增命令用例）
eval/benchmark.config.json
reports/benchmark.json、reports/benchmark.md（运行产物）
docs/assets/eval-deepseek.svg（运行产物）
tests/fixtures/corpus/deepseek.jsonl、benchmark.jsonl（扩充）
docs/evaluation.md、docs/architecture.md、README.md、README.zh-CN.md
```
