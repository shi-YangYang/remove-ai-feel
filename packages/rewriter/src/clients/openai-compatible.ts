/**
 * OpenAI 兼容 `/chat/completions` HTTP 客户端。
 *
 * 职责边界：一次请求 = 一次 HTTP 调用；只做参数映射、鉴权、超时与错误转换，
 * 不做文风检测（由管线负责），不自动重试（网络重试属 Phase 2）。
 *
 * 安全：Authorization 头与 API key 不写入任何错误信息 / 返回值 / 日志；
 * 非 2xx 的响应体最多保留 500 字用于诊断。
 */

import type { ProviderId } from '@remove-ai-feel/core';
import type { ProviderParameters } from '@remove-ai-feel/prompts';
import { LlmRequestError, LlmTimeoutError, ProviderConfigError } from '../config.ts';
import type {
  HttpClientOptions,
  LlmClient,
  LlmRequest,
  LlmResponse,
  LlmUsage,
  ResolvedProviderConfig,
} from '../types.ts';

/** 默认单次请求超时（毫秒）。 */
export const DEFAULT_TIMEOUT_MS = 30_000;

/** 错误诊断中保留的响应体最大字符数。 */
const MAX_ERROR_BODY_CHARS = 500;

/** OpenAI 兼容响应体（只声明本项目用到的字段）。 */
interface ChatCompletionBody {
  choices?: Array<{ message?: { content?: unknown } }>;
  usage?: {
    prompt_tokens?: unknown;
    completion_tokens?: unknown;
    total_tokens?: unknown;
  };
}

/** 按字符（而不是 UTF-16 code unit）截断，避免切坏 emoji。 */
function truncateChars(text: string, maxChars: number): string {
  const chars = Array.from(text);
  if (chars.length <= maxChars) return text;
  // 截断后总长度不超过 maxChars（含末尾省略号）。
  return `${chars.slice(0, Math.max(0, maxChars - 1)).join('')}…`;
}

/**
 * 合并请求头：默认头先设置，自定义头按名称大小写不敏感地覆盖同名默认头。
 *
 * HTTP 头名大小写不敏感，因此以小写名作为合并键——否则 `Authorization` 与
 * `authorization` 会同时发送；自定义头的原始大小写会保留，便于阅读与调试。
 * 默认头为 `Content-Type` 与 `Authorization`；自定义头可覆盖它们（如 User-Agent），
 * 但不会在未显式传入时消失。
 */
export function mergeRequestHeaders(
  defaults: Readonly<Record<string, string>>,
  custom?: Readonly<Record<string, string>>,
): Record<string, string> {
  const merged = new Map<string, { name: string; value: string }>();
  const set = (name: string, value: string): void => {
    merged.set(name.toLowerCase(), { name, value });
  };
  for (const [name, value] of Object.entries(defaults)) set(name, value);
  for (const [name, value] of Object.entries(custom ?? {})) set(name, value);
  return Object.fromEntries([...merged.values()].map(({ name, value }) => [name, value]));
}

/** 读取响应体文本用于诊断；读取失败时返回空串。 */
async function readResponseBody(response: Response): Promise<string> {
  try {
    return truncateChars(await response.text(), MAX_ERROR_BODY_CHARS);
  } catch {
    return '';
  }
}

/** 判断 fetch 抛出的错误是否为超时 / 取消。 */
function isAbortError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const name = (error as { name?: unknown }).name;
  return name === 'TimeoutError' || name === 'AbortError';
}

/** 提取错误描述文本（不含请求头 / 密钥）。 */
function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

/** 从响应体中读取 token 用量；无有效字段时返回 undefined。 */
function readUsage(body: ChatCompletionBody): LlmUsage | undefined {
  const usage = body.usage;
  if (usage === undefined) return undefined;
  const result: LlmUsage = {};
  if (typeof usage.prompt_tokens === 'number') result.promptTokens = usage.prompt_tokens;
  if (typeof usage.completion_tokens === 'number')
    result.completionTokens = usage.completion_tokens;
  if (typeof usage.total_tokens === 'number') result.totalTokens = usage.total_tokens;
  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * 从响应体中提取模型输出文本。
 *
 * 兼容 `content` 为字符串与 content parts 数组两种格式；模型返回空文本 / 缺失 content
 * 时返回空串，不抛错——由管线按「清洗为空回退原文 + 保留 issues」处理。
 */
function extractContent(body: ChatCompletionBody): string {
  const choices = body.choices;
  if (!Array.isArray(choices) || choices.length === 0) return '';
  const content = choices[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'object' && part !== null) {
          const text = (part as { text?: unknown }).text;
          if (typeof text === 'string') return text;
        }
        return '';
      })
      .join('')
      .trim();
  }
  return '';
}

/**
 * 构建 OpenAI 兼容请求体（供真实请求与 `--dry-run` 共用，保证预览与真实调用一致）。
 *
 * 提供方差异（以 docs/providers.md 为准）：
 * - DeepSeek：映射 `temperature`、`max_tokens`；thinking 关闭时不发送 thinking 字段；
 *   不发送 `top_p` / `frequency_penalty` / `presence_penalty`；
 * - ChatGPT：映射 `reasoning_effort`、`verbosity`、`max_tokens`；不发送 `temperature`。
 */
export function buildRequestBody(
  provider: ProviderId,
  model: string,
  system: string,
  user: string,
  parameters: ProviderParameters,
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    stream: false,
  };

  if (parameters.maxOutputTokens !== undefined) {
    body.max_tokens = parameters.maxOutputTokens;
  }

  if (provider === 'deepseek') {
    if (parameters.temperature !== undefined) body.temperature = parameters.temperature;
    // thinking 关闭是默认策略：不发送 thinking 字段，避免把推理过程带进正文（notes 已说明）。
    // 若调用方显式要求开启，则按官方协议发送 enabled。
    if (parameters.thinking === 'enabled') body.thinking = { type: 'enabled' };
    return body;
  }

  // ChatGPT：推理模型不支持 temperature，改用 reasoning_effort / verbosity。
  if (parameters.reasoningEffort !== undefined) body.reasoning_effort = parameters.reasoningEffort;
  if (parameters.verbosity !== undefined) body.verbosity = parameters.verbosity;
  return body;
}

/** 解析生效的 API key：显式选项优先，其次环境变量配置；空串视为缺失。 */
function resolveApiKey(options: HttpClientOptions, config: ResolvedProviderConfig): string {
  const explicit = options.apiKey?.trim() ?? '';
  const fromEnv = config.apiKey?.trim() ?? '';
  const apiKey = explicit !== '' ? explicit : fromEnv;
  if (apiKey === '') {
    throw new ProviderConfigError(config.provider, config.label, config.apiKeyEnv);
  }
  return apiKey;
}

/**
 * 创建 OpenAI 兼容客户端。
 *
 * 缺少 API key 时在创建阶段抛 `ProviderConfigError`（不联网）；
 * 超时抛 `LlmTimeoutError`，其余请求失败抛 `LlmRequestError`；错误信息不含密钥。
 */
export function createOpenAICompatibleClient(
  provider: ProviderId,
  config: ResolvedProviderConfig,
  options: HttpClientOptions = {},
): LlmClient {
  const apiKey = resolveApiKey(options, config);
  const baseUrl = (options.baseUrl ?? config.baseUrl).trim().replace(/\/+$/u, '');
  const requestedModel = options.model?.trim();
  const model =
    requestedModel !== undefined && requestedModel !== '' ? requestedModel : config.model;
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const endpoint = `${baseUrl}/chat/completions`;
  // 默认头先设置，自定义头最后合并（同名覆盖）；自定义头不参与日志 / 错误信息。
  const requestHeaders = mergeRequestHeaders(
    {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    options.headers,
  );

  return {
    provider,
    model,
    async complete(request: LlmRequest): Promise<LlmResponse> {
      const timeoutSignal = AbortSignal.timeout(timeoutMs);
      const signal =
        request.signal === undefined
          ? timeoutSignal
          : AbortSignal.any([timeoutSignal, request.signal]);

      let response: Response;
      try {
        response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: requestHeaders,
          body: JSON.stringify(
            buildRequestBody(provider, model, request.system, request.user, request.parameters),
          ),
          signal,
        });
      } catch (error) {
        if (request.signal?.aborted === true) {
          throw new LlmRequestError(`请求 ${provider} 已取消`, { provider });
        }
        if (isAbortError(error)) throw new LlmTimeoutError(provider, timeoutMs);
        throw new LlmRequestError(`请求 ${provider} 失败：${errorMessage(error)}`, { provider });
      }

      if (!response.ok) {
        const responseBody = await readResponseBody(response);
        const detail = responseBody === '' ? '' : `，响应：${responseBody}`;
        throw new LlmRequestError(`请求 ${provider} 失败：HTTP ${response.status}${detail}`, {
          provider,
          status: response.status,
          responseBody,
        });
      }

      let body: ChatCompletionBody;
      try {
        body = (await response.json()) as ChatCompletionBody;
      } catch {
        throw new LlmRequestError(`请求 ${provider} 失败：响应不是合法 JSON`, {
          provider,
          status: response.status,
        });
      }

      const content = extractContent(body);
      const usage = readUsage(body);
      return usage === undefined ? { content } : { content, usage };
    },
  };
}
