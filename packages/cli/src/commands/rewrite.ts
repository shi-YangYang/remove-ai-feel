/**
 * `rewrite` 命令：调用模型生成 / 改写文本，并做清洗 → 检测 → 最多一次重写。
 *
 * - `--dry-run`：只打印提示词与请求体预览，不创建客户端、不联网、不需要密钥；
 * - 真实调用：stdout 只输出最终文本，stderr 输出 attempts / styleRetries / 分数等元数据；
 *   `--json` 时 stdout 输出完整结果 JSON。
 *
 * 退出码：0 成功（即使文风仍不达标也返回结果）；2 参数 / 文件 / 配置错误；3 模型请求错误。
 */

import { lintSpeech } from '@remove-ai-feel/core';
import {
  buildHumanizePrompt,
  buildRewritePrompt,
  resolveLintLimits,
} from '@remove-ai-feel/prompts';
import type { PromptLanguage, ProviderParameters } from '@remove-ai-feel/prompts';
import {
  buildRequestBody,
  createClient,
  resolveProviderConfig,
  rewriteText,
  rewriteTextWithFallback,
} from '@remove-ai-feel/rewriter';
import type { GenerateResult, HttpClientOptions, LlmClient } from '@remove-ai-feel/rewriter';
import type { ProviderId, StyleScene } from '@remove-ai-feel/core';
import {
  assertMaxPositionals,
  parseCommandOptions,
  parseIntegerOption,
  resolvePromptLanguage,
  resolveProvider,
  resolveScene,
} from '../args.ts';
import { CliError } from '../errors.ts';
import { isBlank, readTextFile, writeJson, writeLine } from '../io.ts';
import type { CliIo } from '../io.ts';

/** 默认允许的重写次数。 */
const DEFAULT_MAX_RETRIES = 0;

/** 命令用法。 */
const USAGE = `用法：remove-ai-feel rewrite [文件] [选项]

调用 DeepSeek / ChatGPT 生成或改写文本：构建提示词 → 调用模型 → 清洗 → 检测 →
不达标时最多重写一次。无文件参数时读取 stdin；--dry-run 只预览、不联网、不需要密钥。

选项：
  -p, --provider <deepseek|chatgpt>  提供方（默认 deepseek）
  -s, --scene <chat|post|reply|long-form|thought>  场景（默认 chat）
  -l, --language <zh|en>             提示词语言（缺省用提供方包默认语言）
      --topic <文本>                 话题（仅生成时使用；改写任务不使用）
      --persona <文本>               说话人 / 写作者人设
      --extra <文本>                 额外要求
      --model <模型名>               覆盖环境变量中的模型
      --max-retries <次数>           允许的风格重试次数（默认 0，不自动重试；显式 >0 才重试）
      --force                        即使文本已像人也强制改写（默认跳过 AI 分 ≤2 且无 lint 问题的文本）
      --fallback-model <模型名>      改写失败 / 未降分时用该模型从原文再改一次（多一次调用、成本增加；
                                     也可用 DEEPSEEK_FALLBACK_MODEL / OPENAI_FALLBACK_MODEL）
      --no-quality-gate              关闭质量门（默认改写后 AI 分未下降时回退原文）
      --dry-run                      只打印提示词与请求体预览，不联网
      --json                         输出 JSON（真实调用时输出完整结果）
  -h, --help                         显示帮助

退出码：0 成功；2 参数 / 文件 / 配置错误；3 模型请求错误。`;

/** 客户端工厂签名（测试可注入假客户端）。 */
type ClientFactory = (provider: ProviderId, options: HttpClientOptions) => LlmClient;

/** 默认工厂：真实 OpenAI 兼容客户端。 */
const defaultClientFactory: ClientFactory = (provider, options) => createClient(provider, options);

/** 当前客户端工厂；测试通过 setRewriteClientFactoryForTest 替换。 */
let clientFactory: ClientFactory = defaultClientFactory;

/**
 * 仅供进程内测试注入假客户端（不在包入口导出）。
 * 传 `undefined` 恢复默认实现。
 */
export function setRewriteClientFactoryForTest(factory?: ClientFactory): void {
  clientFactory = factory ?? defaultClientFactory;
}

/** 渲染采样参数（文本模式）。 */
function renderParametersText(parameters: ProviderParameters): string[] {
  const lines: string[] = [];
  if (parameters.temperature !== undefined) lines.push(`temperature: ${parameters.temperature}`);
  if (parameters.thinking !== undefined) lines.push(`thinking: ${parameters.thinking}`);
  if (parameters.reasoningEffort !== undefined) {
    lines.push(`reasoningEffort: ${parameters.reasoningEffort}`);
  }
  if (parameters.verbosity !== undefined) lines.push(`verbosity: ${parameters.verbosity}`);
  if (parameters.maxOutputTokens !== undefined) {
    lines.push(`maxOutputTokens: ${parameters.maxOutputTokens}`);
  }
  for (const note of parameters.notes) lines.push(`说明：${note}`);
  return lines;
}

/** 真实调用后写入 stderr 的元数据行。 */
function renderMetadataLines(result: GenerateResult): string[] {
  const errors = result.issues.filter((issue) => issue.severity === 'error');
  const lines = [
    `provider=${result.provider} model=${result.model} scene=${result.scene} language=${result.language} packVersion=${result.packVersion}`,
    `attempts=${result.attempts} styleRetries=${result.styleRetries} cleaned=${result.cleaned} aiScore=${result.aiFlavor.score} verdict=${result.aiFlavor.verdict} issues=${result.issues.length} latencyMs=${result.latencyMs}`,
  ];
  for (const issue of errors) lines.push(`issue[error] ${issue.code}：${issue.message}`);
  return lines;
}

/** 解析命令参数（各命令分支共用的选项）。 */
interface RewriteOptions {
  provider: ProviderId;
  scene: StyleScene;
  language: PromptLanguage | undefined;
  topic: string | undefined;
  persona: string | undefined;
  extra: string | undefined;
  model: string | undefined;
  maxRetries: number;
  force: boolean;
  fallbackModel: string | undefined;
  qualityGate: boolean;
  dryRun: boolean;
  json: boolean;
  help: boolean;
  file: string | undefined;
}

/** 解析并校验参数。 */
function parseRewriteOptions(args: readonly string[]): RewriteOptions {
  const { values, positionals } = parseCommandOptions(
    args,
    {
      provider: { type: 'string', short: 'p' },
      scene: { type: 'string', short: 's' },
      language: { type: 'string', short: 'l' },
      topic: { type: 'string' },
      persona: { type: 'string' },
      extra: { type: 'string' },
      model: { type: 'string' },
      'max-retries': { type: 'string' },
      force: { type: 'boolean' },
      'fallback-model': { type: 'string' },
      'no-quality-gate': { type: 'boolean' },
      'dry-run': { type: 'boolean' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
    USAGE,
  );
  assertMaxPositionals(positionals, 1, 'rewrite');
  return {
    provider: resolveProvider(values.provider),
    scene: resolveScene(values.scene),
    language: resolvePromptLanguage(values.language),
    topic: values.topic,
    persona: values.persona,
    extra: values.extra,
    model: values.model,
    maxRetries:
      parseIntegerOption(values['max-retries'], '--max-retries', { min: 0, max: 10 }) ??
      DEFAULT_MAX_RETRIES,
    force: values.force === true,
    fallbackModel: values['fallback-model'],
    qualityGate: values['no-quality-gate'] !== true,
    dryRun: values['dry-run'] === true,
    json: values.json === true,
    help: values.help === true,
    file: positionals[0],
  };
}

/** 执行 dry-run：打印提示词与请求体预览，不创建客户端、不联网。 */
async function runDryRun(options: RewriteOptions, io: CliIo): Promise<number> {
  const text = options.file === undefined ? undefined : await readTextFile(options.file);
  if (text !== undefined && isBlank(text)) {
    throw new CliError(2, `输入为空：${options.file ?? 'stdin'}（请提供文本或文件）`);
  }

  const prompt = buildPreviewPrompt(options, text);
  const config = resolveProviderConfig(options.provider);
  const model = options.model ?? config.model;
  const requestBody = buildRequestBody(
    options.provider,
    model,
    prompt.system,
    prompt.user,
    prompt.parameters,
  );

  if (options.json) {
    writeJson(io, { dryRun: true, provider: options.provider, model, prompt, requestBody });
    return 0;
  }

  writeLine(io, '== 请求预览（--dry-run：不创建客户端、不发送请求）==');
  writeLine(
    io,
    `提供方：${options.provider} · 场景：${prompt.scene} · 语言：${prompt.language} · 版本：${prompt.packVersion} · 模型：${model}`,
  );
  writeLine(io);
  writeLine(io, '----- system -----');
  writeLine(io, prompt.system);
  writeLine(io);
  writeLine(io, '----- user -----');
  writeLine(io, prompt.user);
  writeLine(io);
  writeLine(io, '----- parameters -----');
  for (const line of renderParametersText(prompt.parameters)) writeLine(io, line);
  writeLine(io);
  writeLine(io, '----- requestBody -----');
  writeLine(io, JSON.stringify(requestBody, null, 2));
  return 0;
}

/** 构建 dry-run 预览提示词：有文本时用改写提示词（带检测问题），否则用生成提示词。 */
function buildPreviewPrompt(options: RewriteOptions, text: string | undefined) {
  const base = {
    provider: options.provider,
    scene: options.scene,
    language: options.language,
    topic: options.topic,
    persona: options.persona,
    extraInstructions: options.extra,
  };
  if (text === undefined) return buildHumanizePrompt(base);

  const limits = resolveLintLimits(options.scene);
  const issues = lintSpeech(text, {
    maxChars: limits.maxChars,
    maxCommas: limits.maxCommas,
    maxQuestions: limits.maxQuestions,
    aiScoreLimit: limits.aiScoreLimit,
    scene: options.scene,
    provider: options.provider,
  });
  return buildRewritePrompt({ ...base, failedText: text, issues, attempt: 1 });
}

/** fallback 模型环境变量名（按提供方）。 */
function fallbackModelEnv(provider: ProviderId): string {
  return provider === 'deepseek' ? 'DEEPSEEK_FALLBACK_MODEL' : 'OPENAI_FALLBACK_MODEL';
}

/** 解析 fallback 模型：显式 --fallback-model 优先，其次环境变量；空串视为未配置。 */
function resolveFallbackModel(
  provider: ProviderId,
  explicit: string | undefined,
): string | undefined {
  const explicitValue = explicit?.trim() ?? '';
  if (explicitValue !== '') return explicitValue;
  const envValue = process.env[fallbackModelEnv(provider)]?.trim() ?? '';
  return envValue === '' ? undefined : envValue;
}

/** 执行真实调用并输出结果。 */
async function runRealRewrite(options: RewriteOptions, io: CliIo): Promise<number> {
  const text = options.file === undefined ? await io.readStdin() : await readTextFile(options.file);
  if (isBlank(text)) {
    throw new CliError(2, `输入为空：${options.file ?? 'stdin'}（请提供文本或文件）`);
  }

  const client = clientFactory(options.provider, { model: options.model });
  // 仅显式配置（--fallback-model 或环境变量）时才创建 fallback 客户端，默认行为不变。
  const fallbackModel = resolveFallbackModel(options.provider, options.fallbackModel);
  const fallbackClient =
    fallbackModel === undefined
      ? undefined
      : clientFactory(options.provider, { model: fallbackModel });

  const request = {
    provider: options.provider,
    scene: options.scene,
    language: options.language,
    topic: options.topic,
    persona: options.persona,
    extraInstructions: options.extra,
    text,
    client,
    maxRetries: options.maxRetries,
    // 默认跳过 AI 分 ≤2 且无 lint 问题的干净文本；--force 强制改写。
    skipIfClean: !options.force,
    qualityGate: options.qualityGate,
  };
  const result =
    fallbackClient === undefined
      ? await rewriteText(request)
      : await rewriteTextWithFallback(request, fallbackClient);

  if (options.json) {
    writeJson(io, result);
    return 0;
  }

  writeLine(io, result.text);
  for (const line of renderMetadataLines(result)) io.stderr(`${line}\n`);
  return 0;
}

/**
 * 执行 rewrite 命令。
 *
 * @param args 命令参数（不含命令名）
 * @param io 注入的 I/O
 * @returns 退出码
 */
export async function runRewrite(args: readonly string[], io: CliIo): Promise<number> {
  const options = parseRewriteOptions(args);
  if (options.help) {
    writeLine(io, USAGE);
    return 0;
  }
  return options.dryRun ? runDryRun(options, io) : runRealRewrite(options, io);
}
