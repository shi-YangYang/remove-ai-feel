# 架构 — remove-ai-feel

## 目标

把「去 AI 味」拆成可组合、可测试、可回归的四层：**核心引擎（确定性判断）→ 提示词包（生成方向）→ 重写管线（串联与纠错）→ 命令行（用户入口）**。DeepSeek 与 ChatGPT 的差异集中在提示词包层，其余层共享。

## 分层与依赖方向

```text
packages/cli         用户入口：参数解析、文件 / stdin、输出格式、退出码
      │
      ▼
packages/rewriter    管线：构建提示词 → 调用模型 → 清洗 → 检测 → 最多一次重写
      │  └──────────────► packages/prompts   提供方提示词包（按 provider 分目录）
      │                         │
      ▼                         ▼
packages/core        检测 / 清洗 / 结构指标 / 评分 / lint（纯函数、零依赖）
```

依赖方向严格单向：`cli → rewriter → prompts → core`，core 不依赖任何包；prompts 只依赖 core 的类型；rewriter 依赖 core + prompts；cli 依赖三者。不存在反向依赖或循环依赖。

## package 职责

### `@remove-ai-feel/core`

| 目录               | 职责                                                                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/types.ts`     | 公共类型契约（冻结）：ProviderId / StyleScene / AiTellRule / AiFlavorResult / StructureMetrics / StyleProfile / LintIssue 等                |
| `src/constants.ts` | `PROVIDER_IDS` / `STYLE_SCENES` / `TEXT_LANGUAGES`                                                                                          |
| `src/detect/`      | 中文规则（≥20 条，迁移自 agent-town）、英文规则（≥14 条）、合并规则表、语言判定、引号豁免、密度归一化、`detectAiFlavor`                     |
| `src/clean/`       | `cleanOutbound`：Markdown / emoji / 整行旁白 / 括注 / 客服套话 / 英文助手开场收尾 / 句末句号 / 包裹引号；空结果返回空串由调用方回退         |
| `src/metrics/`     | `splitSentences`、`structureMetrics`（中英双语口径）、`charBigramCosine`、`averagePairwiseSimilarity`、`styleScore`、`evaluateStyleTargets` |
| `src/profiles.ts`  | `STYLE_PROFILES`：deepseek（含实测基线与目标）、chatgpt（初始目标，基线待标定）、检测阈值与 notes                                           |
| `src/lint/`        | `lintSpeech`（单条）、`lintConversation`（批次结构检查）、`needsStyleRetry`                                                                 |

设计原则：纯函数、可复现、零 token、零第三方依赖；规则命中与分数只依赖输入文本与选项，不读环境变量、不访问网络。

### `@remove-ai-feel/prompts`

| 目录                      | 职责                                                                                                                             |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `src/types.ts`            | 公共类型契约（冻结）：HumanizePromptRequest / BuiltPrompt / ProviderParameters / PromptPack / SceneDefaults / SceneLintLimits 等 |
| `src/shared/`             | 场景默认值 `SCENE_DEFAULTS`、`resolveConstraints`、`resolveLintLimits`、提示词片段拼装工具                                       |
| `src/providers/deepseek/` | DeepSeek 专属：契约（中英）、反模式（中英）、参数、`build` / `buildRewrite`                                                      |
| `src/providers/chatgpt/`  | ChatGPT 专属：契约（中英）、反模式（中英）、参数、`build` / `buildRewrite`                                                       |
| `src/registry.ts`         | `PROMPT_PACKS` 注册表、`getPromptPack`、`listPromptPacks`、`buildHumanizePrompt`、`buildRewritePrompt`                           |

提供方实现 `PromptPack` 接口（`meta / parametersFor / build / buildRewrite`）；新增提供方只需新增一个目录并在注册表登记。共享代码只放与提供方无关的拼装逻辑。

### `@remove-ai-feel/rewriter`

| 目录              | 职责                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| `src/types.ts`    | `LlmClient` / `LlmRequest` / `LlmResponse` / `GenerateOptions` / `GenerateResult` 等                    |
| `src/config.ts`   | `resolveProviderConfig(provider, env)`：读 `*_API_KEY` / `*_BASE_URL` / `*_MODEL`，默认值与缺失密钥行为 |
| `src/clients/`    | OpenAI 兼容 HTTP 客户端：DeepSeek / ChatGPT 参数映射、超时、错误类型、可注入 `fetchImpl`                |
| `src/pipeline.ts` | `generateStyled` / `rewriteText`：提示词 → 调用 → 清洗 → 检测 → 最多一次重写；返回完整元数据            |

客户端只负责一次 HTTP 调用；管线负责编排与质检；二者分离便于测试（假客户端）与替换（其他提供方 / 本地模型）。

### `@remove-ai-feel/cli`

| 文件            | 职责                                                                     |
| --------------- | ------------------------------------------------------------------------ |
| `src/index.ts`  | bin 入口：`#!/usr/bin/env node`，调用 `runCli`                           |
| `src/cli.ts`    | 参数解析、命令分发、帮助 / 版本、退出码                                  |
| `src/commands/` | `lint` / `clean` / `score` / `prompt` / `rewrite` / `eval` / `providers` |
| `src/io.ts`     | stdin / 多文件读取与失败隔离、JSONL 语料解析、输出格式化                 |

CLI 只做 I/O 与参数校验，业务逻辑全部在包内；`runCli(argv, io)` 可在进程内测试，不依赖子进程。

## 核心数据流

### 离线检测

```text
文本 / 文件 / stdin
  → detectAiFlavor（规则 + 结构 + 语言判定）
  → structureMetrics（句长 / 短句率 / 逗号 / 问句 / 破折号 / 列表 / 加粗）
  → lintSpeech（场景硬约束：长度 / 逗号 / AI 分 / 规则组 / 重复开头）
  → styleScore + evaluateStyleTargets（provider 画像与语言目标）
  → CLI 文本 / JSON 输出与退出码
```

### 生成 / 改写管线

```text
请求（provider / scene / language / topic / persona / constraints）
  → buildHumanizePrompt（或 rewriteText 先对原文检测，buildRewritePrompt）
  → LlmClient.complete（OpenAI 兼容 HTTP，参数按 provider 映射）
  → cleanOutbound（去装饰 / 套话 / 旁白 / 句末句号）
  → detectAiFlavor + lintSpeech（场景阈值来自 resolveLintLimits）
  → 有 error 且 styleRetries < maxRetries（默认 1）？
       是 → buildRewritePrompt（附 issues）→ 再调用一次
       否 → 返回 GenerateResult
```

`GenerateResult` 包含最终文本、原始文本、尝试次数、重写次数、issues、AI 腔结果、结构指标、提示词（含 packVersion）、模型与 usage，便于 CLI / 评测 / 上层应用观测。

## 契约与边界

- **冻结契约**：`packages/core/src/types.ts`、`packages/prompts/src/types.ts`。跨包只能通过这些类型与各包 `src/index.ts` 的公共 API 交互；不得直接 import 其他包的内部文件。
- **包导出**：每个 package 的 `exports` 指向 `src/index.ts`（Node 24 原生 TS 运行）；未发布构建产物前不暴露 `dist`。
- **Provider 隔离**：提示词内容只在 `packages/prompts/src/providers/<provider>/` 内；`core` 中提供方差异只体现为画像阈值与规则 `providers` 限定，不出现提供方专属逻辑分支。
- **零运行时依赖**：core / prompts / rewriter / cli 均不使用第三方运行时包；HTTP 用全局 `fetch`，参数解析用 `node:util`。
- **安全**：API key 只从环境 / 本地 `.env` 读取，不写入日志、错误信息、CLI 输出或测试快照。

## 扩展方式

1. **新增提供方**：在 prompts 新增 `providers/<id>/` 并实现 `PromptPack`，在 `PROVIDER_IDS` / `PROMPT_PACKS` / 客户端工厂登记；core 增加对应画像（可选）与规则限定。
2. **新增 AI 腔规则**：在 core 的 `rules-zh.ts` / `rules-en.ts` 增加规则（id、权重、正则、示例），补单测与语料样本；若阈值变化需同步 `STYLE_PROFILES` 与文档。
3. **新增 CLI 命令**：在 `src/commands/` 增加命令模块并在 `cli.ts` 注册；业务逻辑下沉到包，命令层只做 I/O。
4. **Web 演练场 / MCP / DSH 插件**：直接消费 rewriter 的管线与 core 的检测 API；路线见 `constitution/roadmap.md`。

## 测试策略

- 各 package 内单测覆盖公共 API 与边界（检测规则、清洗分支、指标计算、评分、lint、提示词差异、参数映射、管线重试、CLI 退出码）。
- `tests/integration/` 覆盖跨包链路（生成 / 改写、CLI 进程内调用、语料评测准确率）。
- `tests/fixtures/corpus/` 提供 human / ai 标注语料，作为检测质量的回归门槛。
- 所有测试不联网；模型客户端通过注入假 `fetchImpl` / 假 `LlmClient` 测试。
- 质量门禁：`pnpm typecheck`、`pnpm format:check`、`pnpm test`；CI 见 `.github/workflows/ci.yml`。

## 相关文档

- 检测规则与评分：[`docs/detection-rules.md`](detection-rules.md)
- 提示词包与提供方差异：[`docs/prompt-packs.md`](prompt-packs.md)
- 模型配置与请求映射：[`docs/providers.md`](providers.md)
- 评测与语料：[`docs/evaluation.md`](evaluation.md)
- DeepSeek / ChatGPT 调研：[`docs/research/deepseek.md`](research/deepseek.md)、[`docs/research/chatgpt.md`](research/chatgpt.md)
- 重要决策：`.ai/decisions/`
