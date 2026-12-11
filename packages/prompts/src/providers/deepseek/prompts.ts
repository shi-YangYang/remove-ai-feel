/**
 * DeepSeek 提示词构建：生成（build）与带纠正问题的改写（buildRewrite）。
 *
 * system 负责身份、常驻契约、场景写法规则、反模式与输出格式；
 * user 负责话题、人设、受众、few-shot 样句与额外要求（改写时再加待改写文本与问题清单）。
 * 所有长度 / 标点约束都是数值化的，避免「口语化、自然」这类无法执行的形容词。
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
import { getDeepSeekAntiPatterns } from './anti-patterns.ts';
import { getDeepSeekContract } from './contract.ts';

/** DeepSeek 身份设定：写作者本人，不是助手，不报幕。 */
function deepSeekIdentity(language: PromptLanguage): string {
  return language === 'zh'
    ? '你就是这段文字的作者，不是 AI 助手：直接写，不要解释你在做什么，也不要报幕。'
    : 'You are the person writing this text, not an AI assistant: write it directly, do not explain what you are doing, do not announce it.';
}

/** 场景小节：让模型知道这次写的是对话 / 动态 / 回复 / 长文 / 念头。 */
function deepSeekSceneBlock(scene: StyleScene, language: PromptLanguage): string {
  const label = getSceneLabel(scene, language);
  const description = getSceneDescription(scene, language);
  return language === 'zh'
    ? `【写作场景】${label}：${description}`
    : `[Scene] ${label}: ${description}`;
}

/** 各场景的写法规则（中文）。 */
const DEEPSEEK_SCENE_RULES_ZH: Readonly<
  Record<StyleScene, (constraints: ConstraintNumbers) => readonly string[]>
> = {
  chat: () => [
    '只写这一轮要说的话：先接住对方，再说自己的；不用回应对方提到的每一个点。',
    '可以只回半句、可以答偏、可以不接；可以反问，但不要连续追问。',
    '不要总结这段对话，不要升华，不要用金句收尾。',
  ],
  post: () => [
    '写一条随手发的动态：一到两句，像打完字就发出去。',
    '可以只有半句（「收工」「有点累」「来了」），不用交代背景，不用写完整。',
    '不总结今天、不升华、不喊口号、不加话题标签。',
  ],
  reply: () => [
    '先直接给答复（行 / 不行 / 不知道 / 晚点说），再补一句理由或自己的话。',
    '不客服腔、不替对方分析情绪、不先复述对方的问题。',
    '可以很短，不要为了礼貌硬凑长度。',
  ],
  'long-form': (constraints) => [
    `写成一段完整的文字，句数与字数按下面的数值目标（${constraints.maxSentences} 句左右、${constraints.maxChars} 字以内）。`,
    '长文是唯一例外：句末可以加「。」，句子也可以比短对话长；但不要分点、不要小标题、不要总结段。',
    '开头直接进入内容，不写「首先」「总的来说」；说完就停，不升华。',
  ],
  thought: () => [
    '只写一句第一人称的心里话，像随口嘀咕给自己听。',
    '可以只有几个字、可以不完整、可以有语气词；不用解释、不用总结。',
    '不写旁白、不写动作、不写括号说明。',
  ],
};

/** 各场景的写法规则（英文）。 */
const DEEPSEEK_SCENE_RULES_EN: Readonly<
  Record<StyleScene, (constraints: ConstraintNumbers) => readonly string[]>
> = {
  chat: () => [
    'Write only this chat turn: react to what was said, then add your own bit. Do not address every point.',
    'A fragment, "yeah", or a short question is enough; dodge or skip if that is more natural.',
    'Do not summarize the exchange, uplift it, or land an aphorism.',
  ],
  post: () => [
    'Write one offhand feed post: one or two sentences, the way you would type and send.',
    'A fragment is fine ("done for today", "kinda tired"); no context-setting, no full essay.',
    'No summary of the day, no uplift, no slogans, no hashtags.',
  ],
  reply: () => [
    'Answer first: yes / no / no idea / later. Then one reason or your own thought.',
    'No customer-service tone, no analyzing their feelings, no restating their question.',
    'Short is fine. Do not pad it out of politeness.',
  ],
  'long-form': (constraints) => [
    `Write a complete piece; follow the numeric target below (about ${constraints.maxSentences} sentences, up to about ${constraints.maxChars} words).`,
    'Long-form is the only exception: periods are allowed and sentences can be longer than in chat; but no bullet points, no headings, no summarizing paragraph.',
    'Start with the content itself (no "firstly", no "in conclusion"); stop when the point is made, no uplift.',
  ],
  thought: () => [
    'Write one first-person inner thought, as if muttered under your breath.',
    'A few words is enough; it does not need to be a complete sentence; fillers are fine.',
    'No narration, no action beats, no bracketed notes.',
  ],
};

/** 选语言对应的场景规则。 */
function deepSeekSceneRules(
  scene: StyleScene,
  language: PromptLanguage,
  constraints: ConstraintNumbers,
): readonly string[] {
  const rules = language === 'zh' ? DEEPSEEK_SCENE_RULES_ZH : DEEPSEEK_SCENE_RULES_EN;
  return rules[scene](constraints);
}

/** 生成场景的完整规则块：标题 + 编号规则 + 数值约束。 */
function deepSeekGenerationRules(
  scene: StyleScene,
  language: PromptLanguage,
  constraints: ConstraintNumbers,
): string {
  return joinSections([
    language === 'zh' ? '【这次怎么写的规则】' : '[Rules for this piece]',
    renderNumbered(deepSeekSceneRules(scene, language, constraints)),
    renderConstraintSummary(constraints, language),
  ]);
}

/** 改写场景的额外要求：只改表达、不改事实。 */
function deepSeekRewriteRules(language: PromptLanguage): string {
  const header = language === 'zh' ? '【改写要求】' : '[Rewrite rules]';
  const rules =
    language === 'zh'
      ? [
          '只改表达，不改事实：人物、时间、数字、承诺、关系、因果和结论都不变。',
          '必须真正改写：不能原样返回，不能只改标点；至少调整一半句子的句式和用词，保留全部信息与结尾。',
          '保留原意与关键信息：不新增没发生的事，也不删掉原句里的信息。',
          '按上面的文风契约和场景规则重写，逐条避开下面列出的问题。',
          '不要解释修改原因，不要输出前后对比，不要输出问题清单。',
        ]
      : [
          'Change the wording only. Facts, names, times, numbers, promises, relationships, causes and conclusions stay exactly the same.',
          'Actually rewrite it: never return the text unchanged and never only change punctuation; rewrite the sentence structure and wording of at least half the sentences, keeping all information and the ending.',
          'Keep the meaning and every key detail: add no events that did not happen, drop nothing from the original.',
          'Rewrite against the contract and scene rules above; fix every issue listed in the user message.',
          'Do not explain the edits, do not show a before/after, do not list the issues.',
        ];
  return joinSections([header, renderNumbered(rules)]);
}

/** 输出格式要求（DeepSeek 包：纯文本、无装饰、短场景句末不带句号）。 */
function deepSeekOutputFormat(scene: StyleScene, language: PromptLanguage): string {
  if (language === 'zh') {
    return scene === 'long-form'
      ? '【输出格式】只输出正文：不要标题、不要分点、不要总结、不要解释；段落之间空一行，句末可以加「。」。'
      : '【输出格式】只输出这段文字本身：不要解释、不要「好的」、不要 Markdown、不要代码块、不要引号包裹；句末不加「。」。';
  }
  return scene === 'long-form'
    ? 'Output format: only the prose. No title, no bullet points, no summary, no explanation; separate paragraphs with a blank line and periods are allowed.'
    : 'Output format: only the text itself. No explanation, no "Sure", no Markdown, no code fences, no wrapping quotes, no trailing period.';
}

/** 试用第几次尝试的说明（便于审计重写链路）。 */
function deepSeekAttemptLine(attempt: number, language: PromptLanguage): string {
  return language === 'zh'
    ? `这是第 ${attempt} 次尝试：上一轮文字已被代码检测出问题，这次要避开。`
    : `This is attempt ${attempt}: the previous round was flagged by the checker; avoid those issues this time.`;
}

/** 无话题时的兜底指令。 */
function deepSeekTopicFallback(language: PromptLanguage): string {
  return language === 'zh'
    ? '【要写什么】按场景自由写，但必须具体、像真人写的，不要编造事实。'
    : '[What to write] Write something that fits the scene; be specific and human, and do not invent facts.';
}

/** 构建生成提示词。 */
export function buildDeepSeekPrompt(request: PackBuildRequest): { system: string; user: string } {
  const { scene, language } = request;
  const constraints = resolveConstraints(scene, request.constraints, request.language);

  const system = joinSections([
    deepSeekIdentity(language),
    renderLanguageDirective(language),
    deepSeekSceneBlock(scene, language),
    getDeepSeekContract(language),
    deepSeekGenerationRules(scene, language, constraints),
    renderAntiPatterns(getDeepSeekAntiPatterns(language), language),
    deepSeekOutputFormat(scene, language),
  ]);

  const user = joinSections([
    renderTopicBlock(request.topic, language) || deepSeekTopicFallback(language),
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

/** 构建带纠正问题的改写提示词。 */
export function buildDeepSeekRewritePrompt(request: PackRewriteRequest): {
  system: string;
  user: string;
} {
  const { scene, language, attempt } = request;
  const constraints = resolveConstraints(scene, request.constraints, request.language);

  const system = joinSections([
    deepSeekIdentity(language),
    deepSeekAttemptLine(attempt, language),
    renderLanguageDirective(language),
    deepSeekSceneBlock(scene, language),
    getDeepSeekContract(language),
    deepSeekGenerationRules(scene, language, constraints),
    deepSeekRewriteRules(language),
    renderAntiPatterns(getDeepSeekAntiPatterns(language), language),
    deepSeekOutputFormat(scene, language),
  ]);

  const attemptHeader =
    language === 'zh'
      ? `【第 ${attempt} 次尝试：改写下面这段文字】`
      : `[Attempt ${attempt}: rewrite the text below]`;
  // 原文分隔符刻意不用 XML 风格标签：真实 DeepSeek 调用中 <待改写文本>…</待改写文本>
  // 会被模型当成空节点 / 结构标记而忽略原文（C-ReD 长文本复现），改用中文书名号式分隔，
  // 并在原文前明确声明「原文非空」，避免模型误判输入为空。
  const textStart = language === 'zh' ? '【待改写文本开始】' : '[Text to rewrite starts]';
  const textEnd = language === 'zh' ? '【待改写文本结束】' : '[Text to rewrite ends]';
  const textIntro =
    language === 'zh'
      ? '以下是完整原文，不是空文本，必须基于它改写。'
      : 'Below is the complete original text. It is not empty; you must rewrite it.';

  const user = joinSections([
    attemptHeader,
    textIntro,
    textStart,
    request.failedText,
    textEnd,
    renderIssuesBlock(request.issues, language, attempt),
    renderTopicBlock(request.topic, language),
    renderPersonaBlock(request.persona, language),
    renderAudienceBlock(request.audience, language),
    renderSampleLines(request.sampleLines, language),
    renderExtraInstructionsBlock(request.extraInstructions, language),
    language === 'zh'
      ? '只改表达，不改事实：原意、事实、时间、数字、承诺、关系与边界保持不变；不编造、不删关键信息。'
      : 'Change the wording only, never the facts: meaning, facts, times, numbers, promises, relationships and boundaries stay unchanged; do not invent or delete anything.',
    language === 'zh'
      ? '直接输出改写后的文字，不要解释修改原因、不要对比前后版本、不要输出问题清单。'
      : 'Output only the rewritten text: no explanation, no before/after, no issue list.',
  ]);

  return { system, user };
}
