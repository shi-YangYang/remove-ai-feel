# Plan — spec-001 Foundation：remove-ai-feel 去 AI 味工具包

## 实施方式概述

在空白仓库上按 `AGENTS.md` 初始化 Agent 结构与 pnpm workspace，然后按「核心引擎 → 提示词包 → 重写管线 → CLI → 集成与评测 → 文档」的顺序分层实施。接口契约（`packages/core/src/types.ts`、`packages/prompts/src/types.ts`）由协调 Agent 预先冻结，三个实施 Agent 按互不重叠的写作用域并行开发：

- 实施 Agent A（`core-agent`）：`packages/core/`；
- 实施 Agent B（`prompts-agent`）：`packages/prompts/`；
- 实施 Agent C（`pipeline-cli-agent`）：`packages/rewriter/` + `packages/cli/` + `tests/fixtures/corpus/` + `tests/integration/`；
- 协调 Agent：根脚手架、Agent 结构、`constitution/`、`specs/`、`.ai/`、`docs/`、README、CI、集成验证与独立验收调度。

## 涉及模块与文件

| 模块 / 文件                                                                                            | 改动                                                         |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| 根配置（package.json / pnpm-workspace / tsconfig / vitest / prettier / gitignore / .env.example / CI） | 新建（协调 Agent，已完成）                                   |
| `packages/core/package.json`、`src/types.ts`                                                           | 新建（协调 Agent 冻结契约）                                  |
| `packages/core/src/detect/`                                                                            | 新建：规则表（zh/en）、引号剥离、语言判定、检测器            |
| `packages/core/src/clean/`                                                                             | 新建：出站清洗                                               |
| `packages/core/src/metrics/`                                                                           | 新建：结构指标、相似度、评分、目标对照                       |
| `packages/core/src/lint/`                                                                              | 新建：lintSpeech / lintConversation / needsStyleRetry        |
| `packages/core/src/profiles.ts`                                                                        | 新建：deepseek / chatgpt 画像（阈值、目标、基线）            |
| `packages/core/src/constants.ts`、`index.ts`                                                           | 新建：PROVIDER_IDS / STYLE_SCENES / 公共导出                 |
| `packages/prompts/package.json`、`src/types.ts`                                                        | 新建（协调 Agent 冻结契约）                                  |
| `packages/prompts/src/shared/`                                                                         | 新建：场景默认值、约束归一化、lint 上限、片段拼装            |
| `packages/prompts/src/providers/deepseek/`                                                             | 新建：契约、反模式、参数、提示词构建                         |
| `packages/prompts/src/providers/chatgpt/`                                                              | 新建：契约、反模式、参数、提示词构建                         |
| `packages/prompts/src/registry.ts`、`src/index.ts`                                                     | 新建：注册表、buildHumanizePrompt / buildRewritePrompt、导出 |
| `packages/rewriter/package.json`、`src/types.ts`                                                       | 新建                                                         |
| `packages/rewriter/src/config.ts`                                                                      | 新建：环境变量解析、错误类型                                 |
| `packages/rewriter/src/clients/`                                                                       | 新建：OpenAI 兼容客户端、DeepSeek / ChatGPT 工厂             |
| `packages/rewriter/src/pipeline.ts`、`src/index.ts`                                                    | 新建：生成 / 改写管线与导出                                  |
| `packages/cli/package.json`、`src/index.ts`、`src/cli.ts`、`src/commands/`、`src/io.ts`                | 新建                                                         |
| `tests/fixtures/corpus/*.jsonl`                                                                        | 新建：三份标注语料                                           |
| `tests/integration/*.test.ts`                                                                          | 新建：跨包链路测试                                           |
| `constitution/`、`specs/`、`.ai/`、`docs/`、README、Banner、CI                                         | 新建（协调 Agent）                                           |

## 实施顺序

1. 协调 Agent 建立根脚手架、冻结两份 `types.ts`、完成 Agent 结构与 Spec（本文件）。
2. 并行实施 A / B / C，写作用域互不重叠；各自完成单元测试并运行 `pnpm typecheck` 与 `pnpm test` 的包内相关用例。
3. 协调 Agent 集成：`pnpm install` → `pnpm typecheck` → `pnpm test` → `pnpm format` → 修复跨包边界问题。
4. 协调 Agent 补充整合测试与文档，运行 CLI 冒烟（lint / score / prompt / eval / providers / clean / rewrite --dry-run）。
5. 独立验收 Agent 按 Spec 验收；FAIL 则返工并重新验收，直至 PASS。
6. 交付：Git 状态、验证记录、决策与剩余问题。

## 公共接口契约（冻结，实施不得更改）

### `@remove-ai-feel/core` 导出

```ts
// 常量
PROVIDER_IDS: readonly ProviderId[];            // ['deepseek','chatgpt']
STYLE_SCENES: readonly StyleScene[];            // ['chat','post','reply','long-form','thought']
TEXT_LANGUAGES: readonly TextLanguage[];        // ['zh','en','mixed']

// 检测
ZH_AI_TELL_RULES / EN_AI_TELL_RULES / AI_TELL_RULES: readonly AiTellRule[];
detectLanguage(text: string): TextLanguage;
stripQuotedContent(text: string): string;
visibleLength(text: string): number;
detectAiFlavor(text: string, options?: DetectOptions): AiFlavorResult;

// 清洗
cleanOutbound(text: string, options?: CleanOptions): string;

// 指标 / 评分
splitSentences(text: string): string[];
structureMetrics(texts: readonly string[]): StructureMetrics;
charBigramCosine(a: string, b: string): number;
averagePairwiseSimilarity(groups: readonly (readonly string[])[]): number;
STYLE_PROFILES: Readonly<Record<ProviderId, StyleProfile>>;
getStyleProfile(provider: ProviderId): StyleProfile;
styleScore(metrics: StructureMetrics, options?: StyleScoreOptions): number;
evaluateStyleTargets(
  metrics: StructureMetrics,
  roleSimilarity: number,
  provider?: ProviderId,
): StyleTargetEvaluation;

// lint
lintSpeech(text: string, options: SpeechLintOptions): LintIssue[];
needsStyleRetry(issues: readonly LintIssue[]): boolean;
lintConversation(
  texts: readonly string[],
  options?: ConversationLintOptions,
): ConversationLintResult;

// 类型（types.ts 全部导出）
```

### `@remove-ai-feel/prompts` 导出

```ts
SCENE_DEFAULTS: SceneDefaultsTable;
resolveConstraints(scene: StyleScene, overrides?: PromptConstraints): Required<Pick<PromptConstraints,'maxChars'|'maxSentences'|'maxCommas'|'noMarkdown'>> & PromptConstraints;
resolveLintLimits(scene: StyleScene, constraints?: PromptConstraints): SceneLintLimits;
PROMPT_PACKS: Readonly<Record<ProviderId, PromptPack>>;
getPromptPack(provider: ProviderId): PromptPack;
listPromptPacks(): readonly PromptPackMeta[];
buildHumanizePrompt(request: HumanizePromptRequest): BuiltPrompt;
buildRewritePrompt(request: RewritePromptRequest): BuiltPrompt;
// 类型（types.ts 全部导出）
```

`SceneLintLimits` 需补充进 `packages/prompts/src/types.ts`（协调 Agent 已补充）：

```ts
export interface SceneLintLimits {
  maxChars: number;
  maxCommas: number;
  maxQuestions?: number;
  aiScoreLimit: number;
}
```

### `@remove-ai-feel/rewriter` 导出

```ts
// 客户端与配置
createClient(provider: ProviderId, options?: HttpClientOptions): LlmClient;
createDeepSeekClient(options?: HttpClientOptions): LlmClient;
createChatGPTClient(options?: HttpClientOptions): LlmClient;
resolveProviderConfig(provider: ProviderId, env?: NodeJS.ProcessEnv): ResolvedProviderConfig;
buildRequestBody(provider, model, system, user, parameters): Record<string, unknown>;  // 供 --dry-run / 测试
ProviderConfigError / LlmRequestError / LlmTimeoutError;

// 管线
generateStyled(options: GenerateOptions): Promise<GenerateResult>;
rewriteText(options: RewriteTextOptions): Promise<GenerateResult>;

// 类型（types.ts 全部导出）
```

`GenerateOptions.client` 必须由调用方传入（CLI 用 `createClient` 构造，测试用假客户端）；管线不自行读环境变量。

### `@remove-ai-feel/cli` 导出

```ts
runCli(argv: readonly string[], io?: Partial<CliIo>): Promise<number>;
interface CliIo {
  stdout(text: string): void;
  stderr(text: string): void;
  readStdin(): Promise<string>;
}
```

`src/index.ts` 为 bin 入口（`#!/usr/bin/env node`，调用 `runCli(process.argv.slice(2))` 并设置 `process.exitCode`）。

## 数据流

```text
用户文本 / 话题
   │
   ├─(离线) detectAiFlavor + structureMetrics + lintSpeech + styleScore/evaluateStyleTargets
   │
   └─(生成 / 改写)
        buildHumanizePrompt / buildRewritePrompt  ← provider 提示词包（deepseek / chatgpt）
                    │
              LlmClient.complete（OpenAI 兼容 HTTP；可注入 fetch）
                    │
              cleanOutbound（Markdown / emoji / 旁白 / 客服腔 / 助手套话）
                    │
              lintSpeech + detectAiFlavor（场景阈值来自 resolveLintLimits）
                    │
         有 error 且 styleRetries < maxRetries（默认 1）
                    ├── 是 → 带 issues 构建 buildRewritePrompt，再次调用（attempts+1）
                    └── 否 → 返回 GenerateResult（text/rawText/attempts/styleRetries/issues/
                              aiFlavor/metrics/prompt/packVersion/model/usage）
```

## 关键实现细节

### core

- 规则表与检测逻辑以 `agent-town/apps/server/src/llm/style.ts` 为蓝本（用户明确要求参考迁移），但去除 agent-town 角色 / 组织领域耦合：删除 `SpeechScene` 的 organization/line 等产品概念，统一为五种 `StyleScene`；`AI_TELL_PATTERNS` 拆为中英两份，英文规则新增。
- 保留评分公式：`rawWeight = Σ weight × min(matches, 2)`；`density = rawWeight / max(visibleLength, minLength) × 100`；`score = min(100, round(density × 2))`；短文本（≤4 字）分数上限 10；判定阈值来自 `profile.detection`（deepseek：mild 30 / ai 55 / minLength 40；chatgpt：mild 28 / ai 50 / minLength 120 字符待标定）。
- `detectLanguage`：汉字数 ≥ 拉丁词数 × 2 → zh；拉丁词数 ≥ 汉字数 × 2 → en；否则 mixed。中英规则都参与检测；`AiFlavorResult.language` 返回判定结果。
- 结构指标单位随主导语言切换并在 `docs/detection-rules.md` 说明：中文句长按字、分母千汉字；英文句长按词、分母千词；破折号 / 列表 / 加粗按千字符统计。
- `STYLE_PROFILES.deepseek` 中文目标沿用 agent-town：avg ≤18、short ≥0.10、commas ≤70、question ≥0.03、roleSimilarity <0.11、emDash ≤6/千字、bullet ≤0.05；基线使用调研值（avg 23.8 / short 0.005 / comma 88 / question 0.011 / particles 2.98 / similarity 0.135）。`chatgpt` 中文目标同结构值但 `baseline: null`，notes 写明「初始目标，待真实语料标定」；两个画像都给出 `englishTargets`（avg ≤22 词、short ≥0.10、commas ≤80/千词、question ≥0.02、emDash ≤4/千字符、bullet ≤0.05、similarity <0.11）。
- 清洗：参考 agent-town `cleanOutbound`，新增英文助手开场 / 收尾清理（`Certainly!`、`Sure, here's...`、`I hope this helps`、`Let me know if...`、`Feel free to...`）；`CleanOptions.keepLineBreaks` 默认 false（单行压平），long-form 场景由调用方传 true。
- 测试至少覆盖：规则表完整性（id 唯一、权重、语言）、干净文本 human、典型 AI 腔命中与判定、引号豁免、短文本不误判、中英混排语言判定、密度归一化、score 边界、清洗各分支（含空结果回退语义）、结构指标（与手工构造样本断言）、相似度、评分与目标对照（通过 / 不通过）、lint 各 issue 码与 needsStyleRetry。

### prompts

- 每个 provider 目录内部分文件：`contract.ts`（常驻契约，按语言返回 zh/en 版本）、`anti-patterns.ts`、`parameters.ts`、`prompts.ts`、`index.ts`（组装 `PromptPack`）。
- DeepSeek 契约要求（中文，≤700 字，参考 agent-town `DEEPSEEK_STYLE_CONTRACT` 但适配通用场景）：说人话、短句 / 断句、允许不完整与「不知道 / 不接」、先反应不分析、不总结升华、不客服腔 / 咨询腔、不用书面连接词与「不是…而是…」、不用 Markdown/emoji/旁白、句末不加「。」、事实不变；附数值约束（每句 3–22 字、至少 1 句 ≤8 字、逗号 ≤1/句、对话场景不加句末句号）。英文版做等价翻译并保留「中文 AI 腔症状同样适用于英文输出」的说明。
- ChatGPT 契约要求（英文默认，≤1200 字符）：plain prose、vary sentence length（混入 ≤6 词的短句）、take a position、no preamble / no closing offer、no "Certainly/Great question/I hope this helps/Let me know"、no "it's not just X, it's Y"、no rule-of-three triads、no "delve/tapestry/testament/realm/leverage"、no em-dash overuse、no bold headings / bullet lists unless asked、no moralizing / hedging / restating the question、be specific、allow informal fragments；中文版做等价翻译并点名中文 AI 腔症状。
- 场景规则：五种场景各有「写法规则」小节（目标字数 / 句数 / 逗号 / 问句 / 格式），并明确 long-form 例外（允许段落、允许句号、禁止分点与总结腔）。`SCENE_DEFAULTS` 建议值：chat 60 字 / 3 句 / 逗号 2；post 80 / 2 / 2；reply 80 / 2 / 2；long-form 600 / 12 / 6；thought 60 / 1 / 1。
- `buildRewritePrompt` 必须把 `failedText`、`issues`（最多 8 条，转成「第 n 轮未通过：...」列表）和「只改表达不改事实」要求写入 user 部分；`attempt` 写入 system/user 便于审计。
- 测试至少覆盖：两包 meta（version、defaultLanguage、languages）、契约关键字差异（DeepSeek 含「短句」「不总结」「客服腔」；ChatGPT 含 `delve` 或 `it's not just`、`I hope this helps`、`In conclusion` 等）、场景约束生效、`constraints` 覆盖、中英切换、`persona` / `sampleLines` 注入、`buildRewritePrompt` 含失败文本与 issues、参数映射差异（DeepSeek：temperature + thinking，无 top_p/penalty；ChatGPT：reasoningEffort + verbosity，无 temperature）。

### rewriter

- 客户端：使用全局 `fetch`（`options.fetchImpl ?? fetch`）；POST `${baseUrl}/chat/completions`，body 由 `buildRequestBody` 生成：`{ model, messages: [{role:'system',content:system},{role:'user',content:user}], stream:false, ...参数 }`。DeepSeek 映射 `temperature`、`max_tokens`，不发送 `top_p` / `frequency_penalty` / `presence_penalty`；thinking 关闭时不发送 thinking 字段并在 notes 说明（以官方文档为准，`--dry-run` 可核对）。ChatGPT 映射 `reasoning_effort`、`verbosity`、`max_tokens`，不发送 `temperature`。超时用 `AbortSignal.timeout(timeoutMs)`（默认 30s），并把 abort 错误转换为 `LlmTimeoutError`；非 2xx 读响应文本（截断 500 字）包成 `LlmRequestError`（含 status），不打印 Authorization。
- `resolveProviderConfig`：缺 key 时返回 `apiKey: undefined`，由 `createClient` 在创建客户端时同步抛 `ProviderConfigError`（提示设置哪个环境变量）；也允许 `HttpClientOptions.apiKey` 显式传入（测试用）。
- 管线：`maxRetries` 默认 1（最多 2 次调用）；`clean` 默认 true；`lint` 默认 true；`rewriteText` 先对输入文本做一次检测得到 issues，再走「构建改写提示词 → 调用 → 清洗 → 检测 → 可重写一次」。`generateStyled` 首次用生成提示词。`text` 取清洗后非空文本，清洗为空则回退 raw 文本（trim）。`styleRetries = attempts - 1`，`issues` 为最后一次检测结果。`metrics = structureMetrics([text])`。
- 测试至少覆盖：假客户端先 AI 后人类 → attempts 2 / styleRetries 1 / 最终文本人类；首次即达标 → attempts 1 / styleRetries 0；连续失败 → 返回最后一次结果不抛错；客户端抛错 → 向上抛；`clean:false` 不改变文本；请求参数透传（fake client 捕获 LlmRequest）；请求体映射（fake fetch 断言 URL/headers/body，密钥不进入日志）；超时 → LlmTimeoutError；缺密钥 → ProviderConfigError。

### cli

- `runCli` 内部使用 `node:util` 的 `parseArgs`，`allowPositionals: true`；输出统一走 `io`（默认 process.stdout.write / stderr.write / 读取 process.stdin）。
- 命令与选项见 Spec FR-9；实现时先解析全局 `--help` / `--version`，再分发子命令；每个子命令支持 `--help`。
- `lint`：逐条输出 `[human|mild|ai] score=xx 命中：...`；`--json` 输出 `{ provider, scene, results: [{source, text?, score, verdict, hits, issues}], summary: {...} }`；退出码 1 当存在 `verdict !== 'human'` 或 error issue。`score` 输出指标 + `styleScore` + `evaluateStyleTargets`；目标未全过退出码 1。`clean` 输出清洗后文本（多文件时带来源标题）。`prompt` 输出 system / user / parameters（文本或 JSON）。`providers` 输出两包元信息与参数表。`eval` 输出混淆矩阵 / 准确率 / AI 与 human 平均分 / 目标；`--min-accuracy` 默认 0.8。`rewrite` 支持 `--dry-run`（打印提示词与请求体预览，不联网）；真实调用 stdout 只输出最终文本，stderr 输出元数据；`--json` 则 stdout 输出完整结果 JSON。
- 参数校验：provider 只能是 `deepseek|chatgpt`；scene 只能是 `STYLE_SCENES`；language 只能是 `zh|en`；文件不存在 / 读取失败 → 退出码 2 中文报错；未知命令 / 参数 → 退出码 2 并打印用法。
- 测试至少覆盖：`--help` / `--version`；`lint` stdin、human 与 ai 样例、JSON 与退出码；`clean`；`score`；`prompt` 两 provider 输出差异；`providers` 列出两包；`eval` 合法语料准确率输出与非法语料退出码 2；`rewrite --dry-run` 不创建客户端也能出提示词；未知参数退出码 2。

## 测试计划

- 单元测试：每个 package 内 `src/**/*.test.ts`；core ≥60 个用例、prompts ≥25、rewriter ≥20、cli ≥15（数量为下限，按行为覆盖为准）。
- 集成测试：`tests/integration/pipeline.test.ts`（跨 core + prompts + rewriter）、`tests/integration/cli.test.ts`（CLI 读取语料并输出）、`tests/integration/corpus.test.ts`（eval 准确率阈值）。
- 端到端手工冒烟：CLI 六个离线命令 + `rewrite --dry-run`；`pnpm typecheck`、`pnpm format:check`、`pnpm test`。
- 真实 API 联调：本次不执行（无用户密钥）；`rewrite` 客户端行为由假 fetch 覆盖。

## 风险与应对

| 风险                          | 应对                                                                                            |
| ----------------------------- | ----------------------------------------------------------------------------------------------- |
| 三个 Agent 并行导致接口漂移   | 两份 `types.ts` 冻结；协调 Agent 在集成阶段修复边界并统一公共导出                               |
| Node 原生 TS 对语法有限制     | tsconfig 开启 `erasableSyntaxOnly`，实施只用可擦除语法；`.ts` 扩展名导入                        |
| 中文检测规则迁移后误报 / 漏报 | 以 agent-town 规则为蓝本并补充语料；fixtures 准确率门槛（≥80% / ≤20%）与单测共同约束            |
| ChatGPT 阈值无实测基线        | 明确标注「初始、待标定」，Phase 2 用真实语料重新标定，不伪造基线数据                            |
| 真实 API 参数随版本变化       | 参数集中映射、`--dry-run` 可预览、docs/providers 记录「以官方文档为准」；测试只断言映射不发网络 |
| 清洗改变语义                  | 仅删除装饰 / 套话 / 旁白与句末句号；不清除句内内容；空结果回退原文                              |
| 重写死循环 / 成本失控         | 最多重写 1 次，`maxRetries` 可配置；失败返回最后结果                                            |
| 文档与实现不一致              | 文档中的命令 / API / 参数从实现与测试断言出发编写；验收逐项核对                                 |

## 回滚 / 迁移策略

- 本项目为 NEW 仓库，无历史兼容负担。
- 若某个 package 实施失败：保持其余 package 公共 API 不变，回滚该 package 为最小可编译桩并在报告中标明，不得伪造通过；由协调 Agent 决定补做或缩小 Spec 范围（须用户确认）。
- 提示词包版本从 `0.1.0` 开始，后续内容变化递增 minor / patch；旧版本内容进入 git 历史，不做运行时回滚机制。

## 预计文件清单

```text
packages/core/src/{types,constants,profiles,index}.ts
packages/core/src/detect/{rules-zh,rules-en,rules,detect,index}.ts
packages/core/src/clean/{clean,index}.ts
packages/core/src/metrics/{sentences,structure,similarity,score,index}.ts
packages/core/src/lint/{lint,index}.ts
packages/core/src/**/__tests__/*.test.ts（或 src/*.test.ts）
packages/prompts/src/{types,registry,index}.ts
packages/prompts/src/shared/{scenes,format,index}.ts
packages/prompts/src/providers/deepseek/{contract,anti-patterns,parameters,prompts,index}.ts
packages/prompts/src/providers/chatgpt/{contract,anti-patterns,parameters,prompts,index}.ts
packages/prompts/src/**/__tests__/*.test.ts
packages/rewriter/src/{types,config,pipeline,index}.ts
packages/rewriter/src/clients/{openai-compatible,deepseek,chatgpt,index}.ts
packages/rewriter/src/**/__tests__/*.test.ts
packages/cli/src/{index,cli,io}.ts
packages/cli/src/commands/{lint,clean,score,prompt,providers,eval,rewrite}.ts
packages/cli/src/__tests__/*.test.ts
tests/fixtures/corpus/{deepseek,chatgpt,benchmark}.jsonl
tests/integration/{pipeline,cli,corpus}.test.ts
```

文档与 Agent 结构由协调 Agent 负责；实施 Agent 不修改 `docs/`、`constitution/`、`specs/`、`.ai/`、README、根配置（除非在交接中明确授权）。
