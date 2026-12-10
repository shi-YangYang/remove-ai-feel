/**
 * 提供方配置解析与错误类型。
 *
 * - 配置只从环境变量（或调用方显式传入的选项）读取，密钥不落盘、不入日志；
 * - 错误信息只包含环境变量名与诊断字段，绝不包含密钥值；
 * - `resolveProviderConfig` 不因缺密钥抛错（返回 `apiKey: undefined`），
 *   由创建客户端时抛 `ProviderConfigError`，保证离线命令（providers / dry-run）无需密钥。
 */

import type { ProviderId } from '@remove-ai-feel/core';
import type { ResolvedProviderConfig } from './types.ts';

/** 提供方环境变量与默认值（与 docs/providers.md 一致）。 */
interface ProviderEnvSpec {
  label: string;
  apiKeyEnv: string;
  baseUrlEnv: string;
  modelEnv: string;
  defaultBaseUrl: string;
  defaultModel: string;
}

/** 提供方配置表。 */
const PROVIDER_ENV: Readonly<Record<ProviderId, ProviderEnvSpec>> = {
  deepseek: {
    label: 'DeepSeek',
    apiKeyEnv: 'DEEPSEEK_API_KEY',
    baseUrlEnv: 'DEEPSEEK_BASE_URL',
    modelEnv: 'DEEPSEEK_MODEL',
    defaultBaseUrl: 'https://api.deepseek.com',
    defaultModel: 'deepseek-flash',
  },
  chatgpt: {
    label: 'ChatGPT',
    apiKeyEnv: 'OPENAI_API_KEY',
    baseUrlEnv: 'OPENAI_BASE_URL',
    modelEnv: 'OPENAI_MODEL',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-5-mini',
  },
};

/** 取环境变量字符串并去除首尾空白；缺失 / 空白返回 undefined。 */
function readEnv(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const value = env[key];
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

/** 去掉 base URL 末尾斜杠（客户端统一拼 `/chat/completions`）。 */
export function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/u, '');
}

/**
 * 解析提供方配置：读取 API key / base URL / model，并给出环境变量名与默认值。
 *
 * - 显式 `env` 缺省为 `process.env`；
 * - 空串 / 空白环境变量按未配置处理；
 * - `apiKey` 缺失时返回 undefined，不抛错（由 createClient 抛 ProviderConfigError）。
 */
export function resolveProviderConfig(
  provider: ProviderId,
  env: NodeJS.ProcessEnv = process.env,
): ResolvedProviderConfig {
  const spec = PROVIDER_ENV[provider];
  return {
    provider,
    label: spec.label,
    apiKey: readEnv(env, spec.apiKeyEnv),
    baseUrl: normalizeBaseUrl(readEnv(env, spec.baseUrlEnv) ?? spec.defaultBaseUrl),
    model: readEnv(env, spec.modelEnv) ?? spec.defaultModel,
    apiKeyEnv: spec.apiKeyEnv,
    baseUrlEnv: spec.baseUrlEnv,
    modelEnv: spec.modelEnv,
    defaultBaseUrl: spec.defaultBaseUrl,
    defaultModel: spec.defaultModel,
  };
}

// ---------------------------------------------------------------------------
// 错误类型
// ---------------------------------------------------------------------------

/** 配置错误（缺少 API key）：CLI 映射退出码 2，不联网。 */
export class ProviderConfigError extends Error {
  readonly provider: ProviderId;
  /** 缺失的环境变量名（绝不包含密钥值）。 */
  readonly envVar: string;

  constructor(provider: ProviderId, label: string, envVar: string) {
    super(`缺少 ${label} API 密钥：请设置环境变量 ${envVar}（不要把密钥写进代码或仓库）`);
    this.name = 'ProviderConfigError';
    this.provider = provider;
    this.envVar = envVar;
  }
}

/** 请求错误（HTTP 非 2xx / 网络失败 / 响应非法）：CLI 映射退出码 3。 */
export class LlmRequestError extends Error {
  readonly provider: ProviderId | undefined;
  /** HTTP 状态码；网络失败或响应非法时缺省。 */
  readonly status: number | undefined;
  /** 截断后的响应文本（最多 500 字，用于诊断，不含密钥）。 */
  readonly responseBody: string | undefined;

  constructor(
    message: string,
    options: { provider?: ProviderId; status?: number; responseBody?: string } = {},
  ) {
    super(message);
    this.name = 'LlmRequestError';
    this.provider = options.provider;
    this.status = options.status;
    this.responseBody = options.responseBody;
  }
}

/** 超时错误（AbortSignal.timeout 触发）：继承请求错误，CLI 优先识别并映射退出码 3。 */
export class LlmTimeoutError extends LlmRequestError {
  readonly timeoutMs: number;

  constructor(provider: ProviderId, timeoutMs: number) {
    super(`请求 ${provider} 超时（${timeoutMs}ms），未对网络错误自动重试`, {
      provider,
      responseBody: undefined,
    });
    this.name = 'LlmTimeoutError';
    this.timeoutMs = timeoutMs;
  }
}
