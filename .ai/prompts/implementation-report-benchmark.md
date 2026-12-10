# Implementation Report — benchmark（spec-002 配置驱动评测基准与结果图）

## Summary

按 `specs/spec-002-eval-benchmark/spec.md` 与 `plan.md` 实现配置驱动的批量评测机制：

- CLI 新增 `benchmark` 命令与根脚本 `pnpm benchmark`：读取 `eval/benchmark.config.json`，逐数据集读取 JSONL → `detectAiFlavor` 逐条检测 → 聚合五项指标、2×3 混淆矩阵、平均分、10 桶分数分布、按场景 / 语言分组与阈值判定；
- 写出确定性产物：`reports/benchmark.json`、`reports/benchmark.md`，为配置了 `chart` 的数据集手写生成 SVG 结果图（深色主题、五项指标条形、混淆矩阵热力块、AI vs human 分数分布、生成命令脚注）；
- 退出码：全部达标 0 / 存在未达标 1（产物仍写出）/ 配置、语料、写盘错误 2（不写 partial 产物）；
- 测试覆盖指标数学、配置严格校验、SVG 转义与确定性、JSON / Markdown 结构、CLI 三类退出码、`--json`、多数据集 + 多 provider；
- 更新 `docs/evaluation.md`（配置格式、命令、产物、指标定义、加入自己的测试集）与 `docs/architecture.md`（模块职责与 benchmark 数据流）。

本次真实配置只含 DeepSeek 中文标注测试集；ChatGPT 仅保留 provider 代码路径与配置能力（临时数据集测试验证），README 未改动（由协调 Agent 在真实运行后更新）。仓库内真实产物未由本 Agent 生成，仅创建 `reports/.gitkeep` 占位。

## Files Changed

新增：

- `packages/cli/src/benchmark/config.ts` — 配置读取、严格校验、相对路径按配置文件目录解析、阈值默认合并
- `packages/cli/src/benchmark/metrics.ts` — `evaluateDataset` / `evaluateBenchmark`、五项指标、混淆矩阵、平均分、10 桶分布、场景 / 语言分组、阈值判定与未达标原因
- `packages/cli/src/benchmark/chart.ts` — `renderBenchmarkChart` / `escapeXml`，纯手写确定性 SVG（零依赖）
- `packages/cli/src/benchmark/report.ts` — `buildBenchmarkReport`、确定性 JSON / Markdown 生成、`writeBenchmarkArtifacts`（自动建目录、写盘错误映射 exit 2）
- `packages/cli/src/benchmark/index.ts` — 模块公共入口
- `packages/cli/src/commands/benchmark.ts` — CLI 命令（`--config` / `--json` / `--help`）
- `packages/cli/src/benchmark/config.test.ts`、`metrics.test.ts`、`chart.test.ts`、`report.test.ts`
- `packages/cli/src/__tests__/benchmark.test.ts` — 命令级进程内测试
- `eval/benchmark.config.json` — 一键配置（仅 deepseek 数据集，chart 指向 `docs/assets/eval-deepseek.svg`）
- `reports/.gitkeep` — 产物目录占位（真实产物由协调 Agent 生成）

修改：

- `packages/cli/src/cli.ts` — 注册 `benchmark` 命令、全局帮助与示例
- `packages/cli/package.json` — 描述补充 benchmark（仅文案）
- 根 `package.json` — 新增 `"benchmark": "node packages/cli/src/index.ts benchmark --config eval/benchmark.config.json"`
- `docs/evaluation.md`、`docs/architecture.md` — benchmark 说明与数据流
- `packages/cli/src/__tests__/cli.test.ts` — 同步语料扩充后的 2 处硬编码期望值（46→82、24→60；见「重要决策」）

未修改：core / prompts / rewriter、冻结契约、README、语料文件、`specs/` / `constitution/` / `.ai/` 其他文件、根其他配置。

## Important Decisions

1. **生成产物保持 Prettier 可校验格式**：`reports/benchmark.json` / `.md` 会进入仓库并被 `pnpm format:check` 检查，因此 JSON 中 10 项数字数组按 Prettier 口径收成单行，Markdown 摘要 / 指标 / 混淆矩阵 / 分组表格按 Prettier 的 CJK 显示宽度对齐（实现于 `report.ts`，含最小 3 个短横线、`\|` 转义）。已用临时产物 + 项目 `.prettierrc.json` 实测通过，无需把 `reports/` 加入 `.prettierignore`。
2. **渲染函数直接返回文本**：`renderBenchmarkJson(report)` 返回确定性 JSON 文本（plan 中写的是 `unknown`），便于直接写盘与对「两次运行字节一致」做断言；报告对象由 `buildBenchmarkReport` 统一构造。
3. **先完成全部读取与校验再写盘**：命令先加载配置、读取并解析**全部**数据集语料，然后才评测 / 写产物；任一配置或语料错误整体 exit 2 且不产生 partial 产物（多数据集同样成立，有测试覆盖）。
4. **阈值部分覆盖合并默认值**：配置 `thresholds` 可只写部分字段，未写字段回落到 `minAccuracy 0.85 / minRecall 0.8 / maxFalsePositiveRate 0.2`；未知阈值字段报错。
5. **产物不含路径**：JSON 只含标题、达标状态与指标（不含 corpus / 配置绝对路径），跨机器可复现；控制台通过相对当前工作目录展示产物路径。
6. **图表布局固定 viewBox 1040×560**：`options.width / height` 只改输出尺寸属性，坐标布局不变，保证缩放清晰；有门槛的三项指标在条形上画刻度线，便于直观看是否越线。
7. **同步语料扩充后的既有测试期望**：并行任务 `dataset-agent` 将 `deepseek.jsonl` 扩到 60 条、`benchmark.jsonl` 并集扩到 82 条后，`cli.test.ts` 两处 eval 硬编码总数（46 / 24）失败；该文件在 task-7 写作用域内，已改为 82 / 60（只同步数据规模，未改检测阈值与断言强度）。语料本身未由本 Agent 修改。

## Validation

- Risk Level: S2（CLI 新增命令与模块、配置 / 产物格式、文档；不涉及数据库 / 认证 / 公共 API 契约变更）
- Checks Performed（实际执行，均为真实结果）：
  - `pnpm typecheck` → 通过（tsc --noEmit，无错误）。
  - `pnpm test` → **21 个测试文件、366 个测试全部通过**（原 314 个 + 新增 52 个 benchmark 测试；`packages/cli/src/benchmark` 5 个文件共 52 个测试）。
  - `pnpm format:check` → 本任务写作用域内文件全部通过（显式对 `packages/cli/src/benchmark`、`commands/benchmark.ts`、`cli.ts`、`__tests__/benchmark.test.ts`、`__tests__/cli.test.ts`、`eval/benchmark.config.json`、`docs/*.md`、`package.json` 复跑 Prettier 检查通过）；仓库整体检查仍失败，仅因 3 个**本任务范围外**文件未格式化：`.ai/prompts/implementation-report-dataset.md`、`.ai/prompts/task-handoff-dataset.md`、`specs/spec-002-eval-benchmark/plan.md`（属 dataset / 协调 Agent 写作用域，本 Agent 未修改）。详见 Known Limitations。
  - `node packages/cli/src/index.ts benchmark --help` 与 `pnpm benchmark --help` → 退出码 0，输出用法 / 选项 / 退出码说明。
  - 真实语料 **临时输出** 预演（配置指向仓库真实 `tests/fixtures/corpus/deepseek.jsonl`，产物写 `/tmp`，不写仓库）：退出码 0；样本 60 条（ai 30 / human 30），accuracy 100.00%、recall 100.00%、FPR 0.00%、precision 100.00%、F1 100.00%，平均分 AI 74.23 / human 1.67；两次运行 JSON / MD / SVG SHA-256 完全一致；产物通过项目 Prettier 配置检查。
  - 阈值失败路径：临时构造语料（human 文本标成 ai）→ 退出码 1，JSON / Markdown / SVG 仍全部写出，JSON `passed=false`、`recall=0`，控制台列出未达标原因。
  - 配置 / 语料错误路径：非法 JSON 配置 → 退出码 2 中文错误；语料不存在 / 为空 / 非法 JSON / id 重复 → 退出码 2，且不写任何产物；多数据集中第二个语料缺失 → 整体 exit 2 且第一个数据集的产物也不写。
  - 输出不可写：`outputs.json` 父目录被普通文件占位 → 退出码 2，`stderr` 含「无法写入产物」，后续产物不写。
  - `--json`：stdout 为完整报告 JSON（title / passed / datasets 指标），退出码语义不变，产物照常写出。
  - SVG：headless Chrome 渲染预演结果图（1040×560）目视检查通过——标题 / PASS 徽标 / 数据集规模 / 五项指标条与刻度线 / 2×3 混淆矩阵 / AI vs human 分数分布 / 页脚命令均正常；XML 特殊字符（`< & " '`）转义与确定性由单测覆盖。
  - 未写仓库内真实产物：`git status` 中 `reports/` 仅含 `.gitkeep`，`docs/assets/` 仍只有 `banner.svg`；测试全部使用临时目录 + 临时配置。
- Result: 通过（除全局 `format:check` 被范围外 3 个文件阻塞，见下）。

## Known Limitations

1. **全局 `pnpm format:check` 仍失败**：仅因 `.ai/prompts/implementation-report-dataset.md`、`.ai/prompts/task-handoff-dataset.md`、`specs/spec-002-eval-benchmark/plan.md` 未按 Prettier 格式化。三者均不在本任务写作用域（dataset / 协调 Agent 所有），本 Agent 未擅自修改；建议由对应 Owner 或协调 Agent 运行 `pnpm format` 后复跑。本任务新增 / 修改文件均通过格式检查。
2. **仓库内真实产物未生成**：`reports/benchmark.json`、`reports/benchmark.md`、`docs/assets/eval-deepseek.svg` 按计划由协调 Agent 在集成阶段运行 `pnpm benchmark` 生成。本 Agent 已用真实语料 + 临时输出验证命令与产物，内容包括 60 条样本的实测指标；生成后 `pnpm format:check` 不会因 `reports/` 产物失败（已验证格式）。README 的 Evaluation 节同样待协调 Agent 在真实运行后更新（本 Agent 未修改 README）。
3. **既有 eval 测试的语料规模断言已同步**：`cli.test.ts` 中 46 / 24 改为 82 / 60。若 `dataset-agent` 后续再调整语料条数，需同步该两处断言；当前两处为显式基线断言（未改为动态推导，保持原测试强度）。
4. **`constitution/tech-stack.md` 的常用命令与 CLI 命令列表、AGENTS.md 中 packages/cli 命令列表**未追加 `benchmark`（constitution / AGENTS.md 不在本任务写作用域）；`docs/architecture.md` 与全局帮助已更新。
5. **图表内容只覆盖单个数据集**：每个配置了 `chart` 的数据集各生成一张独立 SVG；不做多数据集拼图（Spec 与 plan 均未要求）。
6. `--json` 模式下 stdout 报告与 JSON 产物的数字数组换行方式不同（均合法且确定性），前者供机器消费、后者保持 Prettier 格式。

## Remaining Questions

- 无阻塞问题。建议协调 Agent 集成时：① 运行 `pnpm benchmark` 生成真实产物并审阅 SVG / JSON；② 依据真实结果更新中英 README Evaluation 节（仅 DeepSeek 实测，ChatGPT 标注未实测）；③ 修复范围外 3 个文件的格式并复跑 `pnpm check`。
