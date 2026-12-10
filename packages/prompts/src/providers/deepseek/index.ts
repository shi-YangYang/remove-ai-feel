/**
 * DeepSeek 提示词包：组装 `PromptPack`（元信息 / 参数 / 生成 / 改写）。
 *
 * 包默认语言为中文；契约、反模式与场景规则均可按 zh / en 切换，
 * 参数使用 thinking 关闭 + 分场景 temperature，不设置 top_p / penalty。
 */

import type { PromptPack } from '../../types.ts';
import { deepseekParametersFor } from './parameters.ts';
import { buildDeepSeekPrompt, buildDeepSeekRewritePrompt } from './prompts.ts';

/** DeepSeek 提示词包。 */
export const deepseekPromptPack: PromptPack = {
  meta: {
    provider: 'deepseek',
    version: '0.1.0',
    label: 'DeepSeek 提示词包',
    defaultLanguage: 'zh',
    languages: ['zh', 'en'],
    description:
      '面向 DeepSeek 的中文优先提示词包：常驻文风契约、结构型反模式、数值化句长与标点约束；thinking 关闭并按场景给出 temperature。',
  },
  parametersFor: deepseekParametersFor,
  build: buildDeepSeekPrompt,
  buildRewrite: buildDeepSeekRewritePrompt,
};
