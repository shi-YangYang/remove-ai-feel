# Spec — spec-002 评测基准：一键配置、批量测试与结果图

## 背景

项目已完成 core 检测 / prompts 提示词包 / rewriter 管线 / CLI 与标注语料，但评测入口只有 `eval` 单语料命令，且 README 只展示提示词参数与目标值，缺少**可复现、可一键重跑、带结果图**的评测证据，难以让外部使用者信服。

用户要求：

1. 建立 evaluation 机制与入口，可一键配置，用本项目代码对测试集批量测试；
2. 本次产出一张测试结果图放进 README，用于证明效果；
3. ChatGPT 尚未实测，README 暂不展示其测试结果，但代码能力先支持。

## 目标

1. 配置驱动的 benchmark 机制：一个 JSON 配置定义数据集、检测提供方、阈值与输出路径，一条命令批量运行。
2. 新增 CLI `benchmark` 命令与根脚本 `pnpm benchmark` 作为一键入口；支持多数据集、多提供方（ChatGPT 代码路径就绪）。
3. 输出可核验产物：`reports/benchmark.json`（机器可读）、`reports/benchmark.md`（摘要）、`docs/assets/eval-deepseek.svg`（结果图，本次放 README）。
4. 指标完整：accuracy / precision / recall / FPR / F1、混淆矩阵、AI 与 human 平均分、分数分布、按场景 / 语言分组、阈值 PASS/FAIL。
5. 扩充 DeepSeek 中文标注测试集到 ≥60 条（30 ai + 30 human，覆盖口语 / 长文 / 职场 / 社媒 / 难例），`benchmark.jsonl` 保持并集视图。
6. README Evaluation 节展示实际运行生成的结果图与数字，明确数据集与局限；**不展示 ChatGPT 未实测结果**。
7. 测试、文档与可重复性（同一输入两次运行产物一致）齐备。

## 非目标

- 不做真实模型 API 联调，不评测重写效果（无密钥；后续阶段）。
- 不把 benchmark 做成 Web 服务或数据库；产物为静态文件。
- 不改变现有 `eval` 命令行为与 core / prompts / rewriter 的公共契约。
- README 不出现 ChatGPT 实测数字、不把 ChatGPT 数据集放进本次结果图。

## 当前行为

- `eval` 只支持单语料、控制台 / JSON 输出，不生成文件与图；
- 评测结果未进入 README；
- deepseek 语料 24 条（12 ai / 12 human），规模偏小。

## 目标行为

### 场景 A：一键运行

```bash
pnpm benchmark
# 读取 eval/benchmark.config.json → 批量评测各数据集 →
# 写出 reports/benchmark.json、reports/benchmark.md、docs/assets/eval-deepseek.svg →
# 控制台输出各数据集指标与 PASS/FAIL，全部达标 exit 0，否则 exit 1
```

### 场景 B：配置自己的测试集

```json
{
  "title": "remove-ai-feel detection benchmark",
  "datasets": [
    {
      "id": "deepseek-zh",
      "name": "DeepSeek 中文标注测试集",
      "corpus": "../tests/fixtures/corpus/deepseek.jsonl",
      "provider": "deepseek",
      "chart": "../docs/assets/eval-deepseek.svg",
      "thresholds": { "minAccuracy": 0.85, "minRecall": 0.8, "maxFalsePositiveRate": 0.2 }
    }
  ],
  "outputs": {
    "json": "../reports/benchmark.json",
    "markdown": "../reports/benchmark.md"
  }
}
```

- 相对路径以配置文件所在目录解析；绝对路径原样使用。
- 增加数据集 / provider（如 `chatgpt`）即可评测；chart 可选，未配置则不出图。

### 场景 C：README 结果图

README Evaluation 节插入 `docs/assets/eval-deepseek.svg`，并列出实际指标、数据集规模、生成命令与局限说明；不展示 ChatGPT 未实测结果。

## 功能需求

- **FR-1 配置加载**：`eval/benchmark.config.json`（题目、datasets[]、outputs、可选 chart 路径），严格校验类型 / 必填项 / 未知字段错误，错误以中文提示并 exit 2；相对路径按配置文件目录解析。
- **FR-2 数据集读取**：复用 CLI 语料解析（JSONL，`id / text / label / provider? / language? / scene? / note?`），校验空文件、非法 JSON、重复 id、非法 label / provider；单数据集失败即整体 exit 2，不写 partial 产物。
- **FR-3 批量评测**：对每个数据集逐条运行 `detectAiFlavor`（provider = 样本 provider ?? dataset.provider），计算 accuracy / precision / recall / FPR / F1、混淆矩阵（label × human/mild/ai）、AI/human 平均分、10 桶分数分布、按 scene / language 分组统计；输出阈值判定。
- **FR-4 产物写出**：
  - `reports/benchmark.json`：完整指标（含每个数据集的分组、分布、阈值结果）；
  - `reports/benchmark.md`：摘要表 + 数据集说明 + 混淆矩阵 + 阈值 PASS/FAIL；
  - 配置了 chart 的数据集生成 SVG 结果图；
  - 输出目录自动创建；产物内容确定性（不含时间戳 / 随机数），同输入两次运行字节一致。
- **FR-5 结果图**：纯手写 SVG（零依赖），包含数据集名 / 样本量、accuracy / precision / recall / FPR / F1 条形、2×3 混淆矩阵、AI vs human 分数分布直方图、生成命令脚注；标签文本做 XML 转义；使用项目主题色（深色底 + 青/绿/紫强调色）。
- **FR-6 CLI 入口**：`benchmark` 命令（`--config <path>` 默认 `eval/benchmark.config.json`、`--json`、`--help`），注册到 `cli.ts`；根 `package.json` 增加 `"benchmark": "node packages/cli/src/index.ts benchmark --config eval/benchmark.config.json"`。
- **FR-7 数据集扩充**：`tests/fixtures/corpus/deepseek.jsonl` 扩充到 ≥60 条（30 ai / 30 human，id 唯一、语域多样），`benchmark.jsonl` 同步为 deepseek + chatgpt 并集；现有语料结构 / 规则覆盖 / 准确率门槛测试保持通过。
- **FR-8 README**：Evaluation 节改为「实际评测结果」：结果图 + 数据集规模 + 指标数字 + 运行命令 + 局限；不出现 ChatGPT 未实测结果；中英 README 保持一致。
- **FR-9 文档**：`docs/evaluation.md` 增加 benchmark 配置格式、命令、产物、指标定义与「如何加入自己的数据集」；`docs/architecture.md` 同步新增模块职责。
- **FR-10 测试**：指标计算、配置校验（含错误路径）、数据集校验、SVG 生成（含转义 / 确定性）、CLI 命令（真实配置 + 临时输出目录、阈值失败 exit 1 仍写产物、非法配置 exit 2、`--json` 输出结构）、真实配置引用文件存在性；全部不联网。

## 边界条件

- 配置文件不存在 / JSON 非法 / 缺 datasets / dataset 缺 corpus 或 provider → exit 2，中文错误。
- 语料为空、非法 JSON、缺字段、重复 id、label/provider 非法 → exit 2，不写 partial 产物。
- 输出目录不存在 → 自动创建；输出路径不可写 → exit 2 中文错误。
- 阈值未达标 → 产物仍写出，exit 1。
- SVG 标签含 `<`、`&`、中文标点 → 正确转义、不破坏 XML。
- 同一配置重复运行 → 产物字节一致（不含时间戳、随机数、绝对路径依赖）。
- 多数据集：逐个评测；任一读取失败即整体失败（不写 partial 产物）。
- chart 未配置的数据集：只写 JSON / Markdown，不生成图。

## 技术约束

- 遵循 `constitution/tech-stack.md`：Node ≥24、TypeScript 7、ESM、零运行时依赖、Vitest 5。
- benchmark 实现放在 `packages/cli/src/benchmark/`（config / metrics / chart / report）与 `commands/benchmark.ts`，复用 `io.ts` 的语料解析；不修改 core / prompts / rewriter 公共契约。
- SVG 手写字符串生成，不引入图表库；文件写入使用 `node:fs/promises`。
- 测试不写仓库内被跟踪文件（临时目录或测试内临时配置）；不改动 `.env` / 密钥。
- CLI 命令在进程内可测（`runCli(argv, io)`），退出码 0/1/2 与 `--json` 语义与现有命令一致。

## 兼容性要求

- 不改变 `eval` 命令、core / prompts / rewriter 公共 API 与 `packages/*/src/types.ts` 冻结契约。
- 新增输出文件与配置不影响既有构建 / 测试 / CI；CI 增加 `pnpm benchmark` 可选步骤（不强制）。
- 语料扩充保持现有 corpus 测试断言（并集视图、规则覆盖、准确率门槛）通过。

## 验收标准

- [ ] AC-1：`pnpm benchmark` 一条命令完成批量评测，生成 `reports/benchmark.json`、`reports/benchmark.md`、`docs/assets/eval-deepseek.svg`，全部达标 exit 0；产物内容与实际评测一致。
- [ ] AC-2：指标计算正确（用人工构造样本断言 accuracy / precision / recall / FPR / F1 / 混淆矩阵 / 分数分布）。
- [ ] AC-3：配置与语料错误路径 exit 2 且不写 partial 产物；阈值未达标 exit 1 但产物写出。
- [ ] AC-4：多数据集 + 多 provider（含 chatgpt 临时数据集）代码路径经测试验证；README 结果图仅含 DeepSeek 实测数据。
- [ ] AC-5：SVG 结果图包含数据集规模、五项指标、混淆矩阵、分数分布；标签转义正确；同输入两次生成字节一致。
- [ ] AC-6：README（中英）Evaluation 节包含结果图引用与实际指标数字，明确数据集与局限，无 ChatGPT 未实测结果。
- [ ] AC-7：deepseek 语料 ≥60 条（30/30）、id 唯一、语域多样；benchmark.jsonl 为并集；corpus 测试全绿。
- [ ] AC-8：`pnpm typecheck`、`pnpm test`、`pnpm format:check`、`pnpm check` 全绿，测试数量只增不减。
- [ ] AC-9：`docs/evaluation.md` 与 `docs/architecture.md` 已更新；配置格式、命令、产物、指标说明准确。
- [ ] AC-10：独立验收 Agent 复验 PASS（含一键运行、错误路径、图表与 README 真实性）。

## 待确认问题

- 无阻塞。按用户授权自行决策：结果图只展示 DeepSeek 中文标注测试集；ChatGPT 支持代码路径与配置能力，但 README 不展示其未实测结果；benchmark 产物（JSON / Markdown / SVG）纳入仓库，便于 README 直接引用与复验。
