# Implementation Report — benchmark-real（report-only 数据集与真实 / 外部数据集集成）

## Summary

按 `.ai/prompts/task-handoff-benchmark-real.md` 与 spec-003 FR-6 / AC-5 扩展 benchmark：

- 配置新增 `datasets[].gate?: boolean`（缺省 true，加载后归一为 boolean）；`gate: false` 为 **report-only**：仍逐条评测并写入 JSON / Markdown（配置了 `chart` 时照常出图并标注用途），但不参与总体 `passed` 与命令退出码。
- JSON 每个数据集新增 `gate` / `reportOnly` 字段；Markdown 摘要表新增「用途」列，数据集小节、阈值判定与总体结论标注 gate / report-only；CLI 摘要以 `[gate]` / `[report-only]` 标注并区分退出码语义；report-only 图表元信息标注「report-only（不参与总体判定）」。
- `eval/benchmark.config.json` 追加两个数据集：
  - `deepseek-real`（gate true，出图 `docs/assets/eval-deepseek-real.svg`，阈值 0.55 / 0.2 / 0.1）——真实数据回归基线，非质量目标；
  - `hc3-external`（gate false，无 chart）——HC3 中文外部集，仅交叉验证与限制记录，不进 README。
- 实际运行 `pnpm benchmark` exit 0，生成 `reports/benchmark.json`、`reports/benchmark.md`、`docs/assets/eval-deepseek.svg`、`docs/assets/eval-deepseek-real.svg`；两次运行四个产物 SHA-256 完全一致；`pnpm check` 全绿（457 tests）。
- 文档更新：gate 语义、总体判定规则、真实数据集定位与当前指标、外部 HC3 用途 / 许可证 / 局限。

## Files Changed

代码 / 配置：

- `packages/cli/src/benchmark/config.ts` — `BenchmarkDatasetConfig.gate`（加载后必填 boolean）、`gate` 未知字段 / 类型校验、缺省 true；
- `packages/cli/src/benchmark/metrics.ts` — 结果新增 `gate` / `reportOnly`；
- `packages/cli/src/benchmark/report.ts` — 总体 `passed` 只由 gate 数据集决定；Markdown 增加用途列 / gate·report-only 标注 / 总体结论分支 / 复现说明；
- `packages/cli/src/benchmark/chart.ts` — report-only 数据集在图顶部元信息标注用途；
- `packages/cli/src/commands/benchmark.ts` — 帮助文本说明 gate；数据集摘要加 `[gate]` / `[report-only]`；阈值与总体摘要区分 report-only，退出码只看 gate；
- `packages/cli/src/benchmark/config.test.ts`、`metrics.test.ts`、`chart.test.ts`、`report.test.ts`、`packages/cli/src/__tests__/benchmark.test.ts` — 补 gate 默认 / 显式 false / 类型错误、report-only 结果字段、总体 passed 双向语义、全 report-only、report-only 出图、CLI exit 0/1 等用例，并同步既有断言；
- `eval/benchmark.config.json` — 追加 `deepseek-real`、`hc3-external`（原有 `deepseek-zh` 保留）。

产物（由 `pnpm benchmark` 真实运行生成）：

- `reports/benchmark.json`、`reports/benchmark.md` — 3 个数据集的完整结果（gate 字段、真实 / 外部指标、分组、分布、阈值）；
- `docs/assets/eval-deepseek.svg` — 人工 DeepSeek 标注集结果图（重新生成）；
- `docs/assets/eval-deepseek-real.svg` — 真实 DeepSeek 采样 vs HC3 中文人类回答结果图（新增）；
- 未改动：`reports/real-rewrite.json` / `.md`、`docs/assets/eval-real-rewrite.svg`（运行前后 SHA-256 校验不变）。

文档：

- `docs/evaluation.md` — 语料目录（real / external）、配置新增 gate 字段与语义、真实数据集定位（回归基线 + 当前 0.6167 / 0.2333 / 0）、外部 HC3 用途 / 许可证 / 当前 0.5 / 0 / 0 与局限、退出码说明、加入测试集步骤；
- `docs/architecture.md` — benchmark 模块职责、数据流与 gate / report-only 语义、产物与 README 展示边界。

未修改：README、真实 / 外部 / 人工语料、core / prompts / rewriter、冻结契约、根 package.json、`specs/` / `constitution/` / `.ai/` 其他文件。

## Important Decisions

1. **`gate` 在加载时归一为 boolean**：配置输入可缺省，`BenchmarkDatasetConfig.gate: boolean` 固定存在；`reportOnly = !gate` 同时写入结果，避免各处重复推导。
2. **总体判定只取 gate**：`buildBenchmarkReport` 用 `datasets.filter(gate).every(passed)`；全部数据集都是 report-only 时总体视为通过（退出码 0），报告明确写「没有 gate 数据集」。既有 gate 缺省 true 行为保持不变。
3. **JSON 字段为增量**：每个数据集新增 `gate` / `reportOnly`，不删除既有字段；退出码语义不变（0/1/2），只是 1 的判定范围收窄到 gate 数据集。
4. **`gate: false` 也能出图**：写盘逻辑不按 gate 过滤 chart，仅图表元信息增加 report-only 标注，符合 handoff「如配置 chart 则出图」。
5. **真实数据集阈值是回归保护线**：0.55 / 0.2 / 0.1 显著低于人工集阈值，用于防指标退化，不当作质量目标；文档与报告如实写出低 recall 与当前样本量 / 模型 / 日期。
6. **外部 HC3 只做 report-only**：不掩盖 recall=0 的事实，不进入 README 结论；许可证按 `HC3-NOTICE.md` 逐子集说明（medicine CC BY-NC 4.0，open_qa CC BY-SA 4.0）。
7. **产物保持确定性 / Prettier 可校验**：沿用既有 JSON 数字数组单行与 Markdown 表格对齐策略，新产物已验证可通过 `pnpm format:check`。

## Validation

- Risk Level: **S2**（CLI benchmark 语义扩展 + 配置 + 报告 + 文档，不涉及 core / prompts / rewriter / 冻结契约）
- Checks Performed:
  - `pnpm check`（typecheck + format:check + test）→ **全绿**；测试 **27 个文件 / 457 个测试通过**（上一轮基线 449，新增 8 个，只增不减）。
  - `pnpm benchmark` → **exit 0**；gate 数据集 2/2 达标，report-only 1 个未达标但不影响退出码；产物：
    - `reports/benchmark.json`：`passed=true`；`deepseek-zh` gate true / accuracy 1 / recall 1 / FPR 0；`deepseek-real` gate true / accuracy 0.6167 / recall 0.2333 / FPR 0；`hc3-external` gate false / reportOnly true / accuracy 0.5 / recall 0 / FPR 0；
    - `reports/benchmark.md`：摘要表含「用途」列，外部集 FAIL 与 `- report-only：仅用于交叉验证…` 如实展示；
    - `docs/assets/eval-deepseek.svg`、`docs/assets/eval-deepseek-real.svg` 均生成。
  - 确定性：连续两次 `pnpm benchmark` 后对 4 个产物做 SHA-256 校验，全部一致；`reports/real-rewrite.*` 与 `docs/assets/eval-real-rewrite.svg` 的 SHA-256 在运行前后不变（未覆盖协调侧产物）。
  - 格式：`pnpm exec prettier --check reports/benchmark.json reports/benchmark.md` 通过（写入仓库后 `format:check` 不会因产物失败）。
  - SVG：headless Chrome 将 `docs/assets/eval-deepseek-real.svg` 渲染为 1040×560 目视检查通过（PASS 徽标、五项指标条与门槛刻度、2×3 混淆矩阵、AI vs human 分数分布、页脚命令均正常）。
  - 测试覆盖：gate 缺省 / 显式 false / 非布尔错误；report-only 指标字段；report-only 未达标不影响 `passed` 与 exit 0；gate 未达标仍 exit 1；全 report-only 视为通过；report-only 配置 chart 时出图并标注；CLI 摘要 `[gate]` / `[report-only]`、阈值文案与总体摘要。
  - 配置检查：真实配置加载后 `deepseek-real.gate=true`、阈值 0.55/0.2/0.1、chart 指向 `docs/assets/eval-deepseek-real.svg`；`hc3-external.gate=false`、无 chart；真实 / 外部语料文件存在。
- Result: 通过。

## Known Limitations

1. **真实集指标不代表检测器上限**：accuracy 0.6167 / recall 0.2333 反映规则检测器对真实日常输出偏保守；阈值 0.55/0.2 仅为回归保护线，文档与报告已明确，不应作为质量宣传数字。
2. **外部 HC3 结果不具备外推性**：该集为医疗 / 开放问答域且 AI 类为外部 ChatGPT 语料，recall=0 只说明当前规则不覆盖该域；不进 README、不作质量结论。
3. **数据规模有限**：真实集 30 AI + 30 human、外部集 120 条，统计置信度有限；真实语料是 `deepseek-v4.1-flash` 在 2026-12-10 的时间点快照，重采样可能不同。
4. **README / 对外文案由协调 Agent 更新**：本 Agent 未改 README；README 应只展示 DeepSeek（人工 + 真实）结果，不展示 HC3 与 ChatGPT 未实测结论。
5. `BenchmarkDatasetConfig.gate` 加载后为必填 boolean：直接构造该类型的外部测试 / 代码需显式给值（本仓库内已同步）。

## Remaining Questions

- 无阻塞问题。建议协调 Agent 更新 README 时采用本报告与 `reports/benchmark.json` 的真实数字（DeepSeek 真实集 0.6167 / 0.2333 / 0），并保留「真实回归基线、小样本、非质量目标」的限定说明。
