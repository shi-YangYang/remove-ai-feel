/**
 * 核心常量：提供方、场景与文本语言的稳定枚举值。
 *
 * 这些常量与 `types.ts` 中的联合类型一一对应，供 CLI 参数校验、提示词注册表与测试遍历使用。
 */

import type { ProviderId, StyleScene, TextLanguage } from './types.ts';

/** 支持的提供方（顺序稳定，CLI 与文档按此顺序展示）。 */
export const PROVIDER_IDS: readonly ProviderId[] = ['deepseek', 'chatgpt'];

/** 支持的去 AI 味场景。 */
export const STYLE_SCENES: readonly StyleScene[] = [
  'chat',
  'post',
  'reply',
  'long-form',
  'thought',
];

/** 文本语言（mixed 表示中英混排，指标按字符口径统计）。 */
export const TEXT_LANGUAGES: readonly TextLanguage[] = ['zh', 'en', 'mixed'];
