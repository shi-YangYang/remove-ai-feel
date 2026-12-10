# Implementation Report — rework：spec-001 第 1 轮返工（R-1 ~ R-4）

## Summary

按 `specs/spec-001-foundation/rework.md`（来源：`acceptance.md` Result=FAIL 的 Issues 1–9 / Required Rework 1–4）完成第 1 轮返工，未改动已通过验收的行为、阈值与公共契约：

- **R-1（阻塞，Spec 边界条件「多文件输入」）**：`lint` / `clean` / `score` 改为逐文件读取与处理。多文件输入中任一文件不可读或为空时，向 stderr 输出中文错误（含路径与原因）并继续处理其余文件；成功结果照常输出；退出码取最严重值（2 > 1 > 0）；`--json` 保留成功结果并附 `errors` 错误清单。单文件 / stdin 行为保持不变。
- **R-2（阻塞，AC-10）**：`README.md` 英文一行简介 122 → 113 字符（< 120），单行，Banner / 徽章 / 目录 / 语言互链未变。
- **R-3（阻塞，AC-11）**：修正文档与实现的数值 / 命名 / 时机不一致：`docs/detection-rules.md` 与 `docs/research/deepseek.md` 基线数字统一为 `STYLE_PROFILES.deepseek.baseline`（23.8 字 / 0.5% / 88 每千字 / 1.1% / 0.135）；`docs/api.md` 缺密钥改为「创建客户端时同步抛」；`constitution/tech-stack.md` 的 `profiles/` 改为 `profiles.ts`；`docs/providers.md` ChatGPT chat 示例 `max_tokens` 160 → 200；README 两版 `max_output_tokens` → `max_tokens`；修正 README 第 127 行措辞；`docs/api.md` / `docs/architecture.md` 补充多文件失败隔离行为说明。
- **R-4（建议）**：按 rework.md 的决策**保留** `createOpenAICompatibleClient` / `DEFAULT_TIMEOUT_MS` 两个附加导出（不改业务代码），在 `docs/api.md` 增加「扩展导出（保留的附加接口）」说明（签名、用途、稳定性定位）。

测试数量只增不减：**304 → 314**（CLI 43 → 53，新增 10 个多文件失败隔离 / 单文件保持 / `--json` 结构用例），无 skip / only / todo。未修改 `packages/core`、`packages/prompts`、`packages/rewriter` 业务代码、冻结 `types.ts`、根配置、`specs/` 已有文件；未切分支、未 commit / push、未联网、未新增依赖。

## Files Changed

代码（`packages/cli/`，仅多文件失败隔离所需的最小改动）：

| 文件                                     | 说明                                                                                                                                                                                                                                       |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/cli/src/io.ts`                 | `readTextSources` 改为返回 `{ sources, errors }`：无位置参数读 stdin；单来源失败 / 为空仍抛退出码 2 的 `CliError`（保持原行为）；多文件逐文件读取并隔离失败；空输入按逐文件输入错误处理，新增 `TextSourceError` 类型                       |
| `packages/cli/src/commands/lint.ts`      | 逐文件处理；失败写 stderr 后继续；退出码 `errors>0 ? 2 : failed ? 1 : 0`；`summary` / `ok` 计入失败；`--json` 增加 `errors`；文本模式小结追加失败数；无成功结果时不输出结果与小结                                                          |
| `packages/cli/src/commands/clean.ts`     | 逐文件处理；失败写 stderr 后继续；`--json` 增加 `errors`；任一失败时输出带来源标题（避免清洗文本被误认作单文件结果）；退出码失败取 2                                                                                                       |
| `packages/cli/src/commands/score.ts`     | 逐文件处理；失败写 stderr 后继续；`--json` 增加 `errors`；`passed` 表示整体成功（目标全过且无输入失败），与退出码 0 一致；退出码失败取 2                                                                                                   |
| `packages/cli/src/__tests__/cli.test.ts` | 新增 10 个用例：lint `human + missing + ai`（文本 / JSON）、多文件全部不可读、多文件中空文件隔离；clean / score 单文件不存在（stdout 为空）、混合失败（文本 / JSON）；原「多文件逐文件处理」「空 stdin」「单文件不存在」用例保留并加强断言 |

文档 / 治理（只改文档，不改实现阈值、参数与行为）：

| 文件                         | 说明                                                                                                                                                                                |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `README.md`                  | 一行简介缩短为 113 字符；「How It Works」首句措辞改为「generation-time prompt constraints + post-generation deterministic checks」；Providers 表 `max_output_tokens` → `max_tokens` |
| `README.zh-CN.md`            | Providers 表 `max_output_tokens` → `max_tokens`（与请求体字段一致）                                                                                                                 |
| `docs/detection-rules.md`    | 基线表统一为 23.8 字 / 0.5% / 88 每千字 / 1.1% / 0.135，并注明 agent-town 早期口径 4.5% / 0.1388 属旧口径、不采用（不再出现同表两套数字）                                           |
| `docs/research/deepseek.md`  | 第五节实测数据表「改造前」列与 `STYLE_PROFILES` / `decision-002` 对齐，并补充旧口径说明                                                                                             |
| `docs/api.md`                | 「缺少密钥首次调用抛」→「创建客户端时同步抛（不会发起请求）」；新增「扩展导出（保留的附加接口）」说明 R-4；CLI 节补充多文件失败隔离行为与 `errors` 结构                             |
| `docs/providers.md`          | ChatGPT 请求体示例 `max_tokens` 160 → 200（chat 场景实际值）                                                                                                                        |
| `docs/architecture.md`       | CLI `io.ts` 职责补充「多文件读取与失败隔离」                                                                                                                                        |
| `constitution/tech-stack.md` | core 目录树 `profiles/` → `profiles.ts`（与实际文件一致）                                                                                                                           |

本报告：`.ai/prompts/implementation-report-rework.md`。

## Important Decisions

1. **失败隔离只作用于多文件输入**：`readTextSources` 以位置参数个数区分——stdin / 单文件失败仍立即抛 `CliError(2)`，严格保持验收已确认的单文件行为（stdout 为空、stderr 中文错误、退出码 2）；仅多文件时收集失败并继续，符合 R-1 与「单文件 / stdin 行为保持不变」。
2. **空输入与读取失败同属逐文件输入错误**：Spec 空文本边界（退出码 2）在多文件场景下同样可能只影响单个文件；将其纳入同一隔离机制，避免「一个空文件阻断其余文件输出」重新违反「任一失败不影响其他文件输出」。
3. **退出码取最严重值**：各命令按 `2 > 1 > 0` 聚合（lint：输入失败 > AI 腔 / lint error；score：输入失败 > 目标未过）；`--json` 的 `ok` / `passed` 与退出码 0 语义一致。
4. **`--json` 兼容性**：保留原有字段与结构，仅新增 `errors: Array<{ source, message }>`；成功结果不因单文件失败被丢弃，错误同时写入 stderr（JSON 消费者仍可用 stderr 区分）。
5. **clean 文本输出歧义处理**：仅当「恰好 1 条结果且无失败」时按单文件样式直接输出清洗文本；存在失败时改用 `> 源路径` 标题，避免用户把多文件结果误当单文件输出。
6. **文档数值纪律**：基线以 `STYLE_PROFILES.deepseek.baseline` 为唯一事实源；旧口径数字只允许出现在明确标注「旧口径，不采用」的说明中，表格内不得混用。
7. **R-4 保留导出不删代码**：`createOpenAICompatibleClient` / `DEFAULT_TIMEOUT_MS` 与既有客户端共用实现、无破坏，按 rework.md 决策保留并在 `docs/api.md` 说明用途与稳定性定位，避免为对齐文档而删除潜在消费入口。

## Validation

- Risk Level: **S2**（CLI 用户入口行为修正 + 文档一致性；不涉及 core / prompts / rewriter 实现、冻结契约、根配置或网络）。
- Checks Performed（实际运行，Node v24.20.0 / pnpm 12.17.0）：

| 检查                            | 命令 / 方式                                                                                    | 实际结果                                                                                                                                                                     |
| ------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 依赖与锁文件                    | `pnpm install --frozen-lockfile`                                                               | ✅ exit 0（Lockfile is up to date，resolution skipped）                                                                                                                      |
| 类型检查                        | `pnpm typecheck`                                                                               | ✅ exit 0（无输出）                                                                                                                                                          |
| 全量测试                        | `pnpm test`                                                                                    | ✅ **16 files / 314 tests passed / 0 failed / 0 skipped**（返工前 304；新增 10 个 CLI 用例）                                                                                 |
| 格式检查                        | `pnpm format:check`                                                                            | ✅ All matched files use Prettier code style                                                                                                                                 |
| 综合检查                        | `pnpm check`                                                                                   | ✅ exit 0（typecheck + format:check + test）                                                                                                                                 |
| 多文件失败隔离冒烟（lint 文本） | `node packages/cli/src/index.ts lint human.txt missing.txt ai.txt`                             | ✅ exit 2；stdout 含 `[human]`、`[ai]` 两条结果与「共 2 条…失败 1 个输入」小结；stderr 含「无法读取文件：…missing.txt」                                                      |
| 多文件失败隔离冒烟（lint JSON） | 上条加 `--json`                                                                                | ✅ exit 2；`ok=false`、`summary.sources=2`、`results` 两条、`errors` 1 条（source 为 missing 路径）                                                                          |
| 多文件失败隔离冒烟（clean）     | `clean readable.txt missing.txt`（文本 / `--json`）                                            | ✅ exit 2；stdout 保留 `> readable.txt` + 清洗文本「今天有点累」；JSON `results` 1 条 + `errors` 1 条                                                                        |
| 多文件失败隔离冒烟（score）     | `score pass.txt missing.txt fail.txt`（文本 / `--json`）                                       | ✅ exit 2；stdout 两条 `[score]`（目标 PASS / FAIL）；JSON `passed=false`、`results` 1 条、`errors` 1 条                                                                     |
| 多文件全部不可读                | `lint missing-a.txt missing-b.txt`                                                             | ✅ exit 2；stdout 0 字节；stderr 两条「无法读取文件」                                                                                                                        |
| 单文件 / stdin 行为不变         | `lint/clean/score missing.txt`；`printf 嗯 行 \| lint`；`printf **好的** 没问题 \| clean`      | ✅ 单文件缺失均 exit 2、stdout 0 字节；stdin lint exit 0、clean 输出「好的 没问题」                                                                                          |
| eval 三份语料                   | `eval deepseek.jsonl` / `chatgpt.jsonl` / `benchmark.jsonl`（含 `--provider` 过滤与 `--json`） | ✅ 均 exit 0；deepseek 24 条 recall 1.000 / FPR 0.000 / acc 1；chatgpt 22 条 1.000 / 0.000 / 1；benchmark 46 条 1.000 / 0.000 / 1（门槛 ≥0.8 / ≤0.2）                        |
| README 结构与链接               | 简介长度、H2 计数、相对链接存在性脚本                                                          | ✅ 英文简介 113 字符（单行）、中文 62 字符；中英 H2 各 9 个；README / docs / constitution 相对链接 31 条全部可达                                                             |
| 测试质量                        | `grep -rnE '\.(skip\|only\|todo)\(' --include='*.test.ts' packages tests`                      | ✅ 0 命中                                                                                                                                                                    |
| 改动范围                        | mtime + 文件清单核对                                                                           | ✅ 仅 `packages/cli/`（4 个源码 + 1 个测试）、`README*.md`、`docs/` 5 份、`constitution/tech-stack.md`、本报告；未触碰 core / prompts / rewriter / types.ts / 根配置 / specs |

- Result: **PASS（返工范围内）**。R-1 ~ R-4 全部处理完毕；`pnpm check` 全绿；多文件失败隔离按 Spec 边界条件实测通过；eval 门槛未变。
- 说明：`pnpm format:check` 首轮曾命中写作用域外的 `.ai/prompts/task-handoff-rework.md`（协调侧创建的任务交接文件）；已按写作用域边界报告协调 Agent，由协调侧格式化该文件后本项转绿，返工侧未越权修改。

## Known Limitations

1. **语义选择**：多文件中空文件按逐文件失败隔离（stderr 报「输入为空」、退出码 2、其余文件照常输出）。这是对 Spec「任一失败不影响其他文件输出」的合理延伸，已由测试锁定；如后续希望「空文件仅告警不失败」需另立 Spec / Decision。
2. **`readTextSources` 签名变化**：该函数属 CLI 内部 I/O（不经包入口导出，仅 lint / clean / score 使用），不构成公共 API 变更。
3. **`clean` 文本输出格式**：多文件且存在失败时统一使用 `> 路径` 标题；无失败的多文件输出格式与此前一致，未改变已通过验收的单文件 / 全可读多文件行为。
4. **文档旧口径说明保留数字字符串**：`4.5%` / `0.1388` 仅出现在「旧口径，不采用」的说明句中，表格与可核对数值均为实现基线；如验收要求完全不出现旧数字，可再删除该说明（会损失「与 agent-town 原调研口径差异」的留痕）。
5. **未做真实模型 API 联调**：本次返工不涉及网络与密钥；eval 数值基于 fixtures 语料。

## Remaining Questions

1. 无阻塞问题。
2. 多文件中「空文件」是否长期按失败隔离（当前实现）还是仅提示，建议在后续 Spec 中明确；当前实现同时满足「任一失败不影响其他文件输出」与空文本退出码 2 的既有约定。
3. 文档中旧口径数字（4.5% / 0.1388）是否需要从说明句中彻底移除，待验收口径确认。
