/**
 * DeepSeek 采样参数（按场景）。
 *
 * 依据 `docs/research/deepseek.md`：
 * - 口语 / 文风场景显式关闭 thinking（V4.1-Flash-1017 thinking 默认开启）；
 * - 非 thinking 下 temperature 有效，按场景取 1.1 / 1.0 / 0.95 / 0.9 / 0.85；
 * - top_p 在非 thinking 下固定 1.0，frequency / presence_penalty 已废弃，
 *   因此参数对象里不设置这些字段，避免误导调用方。
 */

import type { StyleScene } from '@remove-ai-feel/core';
import type { ProviderParameters } from '../../types.ts';

/** 各场景 temperature（chat / post / reply / long-form / thought）。 */
export const DEEPSEEK_TEMPERATURE_BY_SCENE: Readonly<Record<StyleScene, number>> = {
  chat: 1.1,
  post: 1.0,
  reply: 0.95,
  'long-form': 0.9,
  thought: 0.85,
};

/** 各场景最大输出 token 数（短文案短、长文放宽）。 */
export const DEEPSEEK_MAX_OUTPUT_TOKENS_BY_SCENE: Readonly<Record<StyleScene, number>> = {
  chat: 160,
  post: 160,
  reply: 160,
  'long-form': 1600,
  thought: 120,
};

/** 覆盖到所有场景的固定说明（写进 CLI providers 输出与文档）。 */
const DEEPSEEK_PARAMETER_NOTES: readonly string[] = [
  'thinking 关闭：口语 / 文风场景用非思考模式，避免推理过程带出解释腔与总结腔。',
  'temperature 按场景设定（chat 1.1 / post 1.0 / reply 0.95 / long-form 0.9 / thought 0.85）。',
  '非 thinking 下 top_p 固定 1.0，frequency_penalty / presence_penalty 已废弃，因此不设置这些参数。',
];

/** 按场景返回 DeepSeek 采样参数。 */
export function deepseekParametersFor(scene: StyleScene): ProviderParameters {
  return {
    temperature: DEEPSEEK_TEMPERATURE_BY_SCENE[scene],
    thinking: 'disabled',
    maxOutputTokens: DEEPSEEK_MAX_OUTPUT_TOKENS_BY_SCENE[scene],
    notes: DEEPSEEK_PARAMETER_NOTES,
  };
}
