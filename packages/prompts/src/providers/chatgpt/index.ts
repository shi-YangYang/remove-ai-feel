/**
 * ChatGPT 提示词包：组装 `PromptPack`（元信息 / 参数 / 生成 / 改写）。
 *
 * 包默认语言为英文；契约、反模式与场景规则均可按 en / zh 切换，
 * 参数使用 reasoningEffort + verbosity + maxOutputTokens，不设置 temperature。
 */

import type { PromptPack } from '../../types.ts';
import { chatgptParametersFor } from './parameters.ts';
import { buildChatGPTPrompt, buildChatGPTRewritePrompt } from './prompts.ts';

/** ChatGPT 提示词包。 */
export const chatgptPromptPack: PromptPack = {
  meta: {
    provider: 'chatgpt',
    version: '0.1.0',
    label: 'ChatGPT 提示词包',
    defaultLanguage: 'en',
    languages: ['zh', 'en'],
    description:
      '面向 ChatGPT 的英文优先提示词包：英文契约与反模式词表、句长节奏与 plain prose 输出要求；用 reasoningEffort / verbosity 控制，不设置 temperature。',
  },
  parametersFor: chatgptParametersFor,
  build: buildChatGPTPrompt,
  buildRewrite: buildChatGPTRewritePrompt,
};
