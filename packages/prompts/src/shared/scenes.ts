/**
 * 场景默认值与约束解析（跨提供方共享）。
 *
 * 提示词里的场景目标是「软约束」：写给模型看的字数 / 句数 / 标点目标；
 * lint 的「硬上限」由 `resolveLintLimits` 在软目标上放宽得出，供 CLI 与重写管线复用。
 * 这里只放与提供方无关的内容，DeepSeek / ChatGPT 的契约与反模式各自维护。
 */

import type { StyleScene } from '@remove-ai-feel/core';
import type {
  PromptConstraints,
  PromptLanguage,
  SceneDefaults,
  SceneDefaultsTable,
  SceneLintLimits,
} from '../types.ts';

/** 场景遍历顺序（CLI 帮助、测试与提示词表按此顺序）。 */
export const STYLE_SCENE_ORDER: readonly StyleScene[] = [
  'chat',
  'post',
  'reply',
  'long-form',
  'thought',
];

/**
 * 中文场景默认约束（提示词目标值，单位：可见字符）。
 *
 * 数值依据 `.ai/prompts/task-handoff-prompts.md`：
 * chat 60 字 / 3 句 / 逗号 2；post 80 / 2 / 2；reply 80 / 2 / 2；
 * long-form 600 / 12 / 6；thought 60 / 1 / 1。
 * long-form 是唯一允许分段与句号的场景，因此 `noMarkdown` 默认 false。
 */
export const SCENE_DEFAULTS: SceneDefaultsTable = {
  chat: {
    maxChars: 60,
    maxSentences: 3,
    maxCommas: 2,
    maxQuestions: 1,
    noMarkdown: true,
  },
  post: {
    maxChars: 80,
    maxSentences: 2,
    maxCommas: 2,
    maxQuestions: 0,
    noMarkdown: true,
  },
  reply: {
    maxChars: 80,
    maxSentences: 2,
    maxCommas: 2,
    maxQuestions: 1,
    noMarkdown: true,
  },
  'long-form': {
    maxChars: 600,
    maxSentences: 12,
    minSentences: 3,
    maxCommas: 6,
    maxQuestions: 2,
    noMarkdown: false,
  },
  thought: {
    maxChars: 60,
    maxSentences: 1,
    maxCommas: 1,
    maxQuestions: 0,
    noMarkdown: true,
  },
};

/**
 * 英文场景默认约束（提示词目标值，单位：拉丁词；maxCommas / maxQuestions 仍按标点 / 句数）。
 *
 * 依据 decision-009 / spec-007：英文不能用中文的「字」上限（600 字 ≈ 数百词会误判），
 * 英文表独立维护，提示词与 lint 使用同一套词单位目标。
 */
export const SCENE_DEFAULTS_EN: SceneDefaultsTable = {
  chat: {
    maxChars: 40,
    maxSentences: 3,
    maxCommas: 2,
    maxQuestions: 1,
    noMarkdown: true,
  },
  post: {
    maxChars: 50,
    maxSentences: 2,
    maxCommas: 2,
    maxQuestions: 0,
    noMarkdown: true,
  },
  reply: {
    maxChars: 50,
    maxSentences: 2,
    maxCommas: 2,
    maxQuestions: 1,
    noMarkdown: true,
  },
  'long-form': {
    maxChars: 400,
    maxSentences: 12,
    minSentences: 3,
    maxCommas: 6,
    maxQuestions: 2,
    noMarkdown: false,
  },
  thought: {
    maxChars: 40,
    maxSentences: 1,
    maxCommas: 1,
    maxQuestions: 0,
    noMarkdown: true,
  },
};

/** 场景标签（中文 / 英文）。 */
export const SCENE_LABELS: Readonly<Record<PromptLanguage, Readonly<Record<StyleScene, string>>>> =
  {
    zh: {
      chat: '对话',
      post: '动态',
      reply: '回复',
      'long-form': '长文',
      thought: '内心念头',
    },
    en: {
      chat: 'Chat',
      post: 'Post',
      reply: 'Reply',
      'long-form': 'Long-form',
      thought: 'Inner thought',
    },
  };

/** 场景一句话说明（写进提示词的「写作场景」小节）。 */
export const SCENE_DESCRIPTIONS: Readonly<
  Record<PromptLanguage, Readonly<Record<StyleScene, string>>>
> = {
  zh: {
    chat: '一段聊天里的直接回应：先接住对方的话，再说自己的，可短可碎。',
    post: '发在社交平台的一条动态：像随手打的一句话，不是作文。',
    reply: '对一条消息 / 评论的回复：先给答复，再补一句；可以只说「行」「不知道」。',
    'long-form': '一篇较长的完整文字：允许分段、允许句号，但不要分点列表，也不要总结腔。',
    thought: '一句第一人称的内心念头：口语、片段、可以不完整。',
  },
  en: {
    chat: 'One direct turn in a conversation: react first, then add your own bit; short and fragmentary is fine.',
    post: 'One social-feed post: like a line typed offhand, not an essay.',
    reply:
      'A reply to a message or comment: answer first, then one more sentence; "ok" or "no idea" is fine.',
    'long-form':
      'A longer piece of prose: paragraphs and periods are allowed, but no bullet points and no summarizing wrap-up.',
    thought:
      'One first-person inner thought: spoken, fragmentary, does not need to be a full sentence.',
  },
};

/** 取场景标签；语言缺省按中文。 */
export function getSceneLabel(scene: StyleScene, language: PromptLanguage = 'zh'): string {
  return SCENE_LABELS[language][scene];
}

/** 取场景说明；语言缺省按中文。 */
export function getSceneDescription(scene: StyleScene, language: PromptLanguage = 'zh'): string {
  return SCENE_DESCRIPTIONS[language][scene];
}

/** lint 字数上限相对提示词目标的放宽倍率（软目标 × 1.5 作为硬上限）。 */
export const LINT_MAX_CHARS_RATIO = 1.5;

/** lint 逗号上限相对提示词目标的放宽倍率（软目标 × 2 作为硬上限）。 */
export const LINT_MAX_COMMAS_RATIO = 2;

/** 默认 AI 腔分数上限：达到即 error（与 core lintSpeech 默认值一致）。 */
export const DEFAULT_AI_SCORE_LIMIT = 60;

/** 长文场景放宽后的 AI 腔分数上限。 */
export const LONG_FORM_AI_SCORE_LIMIT = 70;

/**
 * 合并场景默认值与调用方覆盖值，返回生效的约束。
 *
 * - `language` 缺省 `zh`；`en` 使用 `SCENE_DEFAULTS_EN`（词单位），其余按中文（字单位）；
 * - `maxChars` / `maxSentences` / `maxCommas` / `noMarkdown` 永远有值；
 * - `minSentences` / `maxQuestions` 缺失时不强制（结果里不带该字段）；
 * - 覆盖值只替换显式传入的字段，`0` 与 `false` 是有效覆盖。
 */
export function resolveConstraints(
  scene: StyleScene,
  overrides?: PromptConstraints,
  language: PromptLanguage = 'zh',
): Required<Pick<PromptConstraints, 'maxChars' | 'maxSentences' | 'maxCommas' | 'noMarkdown'>> &
  PromptConstraints {
  const defaults: SceneDefaults = (language === 'en' ? SCENE_DEFAULTS_EN : SCENE_DEFAULTS)[scene];
  const resolved: Required<
    Pick<PromptConstraints, 'maxChars' | 'maxSentences' | 'maxCommas' | 'noMarkdown'>
  > &
    PromptConstraints = {
    maxChars: overrides?.maxChars ?? defaults.maxChars,
    maxSentences: overrides?.maxSentences ?? defaults.maxSentences,
    maxCommas: overrides?.maxCommas ?? defaults.maxCommas,
    noMarkdown: overrides?.noMarkdown ?? defaults.noMarkdown,
  };

  const minSentences = overrides?.minSentences ?? defaults.minSentences;
  if (minSentences !== undefined) resolved.minSentences = minSentences;

  const maxQuestions = overrides?.maxQuestions ?? defaults.maxQuestions;
  if (maxQuestions !== undefined) resolved.maxQuestions = maxQuestions;

  if (overrides?.allowQuestions !== undefined) {
    resolved.allowQuestions = overrides.allowQuestions;
  }

  return resolved;
}

/**
 * 由场景软目标放宽出 lint 硬上限，供 CLI / 重写管线直接传给 `lintSpeech`。
 *
 * - 长度上限 = 软目标 × 1.5（四舍五入；中文按字符、英文按词）；
 * - 逗号上限 = 软目标 × 2；
 * - 问句上限沿用场景约束；显式 `allowQuestions: false` 时归零；
 * - AI 腔分数上限默认 60，long-form 放宽为 70。
 * - `language` 缺省 `zh`，需与提示词实际语言一致（pipeline 使用 prompt.language）。
 */
export function resolveLintLimits(
  scene: StyleScene,
  constraints?: PromptConstraints,
  language: PromptLanguage = 'zh',
): SceneLintLimits {
  const resolved = resolveConstraints(scene, constraints, language);
  const limits: SceneLintLimits = {
    maxChars: Math.round(resolved.maxChars * LINT_MAX_CHARS_RATIO),
    maxCommas: resolved.maxCommas * LINT_MAX_COMMAS_RATIO,
    aiScoreLimit: scene === 'long-form' ? LONG_FORM_AI_SCORE_LIMIT : DEFAULT_AI_SCORE_LIMIT,
  };

  if (resolved.allowQuestions === false) {
    limits.maxQuestions = 0;
  } else if (resolved.maxQuestions !== undefined) {
    limits.maxQuestions = resolved.maxQuestions;
  }

  return limits;
}
