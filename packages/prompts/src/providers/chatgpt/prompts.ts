/**
 * ChatGPT 提示词构建：生成（build）与带纠正问题的改写（buildRewrite）。
 *
 * 与 DeepSeek 包共享拼装工具与场景默认值，但内容独立演进：
 * 英文优先的常驻契约、英文反模式词表、英文场景写法与输出格式；
 * 不要求 JSON 输出，只要求 plain prose。
 */

import type { StyleScene } from '@remove-ai-feel/core';
import {
  joinSections,
  renderAntiPatterns,
  renderAudienceBlock,
  renderConstraintSummary,
  renderExtraInstructionsBlock,
  renderIssuesBlock,
  renderLanguageDirective,
  renderNumbered,
  renderPersonaBlock,
  renderSampleLines,
  renderTopicBlock,
} from '../../shared/format.ts';
import type { ConstraintNumbers } from '../../shared/format.ts';
import { getSceneDescription, getSceneLabel, resolveConstraints } from '../../shared/scenes.ts';
import type { PackBuildRequest, PackRewriteRequest, PromptLanguage } from '../../types.ts';
import { getChatGPTAntiPatterns } from './anti-patterns.ts';
import { getChatGPTContract, getChatGPTEditorContract } from './contract.ts';

/** ChatGPT 身份设定：写作者本人，不是助手，不报幕。 */
function chatGptIdentity(language: PromptLanguage): string {
  return language === 'en'
    ? 'You are the person writing this text, not an AI assistant. Write it directly in plain prose; never announce or explain what you are doing.'
    : '你就是这段文字的作者，不是 AI 助手：用普通文字直接写，不要解释或报幕。';
}

/** 场景小节：让模型知道这次写的是对话 / 动态 / 回复 / 长文 / 念头。 */
function chatGptSceneBlock(scene: StyleScene, language: PromptLanguage): string {
  const label = getSceneLabel(scene, language);
  const description = getSceneDescription(scene, language);
  return language === 'zh'
    ? `【写作场景】${label}：${description}`
    : `[Scene] ${label}: ${description}`;
}

/** 各场景的写法规则（英文）。 */
const CHATGPT_SCENE_RULES_EN: Readonly<
  Record<StyleScene, (constraints: ConstraintNumbers) => readonly string[]>
> = {
  chat: () => [
    'Write only this chat turn: react to what was said, then add your own bit. Do not answer every point.',
    'A fragment, a flat "yeah", or one short question is enough; dodge or skip when that is more natural.',
    'No summary of the exchange, no uplift, no aphorism at the end.',
  ],
  post: () => [
    'Write one offhand feed post: one or two sentences, as if you typed it and hit send.',
    'A fragment is fine; no context-setting, no mini-essay, no hashtags, no emoji.',
    'No summary of the day, no lesson, no motivational closer.',
  ],
  reply: () => [
    'Answer first: yes / no / no idea / later. Then one reason or your own thought.',
    'Do not restate the question, do not perform politeness, do not analyze the other person.',
    'Short is fine. Do not pad it out.',
  ],
  'long-form': (constraints) => [
    `Write about ${constraints.maxSentences} sentences of plain prose (up to about ${constraints.maxChars} words); paragraph breaks and periods are allowed.`,
    'No headings, no bullet lists, no bold, no "In conclusion", no summarizing paragraph.',
    'Start with the content; stop when the point is made; no motivational close.',
  ],
  thought: () => [
    'Write one first-person inner thought, as if muttered under your breath.',
    'A few words, a fragment, a filler word is enough; it does not need to be a full sentence.',
    'No explanation, no summary, no scene-setting.',
  ],
};

/** 各场景的写法规则（中文）。 */
const CHATGPT_SCENE_RULES_ZH: Readonly<
  Record<StyleScene, (constraints: ConstraintNumbers) => readonly string[]>
> = {
  chat: () => [
    '只写这一轮聊天要说的话：先反应，再说自己的，不必逐点回应。',
    '半句、「嗯」或一句短问题就够；不要连续追问。',
    '不总结这段对话、不升华、不用金句收尾。',
  ],
  post: () => [
    '写一条随手发的动态：一到两句，像打完字就发出去。',
    '可以只有半句；不交代背景、不写小作文、不加话题标签、不加 emoji。',
    '不总结今天、不讲道理、不鸡汤收尾。',
  ],
  reply: () => [
    '先回答：行 / 不行 / 不知道 / 晚点说；再补一句理由或自己的话。',
    '不复述对方的问题、不做礼貌表演、不替对方分析情绪。',
    '短一点没关系，不要为了礼貌硬凑。',
  ],
  'long-form': (constraints) => [
    `写一段普通文字，约 ${constraints.maxSentences} 句（不超过约 ${constraints.maxChars} 字）；允许分段和句号。`,
    '不要标题、不要分点、不要加粗、不要「总的来说」、不要总结段。',
    '开头直接进入内容，说完就停，不鸡汤收尾。',
  ],
  thought: () => [
    '只写一句第一人称的内心念头，像小声嘀咕。',
    '几个字、一个片段、一个语气词都够；不必是完整句子。',
    '不解释、不总结、不铺垫场景。',
  ],
};

/** 选语言对应的场景规则。 */
function chatGptSceneRules(
  scene: StyleScene,
  language: PromptLanguage,
  constraints: ConstraintNumbers,
): readonly string[] {
  const rules = language === 'zh' ? CHATGPT_SCENE_RULES_ZH : CHATGPT_SCENE_RULES_EN;
  return rules[scene](constraints);
}

/** 生成场景的完整规则块：标题 + 编号规则 + 数值约束。 */
function chatGptGenerationRules(
  scene: StyleScene,
  language: PromptLanguage,
  constraints: ConstraintNumbers,
): string {
  return joinSections([
    language === 'zh' ? '【这次怎么写的规则】' : '[Rules for this piece]',
    renderNumbered(chatGptSceneRules(scene, language, constraints)),
    renderConstraintSummary(constraints, language),
  ]);
}

/** 编辑身份：编辑已有文字，不是作者，不重新创作。 */
function chatGptEditorIdentity(language: PromptLanguage): string {
  return language === 'zh'
    ? '你是一名文字编辑，不是这篇文字的作者：你的工作是去掉 AI 腔，不改变内容，也不重新创作。'
    : 'You are an editor, not the author of this text: your job is to remove the AI tone without changing the content or recreating it.';
}

/** 编辑任务的语言指令（与生成提示的「写出」措辞区分）。 */
function chatGptEditorLanguageDirective(language: PromptLanguage): string {
  return language === 'zh' ? '用简体中文编辑下面这段文字。' : 'Edit the text below in English.';
}

/** 编辑输出格式：只输出最终稿，不输出事实清单 / 解释 / 前后对比。 */
function chatGptEditorOutputFormat(language: PromptLanguage): string {
  return language === 'zh'
    ? '【输出格式】只输出编辑后的最终文字：不要输出事实清单、解释、前后对比、问题清单或 Markdown 代码块。'
    : 'Output format: only the final edited text. No fact list, explanation, before/after, issue list or code fences.';
}

/** 输出格式要求（ChatGPT 包：plain prose，不要求 JSON，无开场 / 收尾）。 */
function chatGptOutputFormat(scene: StyleScene, language: PromptLanguage): string {
  if (language === 'zh') {
    return scene === 'long-form'
      ? '【输出格式】只输出正文，段落之间空一行：不要标题、不要分点、不要加粗、不要总结段、不要开场白或收尾；用简体中文写。'
      : '【输出格式】只输出最终文本，用普通文字：不要开场白、不要收尾服务语、不要标题、不要分点、不要加粗、不要代码块、不要整段引号；用简体中文写。';
  }
  return scene === 'long-form'
    ? 'Output format: only the prose, in paragraphs separated by blank lines. No heading, no bullet lists, no bold, no summarizing paragraph, no preamble or sign-off. Write in English.'
    : 'Output format: only the final text in plain prose. No preamble, no sign-off, no headings, no bullet lists, no bold, no code fences, no quotes around the whole text. Write in English.';
}

/** 试用第几次尝试的说明（便于审计重写链路）。 */
function chatGptAttemptLine(attempt: number, language: PromptLanguage): string {
  return language === 'zh'
    ? `这是第 ${attempt} 次尝试：上一轮文字被代码检测出问题，这次只针对这些问题编辑。`
    : `This is attempt ${attempt}: the previous round was flagged by the checker. Edit around those issues this time.`;
}

/** 无话题时的兜底指令。 */
function chatGptTopicFallback(language: PromptLanguage): string {
  return language === 'zh'
    ? '【要写什么】按场景自由写，但必须具体、像真人写的，不要编造事实。'
    : '[What to write] Write something that fits the scene; be specific and human, and do not invent facts.';
}

/** 构建生成提示词。 */
export function buildChatGPTPrompt(request: PackBuildRequest): { system: string; user: string } {
  const { scene, language } = request;
  const constraints = resolveConstraints(scene, request.constraints, request.language);

  const system = joinSections([
    chatGptIdentity(language),
    renderLanguageDirective(language),
    chatGptSceneBlock(scene, language),
    getChatGPTContract(language),
    chatGptGenerationRules(scene, language, constraints),
    renderAntiPatterns(getChatGPTAntiPatterns(language), language),
    chatGptOutputFormat(scene, language),
  ]);

  const user = joinSections([
    renderTopicBlock(request.topic, language) || chatGptTopicFallback(language),
    renderPersonaBlock(request.persona, language),
    renderAudienceBlock(request.audience, language),
    renderSampleLines(request.sampleLines, language),
    renderExtraInstructionsBlock(request.extraInstructions, language),
    language === 'zh'
      ? '请按上面的契约和数值约束，写出这段文字。'
      : 'Write the piece now, following the contract and the numeric targets above.',
  ]);

  return { system, user };
}

/** 构建编辑任务提示词（与生成提示词分离；decision-011）。 */
export function buildChatGPTRewritePrompt(request: PackRewriteRequest): {
  system: string;
  user: string;
} {
  const { language, attempt } = request;

  const system = joinSections([
    chatGptEditorIdentity(language),
    chatGptEditorLanguageDirective(language),
    getChatGPTEditorContract(language),
    chatGptAttemptLine(attempt, language),
    chatGptEditorOutputFormat(language),
  ]);

  const attemptHeader =
    language === 'zh'
      ? `【第 ${attempt} 次尝试：编辑下面这段文字】`
      : `[Attempt ${attempt}: edit the text below]`;
  // 原文分隔符刻意不用 XML 风格标签：真实模型会把 <待改写文本>…</待改写文本> 当成空节点 /
  // 结构标记而忽略原文（C-ReD 长文本复现），改用非 XML 分隔。
  const textStart = language === 'zh' ? '【待改写文本开始】' : '[Text to rewrite starts]';
  const textEnd = language === 'zh' ? '【待改写文本结束】' : '[Text to rewrite ends]';
  const textIntro =
    language === 'zh'
      ? '以下是完整原文，不是空文本；必须返回编辑后的正文，不得空输出。'
      : 'Below is the complete original text. It is not empty; you must return the edited body, never an empty output.';

  const user = joinSections([
    attemptHeader,
    textIntro,
    textStart,
    request.failedText,
    textEnd,
    renderIssuesBlock(request.issues, language, attempt),
    renderExtraInstructionsBlock(request.extraInstructions, language),
    language === 'zh'
      ? '只输出编辑后的最终文字：不得为空、只输出标点或「无需修改」；确实无需修改则原样返回原文。'
      : 'Output only the final edited text: never empty, punctuation only or "no changes needed"; if no edit is needed, return the original text unchanged.',
  ]);

  return { system, user };
}
