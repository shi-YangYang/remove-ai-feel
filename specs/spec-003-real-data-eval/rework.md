# Rework — spec-003（第 1 轮验收 FAIL 后）

## 来源

- 独立验收：`specs/spec-003-real-data-eval/acceptance.md`（Result FAIL）
- 验收报告：`.ai/prompts/implementation-report-acceptance-spec003.md`
- 验收任务：`task-13`；返工任务：`task-14`；复验任务：`task-15`

## 返工目标

### R-1（阻塞，AC-3）真实重写报告记录采样参数

- 现状：`reports/real-rewrite.json` 的 `source` 只有 `corpus / provider / model / note / packVersion / sampleCount / evaluatedCount / failedCount`，缺 temperature、按场景 max_tokens、system prompt、delay 等采样参数。
- 要求：报告 `source` 增加 `samplingParameters`（至少 `temperature`、`maxTokensByScene`、`systemPrompt`、`delayMs`、`headers` 名称列表或「无」、`requestedCount`），由采样运行时的真实参数写入（不得硬编码错误值）；Markdown 与 SVG 展示或引用这些参数；现有 `reports/real-rewrite.json/.md` 用已存储的样本数据重建并补齐参数（不重新调用模型）。
- 影响：`scripts/sample-real*.ts`、`scripts/real-rewrite-report.ts`、`reports/real-rewrite.json/.md`、`docs/assets/eval-real-rewrite.svg`（如需）、相关测试。

### R-2（阻塞，AC-8）修复“复现”命令与实际来源

- 现状：`reports/real-rewrite.md` 的复现命令硬编码 `--output tests/fixtures/corpus/real/deepseek-sampled.jsonl`，实际来源是 `deepseek-sampled-rewrite.jsonl`，照做会覆盖 30 条真实语料；渲染器硬编码 provider / count / 路径，测试未断言。
- 要求：渲染器从 `source` 读取 `provider`、`sampleCount`（或 requestedCount）、`corpus` 生成复现命令；不得硬编码路径；补单测断言。重建 Markdown 后复现命令必须与实际语料路径一致。
- 影响：`scripts/real-rewrite-report.ts`、`reports/real-rewrite.md`、相关测试。

### R-3（阻塞，AC-8 / FR-4）真实评测集可复现组装

- 现状：`tests/fixtures/corpus/real/deepseek-real-vs-human.jsonl` 只有“协调侧组装”的描述，无脚本 / 命令。
- 要求：新增 `scripts/build-real-benchmark.ts`（零依赖、Node 原生 TS）：
  - 参数：`--sampled <path>`（默认 `tests/fixtures/corpus/real/deepseek-sampled.jsonl`）、`--human <path>`（默认 `tests/fixtures/corpus/external/hc3-zh-sample.jsonl`）、`--human-limit <n>`（默认 30）、`--output <path>`（默认 `tests/fixtures/corpus/real/deepseek-real-vs-human.jsonl`）、`--help`；
  - 读取真实采样（label ai、provider deepseek）与 HC3 human 样本，取前 n 条 human，组装为 AI + human 各 n 条；human 的 provider 置为 `deepseek`（评测画像），`note` 保留 HC3 来源与许可证提示；id 唯一；确定性输出（同输入字节一致）；失败 exit 2 中文错误、不写 partial；
  - 测试：临时 fixture 断言条数 / 标签 / id / note / limit / 错误路径；不联网；
  - `docs/evaluation.md` 记录生成命令；`docs/research/ai-text-datasets.md` 同步。
- 影响：`scripts/build-real-benchmark.ts`、测试、`docs/evaluation.md`、`tests/fixtures/corpus/real/deepseek-real-vs-human.jsonl`（重新生成验证一致）。

### R-4（阻塞，AC-8 文档一致性）修正描述

- `docs/evaluation.md` 第 41 行称 `deepseek-sampled-rewrite.jsonl` 含“重写结果”，实际只含重写前采样（重写结果在 `reports/real-rewrite.*`）；修正。
- 同文件第 238 行称真实检测指标只在报告 / 文档，但 README 已展示 7/30、0/30；改为准确描述。
- `docs/research/ai-text-datasets.md` 的 HC3 样本体积 / NOTICE 细节与实测不一致处按实际修正。
- 影响：`docs/evaluation.md`、`docs/research/ai-text-datasets.md`。

### R-5（建议，随返工处理）样本限制与许可证归属

- 30 条真实语料含 1 字样本 `real-deepseek-chat-03`（“哎”）与多篇被 max_tokens 截断的 long-form；在 `docs/evaluation.md` 明确披露，不重新采样（避免改变已评测快照）。
- `tests/fixtures/corpus/real/` 增加 `REAL-DATA-NOTICE.md`：说明 DeepSeek 采样来源为本项目真实调用、HC3 human 部分来自 HC3-Chinese medicine（CC BY-NC 4.0，见 `../external/HC3-NOTICE.md`），以及样本为时间点快照、含截断 / 极短样本。
- 影响：`docs/evaluation.md`、`tests/fixtures/corpus/real/REAL-DATA-NOTICE.md`。

## 非目标

- 不重新调用模型 / 不重新采样（除重建报告所需的数据处理外）；不改 core / prompts / 冻结契约；不改 README（除非复验要求，由协调侧处理）；不 commit / push；不创建子 Agent。

## 验证要求

- `pnpm check` 全绿（测试数 ≥ 457，只增不减）；重建后的 `reports/real-rewrite.md/.json` 与 `eval-real-rewrite.svg` 自洽（数字不变：12.05→1.88、40%→87.5%、16/4）；`pnpm benchmark` 仍 exit 0 且两次字节一致；`node scripts/build-real-benchmark.ts` 生成的语料与现有文件字节一致（或更新后由 benchmark 重新生成并同步 README 数字——数字不应变化）。
- `docs/evaluation.md` / `docs/research` 修正后可过 Prettier。
- 实施报告写入 `.ai/prompts/implementation-report-rework-spec003.md`；完成后由**新的独立验收 Agent** 复验 AC-1 ~ AC-9。
