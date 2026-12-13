/**
 * ChatGPT 提示词包测试：元信息、契约、反模式、参数、生成与改写提示词，
 * 重点断言与 DeepSeek 包的差异（英文反模式词表、reasoningEffort / verbosity、无 temperature）。
 */

import { describe, expect, it } from 'vitest';
import type { LintIssue } from '@remove-ai-feel/core';
import { STYLE_SCENE_ORDER } from '../../shared/scenes.ts';
import { chatgptPromptPack } from './index.ts';
import { getChatGPTAntiPatterns } from './anti-patterns.ts';
import { getChatGPTContract } from './contract.ts';
import {
  CHATGPT_REASONING_EFFORT_BY_SCENE,
  CHATGPT_VERBOSITY_BY_SCENE,
  chatgptParametersFor,
} from './parameters.ts';

/** 按 Unicode 码点计数，避免中文被算成两个字符。 */
function charLength(text: string): number {
  return [...text].length;
}

describe('ChatGPT 包元信息', () => {
  it('provider / 版本 / 默认语言 / 支持语言', () => {
    expect(chatgptPromptPack.meta.provider).toBe('chatgpt');
    expect(chatgptPromptPack.meta.version).toBe('0.1.0');
    expect(chatgptPromptPack.meta.defaultLanguage).toBe('en');
    expect(chatgptPromptPack.meta.languages).toEqual(['zh', 'en']);
    expect(chatgptPromptPack.meta.label).toContain('ChatGPT');
    expect(chatgptPromptPack.meta.description.length).toBeGreaterThan(10);
  });
});

describe('ChatGPT 常驻契约', () => {
  it('英文契约不超过 1200 字符并覆盖英文 AI 腔关键词', () => {
    const contract = getChatGPTContract('en');
    expect(charLength(contract)).toBeLessThanOrEqual(1200);
    for (const keyword of [
      'plain prose',
      'Vary sentence length',
      'delve',
      'tapestry',
      "it's not just X, it's Y",
      'I hope this helps',
      'In conclusion',
      'em dash',
      'bullet lists',
    ]) {
      expect(contract).toContain(keyword);
    }
  });

  it('中文版是等价翻译并点名中文 AI 腔症状', () => {
    const contract = getChatGPTContract('zh');
    expect(contract).toContain('中文');
    expect(contract).toContain('客服腔');
    expect(contract).toContain('不是……而是……');
    expect(contract).toContain('delve');
  });

  it('中英契约内容不同', () => {
    expect(getChatGPTContract('zh')).not.toBe(getChatGPTContract('en'));
  });
});

describe('ChatGPT 反模式', () => {
  it('英文覆盖英文原生助手腔 / 套话 / 开头钩子 / 对比 / 排比 / 模糊限定 / 总结 / 格式 / 说教 / AI 自指 / 宣传 / 连接词', () => {
    const patterns = getChatGPTAntiPatterns('en');
    expect(patterns.length).toBeGreaterThanOrEqual(9);
    const labels = patterns.map((pattern) => pattern.label).join('|');
    for (const label of [
      'Assistant preamble',
      'Closing offer',
      'Cliché vocabulary',
      'Contrast construction',
      'Rule-of-three',
      'Hedging filler',
      'Summary and restatement',
      'Format decoration',
      'Moralizing and uplift',
      'Generic opening hook',
      'AI self-reference',
      'Hype vocabulary',
      'Essay connectors',
    ]) {
      expect(labels).toContain(label);
    }

    const examples = patterns
      .flatMap((pattern) => pattern.examples)
      .join('|')
      .toLowerCase();
    for (const expression of [
      'certainly!',
      'i hope this helps',
      'delve',
      'tapestry',
      'realm',
      'leverage',
      'seamless',
      'robust',
      "it's important to note",
      "in today's fast-paced world",
      "let's dive in",
      'game-changer',
      'unlock',
      'elevate',
      'testament to',
      'not only',
      'as an ai',
      'in conclusion',
      'furthermore',
    ]) {
      expect(examples).toContain(expression);
    }
  });

  it('中文版覆盖等价类别', () => {
    const labels = getChatGPTAntiPatterns('zh')
      .map((pattern) => pattern.label)
      .join('|');
    for (const label of [
      '助手开场',
      '收尾服务语',
      '英文套话词',
      '对比句式',
      '三连排比',
      '总结与重述',
    ]) {
      expect(labels).toContain(label);
    }
  });

  it('英文清单不是中文翻译：无中文字符且含中文清单没有的英文原生表达', () => {
    const serialized = JSON.stringify(getChatGPTAntiPatterns('en'));
    expect(serialized).not.toMatch(/[\u4e00-\u9fff]/u);

    const enLower = serialized.toLowerCase();
    const zhLower = JSON.stringify(getChatGPTAntiPatterns('zh')).toLowerCase();
    for (const native of [
      "in today's fast-paced world",
      'as an ai language model',
      'game-changer',
      "it's important to note",
    ]) {
      expect(enLower).toContain(native);
      expect(zhLower).not.toContain(native);
    }
  });

  it('id 稳定：中文 id 不变，英文在既有 id 上增量扩展', () => {
    const zhIds = getChatGPTAntiPatterns('zh').map((pattern) => pattern.id);
    expect(zhIds).toEqual([
      'assistant-preamble',
      'closing-offer',
      'cliche-vocabulary',
      'contrast-cliche',
      'rule-of-three',
      'hedging',
      'summary-restatement',
      'format-decoration',
      'moralizing',
    ]);

    const enIds = getChatGPTAntiPatterns('en').map((pattern) => pattern.id);
    expect(new Set(enIds).size).toBe(enIds.length);
    for (const id of zhIds) {
      expect(enIds).toContain(id);
    }
  });

  it('英文生成提示注入英文原生反模式，中文仍用中文清单', () => {
    const en = chatgptPromptPack.build({ scene: 'chat', language: 'en' }).system;
    expect(en).toContain('[Anti-patterns (the checker flags these)]');
    expect(en).toContain("In today's fast-paced world");
    expect(en).toContain('As an AI language model');
    expect(en).not.toContain('助手开场');

    const zh = chatgptPromptPack.build({ scene: 'chat', language: 'zh' }).system;
    expect(zh).toContain('【反模式清单（出现就会被代码判为 AI 腔）】');
    expect(zh).toContain('助手开场');
  });
});

describe('ChatGPT 采样参数', () => {
  it('reasoningEffort 默认 minimal、long-form 为 low；verbosity 固定 low', () => {
    expect(CHATGPT_REASONING_EFFORT_BY_SCENE).toEqual({
      chat: 'minimal',
      post: 'minimal',
      reply: 'minimal',
      'long-form': 'low',
      thought: 'minimal',
    });
    expect(CHATGPT_VERBOSITY_BY_SCENE).toEqual({
      chat: 'low',
      post: 'low',
      reply: 'low',
      'long-form': 'low',
      thought: 'low',
    });
    for (const scene of STYLE_SCENE_ORDER) {
      const parameters = chatgptParametersFor(scene);
      expect(parameters.reasoningEffort).toBe(CHATGPT_REASONING_EFFORT_BY_SCENE[scene]);
      expect(parameters.verbosity).toBe('low');
      expect(parameters.maxOutputTokens).toBeGreaterThan(0);
    }
  });

  it('不设置 temperature / thinking，并在 notes 说明原因', () => {
    const parameters = chatgptParametersFor('chat');
    expect('temperature' in parameters).toBe(false);
    expect('thinking' in parameters).toBe(false);
    expect('top_p' in parameters).toBe(false);
    const notes = parameters.notes.join('\n');
    expect(notes).toContain('temperature');
    expect(notes).toContain('reasoning_effort');
    expect(notes).toContain('verbosity');
  });

  it('长文输出 token 上限明显更大', () => {
    const longForm = chatgptParametersFor('long-form').maxOutputTokens ?? 0;
    const chat = chatgptParametersFor('chat').maxOutputTokens ?? 0;
    expect(longForm).toBeGreaterThan(chat);
  });
});

describe('ChatGPT 生成提示词', () => {
  it('英文 system 含身份、场景、契约、规则、反模式与 plain prose 输出格式', () => {
    const { system } = chatgptPromptPack.build({ scene: 'chat', language: 'en' });
    for (const keyword of [
      'not an AI assistant',
      '[Scene]',
      'Chat',
      'Standing style contract',
      'Rules for this piece',
      'Anti-patterns',
      'Output format: only the final text in plain prose',
    ]) {
      expect(system).toContain(keyword);
    }
    expect(system).not.toContain('JSON');
    expect(system).not.toContain('常驻文风契约');
  });

  it('五种场景都生成可执行规则与数值目标', () => {
    for (const scene of STYLE_SCENE_ORDER) {
      const { system } = chatgptPromptPack.build({ scene, language: 'en' });
      expect(system).toContain('Target:');
      expect(system).toContain('words');
    }
  });

  it('英文默认值使用 SCENE_DEFAULTS_EN，中文仍用中文字数', () => {
    expect(chatgptPromptPack.build({ scene: 'chat', language: 'en' }).system).toContain(
      'no more than 40 words',
    );
    expect(chatgptPromptPack.build({ scene: 'post', language: 'en' }).system).toContain(
      'no more than 50 words',
    );
    expect(chatgptPromptPack.build({ scene: 'reply', language: 'en' }).system).toContain(
      'no more than 50 words',
    );
    expect(chatgptPromptPack.build({ scene: 'long-form', language: 'en' }).system).toContain(
      'no more than 400 words',
    );
    expect(chatgptPromptPack.build({ scene: 'thought', language: 'en' }).system).toContain(
      'no more than 40 words',
    );

    expect(chatgptPromptPack.build({ scene: 'chat', language: 'zh' }).system).toContain(
      '不超过 60 字',
    );
  });

  it('long-form 明确允许段落与句号、禁止标题与分点', () => {
    const { system } = chatgptPromptPack.build({ scene: 'long-form', language: 'en' });
    expect(system).toContain('paragraph breaks and periods are allowed');
    expect(system).toContain('No headings, no bullet lists');
    expect(system).toContain('no summarizing paragraph');
    expect(system).toContain('paragraphs separated by blank lines');
  });

  it('user 注入话题 / 人设 / 受众 / 样句 / 额外要求', () => {
    const { user } = chatgptPromptPack.build({
      scene: 'reply',
      language: 'en',
      topic: 'reply to a friend who asked to hang out',
      persona: 'a blunt 30-year-old engineer',
      audience: 'a close friend',
      sampleLines: ['sure, maybe friday', 'too tired, next week'],
      extraInstructions: 'keep it under two sentences',
    });
    expect(user).toContain('reply to a friend who asked to hang out');
    expect(user).toContain('a blunt 30-year-old engineer');
    expect(user).toContain('a close friend');
    expect(user).toContain('"sure, maybe friday"');
    expect(user).toContain('keep it under two sentences');
  });

  it('constraints 覆盖反映到数值目标', () => {
    const { system } = chatgptPromptPack.build({
      scene: 'chat',
      language: 'en',
      constraints: { maxChars: 40, maxSentences: 2 },
    });
    expect(system).toContain('no more than 40 words');
    expect(system).toContain('no more than 2 sentences');
  });

  it('中文输出走中文契约与中文场景规则', () => {
    const { system, user } = chatgptPromptPack.build({
      scene: 'chat',
      language: 'zh',
      topic: '回应朋友约饭',
    });
    expect(system).toContain('用简体中文');
    expect(system).toContain('【写作场景】对话');
    expect(system).toContain('像人一样写');
    expect(system).toContain('delve');
    expect(system).not.toContain('Standing style contract');
    expect(user).toContain('【要写什么】');
  });
});

describe('ChatGPT 改写提示词（编辑任务）', () => {
  const issues: LintIssue[] = [
    { code: 'assistant_preamble', severity: 'error', message: '出现助手开场白' },
    { code: 'ai_score', severity: 'error', message: 'AI 腔分数过高' },
  ];

  it('英文 system 是编辑任务，含事实清单与正例，不含生成契约', () => {
    const { system } = chatgptPromptPack.buildRewrite({
      scene: 'reply',
      language: 'en',
      failedText: "Certainly! It's not just a meal, it's a journey.",
      issues,
      attempt: 2,
    });
    for (const expected of [
      'Editing task',
      'fact list',
      'preserve the original structure and information order',
      'Hard requirements',
      'must return the edited body',
      'Never return an empty string',
      'between 90% and 110%',
      'add no new facts, examples, numbers or opinions',
      'rewrite the whole passage',
      'Example 1',
      'Example 2',
    ]) {
      expect(system).toContain(expected);
    }
    for (const forbidden of [
      'Standing style contract',
      'write like a person',
      '6 words',
      '15–25 words',
      'at least half the sentences',
      'Actually rewrite it',
      'never return the text unchanged',
    ]) {
      expect(system).not.toContain(forbidden);
    }
  });

  it('英文 user 含失败文本、Round 问题清单与编辑说明', () => {
    const { user } = chatgptPromptPack.buildRewrite({
      scene: 'reply',
      language: 'en',
      failedText: "Certainly! It's not just a meal, it's a journey.",
      issues,
      attempt: 2,
    });
    expect(user).toContain("Certainly! It's not just a meal, it's a journey.");
    expect(user).toContain(
      'Below is the complete original text. It is not empty; you must return the edited body, never an empty output.',
    );
    expect(user).toContain('[Text to rewrite starts]');
    expect(user).toContain('[Text to rewrite ends]');
    expect(user).not.toContain('<failed text>');
    expect(user).not.toContain('</failed text>');
    expect(user).toContain('Round 1 check failed: 出现助手开场白 [assistant_preamble]');
    expect(user).toContain('never empty, punctuation only or "no changes needed"');
    expect(user).toContain('Output only the final edited text:');
  });

  it('原文被非 XML 分隔符完整包住，且原文前有非空声明', () => {
    const failedText = 'The first paragraph goes here.\n\nThe second paragraph goes here.';
    const { user } = chatgptPromptPack.buildRewrite({
      scene: 'long-form',
      language: 'en',
      failedText,
      issues,
      attempt: 2,
    });
    const startIndex = user.indexOf('[Text to rewrite starts]');
    const endIndex = user.indexOf('[Text to rewrite ends]');
    const introIndex = user.indexOf('Below is the complete original text. It is not empty');
    const textIndex = user.indexOf(failedText);
    expect(introIndex).toBeGreaterThanOrEqual(0);
    expect(startIndex).toBeGreaterThan(introIndex);
    expect(textIndex).toBeGreaterThan(startIndex);
    expect(endIndex).toBeGreaterThan(textIndex);
    expect(user).toContain(failedText);
  });

  it('中文 system 是编辑任务，不含生成契约与中文字数约束', () => {
    const { system } = chatgptPromptPack.buildRewrite({
      scene: 'chat',
      language: 'zh',
      failedText: '当然！很高兴为您服务。',
      issues,
      attempt: 2,
    });
    expect(system).toContain('编辑任务');
    expect(system).toContain('事实清单');
    expect(system).toContain('逐句保留、逐句检查');
    expect(system).toContain('不整段重写');
    expect(system).toContain('保留原文结构、信息顺序');
    expect(system).toContain('硬性要求');
    expect(system).toContain('无论有没有找到 AI 腔');
    expect(system).toContain('不得输出空字符串');
    expect(system).toContain('90%–110%');
    expect(system).toContain('不新增事实、例子、数字或观点');
    expect(system).toContain('示例 1');
    expect(system).not.toContain('常驻文风契约');
    expect(system).not.toContain('像人一样写');
    expect(system).not.toContain('至少 1 句不超过 8 字');
    expect(system).not.toContain('至少调整一半句子');
    expect(system).not.toContain('必须真正改写');
    expect(system).not.toContain('从头重写');
  });

  it('中文 user 用中文非 XML 分隔符与非空声明', () => {
    const { user } = chatgptPromptPack.buildRewrite({
      scene: 'chat',
      language: 'zh',
      failedText: '这是必须被编辑的完整原文。',
      issues,
      attempt: 2,
    });
    expect(user).toContain('以下是完整原文，不是空文本；必须返回编辑后的正文，不得空输出。');
    expect(user).toContain('【待改写文本开始】');
    expect(user).toContain('【待改写文本结束】');
    expect(user).toContain('这是必须被编辑的完整原文。');
    expect(user).not.toContain('<待改写文本>');
    expect(user).not.toContain('</待改写文本>');
    expect(user).toContain('不得为空、只输出标点或「无需修改」');
    expect(user).toContain('只输出编辑后的最终文字');
  });

  it('生成提示仍保留生成契约与数值目标，且不含编辑任务', () => {
    const { system } = chatgptPromptPack.build({ scene: 'chat', language: 'en' });
    expect(system).toContain('Standing style contract');
    expect(system).toContain('no more than 40 words');
    expect(system).not.toContain('Editing task');
    expect(system).not.toContain('fact list');
  });

  it('问题过多时最多列 8 条且 error 优先', () => {
    const many: LintIssue[] = Array.from({ length: 10 }, (_, index) => ({
      code: `issue_${index}`,
      severity: index === 9 ? ('error' as const) : ('warn' as const),
      message: `issue ${index}`,
    }));
    const { user } = chatgptPromptPack.buildRewrite({
      scene: 'chat',
      language: 'en',
      failedText: 'failed text',
      issues: many,
      attempt: 2,
    });
    expect(user.match(/check failed/g)?.length).toBe(8);
    expect(user).toContain('issue 9');
    expect(user).not.toContain('issue 8');
  });
});
