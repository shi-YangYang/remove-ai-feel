/**
 * `@remove-ai-feel/rewriter` 公共入口。
 *
 * 只导出 plan.md「公共接口契约」中的客户端、配置解析、错误类型、请求体构建与管线；
 * 不导出内部实现细节，避免上层绕过公共边界。
 */

export type {
  GenerateOptions,
  GenerateResult,
  HttpClientOptions,
  LlmClient,
  LlmRequest,
  LlmResponse,
  LlmUsage,
  ResolvedProviderConfig,
  RewriteTextOptions,
} from './types.ts';

export { resolveProviderConfig } from './config.ts';
export { LlmRequestError, LlmTimeoutError, ProviderConfigError } from './config.ts';

export {
  buildRequestBody,
  createChatGPTClient,
  createClient,
  createDeepSeekClient,
  createOpenAICompatibleClient,
  DEFAULT_TIMEOUT_MS,
} from './clients/index.ts';

export { generateStyled, rewriteText, rewriteTextWithFallback } from './pipeline.ts';
