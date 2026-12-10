# Task Handoff — sampling：真实模型采样脚本与重写效果评估

## Role

Implementation

## Goal

实现可一键运行的真实模型采样脚本与「真实输出 → 去 AI 味」前后对比评估：rewriter 客户端支持自定义请求头；`scripts/sample-real.ts` 从环境变量读取密钥、按话题批量采样、写 JSONL；`--rewrite` 调用本项目 `rewriteText` 并输出 before/after 报告与 SVG。共享任务：`task-10`（开始前 claim）。

## Context

`remove-ai-feel` 的 benchmark 目前只评测人工构造语料，用户要求用真实模型采样并继续测试。本环境可经 OpenCode Go（DeepSeek 模型）调用真实模型，但该端点需要 DSH 归属请求头；OpenAI 不可达。客户端增加通用 `headers` 即可支持。真实采样运行由协调 Agent 在脚本完成后使用本机环境变量执行（你没有密钥，不要尝试真实调用或打印密钥）。

## Project Mode

NEW

## Spec

- `specs/spec-003-real-data-eval/spec.md`（FR-1 ~ FR-3、边界条件、AC-1 ~ AC-3）
- `specs/spec-003-real-data-eval/plan.md`（真实采样设计、接口约定、测试计划）
- `.ai/decisions/decision-006-real-data-eval.md`

## Relevant Files

必读：`AGENTS.md`、`constitution/tech-stack.md`、`.ai/rules/`、上述 Spec / Plan / Decision、`.ai/prompts/task-handoff-sampling.md`、现有 `packages/rewriter/src/{types,config,pipeline}.ts`、`packages/rewriter/src/clients/*.ts` 与测试、`packages/core` 的 `detectAiFlavor` / `structureMetrics` / `styleScore`、`packages/prompts` 的 `buildHumanizePrompt` / `resolveLintLimits`、`docs/providers.md`。

## Scope

可写：

- `packages/rewriter/src/`（仅 `HttpClientOptions.headers` 与请求头合并，及其测试）
- `scripts/`（新建 `sample-real.ts`，可按需拆 `sample-real-lib.ts` 与测试）
- `tests/integration/`（仅新增采样 / 重写评估相关测试）
- `docs/providers.md`（补充自定义 headers / OpenCode Go 归属头 / 安全说明）
- `.ai/prompts/implementation-report-sampling.md`

只读：core / prompts / 其他 package、README、eval 配置、语料、根 `package.json`（npm 脚本由协调 Agent 添加）、specs / constitution / .ai 其他文件。**不得修改根 package.json**（避免与其他并行任务冲突）。

## Out of Scope

- 不运行真实模型调用（无密钥；协调 Agent 负责）；不联网测试；不新增依赖。
- 不修改 benchmark / CLI / 语料；不 commit / push / 切分支；不创建子 Agent。

## Constraints

- 技术约束：Node ≥24 原生 TS、ESM、`erasableSyntaxOnly`、相对导入 `.ts`、零运行时依赖、中文注释与错误。
- FR-1 客户端：`HttpClientOptions` 增加 `headers?: Record<string, string>`；合并进 fetch headers，允许覆盖默认 `User-Agent` 等，但不得让自定义 header 意外删除 Authorization / Content-Type（默认先设置、自定义后覆盖）。`createOpenAICompatibleClient` / `createDeepSeekClient` / `createChatGPTClient` 与 `buildRequestBody` 行为不变。补测试：自定义头出现、覆盖同名默认头、无 headers 时行为不变。
- FR-2 脚本 `scripts/sample-real.ts`：
  - 参数：`--provider deepseek|chatgpt`（默认 deepseek）、`--count 1..100`（默认 20）、`--output <path>`（默认 `tests/fixtures/corpus/real/deepseek-sampled.jsonl`）、`--header "name: value"`（可重复）、`--rewrite`、`--dry-run`、`--delay-ms`（默认 200，控制请求间隔）、`--help`。
  - 环境变量：`DEEPSEEK_API_KEY` / `DEEPSEEK_BASE_URL` / `DEEPSEEK_MODEL`（chatgpt 用 `OPENAI_*`）；缺 key / base URL / model → exit 2 中文提示，不发起请求。
  - 话题库：5 场景（chat / post / reply / long-form / thought）各 ≥4 个中文话题（如「向朋友解释为什么最近总加班」「给刚搬家的同事发一条动态」等），按场景轮转选取 count 条；system prompt 为普通「乐于助人的 AI 助手」，**不注入去 AI 味契约**（要采样模型默认风格），temperature 1.0，max_tokens 按场景（chat/post/reply/thought 短，long-form 长）。
  - 输出 JSONL：`{ id, text, label:"ai", provider, language:"zh", scene, note }`；note 形如 `"real model sampling · deepseek-v4.1-flash · 2026-12-10"`，不含密钥；id 稳定（如 `real-deepseek-chat-01`）；目录自动创建。
  - `--dry-run`：打印将采样的条数 / 话题 / 是否 rewrite，不读密钥、不联网、exit 0。
  - HTTP / 超时错误：exit 3，中文错误（不含 key）；写盘错误 exit 2。日志不打印 Authorization 或密钥。
- FR-3 `--rewrite`：
  - 对每条采样结果调用 `rewriteText`（同 provider、scene、language zh、maxRetries 1）；记录 before / after 的 `detectAiFlavor` 分数与判定、`structureMetrics([text])` 关键指标（avgSentenceLength / shortSentenceRatio / commasPerKilo）、`styleScore`、lint error 数、`attempts` / `styleRetries`；失败样本计数并保留原文。
  - 聚合输出 `reports/real-rewrite.json`（确定性、无时间戳）与 `reports/real-rewrite.md`；生成 `docs/assets/eval-real-rewrite.svg`（手写 SVG，深色主题，展示 before/after 平均 AI 分、平均句长、短句率、逗号密度、lint 通过率等，文本 XML 转义、无随机值）。
  - 测试用假客户端 / 假 fetch 覆盖聚合计算（before/after 均值、通过率、失败计数）与写盘路径；不真实调用 API。
- 不在日志 / 报告 / 测试快照中出现密钥；`--header` 只用于非密钥头（如 DSH 归属头）。
- 测试不联网；真实采样运行由协调 Agent 执行（命令示例写入文档 / 报告即可）。

## Acceptance Criteria

- [ ] `packages/rewriter` 客户端 `headers` 生效且有测试；既有客户端测试保持通过。
- [ ] `node scripts/sample-real.ts --dry-run` 不联网、无需密钥、exit 0；缺 key 路径 exit 2；假 fetch 成功 / HTTP 错误 / 计数上限 / header 解析有测试；输出不含密钥。
- [ ] `--rewrite` 的聚合与报告 / SVG 生成有测试；报告字段满足 plan（before/after 指标、lint 通过率、失败数）。
- [ ] `pnpm typecheck`、`pnpm test`、`pnpm format:check` 全绿；测试数量只增不减；无新增依赖。
- [ ] `docs/providers.md` 补充自定义 headers / OpenCode Go 归属头 / 安全注意。
- [ ] 实施报告写入 `.ai/prompts/implementation-report-sampling.md`，如实记录验证命令与结果。

## Commands

```bash
pnpm typecheck
pnpm test
pnpm format:check
node scripts/sample-real.ts --help
node scripts/sample-real.ts --dry-run --count 5
node scripts/sample-real.ts --provider deepseek --count 1 --dry-run
# 缺密钥路径（无 DEEPSEEK_API_KEY 时应 exit 2）
node scripts/sample-real.ts --count 1 --output /tmp/should-not-run.jsonl --dry-run
# 假 fetch / 假客户端测试由 vitest 覆盖
```

## Expected Output

最终消息返回 `# Implementation Report`（Summary / Files Changed / Important Decisions / Validation（Risk Level S2，实际命令与结果）/ Known Limitations / Remaining Questions），说明脚本参数、真实运行命令示例（不包含密钥值）、报告与 SVG 字段；然后 `team_task_update` 将 task-10 标记 complete。不得运行真实 API、不得伪造结果。
