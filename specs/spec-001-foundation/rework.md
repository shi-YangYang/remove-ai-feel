# Rework — spec-001 Foundation（第 1 轮验收 FAIL 后）

## 来源

- 独立验收报告：`specs/spec-001-foundation/acceptance.md`（Result FAIL，2026-12-10）
- 验收报告：`.ai/prompts/implementation-report-acceptance.md`
- 验收任务：`task-4`；返工任务：`task-5`；复验任务：`task-6`

## 返工目标

### R-1（阻塞，Spec 边界条件 · 多文件输入）逐文件处理与失败隔离

- 现状：`lint` / `clean` / `score` 在 `packages/cli/src/io.ts` 的 `readTextSources` 中整体读取全部文件，任一文件不可读即抛 `CliError(2)` 并终止，可读文件无任何输出；违反 Spec「多文件输入：逐文件处理，任一失败不影响其他文件输出，最终退出码取最严重值」。
- 要求：
  - `lint` / `clean` / `score` 对每个输入文件独立读取与处理：不可读文件向 stderr 输出中文错误（含路径与原因）并继续处理其余文件；
  - 最终退出码取最严重值（2 > 1 > 0）；`--json` 输出保留成功结果并附带错误清单，不因单文件失败丢弃其余结果；
  - 单文件 / stdin 行为保持不变；
  - 补测试：`human.txt + missing.txt + ai.txt` → stdout 含两条成功结果、stderr 含「无法读取文件」、exit 2；「全部可读」原用例保留；`--json` 结构断言。
- 影响文件：`packages/cli/src/io.ts`、`packages/cli/src/commands/{lint,clean,score}.ts`、`packages/cli/src/__tests__/cli.test.ts`（必要时 `args.ts`）。
- 对应 AC：Spec 边界条件；AC-14。

### R-2（阻塞，AC-10）README 英文简介长度

- 现状：`README.md` 第 10 行英文一行简介 122 字符，超过 Standard Readme / AGENTS.md 23.3「少于 120 个字符」。
- 要求：缩短到 <120 字符且保持单行；例如 `Prompt packs, deterministic detection, cleanup and one-shot rewriting that make DeepSeek and ChatGPT sound human.`（113 字符）。不破坏 Banner、徽章行、目录锚点、语言互链。
- 影响文件：`README.md`。
- 对应 AC：AC-10。

### R-3（阻塞，AC-11）文档与实现一致性

- `docs/detection-rules.md`：基线表问句率 `4.5%（旧口径）`、相似度 `0.1388` 与 `STYLE_PROFILES.deepseek.baseline`（0.011 / 0.135）不一致；与 agent-town 原调研口径差异需说明，不得让同一表内数字互相矛盾。
- `docs/research/deepseek.md` 第五节实测数据表与 `decision-002` / `STYLE_PROFILES` 基线数字（1.1% / 0.135）不一致。
- `docs/api.md`：缺密钥「首次调用」抛 `ProviderConfigError` 与实现（创建客户端时同步抛出、fetch 未被调用）不一致。
- `constitution/tech-stack.md`：core 画像写作 `profiles/` 目录，实际为 `packages/core/src/profiles.ts`。
- `docs/providers.md`：ChatGPT 请求体示例 `max_tokens: 160`，实际 chat 场景为 200。
- `README.md` / `README.zh-CN.md`：表格中使用 `max_output_tokens` 命名，实际请求体字段为 `max_tokens`；`README.md` 第 127 行「generation-time and generation-time-independent layers」措辞不清需修正。
- 要求：只改文档，不改实现阈值、参数与行为；跨文档数字统一（以 `STYLE_PROFILES` 与实现为准）；同步修正 `docs/api.md` 中的额外导出说明（见 R-4）。
- 影响文件：`docs/detection-rules.md`、`docs/research/deepseek.md`、`docs/api.md`、`docs/providers.md`、`constitution/tech-stack.md`、`README.md`、`README.zh-CN.md`。
- 对应 AC：AC-11。

### R-4（建议，随返工处理）rewriter 额外导出与测试缺口

- `packages/rewriter/src/index.ts` 额外导出 `createOpenAICompatibleClient` / `DEFAULT_TIMEOUT_MS`，不在 plan.md 冻结契约与 `docs/api.md` 中。
- 选择：**保留导出并在 `docs/api.md` 记录**（对扩展提供方有用，且删除会破坏潜在消费）；不新增业务代码。
- 测试缺口（多文件失败隔离）由 R-1 覆盖。

## 非目标

- 不改变 core / prompts / rewriter / CLI 已通过验收的行为、阈值、文案与公共契约（除 R-1 的失败隔离与 R-4 的文档说明）。
- 不修改冻结契约 `packages/*/src/types.ts`。
- 不执行 commit / push，不切换分支。
- 不做真实模型 API 联调。

## 验证要求

- `pnpm typecheck`、`pnpm test`、`pnpm format:check`、`pnpm check` 全部通过；测试数量只增不减。
- CLI 冒烟：多文件含不可读文件 → stderr 报错、stdout 保留其余结果、exit 2；单文件 / stdin 行为不变；`--json` 结构可解析。
- `eval` 三份语料仍为 recall ≥ 0.8、FPR ≤ 0.2（当前 1.0 / 0.0）。
- 文档改动后本地链接仍可达；README 简介 <120 字符；中英 README 章节与命令一致。

## 完成标准

- 上述 R-1 ~ R-3 全部完成，R-4 处理完毕；实施报告写入 `.ai/prompts/implementation-report-rework.md`。
- 由**新的独立验收 Agent**（不可复用上一轮验收 Agent）按 Spec AC-1 ~ AC-14 复验；PASS 后更新 `specs/spec-001-foundation/acceptance.md` 为复验结果。
