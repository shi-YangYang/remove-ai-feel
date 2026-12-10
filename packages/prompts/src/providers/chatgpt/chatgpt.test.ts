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
  it('英文覆盖助手腔 / 套话 / 对比 / 排比 / 模糊限定 / 总结 / 格式 / 说教', () => {
    const patterns = getChatGPTAntiPatterns('en');
    const labels = patterns.map((pattern) => pattern.label).join('|');
    for (const label of [
      'Assistant preamble',
      'Closing offer',
      'Cliché vocabulary',
      'Contrast cliché',
      'Rule-of-three',
      'Hedging',
      'Summary and restatement',
      'Format decoration',
      'Moralizing and hype',
    ]) {
      expect(labels).toContain(label);
    }
    const examples = patterns.flatMap((pattern) => pattern.examples).join('|');
    for (const example of [
      'Certainly!',
      'I hope this helps',
      'delve',
      "it's not just X, it's Y",
      'In conclusion',
    ]) {
      expect(examples).toContain(example);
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

  it('id 稳定且中英一一对应', () => {
    const en = getChatGPTAntiPatterns('en');
    const ids = en.map((pattern) => pattern.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(getChatGPTAntiPatterns('zh').map((pattern) => pattern.id));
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

describe('ChatGPT 改写提示词', () => {
  const issues: LintIssue[] = [
    { code: 'assistant_preamble', severity: 'error', message: '出现助手开场白' },
    { code: 'ai_score', severity: 'error', message: 'AI 腔分数过高' },
  ];

  it('英文 user 含失败文本、Round 问题清单与只改事实要求', () => {
    const { system, user } = chatgptPromptPack.buildRewrite({
      scene: 'reply',
      language: 'en',
      failedText: "Certainly! It's not just a meal, it's a journey.",
      issues,
      attempt: 2,
      topic: 'answer a dinner invitation',
    });
    expect(system).toContain('attempt 2');
    expect(system).toContain('[Rewrite rules]');
    expect(user).toContain("Certainly! It's not just a meal, it's a journey.");
    expect(user).toContain('Round 1 check failed: 出现助手开场白 [assistant_preamble]');
    expect(user).toContain('Change the wording only, never the facts');
    expect(user).toContain('answer a dinner invitation');
  });

  it('中文改写提示用中文轮次标签', () => {
    const { user } = chatgptPromptPack.buildRewrite({
      scene: 'chat',
      language: 'zh',
      failedText: '当然！很高兴为您服务。',
      issues,
      attempt: 2,
    });
    expect(user).toContain('第 1 轮未通过：出现助手开场白（assistant_preamble）');
    expect(user).toContain('只改表达，不改事实');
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
