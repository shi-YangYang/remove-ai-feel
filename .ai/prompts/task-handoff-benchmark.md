# Task Handoff — benchmark：spec-002 配置驱动评测基准

## Role

Implementation

## Goal

按 `specs/spec-002-eval-benchmark/spec.md` 与 `plan.md` 实现配置驱动的评测基准与结果图：`pnpm benchmark` 一条命令对配置中的数据集批量评测，产出 `reports/benchmark.json`、`reports/benchmark.md` 与 SVG 结果图；测试与文档齐备。共享任务：`task-7`（开始前 claim）。

## Context

`remove-ai-feel` 是 DeepSeek / ChatGPT 去 AI 味工具包。现有 CLI `eval` 只支持单语料控制台输出，无产物与图；用户要求建立可一键配置、可复现的 evaluation 机制，并生成一张可信的结果图放进 README（仅 DeepSeek 实测；ChatGPT 尚未实测不展示结果，但代码能力先支持）。决策见 `.ai/decisions/decision-005-benchmark-mechanism.md`。

并行任务：`dataset-agent` 正在扩充 `tests/fixtures/corpus/deepseek.jsonl`（不会与你重叠）。你的测试请使用临时目录 / 临时配置，不要写入语料或 README。

## Project Mode

NEW

## Spec

- `specs/spec-002-eval-benchmark/spec.md`（FR-1 ~ FR-10、边界条件、AC-1 ~ AC-10）
- `specs/spec-002-eval-benchmark/plan.md`（接口约定、图表规格、测试计划）
- `.ai/decisions/decision-005-benchmark-mechanism.md`
- 相关既有实现：`packages/cli/src/commands/eval.ts`（指标口径参考）、`packages/cli/src/io.ts`（`parseCorpus` / `readTextFile` / 写文件工具）、`packages/cli/src/cli.ts`（命令注册）、`packages/core/src/detect/detect.ts`（`detectAiFlavor`）、`tests/fixtures/corpus/*.jsonl`。

## Relevant Files

可写（写作用域）：

- `packages/cli/src/benchmark/`（新建 config / metrics / chart / report / index 与测试）
- `packages/cli/src/commands/benchmark.ts`（新建）
- `packages/cli/src/cli.ts`（注册命令与帮助）
- `packages/cli/src/__tests__/`（新增命令级测试）
- `eval/benchmark.config.json`（新建；本次只含 deepseek 数据集，chart 指向 `../docs/assets/eval-deepseek.svg`）
- `reports/`（新建目录；测试不得写真实产物，真实产物由协调 Agent 运行生成）
- `docs/evaluation.md`、`docs/architecture.md`（更新 benchmark 说明）
- 根 `package.json`（仅新增 `"benchmark"` 脚本）
- `.ai/prompts/implementation-report-benchmark.md`

只读：core / prompts / rewriter 全部、冻结 `types.ts`、README、语料文件、其他配置、specs / constitution / .ai 其他文件。
不得修改 README（协调 Agent 在真实运行后更新）、不得修改语料（dataset-agent 负责）、不得修改 core 检测逻辑。

## Out of Scope

- 不评测重写效果、不调用真实模型 API、不联网、不新增运行时依赖。
- 不改变既有 `eval` 命令行为与公共契约。
- 不修改测试阈值 / 语料 / 其它 package；不 commit / push / 切分支；不创建子 Agent。

## Constraints

- 技术约束同项目：Node ≥24 原生 TS、ESM、`erasableSyntaxOnly`、相对导入带 `.ts`、零运行时依赖、中文注释。
- 配置：相对路径以配置文件所在目录解析；严格校验（缺 datasets / corpus / provider、非法 JSON、未知类型 → 中文错误 exit 2）。
- 指标：accuracy / precision / recall / FPR / F1、2×3 混淆矩阵（label × human/mild/ai）、AI/human 平均分、10 桶分数分布（0–9…90–100）、按 scene / language 分组；阈值默认 `minAccuracy 0.85`、`minRecall 0.8`、`maxFalsePositiveRate 0.2`（配置可覆盖）。
- 产物确定性：JSON / Markdown / SVG 不含时间戳、随机数或依赖运行环境的绝对路径；同一输入两次生成字节一致。
- 退出码：全部数据集达标 0；有未达标 1（产物仍写出）；配置 / 语料 / 写出错误 2（不写 partial 产物）。
- SVG 图表规格见 plan.md「图表规格」：约 1040×560、深色底 + 主题色、五项指标条形、2×3 混淆矩阵、AI vs human 分数分布、数据集规模与生成命令脚注、文本 XML 转义。
- 多数据集 / 多 provider 支持（如临时 chatgpt 数据集），用测试证明；本次真实配置只含 deepseek。
- 命令需可进程内测试：`runCli(['benchmark', '--config', path], io)`；`--json` 输出完整报告 JSON 到 stdout。
- 测试不得写入仓库内被跟踪文件：临时目录 + 临时配置；真实配置只做「可加载 / 引用文件存在」类只读断言。

## Acceptance Criteria

- [ ] `eval/benchmark.config.json` 合法可加载，`chart` / 语料 / outputs 路径正确；根脚本 `pnpm benchmark` 可在仓库根运行。
- [ ] `pnpm benchmark` 运行时生成 JSON / Markdown / SVG 三个产物（当前语料可能仍为 24 条，数据集扩充由并行任务完成；产物内容与语料一致即可），全部达标 exit 0。
- [ ] 指标 / 配置 / 图表 / 报告单测和 CLI 命令测试覆盖 AC-2、AC-3、AC-4、AC-5；错误路径 exit 2 且无 partial 产物；阈值失败 exit 1 但产物写出。
- [ ] SVG 含五项指标、混淆矩阵、分数分布、数据集规模与生成命令；XML 特殊字符转义；两次生成字节一致。
- [ ] `pnpm typecheck`、`pnpm test`、`pnpm format:check` 全绿；测试数量只增不减；不写仓库产物（可用临时目录）。
- [ ] `docs/evaluation.md` 与 `docs/architecture.md` 已更新（配置格式、命令、产物、指标、如何加入自己的测试集）。
- [ ] 实施报告写入 `.ai/prompts/implementation-report-benchmark.md`，如实记录验证命令与结果。

## Commands

```bash
pnpm typecheck
pnpm test
pnpm format:check
node packages/cli/src/index.ts benchmark --help
node packages/cli/src/index.ts benchmark --config eval/benchmark.config.json   # 会写真实产物，最终由协调 Agent 运行；实现阶段可用临时配置
node packages/cli/src/index.ts benchmark --config eval/benchmark.config.json --json > /tmp/benchmark.json
```

## Expected Output

最终消息返回 `# Implementation Report`（Summary / Files Changed / Important Decisions / Validation（Risk Level S2，实际命令与结果）/ Known Limitations / Remaining Questions），并说明 benchmark 模块结构、配置格式、图表实现、退出码与测试新增情况；然后 `team_task_update` 将 task-7 标记 complete。不得伪造未运行的检查，也不得提前修改 README。
