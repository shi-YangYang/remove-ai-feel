/**
 * ChatGPT 采样 / 推理参数（按场景）。
 *
 * 依据 `docs/research/chatgpt.md` 的调研结论与 OpenAI 推理模型现状：
 * 推理模型不接受 temperature，改用 `reasoning_effort` 与 `verbosity` 控制；
 * 因此参数对象里**不设置 temperature**，notes 写明原因（以官方文档为准）。
 */

import type { StyleScene } from '@remove-ai-feel/core';
import type { ProviderParameters } from '../../types.ts';

/** 各场景 reasoning_effort（默认 minimal，long-form 放宽为 low）。 */
export const CHATGPT_REASONING_EFFORT_BY_SCENE: Readonly<
  Record<StyleScene, 'minimal' | 'low' | 'medium' | 'high'>
> = {
  chat: 'minimal',
  post: 'minimal',
  reply: 'minimal',
  'long-form': 'low',
  thought: 'minimal',
};

/** 各场景 verbosity（固定 low：压掉铺垫、总结与客套）。 */
export const CHATGPT_VERBOSITY_BY_SCENE: Readonly<Record<StyleScene, 'low' | 'medium' | 'high'>> = {
  chat: 'low',
  post: 'low',
  reply: 'low',
  'long-form': 'low',
  thought: 'low',
};

/** 各场景最大输出 token 数（短文案短、长文放宽）。 */
export const CHATGPT_MAX_OUTPUT_TOKENS_BY_SCENE: Readonly<Record<StyleScene, number>> = {
  chat: 200,
  post: 200,
  reply: 200,
  'long-form': 2000,
  thought: 150,
};

/** 覆盖到所有场景的固定说明（写进 CLI providers 输出与文档）。 */
const CHATGPT_PARAMETER_NOTES: readonly string[] = [
  '不设置 temperature：推理模型不支持温度参数，温度相关行为以 OpenAI 官方文档为准。',
  'reasoning_effort 默认 minimal（long-form 放宽为 low）：减少中间推理，避免把推理腔带进正文。',
  'verbosity 固定 low：压掉铺垫、总结、客套与说教式收尾。',
];

/** 按场景返回 ChatGPT 采样 / 推理参数。 */
export function chatgptParametersFor(scene: StyleScene): ProviderParameters {
  return {
    reasoningEffort: CHATGPT_REASONING_EFFORT_BY_SCENE[scene],
    verbosity: CHATGPT_VERBOSITY_BY_SCENE[scene],
    maxOutputTokens: CHATGPT_MAX_OUTPUT_TOKENS_BY_SCENE[scene],
    notes: CHATGPT_PARAMETER_NOTES,
  };
}
