# Task Handoff — pipeline-cli：重写管线、CLI、语料与集成测试

## Role

Implementation

## Goal

在 `packages/rewriter/`、`packages/cli/`、`tests/fixtures/corpus/`、`tests/integration/` 内实现 `@remove-ai-feel/rewriter` 与 `@remove-ai-feel/cli`：可注入的 DeepSeek / ChatGPT 客户端、`generateStyled` / `rewriteText` 管线（清洗 → 检测 → 最多一次重写）、七个 CLI 命令、标注语料与跨包集成测试。共享任务：`task-3`（开始前 `team_task_list` → `team_task_get task-3` → claim；依赖 task-1、task-2 已完成）。

## Context

`remove-ai-feel` 是新初始化的去 AI 味工具包。core 提供检测 / 清洗 / 指标 / lint，prompts 提供按提供方拆分的提示词包；本任务把它们串成可用管线与命令行，并用标注语料验证检测效果。重要决策：`.ai/decisions/decision-001-tech-stack-and-monorepo.md`、`decision-004-rewrite-once-pipeline.md`。

前置状态：core 与 prompts 已由前置任务实施完成（公共 API 见 plan.md），本任务开始前先阅读两包当前 `src/index.ts` 与实现，不要修改它们。

## Project Mode

NEW

## Spec

- `specs/spec-001-foundation/spec.md`（FR-7 ~ FR-10、边界条件、AC-6 ~ AC-9、AC-13）
- `specs/spec-001-foundation/plan.md`（「rewriter」「cli」「测试计划」及公共接口契约）
- 依赖契约：`packages/core/src/types.ts`、`packages/prompts/src/types.ts`（只读）；`packages/rewriter/src/types.ts` 由本任务创建。

## Relevant Files

必读：`AGENTS.md`、`constitution/mission.md`、`constitution/tech-stack.md`、`.ai/rules/`、本交接、上述 Spec/Decision、`packages/core/src/index.ts` 与实现、`packages/prompts/src/index.ts` 与实现、根 `package.json` / `tsconfig.json` / `vitest.config.ts`。

参考实现：`/Users/yang/project/agent-town/apps/server/src/llm/provider.ts`（重写逻辑参考）、`apps/server/src/llm/__tests__/provider.test.ts`、`/Users/yang/project/agent-town/scripts/eval-style.mts`（评测输出思路）。

预计新建（写作用域内）：

```text
packages/rewriter/src/{types,config,pipeline,index}.ts
packages/rewriter/src/clients/{openai-compatible,deepseek,chatgpt,index}.ts
packages/rewriter/src/**/*.test.ts
packages/cli/src/{index,cli,io}.ts
packages/cli/src/commands/{lint,clean,score,prompt,providers,eval,rewrite}.ts
packages/cli/src/__tests__/*.test.ts
tests/fixtures/corpus/{deepseek,chatgpt,benchmark}.jsonl
tests/integration/{pipeline,cli,corpus}.test.ts
```

## Scope

- 可写：`packages/rewriter/`、`packages/cli/`、`tests/fixtures/`、`tests/integration/`。
- 可写：`.ai/prompts/implementation-report-pipeline-cli.md`。
- 只读：`packages/core/`、`packages/prompts/`、根配置、`docs/`、`constitution/`、`specs/`、`.ai/` 其他文件。

## Out of Scope

- 不修改 core / prompts 的代码或冻结契约（发现其 bug 时报告协调 Agent，不在本任务擅自修改）。
- 不修改根配置、README、docs、CI、Git。
- 不发起真实网络请求；不调用真实模型 API；不新增运行时依赖；不 commit / push。

## Constraints

- TypeScript 7 严格模式、ESM、Node 24 原生 TS：只用可擦除语法，禁止 enum / namespace / 参数属性；相对导入带 `.ts` 扩展名；类型导入用 `import type`。
- 零运行时依赖：HTTP 用全局 `fetch`（可注入 `fetchImpl`），参数解析用 `node:util` 的 `parseArgs`，文件 / 路径用 `node:fs` / `node:path`。
- 公共 API 严格按 plan.md「`@remove-ai-feel/rewriter` 导出」「`@remove-ai-feel/cli` 导出」；`packages/rewriter/src/types.ts` 自行定义并保持稳定。
- 管线细节：
  - 客户端：POST `${baseUrl}/chat/completions`，头部 `Authorization: Bearer <key>`、`Content-Type: application/json`；body 为 `{ model, messages: [{role:'system',content:system},{role:'user',content:user}], stream:false, ...映射参数 }`。
  - DeepSeek 映射 `temperature`、`max_tokens`；不发送 `top_p` / `frequency_penalty` / `presence_penalty`；thinking 关闭不发送 thinking 字段（notes 说明）。
  - ChatGPT 映射 `reasoning_effort`、`verbosity`、`max_tokens`；不发送 `temperature`。
  - 超时用 `AbortSignal.timeout`（默认 30000ms），abort → `LlmTimeoutError`；非 2xx → `LlmRequestError`（含 status，响应文本截断 500 字）；缺 key → `ProviderConfigError`（提示对应环境变量名，错误信息不得含密钥）。
  - `generateStyled`：buildHumanizePrompt → client.complete → cleanOutbound → detectAiFlavor + lintSpeech（阈值用 `resolveLintLimits(scene, constraints)`）→ 有 error 且 `styleRetries < maxRetries`（默认 1）时用 buildRewritePrompt 再调用一次；`text` 取清洗后非空文本，空则回退 raw；`attempts` / `styleRetries = attempts - 1` / `issues` 为最后一次检测；返回 `prompt`、`packVersion`、`model`、`usage`。
  - `rewriteText`：先对输入文本检测得到 issues，再走改写提示词循环；其余同上。
- CLI 细节（严格按 Spec FR-9）：
  - `runCli(argv, io?)`；`io` 默认 `process.stdout.write` / `process.stderr.write` / 读取 `process.stdin`；测试注入字符串收集器。
  - 命令：`providers`、`prompt`、`lint`、`clean`、`score`、`eval`、`rewrite`；全局 `--help` / `-h`、`--version` / `-V`；每个命令支持 `--json`（rewrite 也支持）。
  - 退出码：0 成功；1 检测到 AI 味 / 目标未过 / 准确率不足；2 参数、文件、配置错误；3 模型请求错误（HTTP / 超时 / 网络）。
  - `lint` 无位置参数时读 stdin；有文件时逐文件处理；有 `verdict !== 'human'` 或 error issue → 退出码 1。`clean` 输出清洗文本。`score` 输出指标 + styleScore + 目标检查，未全过 → 1。`prompt` 输出 system / user / parameters（文本以分隔标题展示）。`providers` 输出两包元信息、默认模型、环境变量、场景参数。`eval <corpus.jsonl>` 校验 JSONL（`{id,text,label:'ai'|'human',provider?,language?,scene?,note?}`），输出混淆矩阵 / accuracy / AI 与 human 平均分，默认 `--min-accuracy 0.8`，不足 → 1，语料非法 → 2。`rewrite` 支持 `--dry-run`（打印提示词与请求体预览，不建客户端 / 不联网）；真实调用 stdout 只输出最终文本、stderr 输出元数据；`--json` 时 stdout 输出完整结果。
- 语料要求：三份 JSONL，每份 human / ai 各 ≥10 条（chatgpt 侧重英文，deepseek 侧重中文，benchmark 合并并保证 id 唯一）；AI 类样本覆盖已知 AI 腔（总结腔、客服腔、书面连接词、不是…而是…、英文 delve / In conclusion / Certainly 等），human 类为自然口语 / 书面文本。语料质量直接决定 AC-2 / AC-9，必须真实可检出（AI 检出率 ≥80%、human 误判率 ≤20%）。
- 集成测试：`tests/integration/pipeline.test.ts`（假客户端先 AI 后人类 → attempts=2/styleRetries=1/最终人类；首次达标不重写；连续失败返回最后结果；客户端异常上抛；dry-run 请求体映射）、`tests/integration/cli.test.ts`（runCli 进程内：lint/score/clean/prompt/providers/eval/rewrite --dry-run、退出码、--json）、`tests/integration/corpus.test.ts`（三份语料 eval 准确率门槛）。
- 根 `pnpm test` 必须全绿（含 core / prompts 已有测试）；`pnpm typecheck` 必须通过（根 tsconfig 已包含全部 packages 与 tests）。

## Acceptance Criteria

- [ ] `pnpm typecheck` 通过；`pnpm test` 全绿、无 skip / only；`pnpm format:check` 通过。
- [ ] rewriter 公共 API 完整可用；客户端请求映射、错误类型、密钥不泄露均有假 fetch 测试。
- [ ] 管线重写语义与元数据完全符合 decision-004；测试覆盖 attempts / styleRetries / issues / clean / 不重试分支。
- [ ] 七个 CLI 命令可运行（进程内测试 + 手工冒烟），退出码 0/1/2/3 与 `--json` 经断言。
- [ ] 三份语料通过 eval 校验；AI 类检出率 ≥80%、人类类误判率 ≤20%；`eval --provider` 分组输出。
- [ ] 不修改 core / prompts / 根配置 / 文档 / Agent 结构；不新增依赖、不联网、无密钥。
- [ ] 实施报告写入 `.ai/prompts/implementation-report-pipeline-cli.md`。

## Commands

```bash
pnpm typecheck
pnpm exec vitest run packages/rewriter packages/cli tests/integration
pnpm test
pnpm format:check
node --env-file-if-exists=.env packages/cli/src/index.ts --help
node packages/cli/src/index.ts lint tests/fixtures/corpus/deepseek.jsonl --json
node packages/cli/src/index.ts eval tests/fixtures/corpus/benchmark.jsonl --provider deepseek
node packages/cli/src/index.ts rewrite --provider deepseek --dry-run
```

## Expected Output

最终消息返回 `# Implementation Report`：Summary / Files Changed / Important Decisions / Validation（Risk Level: S3，实际命令与结果，含 `pnpm test` 数量）/ Known Limitations / Remaining Questions。说明 CLI 冒烟实际输出、语料统计与 eval 指标、是否修改了范围外文件。无法完成时如实报告，不得伪造通过。
