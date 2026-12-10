# Implementation Report — sampling（spec-003 真实模型采样与重写效果评估）

## Summary

按 `specs/spec-003-real-data-eval/spec.md` / `plan.md`、`.ai/decisions/decision-006-real-data-eval.md` 与 `.ai/prompts/task-handoff-sampling.md` 实现真实模型采样与「真实输出 → 去 AI 味」前后对比评估：

- **FR-1 客户端自定义请求头**：`HttpClientOptions` 新增可选 `headers`，默认先设置 `Content-Type` / `Authorization`，再按名称大小写不敏感合并自定义头（同名覆盖、不重复发送）；支持 OpenCode Go / DSH 归属头，附 5 个单测与 `docs/providers.md` 说明。
- **FR-2 采样脚本**：新增 `scripts/sample-real.ts`（入口）与 `sample-real-config.ts` / `sample-real-lib.ts`（参数 / 环境变量 / 话题库 / 采样计划 / JSONL / 采样执行）。支持 `--provider` / `--count 1–100` / `--output` / `--header "名称: 值"`（可重复）/ `--rewrite` / `--dry-run` / `--delay-ms` / `--help`；5 场景 × 4 中文话题轮转采样；输出与现有语料兼容的 JSONL（`id / text / label:"ai" / provider / language:"zh" / scene / note`）；退出码 0 / 2 / 3；日志、错误、报告、语料均不含密钥（含服务端回显密钥时的脱敏）。
- **FR-3 重写效果评估**：`--rewrite` 对每条采样结果调用 `rewriteText`（同 provider / scene，maxRetries 1），统计 before / after 的 AI 腔平均分与判定分布、平均句长、短句率、逗号密度、文风评分、lint 通过率、重写次数，以及失败样本数；输出确定性 `reports/real-rewrite.json`、`reports/real-rewrite.md` 与手写零依赖 SVG `docs/assets/eval-real-rewrite.svg`。
- **测试**：新增 52 个测试（4 个 scripts 单测文件 + 1 个集成测试文件），全部使用假 fetch / 假客户端 / 临时目录，不联网、不读真实密钥；另为 rewriter 客户端新增 5 个 headers 相关测试。
- **未运行真实 API**：本 Agent 无密钥，真实采样与 `--rewrite` 由协调 Agent 使用本机环境变量执行（命令见下，不含密钥值）；仓库内真实语料 / 报告 / 图尚未生成，不伪造结果。

模块拆分（单一职责，避免单文件堆叠）：`sample-real-config.ts`（参数 / 环境 / 错误 / 帮助）→ `sample-real-lib.ts`（话题库 / 计划 / JSONL / 采样 / 脱敏）→ `real-rewrite-eval.ts`（指标 / 评估 / 聚合 / 报告数据）→ `real-rewrite-report.ts`（JSON / Markdown / SVG 渲染）→ `sample-real.ts`（CLI 编排、写盘与退出码）。

## Files Changed

新增：

- `scripts/sample-real.ts` — 采样入口：dry-run、创建客户端（apiKey / baseUrl / model / 自定义 headers）、采样、可选重写评估、写语料与报告、退出码映射、进度输出；可进程内测试（`runSampleReal(args, io, deps)`，`isMainModule` 守卫不在 import 时执行主流程）
- `scripts/sample-real-config.ts` — 参数解析与校验（`--header` 名称 token 校验、拒绝换行防头注入、`--count 1–100`、`--delay-ms 0–60000`）、提供方环境变量解析、中文帮助、`SampleRealError`（exit 2/3）
- `scripts/sample-real-lib.ts` — 5 场景话题库、采样计划（场景 / 话题轮转、稳定 id `real-<provider>-<scene>-NN`、按场景 max_tokens、temperature 1.0）、dry-run 文本、JSONL 序列化 / 解析、逐条采样（失败 / 空输出重试一次后 exit 3）、密钥脱敏
- `scripts/real-rewrite-eval.ts` — `measureText`（AI 腔 / 结构 / 文风 / lint）、`evaluateRewrites`（失败样本保留原文、不中断、错误可脱敏）、聚合 before / after 与 delta、`buildRewriteReport`
- `scripts/real-rewrite-report.ts` — 确定性 JSON（按 Prettier 习惯折叠短结构，保证产物通过 `format:check`）、Markdown 汇总 / 明细 / 失败样本 / 复现命令、手写 SVG（深色主题、6 行 before / after 条形、失败说明、脚注；XML 转义、无时间戳 / 随机数 / 绝对路径）
- `scripts/sample-real-config.test.ts`、`scripts/sample-real-lib.test.ts`、`scripts/real-rewrite-eval.test.ts`、`scripts/real-rewrite-report.test.ts` — 40 个单元测试（参数 / 话题与计划 / 采样重试与脱敏 / 指标聚合 / 报告渲染与确定性）
- `tests/integration/sample-real.test.ts` — 入口级集成测试（假 fetch：成功 / 缺密钥 / HTTP 错误重试与脱敏 / dry-run / 写盘失败 / `--rewrite` 报告与确定性 / 失败样本 / 自定义 headers / chatgpt 路径 / delay）

修改：

- `packages/rewriter/src/types.ts` — `HttpClientOptions.headers?: Record<string, string>`（含合并语义与安全说明）
- `packages/rewriter/src/clients/openai-compatible.ts` — 新增并导出 `mergeRequestHeaders`（默认头先、自定义头后、大小写不敏感覆盖），请求使用合并后的 headers
- `packages/rewriter/src/clients/clients.test.ts` — 新增 5 个测试（默认头保留、大小写覆盖且不重复、ChatGPT 路径、错误信息不含自定义头值、`mergeRequestHeaders` 纯函数）
- `docs/providers.md` — 新增「自定义请求头」章节：合并规则、OpenCode Go / DSH 归属头示例、`--header` 使用与安全注意

未修改：`packages/core`、`packages/prompts`、`packages/cli`、README、`eval/`、语料、根 `package.json`（`sample:real` 脚本由协调 Agent 添加）、`specs/` / `constitution/` / `.ai/` 其他文件。未切分支、未 commit / push、未创建子 Agent、未联网。

## Important Decisions

1. **自定义头合并语义**：默认 `Content-Type` / `Authorization` 先设置，自定义头最后合并，头名大小写不敏感（以 `Map` 小写键去重，避免 `Authorization` + `authorization` 同时发送）。因此自定义头可覆盖任何同名默认头（含 Authorization），与 FR-1 一致；文档明确提示不要覆盖 Authorization、不要把密钥放进 headers。
2. **采样不注入去 AI 味契约**：采样系统提示固定为「你是一个乐于助人的 AI 助手。」，user 只给场景化话题；参数固定 temperature 1.0、thinking 关闭、按场景 max_tokens（chat/post/reply 200、long-form 1600、thought 150）。目的是采集模型默认输出，而不是本项目期望的文风；脚本不依赖 prompts 包的提示词构建，避免把契约带进采样。
3. **退出码与失败语义**：参数 / 环境 / 写盘错误 → 2；采样请求错误（含空输出重试一次仍失败）→ 3，且不写 partial 语料；`--rewrite` 中单条重写失败不中断整体、不计入改写后均值并计入 `failedCount`，命令仍返回 0（报告如实记录、stderr 提示失败数）。这样既符合「不伪造成功」，又保证部分失败时报告产物可交付。
4. **重写失败错误文本脱敏**：入口用环境变量中的 API key 构造 `createSecretRedactor`，对采样重试进度、采样错误、重写错误统一脱敏（防端点把请求头 / 密钥回显到响应体后进入日志或报告）；测试用「服务端回显密钥」的假 fetch 与假 rewrite 验证 stdout / stderr / 语料 / 报告均不含密钥。
5. **报告确定性 + Prettier 兼容**：报告不含时间戳 / 随机数 / 运行环境绝对路径，语料展示路径用相对 cwd 的路径；日期来自采样 note（UTC `YYYY-MM-DD`，测试注入固定时钟）。JSON 渲染按 Prettier 的 JSON 排版习惯实现「能单行就单行、超 100 列逐项换行」，Markdown 表格按 CJK 显示宽度对齐；已用真实 Prettier 对「成功 / 部分失败 / 全部失败 / 空样本」四种报告形态实测 `--check` 通过，因此 `reports/` 产物不会破坏 `pnpm format:check`（无需改 `.prettierignore`）。
6. **`--rewrite` 使用本次采样结果（内存）**：不读旧语料，避免「采样 20 条后误覆盖 30 条语料」的隐式行为；协调 Agent 做「30 条语料 + 20 条重写评估」时建议重写运行写独立输出（见 Known Limitations / 命令示例）。
7. **模块拆分**：参数解析与语料 / 采样执行、评估聚合、产物渲染分别成文件，入口只做编排；避免单文件超过千行，便于复用与单测。

## 接口与产物字段

采样 JSONL（与现有语料兼容，字段顺序稳定）：

```json
{
  "id": "real-deepseek-chat-01",
  "text": "……",
  "label": "ai",
  "provider": "deepseek",
  "language": "zh",
  "scene": "chat",
  "note": "real model sampling · deepseek-v4.1-flash · 2026-12-10"
}
```

`reports/real-rewrite.json` 结构（确定性，无时间戳）：

- `schemaVersion`：1
- `source`：`corpus`（相对路径）/ `provider` / `model` / `note` / `packVersion` / `sampleCount` / `evaluatedCount` / `failedCount`
- `summary.before` / `summary.after`：`avgAiScore`、`verdictCounts`（human / mild / ai）、`avgSentenceLength`、`avgShortSentenceRatio`、`avgCommasPerKilo`、`avgStyleScore`、`lintPassRate`、`lintPassedCount`；after 额外 `avgAttempts`、`avgStyleRetries`、`retriedCount`、`changedCount`、`cleanedCount`
- `summary.delta`：after − before（AI 分 / 句长 / 逗号密度负值表示改善；无成功样本时全 0）
- `samples[]`：每条 `id` / `scene` / `before` 指标 / `after` 指标或 `null` / `changed` / `attempts` / `styleRetries` / `cleaned` / `packVersion` / `failed` / `error`

`reports/real-rewrite.md`：来源、汇总表、样本明细、失败样本（如有）、复现命令与退出码说明。
`docs/assets/eval-real-rewrite.svg`：标题区（模型 / 样本量 / 改写前后判定分布）+ 6 行 before / after 对比条形（AI 分、平均句长、短句率、逗号密度、文风评分、lint 通过率）+ 失败说明 + 生成命令脚注，1040×620、深色主题、XML 转义。

## Validation

- Risk Level: **S2**（多包小改 + 新脚本 / 新报告格式 + 外部 HTTP 客户端配置；不涉及数据库 / 认证 / 冻结契约 / 公共 API 兼容性破坏）
- Checks Performed（实际执行，均为真实结果）：
  - `pnpm typecheck` → 通过（tsc --noEmit，无错误；`scripts/**/*.ts` 已由协调侧纳入 tsconfig include）。
  - `pnpm test` → **27 个测试文件、449 个测试全部通过**；其中本任务新增 52 个：`scripts/sample-real-config.test.ts` 9 + `scripts/sample-real-lib.test.ts` 15 + `scripts/real-rewrite-eval.test.ts` 7 + `scripts/real-rewrite-report.test.ts` 9 + `tests/integration/sample-real.test.ts` 12；rewriter 客户端测试 20 个（含新增 5 个 headers 测试）。测试数量只增不减。
  - `pnpm format:check` → 全仓库通过（`docs/providers.md` 与全部新增文件已格式化）。
  - `pnpm check`（typecheck + format:check + test）→ 退出码 0。
  - `node scripts/sample-real.ts --help` / `pnpm sample:real --dry-run --count 2` / `node scripts/sample-real.ts --dry-run --count 3` → 退出码 0；dry-run 输出采样条数、场景话题、输出路径，请求头只显示名称不显示值，未读取密钥、未发起请求。
  - 缺密钥路径：`node scripts/sample-real.ts --count 1 --output /tmp/should-not-run.jsonl` → 退出码 2、中文提示 `DEEPSEEK_API_KEY`、未发起请求、未写文件。
  - 非法参数路径：`--count 0` / `--provider gemini` / `--header` 缺冒号、空值、换行 → 退出码 2，错误信息不回显 header 值。
  - 假 fetch / 假客户端测试：采样成功（JSONL 字段 / note / 自定义头与 Bearer 鉴权 / 进度输出）、HTTP 500 重试 1 次后 exit 3 且响应体回显的密钥被脱敏、写盘失败 exit 2、`--delay-ms` 只在请求之间等待、`--rewrite` 生成三份报告且同一输入两次运行字节一致、重写失败样本 `after=null` / `failedCount` / `delta` 如实记录、chatgpt 环境变量路径。
  - 报告渲染 Prettier 实测：用真实 `prettier --config .prettierrc.json --check` 检查「成功 + 1 条失败」「全部失败」「空样本」三种合成报告 JSON / Markdown，全部通过；SVG 以脚本断言 `<svg …>` / `</svg>` 骨架、XML 实体转义、无 `NaN` / `undefined`、两次渲染字节一致。
  - 未运行真实 API / 未读取真实密钥：测试全部为假 fetch / 假客户端 + 临时目录；仓库内未写入 `tests/fixtures/corpus/real/`、`reports/real-rewrite.*`、`docs/assets/eval-real-rewrite.svg`（由协调 Agent 真实运行生成）。
- Result: 通过（本任务范围内功能、测试与文档验证均通过；真实模型运行由协调 Agent 执行）。

## 真实运行命令示例（不含密钥值）

```bash
# 1) 采样 30 条（DeepSeek 经 OpenCode Go / DSH 兼容端点；密钥来自本机环境变量，不写入仓库）
pnpm sample:real --provider deepseek --count 30 \
  --output tests/fixtures/corpus/real/deepseek-sampled.jsonl \
  --header "x-opencode-session: <本机会话 uuid>" \
  --header "x-deepseek-harness-session-id: <本机会话 uuid>" \
  --header "User-Agent: deepseek-harness/<version> (+https://github.com/deepseek-ai/deepseek-harness)"

# 2) 重写评估 20 条：注意写独立输出，避免覆盖上面的 30 条语料
pnpm sample:real --provider deepseek --count 20 --rewrite \
  --output tests/fixtures/corpus/real/deepseek-sampled-rewrite.jsonl

# 产物：reports/real-rewrite.json、reports/real-rewrite.md、docs/assets/eval-real-rewrite.svg
# 若尚未添加根脚本，等价命令为：
# node --env-file-if-exists=.env scripts/sample-real.ts --provider deepseek ...
```

- 退出码：`0` 成功（`--rewrite` 部分失败也是 0，失败数写入报告）；`2` 参数 / 环境配置 / 写盘错误；`3` 采样请求错误（HTTP 非 2xx / 超时 / 网络 / 空输出重试后仍失败）。
- 无环境变量时 `--dry-run` 可直接运行，不需要密钥、不联网。

## Known Limitations

1. **真实运行与产物未由本 Agent 生成**：无密钥，未调用真实 API；`tests/fixtures/corpus/real/deepseek-sampled.jsonl`、`reports/real-rewrite.*`、`docs/assets/eval-real-rewrite.svg` 需协调 Agent 按上面命令实际运行生成。脚本的真实端点行为（OpenCode Go 归属头是否被接受、超时 / 限流）只能在真实运行时确认。
2. **`--rewrite` 会重新采样并覆盖 `--output`**：`--rewrite` 按「本次采样结果」评估（不读旧语料）。协调侧若要保留 30 条语料，重写评估运行需用独立输出路径（见上），否则 30 条会被 20 条覆盖。
3. **重写部分失败仍 exit 0**：这是有意的「不伪造成功但产物可交付」语义，失败数在 stderr、报告 `source.failedCount` 与 `samples[].error` 中如实记录；验收时请检查报告失败数而非只看退出码。
4. **note 日期为 UTC 日期**：`formatSamplingDate` 用 `toISOString().slice(0, 10)`，北京时间凌晨采样可能显示前一 UTC 日期；报告与语料均记录该日期，不影响评测。
5. **重试策略简单**：任意请求错误（含超时）重试 1 次、无指数退避；这是按 plan 的成本 / 复杂度取舍，端点大面积故障时会较快返回 exit 3（不伪造数据）。
6. **自定义头完全覆盖同名默认头**：包括 `Authorization`（FR-1 语义）；误传敏感头会进入请求，但不会进入日志 / 报告 / 语料。`--header` 值不打印（dry-run 只显示名称）。
7. **JSON 渲染器只针对报告结构实现 Prettier 兼容排版**：若后续给报告新增非常规嵌套（例如「对象数组在单行内放得下」等边界），需重新用 Prettier 校验；当前四种形态已实测通过。
8. **采样样本量与统计置信度**：30 条真实样本只能作方向性证据；README / 报告应注明模型、日期、样本量，不承诺重采完全一致（decision-006）。
9. **根 `pnpm sample:real` 脚本由协调 Agent 添加**：本 Agent 未修改根 `package.json`；脚本定义建议为 `node --env-file-if-exists=.env scripts/sample-real.ts`，已由协调侧确认添加。
10. **ChatGPT 真实采样未执行**：脚本 `--provider chatgpt` 代码路径与测试已就绪，但本环境 OpenAI 不可达且无密钥；不展示未采样结果。

## Remaining Questions

- 无阻塞问题。建议协调 Agent 集成时：① 先 `pnpm sample:real --dry-run --count 5` 核对计划；② 用本机 `DEEPSEEK_*` 环境变量执行采样 30 条（保留 `tests/fixtures/corpus/real/deepseek-sampled.jsonl`）；③ 用独立输出执行 `--rewrite` 20 条并审阅 `reports/real-rewrite.md` / SVG 与失败数；④ 若真实运行中端点返回额外归属头要求，通过 `--header` 追加即可，无需改代码。
