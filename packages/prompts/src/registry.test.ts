/**
 * 注册表与公共 API 测试：两包登记、默认语言、参数差异、生成 / 改写分发。
 */

import { describe, expect, it } from 'vitest';
import type { LintIssue } from '@remove-ai-feel/core';
import {
  PROMPT_PACKS,
  SCENE_DEFAULTS,
  buildHumanizePrompt,
  buildRewritePrompt,
  getPromptPack,
  listPromptPacks,
  resolveConstraints,
  resolveLintLimits,
} from './index.ts';
import { STYLE_SCENE_ORDER } from './shared/scenes.ts';

describe('注册表', () => {
  it('PROMPT_PACKS 按 provider 登记两包', () => {
    expect(Object.keys(PROMPT_PACKS)).toEqual(['deepseek', 'chatgpt']);
    expect(PROMPT_PACKS.deepseek.meta.provider).toBe('deepseek');
    expect(PROMPT_PACKS.chatgpt.meta.provider).toBe('chatgpt');
  });

  it('getPromptPack 返回同一实例', () => {
    expect(getPromptPack('deepseek')).toBe(PROMPT_PACKS.deepseek);
    expect(getPromptPack('chatgpt')).toBe(PROMPT_PACKS.chatgpt);
  });

  it('listPromptPacks 返回两包元信息与版本', () => {
    const metas = listPromptPacks();
    expect(metas.map((meta) => meta.provider)).toEqual(['deepseek', 'chatgpt']);
    expect(metas.map((meta) => meta.version)).toEqual(['0.1.0', '0.1.0']);
    expect(metas.map((meta) => meta.defaultLanguage)).toEqual(['zh', 'en']);
    expect(metas.every((meta) => meta.languages.includes('zh'))).toBe(true);
  });

  it('公共入口只导出约定的运行时 API', async () => {
    const api = await import('./index.ts');
    expect(Object.keys(api).sort()).toEqual(
      [
        'PROMPT_PACKS',
        'SCENE_DEFAULTS',
        'SCENE_DEFAULTS_EN',
        'MODEL_SPECS',
        'buildHumanizePrompt',
        'buildModelPrompt',
        'buildModelSystem',
        'buildRewritePrompt',
        'getModelSpec',
        'getPromptPack',
        'listModelFamilies',
        'listModelSpecs',
        'listPromptPacks',
        'resolveConstraints',
        'resolveLintLimits',
      ].sort(),
    );
  });

  it('公共入口暴露的场景工具与核心实现一致', () => {
    expect(SCENE_DEFAULTS['long-form'].maxChars).toBe(600);
    expect(resolveConstraints('chat').maxChars).toBe(60);
    expect(resolveLintLimits('long-form').aiScoreLimit).toBe(70);
  });
});

describe('buildHumanizePrompt', () => {
  it('未指定语言时用提供方默认语言', () => {
    const deepseek = buildHumanizePrompt({
      provider: 'deepseek',
      scene: 'chat',
      topic: '回应朋友约饭',
    });
    expect(deepseek.language).toBe('zh');
    expect(deepseek.packVersion).toBe('0.1.0');
    const chatgpt = buildHumanizePrompt({
      provider: 'chatgpt',
      scene: 'chat',
      topic: 'reply to a friend',
    });
    expect(chatgpt.language).toBe('en');
    expect(chatgpt.packVersion).toBe('0.1.0');
  });

  it('language 覆盖生效', () => {
    const deepseekEn = buildHumanizePrompt({
      provider: 'deepseek',
      scene: 'chat',
      topic: 'reply to a friend',
      language: 'en',
    });
    expect(deepseekEn.language).toBe('en');
    expect(deepseekEn.system).toContain('Standing style contract');

    const chatgptZh = buildHumanizePrompt({
      provider: 'chatgpt',
      scene: 'chat',
      topic: '回应朋友约饭',
      language: 'zh',
    });
    expect(chatgptZh.language).toBe('zh');
    expect(chatgptZh.system).toContain('常驻文风契约');
  });

  it('返回完整 BuiltPrompt 字段', () => {
    const prompt = buildHumanizePrompt({ provider: 'deepseek', scene: 'post', topic: '下班' });
    expect(prompt.provider).toBe('deepseek');
    expect(prompt.scene).toBe('post');
    expect(prompt.system.length).toBeGreaterThan(100);
    expect(prompt.user).toContain('下班');
    expect(prompt.parameters.notes.length).toBeGreaterThan(0);
  });

  it('参数按场景从提供方包取', () => {
    for (const scene of STYLE_SCENE_ORDER) {
      const deepseek = buildHumanizePrompt({ provider: 'deepseek', scene, topic: 't' });
      expect(deepseek.parameters).toEqual(PROMPT_PACKS.deepseek.parametersFor(scene));
      const chatgpt = buildHumanizePrompt({ provider: 'chatgpt', scene, topic: 't' });
      expect(chatgpt.parameters).toEqual(PROMPT_PACKS.chatgpt.parametersFor(scene));
    }
  });

  it('constraints 透传给提示词数值目标', () => {
    const prompt = buildHumanizePrompt({
      provider: 'deepseek',
      scene: 'chat',
      topic: 'x',
      constraints: { maxChars: 25, maxSentences: 1 },
    });
    expect(prompt.system).toContain('不超过 25 字');
    expect(prompt.system).toContain('最多 1 句');
  });
});

describe('buildRewritePrompt', () => {
  const issues: LintIssue[] = [{ code: 'ai_score', severity: 'error', message: 'AI 腔分数过高' }];

  it('按 provider 分发到对应包的改写提示', () => {
    const deepseek = buildRewritePrompt({
      provider: 'deepseek',
      scene: 'chat',
      language: 'zh',
      failedText: '总的来说，很好。',
      issues,
      attempt: 2,
    });
    expect(deepseek.system).toContain('编辑任务');
    expect(deepseek.system).not.toContain('说人话');
    expect(deepseek.user).toContain('第 1 轮未通过');
    expect(deepseek.user).toContain('总的来说，很好。');

    const chatgpt = buildRewritePrompt({
      provider: 'chatgpt',
      scene: 'chat',
      language: 'en',
      failedText: 'Certainly! Great question!',
      issues,
      attempt: 2,
    });
    expect(chatgpt.system).toContain('Editing task');
    expect(chatgpt.system).not.toContain('write like a person');
    expect(chatgpt.user).toContain('Round 1 check failed');
    expect(chatgpt.user).toContain('Certainly! Great question!');
  });

  it('返回 packVersion / 参数 / language', () => {
    const prompt = buildRewritePrompt({
      provider: 'chatgpt',
      scene: 'reply',
      language: 'en',
      failedText: 'In conclusion, it was great.',
      issues,
      attempt: 3,
    });
    expect(prompt.packVersion).toBe('0.1.0');
    expect(prompt.language).toBe('en');
    expect(prompt.parameters.reasoningEffort).toBe('minimal');
    expect(prompt.system).toContain('attempt 3');
  });
});

describe('两包真实区分', () => {
  it('同场景同语言下 system 不同且各有专属标记', () => {
    const deepseekZh = buildHumanizePrompt({
      provider: 'deepseek',
      scene: 'chat',
      language: 'zh',
      topic: '回应朋友约饭',
    });
    const chatgptZh = buildHumanizePrompt({
      provider: 'chatgpt',
      scene: 'chat',
      language: 'zh',
      topic: '回应朋友约饭',
    });
    expect(deepseekZh.system).not.toBe(chatgptZh.system);
    expect(deepseekZh.system).toContain('【常驻文风契约：说人话】');
    expect(deepseekZh.system).not.toContain('delve');
    expect(chatgptZh.system).toContain('【常驻文风契约：像人一样写】');
    expect(chatgptZh.system).toContain('delve');
  });

  it('英文提示同样按提供方区分', () => {
    const deepseekEn = buildHumanizePrompt({
      provider: 'deepseek',
      scene: 'chat',
      language: 'en',
      topic: 'reply to a friend',
    });
    const chatgptEn = buildHumanizePrompt({
      provider: 'chatgpt',
      scene: 'chat',
      language: 'en',
      topic: 'reply to a friend',
    });
    expect(deepseekEn.system).toContain('talk like a person');
    expect(deepseekEn.system).toContain('Novelized narration');
    expect(deepseekEn.system).toContain('delve');
    expect(deepseekEn.system).not.toContain('Assistant preamble');
    expect(chatgptEn.system).toContain('write like a person');
    expect(chatgptEn.system).toContain('Assistant preamble');
    expect(chatgptEn.system).toContain('delve');
    expect(chatgptEn.system).not.toContain('Novelized narration');
  });

  it('参数能力按提供方区分：DeepSeek 有 temperature / thinking，ChatGPT 有 reasoningEffort / verbosity', () => {
    const deepseek = buildHumanizePrompt({ provider: 'deepseek', scene: 'chat', topic: 't' });
    expect(deepseek.parameters).toHaveProperty('temperature');
    expect(deepseek.parameters).toHaveProperty('thinking');
    expect(deepseek.parameters).not.toHaveProperty('reasoningEffort');
    expect(deepseek.parameters).not.toHaveProperty('verbosity');

    const chatgpt = buildHumanizePrompt({ provider: 'chatgpt', scene: 'chat', topic: 't' });
    expect(chatgpt.parameters).toHaveProperty('reasoningEffort');
    expect(chatgpt.parameters).toHaveProperty('verbosity');
    expect(chatgpt.parameters).not.toHaveProperty('temperature');
    expect(chatgpt.parameters).not.toHaveProperty('thinking');
  });

  it('两包 × 五场景 × 中英均可构建生成提示词', () => {
    for (const provider of ['deepseek', 'chatgpt'] as const) {
      for (const scene of STYLE_SCENE_ORDER) {
        for (const language of ['zh', 'en'] as const) {
          const prompt = buildHumanizePrompt({ provider, scene, language, topic: '测试话题' });
          expect(prompt.provider).toBe(provider);
          expect(prompt.scene).toBe(scene);
          expect(prompt.language).toBe(language);
          expect(prompt.system.length).toBeGreaterThan(100);
          expect(prompt.user.length).toBeGreaterThan(0);
        }
      }
    }
  });
});
