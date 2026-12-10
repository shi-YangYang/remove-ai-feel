/**
 * 客户端工厂统一出口。
 *
 * `createClient` 按 provider 分发；DeepSeek / ChatGPT 各自有独立工厂与环境变量，
 * 但共享同一套 OpenAI 兼容 HTTP 实现。
 */

import type { ProviderId } from '@remove-ai-feel/core';
import type { HttpClientOptions, LlmClient } from '../types.ts';
import { createChatGPTClient } from './chatgpt.ts';
import { createDeepSeekClient } from './deepseek.ts';

/** 按 provider 创建模型客户端。 */
export function createClient(provider: ProviderId, options: HttpClientOptions = {}): LlmClient {
  return provider === 'deepseek' ? createDeepSeekClient(options) : createChatGPTClient(options);
}

export { createDeepSeekClient } from './deepseek.ts';
export { createChatGPTClient } from './chatgpt.ts';
export {
  buildRequestBody,
  createOpenAICompatibleClient,
  DEFAULT_TIMEOUT_MS,
} from './openai-compatible.ts';
