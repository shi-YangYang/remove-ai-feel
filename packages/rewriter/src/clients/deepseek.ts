/**
 * DeepSeek 客户端工厂。
 *
 * DeepSeek 使用 OpenAI 兼容协议与独立的环境变量（DEEPSEEK_*）；
 * 参数映射（temperature / max_tokens、thinking 关闭策略）由 OpenAI 兼容客户端统一处理。
 */

import type { LlmClient } from '../types.ts';
import type { HttpClientOptions } from '../types.ts';
import { resolveProviderConfig } from '../config.ts';
import { createOpenAICompatibleClient } from './openai-compatible.ts';

/** 创建 DeepSeek 客户端；缺少 DEEPSEEK_API_KEY 时抛 ProviderConfigError（不联网）。 */
export function createDeepSeekClient(options: HttpClientOptions = {}): LlmClient {
  const config = resolveProviderConfig('deepseek', options.env);
  return createOpenAICompatibleClient('deepseek', config, options);
}
