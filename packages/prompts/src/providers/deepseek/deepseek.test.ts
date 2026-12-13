/**
 * DeepSeek 提示词包测试：元信息、契约、反模式、参数、生成与改写提示词。
 */

import { describe, expect, it } from 'vitest';
import type { LintIssue } from '@remove-ai-feel/core';
import { STYLE_SCENE_ORDER } from '../../shared/scenes.ts';
import { deepseekPromptPack } from './index.ts';
import { getDeepSeekAntiPatterns } from './anti-patterns.ts';
import { getDeepSeekContract } from './contract.ts';
import { DEEPSEEK_TEMPERATURE_BY_SCENE, deepseekParametersFor } from './parameters.ts';

/** 按 Unicode 码点计数，避免中文被算成两个字符。 */
function charLength(text: string): number {
  return [...text].length;
}

describe('DeepSeek 包元信息', () => {
  it('provider / 版本 / 默认语言 / 支持语言', () => {
    expect(deepseekPromptPack.meta.provider).toBe('deepseek');
    expect(deepseekPromptPack.meta.version).toBe('0.1.0');
    expect(deepseekPromptPack.meta.defaultLanguage).toBe('zh');
    expect(deepseekPromptPack.meta.languages).toEqual(['zh', 'en']);
    expect(deepseekPromptPack.meta.label).toContain('DeepSeek');
    expect(deepseekPromptPack.meta.description.length).toBeGreaterThan(10);
  });
});

describe('DeepSeek 常驻契约', () => {
  it('中文契约不超过 700 字并覆盖关键约束', () => {
    const contract = getDeepSeekContract('zh');
    expect(charLength(contract)).toBeLessThanOrEqual(700);
    for (const keyword of [
      '说人话',
      '短句',
      '不总结',
      '客服腔',
      '心理咨询腔',
      '事实',
      '3–22 字',
      '8 字',
      '逗号',
      '不加「。」',
    ]) {
      expect(contract).toContain(keyword);
    }
  });

  it('英文契约保留「中文 AI 腔症状同样成立」的说明与数值约束', () => {
    const contract = getDeepSeekContract('en');
    expect(charLength(contract)).toBeLessThanOrEqual(1600);
    expect(contract).toContain('Chinese AI-flavor symptoms');
    expect(contract).toContain('3-22 words');
    expect(contract).toContain('customer-service tone');
  });

  it('中英契约内容不同', () => {
    expect(getDeepSeekContract('zh')).not.toBe(getDeepSeekContract('en'));
  });
});

describe('DeepSeek 反模式', () => {
  it('中文覆盖 DeepSeek 结构型 AI 腔类别', () => {
    const labels = getDeepSeekAntiPatterns('zh')
      .map((pattern) => pattern.label)
      .join('|');
    for (const label of [
      '小说 / 爽文腔',
      '总结升华',
      '客服腔',
      '心理咨询腔',
      '元关系评论',
      '镜像复述',
      '书面腔',
      '格式装饰',
      '公文 / 宣传腔',
    ]) {
      expect(labels).toContain(label);
    }
  });

  it('英文是英文原生 AI 文本类别，覆盖高频表达', () => {
    const patterns = getDeepSeekAntiPatterns('en');
    expect(patterns.length).toBeGreaterThanOrEqual(9);
    const labels = patterns.map((pattern) => pattern.label).join('|');
    for (const label of [
      'Novelized narration',
      'Summary and uplift',
      'Customer-service voice',
      'Therapist voice',
      'Meta-commentary on the conversation',
      'Restating the question',
      'Essay connectors',
      'Format decoration',
      'Corporate hype',
      'Cliché vocabulary',
      'Generic opening hook',
      'Hedging filler',
      'Contrast construction',
      'AI self-reference',
    ]) {
      expect(labels).toContain(label);
    }

    const examples = patterns
      .flatMap((pattern) => pattern.examples)
      .join('|')
      .toLowerCase();
    for (const expression of [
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
      'i hope this helps',
      'in conclusion',
      'furthermore',
    ]) {
      expect(examples).toContain(expression);
    }
  });

  it('英文清单不是中文翻译：无中文字符且含中文清单没有的英文原生表达', () => {
    const serialized = JSON.stringify(getDeepSeekAntiPatterns('en'));
    expect(serialized).not.toMatch(/[\u4e00-\u9fff]/u);

    const serializedLower = serialized.toLowerCase();
    const zh = JSON.stringify(getDeepSeekAntiPatterns('zh')).toLowerCase();
    for (const native of [
      'delve',
      'tapestry',
      "it's important to note",
      "in today's fast-paced world",
      "let's dive in",
    ]) {
      expect(serializedLower).toContain(native);
      expect(zh).not.toContain(native);
    }
  });

  it('id 稳定：中文 id 不变，英文在既有 id 上增量扩展', () => {
    const zhIds = getDeepSeekAntiPatterns('zh').map((pattern) => pattern.id);
    expect(zhIds).toEqual([
      'novel-drama',
      'summary-elevation',
      'service-tone',
      'therapist-tone',
      'meta-relationship',
      'mirroring',
      'written-tone',
      'format-decoration',
      'official-hype',
    ]);

    const enIds = getDeepSeekAntiPatterns('en').map((pattern) => pattern.id);
    expect(new Set(enIds).size).toBe(enIds.length);
    for (const id of zhIds) {
      expect(enIds).toContain(id);
    }
  });

  it('英文生成提示注入英文原生反模式，中文仍用中文清单', () => {
    const en = deepseekPromptPack.build({ scene: 'chat', language: 'en' }).system;
    expect(en).toContain('[Anti-patterns (the checker flags these)]');
    expect(en).toContain('delve');
    expect(en).toContain("In today's fast-paced world");
    expect(en).not.toContain('小说 / 爽文腔');

    const zh = deepseekPromptPack.build({ scene: 'chat', language: 'zh' }).system;
    expect(zh).toContain('【反模式清单（出现就会被代码判为 AI 腔）】');
    expect(zh).toContain('小说 / 爽文腔');
    expect(zh).not.toContain('delve');
  });
});

describe('DeepSeek 采样参数', () => {
  it('thinking 关闭且 temperature 按场景取值', () => {
    expect(DEEPSEEK_TEMPERATURE_BY_SCENE).toEqual({
      chat: 1.1,
      post: 1.0,
      reply: 0.95,
      'long-form': 0.9,
      thought: 0.85,
    });
    for (const scene of STYLE_SCENE_ORDER) {
      const parameters = deepseekParametersFor(scene);
      expect(parameters.temperature).toBe(DEEPSEEK_TEMPERATURE_BY_SCENE[scene]);
      expect(parameters.thinking).toBe('disabled');
      expect(parameters.maxOutputTokens).toBeGreaterThan(0);
    }
  });

  it('不设置 top_p / penalty，并在 notes 说明原因', () => {
    const parameters = deepseekParametersFor('chat');
    expect('top_p' in parameters).toBe(false);
    expect('frequency_penalty' in parameters).toBe(false);
    expect('presence_penalty' in parameters).toBe(false);
    const notes = parameters.notes.join('\n');
    expect(notes).toContain('top_p');
    expect(notes).toContain('penalty');
    expect(notes).toContain('thinking');
  });

  it('长文输出 token 上限明显更大', () => {
    const longForm = deepseekParametersFor('long-form').maxOutputTokens ?? 0;
    const chat = deepseekParametersFor('chat').maxOutputTokens ?? 0;
    expect(longForm).toBeGreaterThan(chat);
  });
});

describe('DeepSeek 生成提示词', () => {
  it('system 含身份、场景、契约、规则、反模式与输出格式', () => {
    const { system } = deepseekPromptPack.build({ scene: 'chat', language: 'zh' });
    for (const keyword of [
      '这段文字的作者',
      '写作场景',
      '对话',
      '常驻文风契约',
      '这次怎么写的规则',
      '反模式清单',
      '输出格式',
    ]) {
      expect(system).toContain(keyword);
    }
  });

  it('五种场景都生成可执行规则与数值目标', () => {
    for (const scene of STYLE_SCENE_ORDER) {
      const { system } = deepseekPromptPack.build({ scene, language: 'zh' });
      expect(system).toContain('目标：');
      expect(system).toContain('不超过');
      expect(system).toContain('不要');
    }
  });

  it('long-form 明确允许分段与句号、禁止分点与总结', () => {
    const { system } = deepseekPromptPack.build({ scene: 'long-form', language: 'zh' });
    expect(system).toContain('长文是唯一例外');
    expect(system).toContain('允许分段和句末句号');
    expect(system).toContain('不要分点');
    expect(system).toContain('不要总结段');
  });

  it('user 注入话题 / 人设 / 受众 / 样句 / 额外要求', () => {
    const { user } = deepseekPromptPack.build({
      scene: 'chat',
      language: 'zh',
      topic: '回应朋友约饭',
      persona: '话少的程序员',
      audience: '老朋友',
      sampleLines: ['行，我看看', '有点累，改天'],
      extraInstructions: '别用「呀」结尾',
    });
    expect(user).toContain('回应朋友约饭');
    expect(user).toContain('话少的程序员');
    expect(user).toContain('老朋友');
    expect(user).toContain('「行，我看看」');
    expect(user).toContain('「有点累，改天」');
    expect(user).toContain('别用「呀」结尾');
  });

  it('constraints 覆盖反映到数值目标', () => {
    const { system } = deepseekPromptPack.build({
      scene: 'chat',
      language: 'zh',
      constraints: { maxChars: 30, maxSentences: 2 },
    });
    expect(system).toContain('不超过 30 字');
    expect(system).toContain('最多 2 句');
  });

  it('语言切换后契约与场景规则换成英文', () => {
    const { system, user } = deepseekPromptPack.build({
      scene: 'chat',
      language: 'en',
      topic: 'reply to a friend',
    });
    expect(system).toContain('Standing style contract');
    expect(system).toContain('[Scene] Chat');
    expect(system).toContain('Output format: only the text itself');
    expect(system).toContain('no more than 40 words');
    expect(system).not.toContain('常驻文风契约');
    expect(user).toContain('[What to write]');
  });

  it('英文数值目标使用英文场景表，中文仍用中文字数', () => {
    const zhChat = deepseekPromptPack.build({ scene: 'chat', language: 'zh' });
    expect(zhChat.system).toContain('不超过 60 字');

    const enChat = deepseekPromptPack.build({ scene: 'chat', language: 'en' });
    expect(enChat.system).toContain('no more than 40 words');
    expect(enChat.system).toContain('no more than 3 sentences');

    const enLongForm = deepseekPromptPack.build({ scene: 'long-form', language: 'en' });
    expect(enLongForm.system).toContain('no more than 400 words');
    expect(enLongForm.system).toContain('at least 3 sentences');
  });
});

describe('DeepSeek 改写提示词（编辑任务）', () => {
  const issues: LintIssue[] = [
    { code: 'max_chars', severity: 'error', message: '超过字数上限' },
    { code: 'ai_score', severity: 'error', message: 'AI 腔分数过高' },
  ];

  it('system 是编辑任务，不含生成契约与 3–22 字等数值约束', () => {
    const { system } = deepseekPromptPack.buildRewrite({
      scene: 'chat',
      language: 'zh',
      failedText: '总的来说，今天真是充实的一天。',
      issues,
      attempt: 2,
    });
    for (const expected of [
      '编辑任务',
      '不是重新创作',
      '事实清单',
      '逐句保留、逐句检查',
      '不整段重写',
      '保留原文结构、信息顺序',
      '硬性要求',
      '无论有没有找到 AI 腔',
      '不得输出空字符串',
      '90%–110%',
      '不新增事实、例子、数字或观点',
      '不总结',
      '客服腔',
      '示例 1',
      '示例 2',
    ]) {
      expect(system).toContain(expected);
    }
    for (const forbidden of [
      '常驻文风契约',
      '说人话',
      '3–22 字',
      '至少 1 句不超过 8 字',
      '至少调整一半句子',
      '从头重写',
      '必须真正改写',
      '不能原样返回',
    ]) {
      expect(system).not.toContain(forbidden);
    }
  });

  it('user 含待编辑原文、问题清单与只输出最终稿要求', () => {
    const { user } = deepseekPromptPack.buildRewrite({
      scene: 'chat',
      language: 'zh',
      failedText: '总的来说，今天真是充实的一天。',
      issues,
      attempt: 2,
    });
    expect(user).toContain('总的来说，今天真是充实的一天。');
    expect(user).toContain('以下是完整原文，不是空文本；必须返回编辑后的正文，不得空输出。');
    expect(user).toContain('【待改写文本开始】');
    expect(user).toContain('【待改写文本结束】');
    expect(user).not.toContain('<待改写文本>');
    expect(user).not.toContain('</待改写文本>');
    expect(user).toContain('第 1 轮未通过：超过字数上限（max_chars）');
    expect(user).toContain('第 1 轮未通过：AI 腔分数过高（ai_score）');
    expect(user).toContain('不得为空、只输出标点或「无需修改」');
    expect(user).toContain('只输出编辑后的最终文字');
  });

  it('原文被非 XML 分隔符完整包住，且原文前有非空声明', () => {
    const failedText = '第一段：今天去了菜市场。\n\n第二段：买了点西红柿，回来做了个汤。';
    const { user } = deepseekPromptPack.buildRewrite({
      scene: 'long-form',
      language: 'zh',
      failedText,
      issues,
      attempt: 2,
    });
    const startIndex = user.indexOf('【待改写文本开始】');
    const endIndex = user.indexOf('【待改写文本结束】');
    const introIndex = user.indexOf('以下是完整原文，不是空文本；必须返回编辑后的正文');
    const textIndex = user.indexOf(failedText);
    expect(introIndex).toBeGreaterThanOrEqual(0);
    expect(startIndex).toBeGreaterThan(introIndex);
    expect(textIndex).toBeGreaterThan(startIndex);
    expect(endIndex).toBeGreaterThan(textIndex);
    expect(user).toContain(failedText);
  });

  it('英文 system 是编辑任务，含事实清单与正例，不含生成契约', () => {
    const { system } = deepseekPromptPack.buildRewrite({
      scene: 'reply',
      language: 'en',
      failedText: 'Certainly! Here is my answer.',
      issues,
      attempt: 2,
    });
    expect(system).toContain('Editing task');
    expect(system).toContain('fact list');
    expect(system).toContain('preserve the original structure and information order');
    expect(system).toContain('Hard requirements');
    expect(system).toContain('must return the edited body');
    expect(system).toContain('Never return an empty string');
    expect(system).toContain('between 90% and 110%');
    expect(system).toContain('add no new facts, examples, numbers or opinions');
    expect(system).toContain('rewrite the whole passage');
    expect(system).toContain('Example 1');
    expect(system).not.toContain('Standing style contract');
    expect(system).not.toContain('3-22 words');
    expect(system).not.toContain('at least half the sentences');
    expect(system).not.toContain('Actually rewrite it');
    expect(system).not.toContain('write like a person');
  });

  it('英文 user 用英文非 XML 分隔符与非空声明', () => {
    const { user } = deepseekPromptPack.buildRewrite({
      scene: 'reply',
      language: 'en',
      failedText: 'The original paragraph that must be edited.',
      issues,
      attempt: 2,
    });
    expect(user).toContain(
      'Below is the complete original text. It is not empty; you must return the edited body, never an empty output.',
    );
    expect(user).toContain('[Text to rewrite starts]');
    expect(user).toContain('[Text to rewrite ends]');
    expect(user).toContain('The original paragraph that must be edited.');
    expect(user).not.toContain('<failed text>');
    expect(user).not.toContain('</failed text>');
    expect(user).toContain('Round 1 check failed: 超过字数上限 [max_chars]');
    expect(user).toContain('never empty, punctuation only or "no changes needed"');
  });

  it('生成提示仍保留生成契约与数值约束，且不含编辑任务', () => {
    const { system } = deepseekPromptPack.build({ scene: 'chat', language: 'zh' });
    expect(system).toContain('【常驻文风契约：说人话】');
    expect(system).toContain('不超过 60 字');
    expect(system).not.toContain('编辑任务');
    expect(system).not.toContain('事实清单');
  });

  it('问题过多时最多列 8 条且 error 优先', () => {
    const many: LintIssue[] = Array.from({ length: 10 }, (_, index) => ({
      code: `issue_${index}`,
      severity: index === 9 ? ('error' as const) : ('warn' as const),
      message: `问题 ${index}`,
    }));
    const { user } = deepseekPromptPack.buildRewrite({
      scene: 'chat',
      language: 'zh',
      failedText: '待编辑文本',
      issues: many,
      attempt: 2,
    });
    expect(user.match(/轮未通过：/g)?.length).toBe(8);
    expect(user).toContain('问题 9');
    expect(user).not.toContain('问题 8');
  });

  it('attempt 影响轮次标注', () => {
    const { user } = deepseekPromptPack.buildRewrite({
      scene: 'chat',
      language: 'zh',
      failedText: '待编辑文本',
      issues,
      attempt: 3,
    });
    expect(user).toContain('第 3 次尝试');
    expect(user).toContain('第 2 轮未通过');
  });
});
