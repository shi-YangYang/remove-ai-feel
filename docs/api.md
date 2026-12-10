# API — 公共导出

四个 package 的公共 API 均从各自 `src/index.ts` 导出。本页列出稳定接口；实现细节见源码与 `docs/architecture.md`。

## `@remove-ai-feel/core`

零依赖纯函数。导入方式：

```ts
import {
  detectAiFlavor,
  cleanOutbound,
  structureMetrics,
  evaluateStyleTargets,
  lintSpeech,
  STYLE_PROFILES,
} from '@remove-ai-feel/core';
```

### 常量

```ts
PROVIDER_IDS: readonly ProviderId[];        // ['deepseek', 'chatgpt']
STYLE_SCENES: readonly StyleScene[];        // ['chat', 'post', 'reply', 'long-form', 'thought']
TEXT_LANGUAGES: readonly TextLanguage[];    // ['zh', 'en', 'mixed']
AI_TELL_RULES: readonly AiTellRule[];       // 中文 + 英文规则合集
ZH_AI_TELL_RULES: readonly AiTellRule[];
EN_AI_TELL_RULES: readonly AiTellRule[];
STYLE_PROFILES: Readonly<Record<ProviderId, StyleProfile>>;
```

### 检测

```ts
function detectLanguage(text: string): TextLanguage;
function stripQuotedContent(text: string): string;
function visibleLength(text: string): number;
function detectAiFlavor(text: string, options?: DetectOptions): AiFlavorResult;
```

`DetectOptions`：`provider?: ProviderId`（检测阈值，默认 deepseek）、`language?: TextLanguage`、`minLength?: number`、`scoreMultiplier?: number`。

`AiFlavorResult`：`score`（0–100）、`verdict`（`human | mild | ai`）、`hits`（`AiFlavorHit[]`）、`language`、`effectiveLength`。

```ts
detectAiFlavor('首先，我们需要明确目标；其次，拆解步骤。', { provider: 'deepseek' });
// { score: 35, verdict: 'mild', hits: [{ ruleId: 'written-connector', ... }], ... }
```

### 清洗

```ts
function cleanOutbound(text: string, options?: CleanOptions): string;
```

`CleanOptions` 全部默认开启：`markdown / emoji / stageDirections / serviceClichés / assistantPreamble / wrappingQuotes / trailingPeriod`，以及 `keepLineBreaks`（默认 `false`）。

### 指标与评分

```ts
function splitSentences(text: string): string[];
function structureMetrics(texts: readonly string[]): StructureMetrics;
function charBigramCosine(a: string, b: string): number;
function averagePairwiseSimilarity(groups: readonly (readonly string[])[]): number;
function styleScore(metrics: StructureMetrics, options?: StyleScoreOptions): number;
function evaluateStyleTargets(
  metrics: StructureMetrics,
  roleSimilarity: number,
  provider?: ProviderId,
): StyleTargetEvaluation;
function getStyleProfile(provider: ProviderId): StyleProfile;
```

`StructureMetrics` 字段：`messages / language / totalChars / hanChars / latinWords / sentenceCount / avgSentenceLength / sentenceLengthStdDev / shortSentenceRatio / commasPerKilo / periodsPerKilo / questionRatio / particlesPerKilo / repeatOpeningRatio / connectorMonotony / emDashPerKilo / bulletRatio / boldRatio`。

`StyleTargetCheck`：`key / label / value / target / direction('max' | 'min') / passed`；`StyleTargetEvaluation`：`passed / checks`。

### lint

```ts
function lintSpeech(text: string, options: SpeechLintOptions): LintIssue[];
function needsStyleRetry(issues: readonly LintIssue[]): boolean;
function lintConversation(
  texts: readonly string[],
  options?: ConversationLintOptions,
): ConversationLintResult;
```

`SpeechLintOptions`：`maxChars`（必填）、`maxCommas?`、`maxQuestions?`、`aiScoreLimit?`、`scene?`、`provider?`、`language?`。

`LintIssue`：`code / severity('error' | 'warn') / message`。常见 code：`empty / too_long / too_many_commas / ai_flavor / customer_service / written_connector / meta_commentary / narrative / summary / negation_parallel / guide / format_decor / repeated_opening / batch_avg_too_long / batch_no_short_line / batch_repeated_opening` 等。

## `@remove-ai-feel/prompts`

```ts
import {
  SCENE_DEFAULTS,
  resolveConstraints,
  resolveLintLimits,
  PROMPT_PACKS,
  getPromptPack,
  listPromptPacks,
  buildHumanizePrompt,
  buildRewritePrompt,
} from '@remove-ai-feel/prompts';
```

```ts
function buildHumanizePrompt(request: HumanizePromptRequest): BuiltPrompt;
function buildRewritePrompt(request: RewritePromptRequest): BuiltPrompt;
function getPromptPack(provider: ProviderId): PromptPack;
function listPromptPacks(): readonly PromptPackMeta[];
```

`HumanizePromptRequest`：

```ts
{
  provider: 'deepseek' | 'chatgpt';
  scene: 'chat' | 'post' | 'reply' | 'long-form' | 'thought';
  language?: 'zh' | 'en';
  topic?: string;
  persona?: string;
  audience?: string;
  extraInstructions?: string;
  constraints?: PromptConstraints;   // maxChars / maxSentences / minSentences / maxCommas / maxQuestions / noMarkdown / allowQuestions
  sampleLines?: readonly string[];   // 人类样句（学节奏不照抄）
}
```

`RewritePromptRequest` 在上者基础上增加 `failedText: string`、`issues: readonly LintIssue[]`、`attempt: number`。

`BuiltPrompt`：`provider / packVersion / scene / language / system / user / parameters`。

`ProviderParameters`：`temperature? / thinking? / reasoningEffort? / verbosity? / maxOutputTokens? / notes`。

`PromptPack`：`meta`（provider / version / label / defaultLanguage / languages / description）、`parametersFor(scene)`、`build(request)`、`buildRewrite(request)`。

`SceneDefaults`：`maxChars / maxSentences / minSentences? / maxCommas / maxQuestions? / noMarkdown`。

`SceneLintLimits`：`maxChars / maxCommas / maxQuestions? / aiScoreLimit`。

```ts
const prompt = buildHumanizePrompt({
  provider: 'chatgpt',
  scene: 'reply',
  language: 'en',
  topic: 'reply to a colleague asking for a status update',
});
prompt.system; // 英文契约 + 反模式 + 场景规则
prompt.parameters; // { reasoningEffort: 'minimal', verbosity: 'low', ... }
```

## `@remove-ai-feel/rewriter`

```ts
import {
  createClient,
  createDeepSeekClient,
  createChatGPTClient,
  createOpenAICompatibleClient,
  DEFAULT_TIMEOUT_MS,
  resolveProviderConfig,
  buildRequestBody,
  generateStyled,
  rewriteText,
  ProviderConfigError,
  LlmRequestError,
  LlmTimeoutError,
} from '@remove-ai-feel/rewriter';
```

### 客户端

```ts
interface LlmClient {
  provider: ProviderId;
  model: string;
  complete(request: LlmRequest): Promise<LlmResponse>;
}

function createClient(provider: ProviderId, options?: HttpClientOptions): LlmClient;
function createDeepSeekClient(options?: HttpClientOptions): LlmClient;
function createChatGPTClient(options?: HttpClientOptions): LlmClient;
function resolveProviderConfig(
  provider: ProviderId,
  env?: NodeJS.ProcessEnv,
): ResolvedProviderConfig;
function buildRequestBody(
  provider: ProviderId,
  model: string,
  system: string,
  user: string,
  parameters: ProviderParameters,
): Record<string, unknown>;
```

`LlmResponse`：`{ content: string; usage?: LlmUsage }`；`LlmClient` 只依赖该接口，测试可注入假实现离线运行。

`HttpClientOptions`：`apiKey? / baseUrl? / model? / fetchImpl? / timeoutMs?`。不传时从环境变量解析；缺少密钥时在**创建客户端时同步抛** `ProviderConfigError`（含环境变量名、不含密钥值，此时不会发起任何请求）。

### 扩展导出（保留的附加接口）

除包公共契约中的客户端 / 管线 API 外，`@remove-ai-feel/rewriter` 还导出两个扩展点（附加导出，不改变既有接口）：

```ts
function createOpenAICompatibleClient(
  provider: ProviderId,
  config: ResolvedProviderConfig,
  options?: HttpClientOptions,
): LlmClient;

const DEFAULT_TIMEOUT_MS: number; // 30000
```

- `createOpenAICompatibleClient`：通用 OpenAI 兼容客户端工厂，`config` 由 `resolveProviderConfig` 解析；接入新的 OpenAI 兼容提供方（如 Claude / Gemini 的兼容端点）或自定义 `baseUrl` / `model` 时可复用同一 HTTP 实现、参数映射与错误映射，无需复制客户端代码。
- `DEFAULT_TIMEOUT_MS`：单次请求默认超时（毫秒），即 `HttpClientOptions.timeoutMs` 缺省时使用的值。
- 稳定性定位：二者与 `createDeepSeekClient` / `createChatGPTClient` 共用同一实现，接口随扩展提供方需求演进；常规场景优先使用 `createClient` 或提供方专属工厂。

### 管线

```ts
function generateStyled(options: GenerateOptions): Promise<GenerateResult>;
function rewriteText(options: RewriteTextOptions): Promise<GenerateResult>;
```

`GenerateOptions`：

```ts
{
  provider: ProviderId;
  scene: StyleScene;
  language?: 'zh' | 'en';
  topic?: string;
  persona?: string;
  audience?: string;
  extraInstructions?: string;
  constraints?: PromptConstraints;
  sampleLines?: readonly string[];
  client: LlmClient;
  maxRetries?: number;   // 默认 1（最多重写一次）
  clean?: boolean;       // 默认 true
  lint?: boolean;        // 默认 true
  signal?: AbortSignal;
}
```

`RewriteTextOptions` 是 `GenerateOptions` 加上必填 `text: string`（待改写文本），不需要 `topic`。

`GenerateResult`：

```ts
{
  text: string;              // 最终文本（清洗后）
  rawText: string;           // 最后一次模型原始输出
  provider: ProviderId;
  model: string;
  scene: StyleScene;
  language: PromptLanguage;
  packVersion: string;
  attempts: number;          // 调用模型次数
  styleRetries: number;      // attempts - 1
  cleaned: boolean;
  issues: readonly LintIssue[];
  aiFlavor: AiFlavorResult;
  metrics: StructureMetrics;
  prompt: BuiltPrompt;       // 最后一次使用的提示词
  usage?: LlmUsage;
  latencyMs: number;
}
```

## `@remove-ai-feel/cli`

```ts
import { runCli, CLI_VERSION, type CliIo } from '@remove-ai-feel/cli';

const exitCode = await runCli(['lint', 'draft.txt', '--provider', 'deepseek'], {
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  readStdin: async () => '要检测的文本',
});
```

`CliIo`：`stdout(text)`、`stderr(text)`、`readStdin()`。全部可选，缺省使用进程标准流。`CLI_VERSION` 为 CLI 版本号常量。

命令：`lint` / `clean` / `score` / `prompt` / `rewrite` / `eval` / `providers`；详见 `README.md` 与各命令 `--help`。

`lint` / `clean` / `score` 支持多文件输入：逐文件读取与处理，不可读或为空的文件把中文错误写入 stderr 并继续处理其余文件，最终退出码取最严重值（2 > 1 > 0）；`--json` 仍输出成功结果，并附带 `errors` 错误清单（元素为 `{ source, message }`）。

## 类型契约

- `packages/core/src/types.ts`：`ProviderId / TextLanguage / StyleScene / AiTellRule / AiFlavorResult / StructureMetrics / StyleTargets / StyleProfile / LintIssue / SpeechLintOptions / ConversationLintOptions` 等。
- `packages/prompts/src/types.ts`：`PromptLanguage / PromptConstraints / HumanizePromptRequest / RewritePromptRequest / BuiltPrompt / ProviderParameters / PromptPack / PromptPackMeta / SceneDefaults / SceneLintLimits` 等。
- `packages/rewriter/src/types.ts`：`LlmClient / LlmRequest / LlmResponse / GenerateOptions / GenerateResult / RewriteTextOptions / HttpClientOptions / ResolvedProviderConfig` 等。

这两份冻结契约的变更须先记录 Decision 并同步所有包（见 `AGENTS.md` 项目特定配置）。
