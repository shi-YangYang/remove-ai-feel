# Implementation Report — spec-003 第 1 轮返工（R-1 ~ R-5）

## Summary

按 `specs/spec-003-real-data-eval/rework.md` 完成 R-1 ~ R-5，修复第 1 轮独立验收的 AC-3 / AC-8 阻塞项；**未重新调用模型、未重新采样**，真实语料与已有基准数字保持不变。

- **R-1**：`reports/real-rewrite.json` 的 `source` 新增 `samplingParameters`（temperature、按场景 max_tokens、systemPrompt、delayMs、请求头名称、requestedCount、参数记录说明）；采样入口在真实运行时由实际参数生成，历史报告用新增重建工具补齐并重渲染 JSON / Markdown / SVG；`summary` 与 `samples` 逐字节保持不变（12.05 → 1.88、40.00% → 87.50%、16 成功 / 4 失败）。
- **R-2**：复现命令改为从 `source.provider` / `requestedCount` / `corpus` 生成（不再硬编码 `deepseek-sampled.jsonl`），输出指向报告真实来源 `deepseek-sampled-rewrite.jsonl`，并显式提示「重新运行会覆盖快照」；补回归测试断言每一行命令。
- **R-3**：新增 `scripts/build-real-benchmark.ts`（零依赖、确定性、失败 exit 2 不写 partial）+ 8 个测试；默认参数生成的文件与仓库现有 `deepseek-real-vs-human.jsonl` **字节一致**（`cmp` 通过，测试内也断言）。
- **R-4**：修正 `docs/evaluation.md` 两处描述（重写语料实际内容、README 真实检测数字的展示范围），同步修正 `docs/research/ai-text-datasets.md` 的 `HC3-NOTICE.md` 体积（3,360 → 3,365 B）并补充真实评测集组装说明。
- **R-5**：新增 `tests/fixtures/corpus/real/REAL-DATA-NOTICE.md`（DeepSeek 真实采样来源、HC3 medicine human 的 CC BY-NC 4.0 归属、时间点快照、1 字 / 截断样本声明）；`docs/evaluation.md` 同步披露极短 / 截断样本及其对 recall 的影响，并说明未重采样以保留已评测基线。

质量门禁：`pnpm check` 通过（29 个测试文件 / **475** 个测试，较基线 457 增加 18）；`pnpm benchmark` 两次退出码 0 且四个产物字节一致、与返工前基线一致；`node scripts/build-real-benchmark.ts` 默认输出与现有语料字节一致；`pnpm sample:real --dry-run` 正常（不读密钥、不联网）。

## Files Changed

| 文件                                                                                        | 改动                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/real-rewrite-eval.ts`                                                              | 报告 schema 1 → 2；新增 `RewriteSamplingParameters`；`RewriteReportSource.samplingParameters`；`BuildRewriteReportOptions.samplingParameters` 透传                                                                                                  |
| `scripts/sample-real-lib.ts`                                                                | 新增 `describeSamplingParameters`（从采样计划 + 实际 CLI 参数生成快照，只记录请求头名称）与 `SAMPLING_PARAMETER_RUN_NOTE`                                                                                                                           |
| `scripts/sample-real.ts`                                                                    | `--rewrite` 构建报告时传入本次真实运行的采样参数快照                                                                                                                                                                                                |
| `scripts/real-rewrite-report.ts`                                                            | 来源区块展示采样参数；`renderReproduceCommand` 从 `source` 生成复现命令（provider / requestedCount / corpus / delay / header 名称）；SVG 脚注展示采样参数并增加画布高度；新增 `formatSamplingTemperature` / `formatMaxTokensByScene` / `shellQuote` |
| `scripts/sample-real-config.ts`                                                             | 提取并导出 `assertHeaderName`（供 `--header` 与重建工具复用，行为不变）                                                                                                                                                                             |
| `scripts/rebuild-real-rewrite.ts`（新增）                                                   | 不重新调用模型，读取已存报告、补录 `samplingParameters`、用同一渲染器重建 JSON / Markdown / SVG；校验报告结构与条数；确定性输出                                                                                                                     |
| `scripts/build-real-benchmark.ts`（新增）                                                   | 真实评测集组装：`--sampled` / `--human` / `--human-limit` / `--output` / `--help`；复用 `parseCorpusRows` 校验；AI 30 + human 30；id / provider / note 映射固定；单次写盘、失败 exit 2                                                              |
| `scripts/real-rewrite-report.test.ts`                                                       | 断言 MD / SVG 采样参数、复现命令每一行、`requestedCount=0` 回退、路径含空格加引号、温度 / max_tokens / shellQuote 展示                                                                                                                              |
| `scripts/real-rewrite-eval.test.ts`                                                         | 固定采样参数 fixture，断言 `source.samplingParameters` 进入报告                                                                                                                                                                                     |
| `scripts/sample-real-lib.test.ts`                                                           | `describeSamplingParameters` 2 个用例（deepseek 全场景 / chatgpt 无 temperature、只覆盖实际场景）                                                                                                                                                   |
| `tests/integration/sample-real.test.ts`                                                     | `--rewrite` 增加自定义请求头；断言 schemaVersion 2、`samplingParameters` 精确值、MD 采样参数与 `--output`；确定性用例带同样请求头                                                                                                                   |
| `scripts/build-real-benchmark.test.ts`（新增）                                              | 8 个用例：默认值 / limit 校验、help、字段顺序与映射、确定性、limit 1、AI / human 不足、缺文件 / 非法 JSON / id 重复、默认输出与仓库语料字节一致                                                                                                     |
| `scripts/rebuild-real-rewrite.test.ts`（新增）                                              | 4 个用例：默认值 / 校验、help、补参数且 summary / samples 字节不变、复现路径与确定性、损坏报告 / 缺文件 / 非法 JSON exit 2                                                                                                                          |
| `reports/real-rewrite.json`、`reports/real-rewrite.md`、`docs/assets/eval-real-rewrite.svg` | 重建产物：新增采样参数与参数记录说明；复现命令指向 `deepseek-sampled-rewrite.jsonl`；数字与样本明细不变                                                                                                                                             |
| `docs/evaluation.md`                                                                        | 修正 `deepseek-sampled-rewrite.jsonl` 描述；新增真实评测集组装命令 / 映射规则；新增「真实重写报告」小节；修正 README 真实检测数字展示范围；披露 1 字 / 截断样本                                                                                     |
| `docs/research/ai-text-datasets.md`                                                         | `HC3-NOTICE.md` 体积 3,360 → 3,365 B；新增 5.4 真实评测集接入（命令 / 映射 / 许可证边界），原「局限」顺延为 5.5                                                                                                                                     |
| `tests/fixtures/corpus/real/REAL-DATA-NOTICE.md`（新增）                                    | 真实数据来源、模型 / 日期 / 采样参数、HC3 medicine CC BY-NC 4.0 归属与修改说明、时间点快照与 1 字 / 截断样本声明、使用范围                                                                                                                          |

未修改：README（中英）、`packages/core` / `prompts` / `cli` / `rewriter` 业务代码、其余语料、`eval/` 配置、根配置、`specs/` 其他文件。

## Important Decisions

1. **采样参数由运行时参数生成，而不是渲染器常量**：新增 `describeSamplingParameters(plans, { requestedCount, delayMs, headers })`，temperature / max_tokens / 系统提示取自本次每条请求的计划参数，delay / 条数 / 请求头名称取自实际 CLI 参数；请求头只记录名称，永不记录值。这样后续不同 count / delay / header 的真实运行都会得到正确快照（对应验收回归风险 3：渲染器硬编码）。
2. **历史报告重建不重跑模型**：早期报告没有采样参数，且改写后的文本未持久化（只有指标），重跑会改变已评测快照。新增 `scripts/rebuild-real-rewrite.ts`：读取已存 `source / summary / samples`，只补录 `samplingParameters` 并重渲染，产物数字由原报告逐字节带出。重建命令显式传入 `--delay-ms 200` 与三个归属头名称，并把「历史报告重建、按采样计划常量与重建命令补录」写入 `source.samplingParameters.note`，避免把补录值伪装成运行时自动持久化。
3. **复现命令采用「记录什么就生成什么」**：`--count` 取 `requestedCount`（缺省回退 `sampleCount`），`--output` 取 `source.corpus`，`--delay-ms` 与 `--header` 来自快照；请求头值用 `<值>` 占位。命令旁明确写出「会重新采样并覆盖该快照」，同时给出保留方式（备份或 `--output` 临时路径），从根上消除「照命令执行会覆盖 30 条语料」的风险。
4. **报告 schema 升级为 2**：`samplingParameters` 是结构性新增字段，递增版本号便于未来工具识别；现有 CLI / benchmark 不消费该报告，无兼容性影响。
5. **组装脚本复用既有 JSONL 解析**：`build-real-benchmark.ts` 复用 `sample-real-lib.ts` 的 `parseCorpusRows`（字段 / label / provider / scene 校验），不另写一套解析；输出字段顺序与仓库现有真实评测集一致，从而做到字节一致。human id 前缀固定 `real-hc3-human`（该脚本面向 HC3 真实评测集，已在帮助文本与文档写明）。
6. **不重采样、不改 README**：1 字 / 截断样本按 R-5 的建议选择「记录为已知限制」而非重采样（保留已评测快照）；README 属于写作用域外，未修改，其中真实结果数字与重建后的产物仍然一致（12.05 / 1.88、40.00% / 87.50%、16/4、7/30、0/30 均未变）。

## Validation

- **Risk Level: S2**（报告 schema / 渲染器 / 新增脚本 / 文档与语料溯源；不涉及数据库、认证、公共 API 破坏；按 handoff 执行全量门禁、两次 benchmark、组装字节一致与 dry-run 冒烟）。

| 检查                     | 命令 / 操作                                                                                     | 实际结果                                                                                                                                                                                              |
| ------------------------ | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 全量质量门禁             | `pnpm check`                                                                                    | 退出码 0：typecheck 通过；Prettier `All matched files use Prettier code style!`；29 个测试文件 / **475** 个测试全部通过（基线 457，+18，无 skip / only）                                              |
| 报告重建数字不变         | `node scripts/rebuild-real-rewrite.ts --delay-ms 200 --header-name ...` 后比较重建前后 JSON     | `summary`、`samples` 序列化字节一致；schema 1 → 2；`source.samplingParameters` 正确；MD / SVG 自洽；两次重建 md5 一致                                                                                 |
| 复现命令路径             | 检查 `reports/real-rewrite.md`「## 复现」                                                       | 输出为 `tests/fixtures/corpus/real/deepseek-sampled-rewrite.jsonl`（= `source.corpus`），`--count 20`、`--delay-ms 200`、3 个 `--header` 名称；含覆盖提醒；不再出现旧的 `deepseek-sampled.jsonl` 输出 |
| 真实评测集组装           | 备份后 `node scripts/build-real-benchmark.ts` + `cmp`                                           | 输出 60 条（30 ai + 30 human）；与备份的 `deepseek-real-vs-human.jsonl` **字节一致**（md5 `a42351c8…`）；测试内另有同断言                                                                             |
| benchmark 退出码与确定性 | 连续两次 `pnpm benchmark`，md5 比较四个产物                                                     | 两次均退出码 0；`benchmark.json` / `.md` / `eval-deepseek.svg` / `eval-deepseek-real.svg` 两次字节一致，且与返工前基线 md5 一致（基准数字未变）                                                       |
| 采样 dry-run             | `env -u DEEPSEEK_API_KEY -u … pnpm sample:real --dry-run --count 2`                             | 退出码 0；仅打印 2 条计划、请求间隔 200ms、「不读密钥、不联网」；请求头只显示名称                                                                                                                     |
| Prettier 产物            | `prettier --check reports/real-rewrite.json reports/real-rewrite.md docs/… REAL-DATA-NOTICE.md` | 全部通过（JSON 渲染器仍与 Prettier 兼容）                                                                                                                                                             |
| SVG 合法性               | `xml.etree.ElementTree` 解析 `docs/assets/eval-real-rewrite.svg`                                | 合法 XML；画布 1040×720；脚注含 `采样参数：temperature 1 · 请求间隔 200ms · 计划 20 条 · 自定义请求头 3 个`、`max_tokens：…`、系统提示；无 NaN / undefined                                            |
| 文档一致性               | 阅读 / grep `docs/evaluation.md`、`docs/research/ai-text-datasets.md`、`REAL-DATA-NOTICE.md`    | 无「由协调侧按 spec-003 组装」「重写结果在语料里」「真实检测只在报告」等旧描述；`3,365 B` 与实际一致；相对链接全部可解析                                                                              |
| 手术范围                 | `git status`、按 mtime 核对最近修改                                                             | 只改本任务写作用域内文件；README、core / prompts / cli / rewriter、eval 配置、specs 其他文件、根配置均未修改；未切分支、未 commit / push、未创建子 Agent                                              |

## Known Limitations

1. **历史报告的 delay / headers 属于补录，不是运行时自动持久化**：旧报告没有记录 CLI 参数；重建时 `delayMs` 取采样脚本默认 200ms（采样实施报告中的真实运行命令未传 `--delay-ms`），请求头名称取本次真实运行使用的 OpenCode Go / DSH 归属头（`x-opencode-session`、`x-deepseek-harness-session-id`、`User-Agent`）。报告 `samplingParameters.note` 与 `docs/evaluation.md` 已明确写出这一记录方式；**今后的真实运行由 `sample-real` 直接持久化实际参数**。
2. **重建工具需显式传参**：`rebuild-real-rewrite.ts` 不能从旧报告推断 delay / header，需要按文档命令传入；这是有意设计（不猜运行参数），命令已写入 `docs/evaluation.md`。
3. **1 字 / 截断样本仍在**：按 R-5 选择保留快照并披露（`real-deepseek-chat-03` 为 1 字；`post-01` / `post-02` / `post-03` / `post-06` / `thought-02` 等短输出中途截断）；它们压低真实集 recall（7/30 = 23.33%），已在 `REAL-DATA-NOTICE.md` 与 `docs/evaluation.md` 说明。
4. **long-form 是否截断无法从文本确认**：验收 I-5 举例的「long-form-01 以『把有限的精力……』截断」实际是该段中间的一句话，六篇 long-form 的结尾均落在完整句号处；因此文档只声明「796–1,605 字、接近 1600 max_tokens 上限、无法仅凭文本判断是否完整」，不宣称已确认截断。
5. **README 未同步采样参数说明**：README 在本任务写作用域外；其真实结果数字与重建产物一致，但未新增「报告记录采样参数」的指引，是否补充由协调 Agent 决定。
6. **`build-real-benchmark` 的 human id 前缀固定为 `real-hc3-human`**：脚本面向 HC3 真实评测集；若未来换用其他 human 来源，需要同步调整前缀与文档（当前默认 human 来源即 HC3 medicine）。

## Remaining Questions

- 无阻塞问题。建议协调 Agent 复验时：① `pnpm check`（应为 475 测试）；② `pnpm benchmark` 两次并比对四个产物；③ `node scripts/build-real-benchmark.ts` 后 `cmp` 现有语料；④ 阅读 `reports/real-rewrite.md`「来源 / 复现」与 `REAL-DATA-NOTICE.md`；⑤ 若要在 README 补充采样参数指引，由协调侧在 README 写作用域内处理。
