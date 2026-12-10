/**
 * 提供方提示词注册表与对外构建入口。
 *
 * 调用方不感知内部目录结构：按 provider 分发到对应 `PromptPack`，
 * 统一返回 `BuiltPrompt`（system / user / parameters / packVersion）。
 */

import type { ProviderId } from '@remove-ai-feel/core';
import { chatgptPromptPack } from './providers/chatgpt/index.ts';
import { deepseekPromptPack } from './providers/deepseek/index.ts';
import type {
  BuiltPrompt,
  HumanizePromptRequest,
  PromptPack,
  PromptPackMeta,
  RewritePromptRequest,
} from './types.ts';

/** 提供方 → 提示词包。新增提供方时实现 `PromptPack` 并在此登记。 */
export const PROMPT_PACKS: Readonly<Record<ProviderId, PromptPack>> = {
  deepseek: deepseekPromptPack,
  chatgpt: chatgptPromptPack,
};

/** 取某个提供方的提示词包。 */
export function getPromptPack(provider: ProviderId): PromptPack {
  return PROMPT_PACKS[provider];
}

/** 列出全部提示词包的元信息（顺序稳定：deepseek、chatgpt）。 */
export function listPromptPacks(): readonly PromptPackMeta[] {
  return Object.values(PROMPT_PACKS).map((pack) => pack.meta);
}

/**
 * 构建生成提示词。
 * 未指定语言时使用该提供方包的默认语言（DeepSeek 中文、ChatGPT 英文）。
 */
export function buildHumanizePrompt(request: HumanizePromptRequest): BuiltPrompt {
  const pack = getPromptPack(request.provider);
  const language = request.language ?? pack.meta.defaultLanguage;
  const { system, user } = pack.build({
    scene: request.scene,
    language,
    topic: request.topic,
    persona: request.persona,
    audience: request.audience,
    extraInstructions: request.extraInstructions,
    constraints: request.constraints,
    sampleLines: request.sampleLines,
  });

  return {
    provider: request.provider,
    packVersion: pack.meta.version,
    scene: request.scene,
    language,
    system,
    user,
    parameters: pack.parametersFor(request.scene),
  };
}

/**
 * 构建带纠正问题的改写提示词。
 * 同一请求的 provider / scene / language / 约束与生成时保持一致，便于审计。
 */
export function buildRewritePrompt(request: RewritePromptRequest): BuiltPrompt {
  const pack = getPromptPack(request.provider);
  const language = request.language ?? pack.meta.defaultLanguage;
  const { system, user } = pack.buildRewrite({
    scene: request.scene,
    language,
    topic: request.topic,
    persona: request.persona,
    audience: request.audience,
    extraInstructions: request.extraInstructions,
    constraints: request.constraints,
    sampleLines: request.sampleLines,
    failedText: request.failedText,
    issues: request.issues,
    attempt: request.attempt,
  });

  return {
    provider: request.provider,
    packVersion: pack.meta.version,
    scene: request.scene,
    language,
    system,
    user,
    parameters: pack.parametersFor(request.scene),
  };
}
