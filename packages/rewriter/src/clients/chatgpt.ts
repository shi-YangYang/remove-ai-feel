/**
 * ChatGPT 客户端工厂。
 *
 * ChatGPT 使用 OpenAI 兼容协议与独立的环境变量（OPENAI_*）；
 * 参数映射（reasoning_effort / verbosity / max_tokens，不发送 temperature）由 OpenAI 兼容客户端统一处理。
 */

import type { HttpClientOptions, LlmClient } from '../types.ts';
import { resolveProviderConfig } from '../config.ts';
import { createOpenAICompatibleClient } from './openai-compatible.ts';

/** 创建 ChatGPT 客户端；缺少 OPENAI_API_KEY 时抛 ProviderConfigError（不联网）。 */
export function createChatGPTClient(options: HttpClientOptions = {}): LlmClient {
  const config = resolveProviderConfig('chatgpt', options.env);
  return createOpenAICompatibleClient('chatgpt', config, options);
}
