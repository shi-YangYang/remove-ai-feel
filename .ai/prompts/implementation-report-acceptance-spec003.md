# Implementation Report — acceptance spec-003：真实采样与外部测试集评测

## Summary

独立验收 `specs/spec-003-real-data-eval/`（AC-1 ~ AC-9），结论 **FAIL**。

功能主体已完成并可通过质量门禁：真实 DeepSeek 采样 30 条、真实重写报告 20 条（16 成功 / 4 失败，AI 腔 12.05 → 1.88，lint 40.00% → 87.50%）、HC3 中文外部样本 120 条与逐子集许可证 NOTICE、10 个公开数据集调研、benchmark 真实 / 外部数据集与两次确定性产物、中英 README 真实结果。`pnpm check` 为 27 个测试文件 / 457 个测试全绿；`pnpm benchmark` 退出码 0 且四个产物两次字节一致；`pnpm sample:real --dry-run` 不读密钥、不联网；密钥扫描未发现真实 key。

但 AC-3 / AC-8 存在可复现缺口，详见 `specs/spec-003-real-data-eval/acceptance.md`：

1. **AC-3**：`reports/real-rewrite.json` 的 `source` 未记录采样参数（temperature、按场景 max_tokens、system prompt、delay），不满足“报告记录真实模型、日期、参数与失败数”。
2. **AC-8**：`reports/real-rewrite.md` 的“复现”命令硬编码 `--output tests/fixtures/corpus/real/deepseek-sampled.jsonl`，与实际来源 `deepseek-sampled-rewrite.jsonl` 不一致，照做会覆盖 30 条真实语料；真实评测集 `deepseek-real-vs-human.jsonl` 的组装没有可执行命令或脚本；`docs/evaluation.md` 对重写语料内容与 README 真实检测数字范围的描述不一致。

## Files Changed

仅验收产物（未修改业务代码 / 语料 / README / 文档 / 配置）：

- `specs/spec-003-real-data-eval/acceptance.md` — 完整验收报告（Result / AC-1 ~ AC-9 覆盖表 / Validation / Issues / Regression Risks / Required Rework）。
- `.ai/prompts/implementation-report-acceptance-spec003.md` — 本报告。

运行 `pnpm benchmark` 会重写 `reports/benchmark.*` 与 `docs/assets/eval-deepseek*.svg`，但两次运行字节一致、未改变内容；`reports/real-rewrite.*` 与 `docs/assets/eval-real-rewrite.svg` 经 `cmp` 确认未被覆盖。未执行 commit / push / 分支切换，未创建子 Agent，未调用真实模型 API。

## Validation

- Risk Level: **S2**（真实采样 / 外部数据 / benchmark 配置与产物 / README 结果；不涉及数据库、认证或公共 API 破坏）。
- Checks Performed（实际执行）：
  - `pnpm check` → 退出码 0；typecheck、Prettier、27 个测试文件 / **457** 个测试全部通过。
  - `pnpm benchmark` → 退出码 0；2 个 gate 数据集达标，1 个 report-only 数据集未达标但不影响退出码；连续运行两次后 `reports/benchmark.json`、`reports/benchmark.md`、`docs/assets/eval-deepseek.svg`、`docs/assets/eval-deepseek-real.svg` 全部 `cmp` 一致。
  - `env -u DEEPSEEK_API_KEY -u DEEPSEEK_BASE_URL -u DEEPSEEK_MODEL -u OPENAI_API_KEY pnpm sample:real --dry-run --count 2` → 退出码 0；输出“不读密钥、不联网”，仅显示 2 条计划与请求头名称。
  - `pnpm fetch:hc3 --help` → 退出码 0；输出参数、退出码与许可证说明。
  - 语料核对：`deepseek-sampled.jsonl` 30 条、场景各 6；`deepseek-sampled-rewrite.jsonl` 20 条、报告 16 成功 / 4 失败；`deepseek-real-vs-human.jsonl` 30 ai + 30 human，AI 文本与采样集一致、human 文本与 HC3 medicine 一致；`hc3-zh-sample.jsonl` 120 条（60 human + 60 ai），逐子集 note 许可证正确。
  - 指标核对：`deepseek-zh` 100% / 100% / 0；`deepseek-real` 61.67% / 23.33% / 0（混淆矩阵 23 human + 6 mild + 1 ai）；`hc3-external` 50% / 0 / 0；与 `reports/benchmark.md`、README 引用的 74.23 / 1.67、12.05 / 1.88、40.00% / 87.50%、7/30、0/30 一致。
  - 安全与契约：仓库扫描无真实 API key / Bearer token；`.env` 不存在、未入库、被忽略；core / prompts 无 diff，两个冻结 `types.ts` 哈希与 HEAD 一致；rewriter 仅 headers 相关改动；无 `.skip` / `.only` / `.todo`，测试无真实网络调用。
  - 图与链接：四个 SVG 均通过 XML 解析、无 NaN / undefined；README / docs 相对链接无缺失。
- Result: **FAIL**（主体功能通过，但 AC-3、AC-8 未满足，AC-9 因此不能 PASS）。

## Known Limitations

1. 未调用真实模型 API，也未重新采样；对“真实采样文本”的判断基于语料内容、字段、note、与重写报告的一致性，无法在验收环境内重新请求模型复现。
2. 未联网；`fetch:hc3` 只验证 `--help` 与现有样本 / 测试，不重新下载 HC3。
3. 验收不修改代码，因此 I-1 ~ I-4 只能作为返工项返回；`reports/real-rewrite.md` 的错误复现命令、缺失的组装命令与采样参数需要实施方修复后重验。
4. 真实语料存在 1 字样本与截断长文（见 acceptance I-5），当前只作为数据质量风险记录，未擅自删改语料。

## Remaining Questions

- 返工方是否按 R-1 ~ R-4 修复报告参数、复现命令、真实集组装命令与文档描述；修复后需重新生成 `reports/real-rewrite.*`、必要时重新组装真实集并重跑 `pnpm check` / `pnpm benchmark` 后由新的独立验收 Agent 重验。
- 是否将 `docs/assets/eval-deepseek-real.svg` 也加入 README，或明确其仅位于报告 / 文档；当前按 handoff 的“真实重写图”要求判定 AC-6 通过。
