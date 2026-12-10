# Acceptance — spec-003 真实模型采样与外部测试集评测

## Result

**PASS**（第 2 轮独立复验，2026-12-10）

第 1 轮验收判定的 AC-3 / AC-8 阻塞项已在返工中修复并可独立复现：真实重写报告包含完整采样参数，复现命令使用报告真实来源，真实评测集有确定性组装脚本且与现有语料字节一致，文档描述与 HC3 / real 数据许可归属已修正。`pnpm check`（29 个测试文件 / 475 个测试）、两次 `pnpm benchmark`（四个产物字节一致）、`node scripts/build-real-benchmark.ts` + `cmp`、`pnpm sample:real --dry-run`、`pnpm fetch:hc3 --help` 均通过。

本轮保留两项非阻断记录：一是文档清晰度问题，`REAL-DATA-NOTICE.md` 与 `docs/evaluation.md` 列举的个别 `post-*` 截断示例来自 `deepseek-sampled-rewrite.jsonl`，而两个真实语料文件复用相同 id；这些示例本身能在对应文件中找到，核心披露（1 字样本、短输出截断、long-form 接近上限）完整，文件表也区分了两个语料，因此不影响 AC-8 的通过结论。建议后续在示例旁注明具体文件名。二是 R-1 的采样参数为历史报告重建补录值，`source.samplingParameters.note` 已明确说明未重新调用模型，未伪装为运行时记录。

## Round 1 History（FAIL，保留摘要）

第 1 轮独立验收结论为 **FAIL**，阻塞项为：

- **AC-3**：`reports/real-rewrite.json` 的 `source` 缺少采样参数（temperature、按场景 max_tokens、system prompt、delay、请求头名称、requestedCount 等），无法仅凭报告复现采样条件。
- **AC-8**：`reports/real-rewrite.md` 的“复现”命令硬编码并指向 `deepseek-sampled.jsonl`，而报告实际来源是 `deepseek-sampled-rewrite.jsonl`，照做会覆盖 30 条真实语料；`deepseek-real-vs-human.jsonl` 没有可执行的组装脚本；`docs/evaluation.md` 对重写语料内容和 README 真实检测数字范围的描述与产物不一致。

第 1 轮还记录了 I-1 ~ I-7（报告缺参数、复现路径错误、组装不可复现、文档不一致、1 字 / 截断样本、real 目录 HC3 归属、README 未嵌入真实检测图）。本轮针对这些问题的关闭情况见下文 R-1 ~ R-5；其中 I-5 的 long-form “已截断”判断经本轮复核不能仅凭文本确认，返工文档已改为“接近上限、无法确认”，没有把推测写成事实。

## Round 2 Spec Coverage（AC-1 ~ AC-9）

| AC   | 结果 | 第 2 轮证据与说明                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-1 | PASS | `packages/rewriter/src/types.ts` 的 `HttpClientOptions.headers` 与 `openai-compatible.ts` 的 `mergeRequestHeaders` 已实现大小写不敏感合并；`clients.test.ts` 覆盖默认头保留、同名覆盖、ChatGPT 路径和错误信息不含自定义头值；`docs/providers.md` 说明 OpenCode Go / DSH 归属头、`--header` 与安全边界。本轮复核未发现 core / prompts 变更。                                                                                                                                                                                            |
| AC-2 | PASS | `pnpm sample:real --dry-run --count 2` 在未设置 `DEEPSEEK_*` / `OPENAI_*` 时退出码 0，只输出 2 条计划与请求头名称，不读取密钥、不联网；真实语料 30 条、场景各 6 条、id 唯一、字段合法；集成 / 单元测试覆盖成功、缺密钥、HTTP 错误、计数上限、header 解析、写盘失败、chatgpt 路径与 delay，均使用假 fetch / 临时目录。                                                                                                                                                                                                                  |
| AC-3 | PASS | `reports/real-rewrite.json` 的 `source.samplingParameters` 含 `requestedCount` / `temperature` / `maxTokensByScene` / `systemPrompt` / `delayMs` / `headers` / `note`；`reports/real-rewrite.md` 与 SVG 展示参数；样本明细可复算 12.05 → 1.88、lint 40.00% → 87.50%、16 成功 / 4 失败，失败样本 `after=null`。历史报告重建的 `note` 明确说明未重新调用模型、delay / header 由重建命令补录，未伪装成运行时自动持久化。                                                                                                                  |
| AC-4 | PASS | `docs/research/ai-text-datasets.md` 覆盖 10 个数据集及语言 / 规模 / 标签 / 许可证 / 获取 / 可达性 / 适配度；`hc3-zh-sample.jsonl` 为 120 条（60 human + 60 ai，83,855 B），`HC3-NOTICE.md` 为 3,365 B，包含 HC3 整体 CC BY-SA 4.0、medicine 源 CC BY-NC 4.0、来源、修改说明与生成命令；`fetch-hc3` 测试覆盖转换、limit、去重、NOTICE、错误路径与不写 partial。                                                                                                                                                                         |
| AC-5 | PASS | `eval/benchmark.config.json` 含 `deepseek-zh`、`deepseek-real`（gate true、出图）与 `hc3-external`（gate false、report-only、无图）；两次 `pnpm benchmark` 均退出码 0，`benchmark.json` / `benchmark.md` / `eval-deepseek.svg` / `eval-deepseek-real.svg` 两次 SHA-256 一致；`deepseek-real` 为 61.67% / 23.33% / 0%，与 README 数字一致；report-only 失败不改变退出码。                                                                                                                                                               |
| AC-6 | PASS | 中英 README 的 Evaluation 均含 `docs/assets/eval-real-rewrite.svg` 真实 DeepSeek 采样结果图与 12.05 → 1.88、40.00% → 87.50%、16/4、7/30、0/30 数字；注明 `deepseek-v4.1-flash`、普通助手提示、样本量与局限；没有 ChatGPT 实测结果；人工标注集与真实模型检查分节清晰，相对链接全部可解析。                                                                                                                                                                                                                                              |
| AC-7 | PASS | `pnpm check` 退出码 0：typecheck 通过；Prettier `All matched files use Prettier code style!`；29 个测试文件 / 475 个测试全部通过。无 `.skip` / `.only` / `.todo`；测试使用假 fetch / 临时目录；密钥扫描仅命中测试假值与文档中的理论占位；没有真实密钥入库。                                                                                                                                                                                                                                                                            |
| AC-8 | PASS | `AGENTS.md`、`constitution/tech-stack.md`、`docs/architecture.md`、`docs/evaluation.md`、`docs/research/ai-text-datasets.md` 已同步真实 / 外部数据集、gate 语义、命令与限制；Decision-006 的高层策略与实现一致，逐子集许可由 NOTICE 细化；`docs/evaluation.md` 记录真实评测集组装命令，`node scripts/build-real-benchmark.ts` 默认输出与现有语料字节一致；`REAL-DATA-NOTICE.md` 与 `HC3-NOTICE.md` 提供来源、许可证和复现信息；`reports/real-rewrite.md` 的复现命令指向实际来源。文档的 post 示例文件名歧义见 Issues，不影响可追溯性。 |
| AC-9 | PASS | 本轮由独立验收 Agent 重新检查 AC-1 ~ AC-8，并实际运行关键命令、复算报告数字、核对 SVG / README / 许可与冻结契约；未采信返工报告的结论，未发现阻断问题。                                                                                                                                                                                                                                                                                                                                                                                |

## Rework Verification（R-1 ~ R-5）

| 项  | 结果 | 独立证据                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-1 | PASS | `reports/real-rewrite.json` 的 `source.samplingParameters` 完整包含 `requestedCount=20`、`temperature=1`、五个场景的 `maxTokensByScene`（chat/post/reply 200、long-form 1600、thought 150）、`systemPrompt="你是一个乐于助人的 AI 助手。"`、`delayMs=200`、三个请求头名称和补录 `note`。Markdown 第 14–17 行与 SVG 脚注展示参数；重建报告未改变汇总和样本明细，12.05 → 1.88、40.00% → 87.50%、16/4 经样本明细复算一致。`note` 明确说明历史报告重建、未重新调用模型，避免了“伪装运行时”的问题。 |
| R-2 | PASS | `renderReproduceCommand` 从 `source.provider` / `requestedCount` / `corpus` / `samplingParameters.delayMs` / `headers` 生成命令；`reports/real-rewrite.md` 第 73–78 行为 `--provider deepseek --count 20 --rewrite --output tests/fixtures/corpus/real/deepseek-sampled-rewrite.jsonl`，并带覆盖提醒。渲染器测试逐行断言 provider、count、输出路径、delay、header 与 `requestedCount=0` 回退；未再出现指向 `deepseek-sampled.jsonl` 的旧命令。                                                 |
| R-3 | PASS | `node scripts/build-real-benchmark.ts` 退出码 0，输出 60 条（30 ai + 30 human）；`cmp` 与验证前备份逐字节一致，SHA-256 均为 `136740d83dedadb49507cc3e19d81f9a062b35c0a94fc621594bdd372c148dbe`。`--help` 正常；非法 `--human-limit 31` 退出码 2、中文错误且不创建输出；测试覆盖默认值、limit、字段顺序、provider / note / id 映射、确定性和多类错误。                                                                                                                                          |
| R-4 | PASS | `docs/evaluation.md` 已把 `deepseek-sampled-rewrite.jsonl` 描述为“仅重写前样本；改写结果只存 reports/real-rewrite.*”，并将 README 真实检测数字的实际展示范围改为准确表述；`docs/research/ai-text-datasets.md` 的 HC3-NOTICE 体积为实测 3,365 B，并补充真实评测集组装与许可证边界。`pnpm check` 的 Prettier 检查覆盖这些文件并通过。                                                                                                                                                            |
| R-5 | PASS | `tests/fixtures/corpus/real/REAL-DATA-NOTICE.md` 说明 DeepSeek 采样来源、模型 / 日期、HC3 medicine human 的 CC BY-NC 4.0、时间点快照、1 字样本、短输出截断与 long-form 长度上限；`docs/evaluation.md` 同步披露并说明未重采样以保留基线。示例 id 与具体语料文件的对应关系存在非阻断歧义，详见 Issues。                                                                                                                                                                                          |

## Validation

- Risk Level: **S2**（真实采样脚本 / 报告 schema / 外部语料 / benchmark 配置与产物 / README 结果；涉及数据溯源、许可证和评测语义，不涉及数据库、认证或公共 API 破坏。按 handoff 执行全量门禁、两次 benchmark、组装比对、dry-run 与产物审计。）

### Evidence Reviewed

- 治理与规格：`AGENTS.md`、`constitution/`、`.ai/rules/` 全部、`.ai/workflows/acceptance.md`、`.ai/prompts/task-handoff-acceptance-spec003-round2.md`、`specs/spec-003-real-data-eval/{spec,plan,rework}.md`、`.ai/decisions/decision-005` / `decision-006`。
- 实施报告：`implementation-report-sampling.md`、`implementation-report-dataset-research.md`、`implementation-report-benchmark-real.md`、`implementation-report-rework-spec003.md`。
- 产物与代码：中英 README、`docs/evaluation.md`、`docs/providers.md`、`docs/research/ai-text-datasets.md`、`docs/architecture.md`、`eval/benchmark.config.json`、`reports/**`、`docs/assets/*.svg`、`tests/fixtures/corpus/real/**`、`tests/fixtures/corpus/external/**`、`scripts/**`、`packages/rewriter/src/clients/**`、`packages/cli/src/benchmark/**`、`packages/cli/src/commands/benchmark.ts`、`packages/cli/src/__tests__/benchmark.test.ts`。
- 第 1 轮 `acceptance.md` 历史 FAIL 摘要与返工 `rework.md`。

### Checks Performed（实际执行）

| 检查                   | 命令 / 操作                                                                                                                                        | 实际结果                                                                                                                                                                                  |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 全量质量门禁           | `pnpm check`                                                                                                                                       | 退出码 0；typecheck 通过；Prettier `All matched files use Prettier code style!`；**29 个测试文件 / 475 个测试**全部通过                                                                   |
| benchmark 首次运行     | `pnpm benchmark`                                                                                                                                   | 退出码 0；2 个 gate 数据集达标，1 个 report-only 未达标但不影响退出码；生成四个产物                                                                                                       |
| benchmark 确定性       | 运行前保存四个产物 SHA-256，连续两次 `pnpm benchmark` 后再次比对                                                                                   | 两次 `benchmark.json` / `.md` / `eval-deepseek.svg` / `eval-deepseek-real.svg` 字节一致；与运行前基线也一致。SHA-256：`3af8b631…` / `17b0ae9a…` / `b12c3daf…` / `be78f65f…`               |
| 真实评测集组装         | 备份后运行 `node scripts/build-real-benchmark.ts`，再 `cmp /tmp/spec003-real-before.jsonl tests/fixtures/corpus/real/deepseek-real-vs-human.jsonl` | 退出码 0；60 条（30 ai + 30 human）；`BYTE-IDENTICAL: yes`；SHA-256 两侧均为 `136740d8…`                                                                                                  |
| 组装错误路径           | `node scripts/build-real-benchmark.ts --human-limit 31 --output /tmp/spec003-should-not-exist.jsonl`                                               | 退出码 2；中文提示“真实采样 AI 样本不足”；目标文件不存在                                                                                                                                  |
| 采样 dry-run           | `env -u DEEPSEEK_API_KEY -u DEEPSEEK_BASE_URL -u DEEPSEEK_MODEL -u OPENAI_API_KEY … pnpm sample:real --dry-run --count 2`                          | 退出码 0；显示 2 条计划、请求间隔 200ms、`不读密钥、不联网`；只显示请求头名称（本次无）                                                                                                   |
| HC3 帮助               | `pnpm fetch:hc3 --help`                                                                                                                            | 退出码 0；输出参数、退出码、HC3-Chinese 默认数据集和逐子集许可证说明                                                                                                                      |
| 真实语料字段           | Node 解析 `deepseek-sampled.jsonl`                                                                                                                 | 30 条；label 全 ai；provider 全 deepseek；language 全 zh；场景各 6；id 唯一；note 均为 `real model sampling · deepseek-v4.1-flash · 2026-12-10`；最短样本 `real-deepseek-chat-03` 为 1 字 |
| 重写报告复算           | Node 读取 `reports/real-rewrite.json`，按 `samples[].before/after` 重算均值与 lint 通过率                                                          | before 20 条均值 `12.05`、lint `8/20=0.4`；after 16 条均值 `1.88`、lint `14/16=0.875`；4 条失败均 `after=null`；与报告汇总一致                                                            |
| 报告来源一致性         | 比对报告 `source.corpus` 与 `deepseek-sampled-rewrite.jsonl`                                                                                       | 20 条、同 id 同序；源文件存在；报告 16 成功 / 4 失败；`source.samplingParameters` 字段齐全                                                                                                |
| 历史报告重建           | 将 `node scripts/rebuild-real-rewrite.ts` 的产物写入临时目录（不改仓库），比较 summary / samples                                                   | 退出码 0；summary 与 samples 序列化字节一致；重建 MD 复现路径仍为 `deepseek-sampled-rewrite.jsonl`；参数 note 为历史补录说明                                                              |
| 复现命令               | 阅读 `reports/real-rewrite.md` 第 70–83 行及 `renderReproduceCommand` 源码 / 测试                                                                  | 输出路径为 `tests/fixtures/corpus/real/deepseek-sampled-rewrite.jsonl`；provider / count / delay / header 均来自报告；无硬编码旧路径                                                      |
| README 数值            | 对照 `reports/benchmark.*`、`reports/real-rewrite.*`                                                                                               | 74.23 / 1.67、12.05 / 1.88、40.00% / 87.50%、22.9 / 20.7、16/4、7/30、0/30 均一致；中英两版一致                                                                                           |
| benchmark 数值交叉核对 | `pnpm raf -- eval tests/fixtures/corpus/real/deepseek-real-vs-human.jsonl --provider deepseek --json`                                              | CLI 因默认 `--min-accuracy 0.8` 返回 1（预期）；accuracy 0.6167、recall 0.2333、FPR 0，混淆矩阵 30 AI = 23 human + 6 mild + 1 ai，30 human 全 human，与 benchmark 报告一致                |
| HC3 外部语料           | Node 解析 `hc3-zh-sample.jsonl`，`wc -c` 检查 NOTICE 与样本                                                                                        | 120 条（60 human + 60 ai），provider 全 chatgpt，language 全 zh，scene 全 reply，id 唯一；样本 83,855 B；NOTICE 3,365 B；medicine note 为 CC BY-NC 4.0、open_qa 为 CC BY-SA 4.0           |
| 真实评测集组成         | 比对 `deepseek-real-vs-human.jsonl` 与来源                                                                                                         | 60 条；AI 文本、id、note 与 `deepseek-sampled.jsonl` 前 30 条一致；human 文本与 HC3 human 前 30 条一致；60 个 id 唯一；human note 保留 CC BY-NC 4.0                                       |
| SVG 合法性             | `xml.etree.ElementTree` 解析四个 SVG                                                                                                               | 四个文件均为合法 XML；`eval-real-rewrite.svg` 为 1040×720，含 12.05 / 1.88、40.00 / 87.50、失败 4 条、采样参数、max_tokens、系统提示；无 `NaN` / `undefined`；其余三个 SVG 也合法         |
| 文档链接               | Python 解析 README / evaluation / NOTICE 的相对链接                                                                                                | README 两版各 27 个链接、evaluation 8 个、REAL-DATA-NOTICE 5 个，均无缺失                                                                                                                 |
| 许可证与披露           | 阅读 `HC3-NOTICE.md`、`REAL-DATA-NOTICE.md`、`docs/evaluation.md`、`docs/research/ai-text-datasets.md`                                             | HC3 整体 CC BY-SA 4.0；medicine CC BY-NC 4.0；real 目录 human 归属与 CC BY-NC 明确；1 字 / 短输出截断 / long-form 上限已披露；REAL-DATA-NOTICE 体积与文档记录一致                         |
| 密钥扫描               | 正则扫描 `sk-` / `Bearer` / UUID / `x-opencode-session` 值（排除 `node_modules` / `.git`）；检查 `.env` 与 `git ls-files`                          | 仅测试假值（如 `sk-test-secret-value`、`header-secret-value`）与文档中的占位符；无真实 API key / Bearer token / 真实会话 UUID；`.env` 不存在且被忽略                                      |
| 冻结契约               | `git hash-object` 对比 HEAD 的 `packages/core/src/types.ts` / `packages/prompts/src/types.ts`                                                      | 两个哈希均与 HEAD 相同；`git diff -- packages/core packages/prompts` 为空                                                                                                                 |
| 测试完整性             | 检查 `git diff` 中测试删除行、`.skip` / `.only` / `.todo`、网络调用                                                                                | 仅两处语料条数断言随 60 条语料更新（46→82、24→60）和一处 import 调整；无删测、跳过或放宽；无真实 fetch / 网络导入                                                                         |
| 工作区与产物           | `git status --short --branch`、产物 mtime / SHA-256                                                                                                | 当前在 `dev`；本轮未修改业务代码、语料、README 或业务文档；benchmark / 组装命令仅重写相同内容，`reports/real-rewrite.*` 与 `eval-real-rewrite.svg` 未被覆盖                               |

## Issues

### 无阻断问题

第 1 轮 I-1 ~ I-4 的阻塞项已关闭；I-5 的样本质量限制已披露；I-6 的 real 目录 HC3 归属已补齐；I-7 的真实检测图仍只在报告 / 文档中展示（README 使用真实重写图与检测文字数字），按 AC-6 的“真实采样结果图与数字”仍可满足。

### I-R2-1（非阻断，文档清晰度）重复 id 的截断示例未注明语料文件

`REAL-DATA-NOTICE.md:38` 与 `docs/evaluation.md:247` 使用 `real-deepseek-post-01`、`real-deepseek-post-03` 等示例，但 `deepseek-sampled.jsonl` 与 `deepseek-sampled-rewrite.jsonl` 复用相同 id：

- `real-deepseek-post-01` 在 30 条采样文件中结尾为“从纸箱堆”，在 20 条重写文件中结尾为“从纸箱堆里刨”；
- `real-deepseek-post-03` 在 30 条采样文件中结尾为“#雨停了 #日常碎片”，在 20 条重写文件中结尾为“滴答、滴”。

示例本身均能在对应文件中找到，语料表也区分了两个文件，且 1 字样本、短输出截断、long-form 上限等核心披露准确；因此不构成 AC-8 阻断。建议后续在示例后补“（来自 `deepseek-sampled-rewrite.jsonl`）”或在示例中分别标注文件，避免读者按错误文件核对。

### I-R2-2（非阻断，历史补录说明）R-1 参数为重建值而非运行时自动持久化

`reports/real-rewrite.json` 的 `source.samplingParameters.note` 已明确写出“历史报告重建（未重新调用模型）……补录 --delay-ms / --header 名称”；temperature、按场景 max_tokens、system prompt 取自采样计划常量，delay 和 header 名称来自重建命令。该说明满足返工允许的历史重建范围，也避免把补录值伪装成运行时记录；本轮不要求重新采样。后续真实运行由 `sample-real` 直接写入实际参数，需保持这一路径不被重建工具替代。

## Regression Risks

1. **gate 真实集阈值偏低**：`deepseek-real` 以 0.55 / 0.2 / 0.1 作为回归保护线，当前 0.6167 / 0.2333 / 0 只是略高于门槛；指标退化可能仍通过。文档已定位为回归基线，不是质量目标。
2. **真实样本质量影响指标解释**：1 字样本、短输出截断和 796–1,605 字的 long-form 会压低 recall；不重采样可以保留快照，但后续规则迭代不应把当前 23.33% 当作稳定上限。
3. **文档示例与重复 id**：两个真实语料文件共享 `real-deepseek-*` id，I-R2-1 的示例歧义可能在未来复制传播；新增文档或报告时应带文件名或完整路径。
4. **历史参数补录的边界**：如果未来继续用重建工具补写旧报告，必须保留 `note` 中的“历史 / 非运行时”说明，不能把它当作新运行的证据。
5. **report-only 低指标被误读**：`hc3-external` accuracy 0.5 / recall 0 是外部域交叉验证结果，不是 ChatGPT 实测，也不代表检测器全局能力；README 已避免展示，后续不要把它加入对外质量结论。
6. **写盘原子性**：`build-real-benchmark` 在输入校验失败时已验证不写输出；写盘中途发生磁盘错误时当前实现不是“临时文件 + rename”的原子写，理论上可能留下部分文件。此为低概率残余风险，不影响本轮验证的输入错误路径。

## Required Rework

**无阻断返工。** 第 1 轮 AC-3 / AC-8 阻塞项已关闭，AC-1 ~ AC-9 本轮均通过。

可选清理（不构成本轮 FAIL）：

1. 在 `REAL-DATA-NOTICE.md` 与 `docs/evaluation.md` 的截断示例旁注明来自 `deepseek-sampled-rewrite.jsonl` 或分别标注两个语料文件，消除重复 id 的歧义。
2. 如需进一步强化 R-3，可把 `build-real-benchmark` 的写盘改为同目录临时文件 + `rename`，使磁盘写失败也不留下部分输出；当前输入校验失败路径已符合要求。
