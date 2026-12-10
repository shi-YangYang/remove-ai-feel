/**
 * 场景默认值与约束解析测试。
 */

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AI_SCORE_LIMIT,
  LINT_MAX_CHARS_RATIO,
  LINT_MAX_COMMAS_RATIO,
  LONG_FORM_AI_SCORE_LIMIT,
  SCENE_DEFAULTS,
  STYLE_SCENE_ORDER,
  getSceneDescription,
  getSceneLabel,
  resolveConstraints,
  resolveLintLimits,
} from './scenes.ts';

describe('SCENE_DEFAULTS', () => {
  it('覆盖五种场景且顺序稳定', () => {
    expect(STYLE_SCENE_ORDER).toEqual(['chat', 'post', 'reply', 'long-form', 'thought']);
    expect(Object.keys(SCENE_DEFAULTS)).toEqual([...STYLE_SCENE_ORDER]);
  });

  it('给出 handoff 约定的默认值', () => {
    expect(SCENE_DEFAULTS.chat).toMatchObject({
      maxChars: 60,
      maxSentences: 3,
      maxCommas: 2,
      noMarkdown: true,
    });
    expect(SCENE_DEFAULTS.post).toMatchObject({
      maxChars: 80,
      maxSentences: 2,
      maxCommas: 2,
      noMarkdown: true,
    });
    expect(SCENE_DEFAULTS.reply).toMatchObject({
      maxChars: 80,
      maxSentences: 2,
      maxCommas: 2,
      noMarkdown: true,
    });
    expect(SCENE_DEFAULTS['long-form']).toMatchObject({
      maxChars: 600,
      maxSentences: 12,
      maxCommas: 6,
      noMarkdown: false,
    });
    expect(SCENE_DEFAULTS.thought).toMatchObject({
      maxChars: 60,
      maxSentences: 1,
      maxCommas: 1,
      noMarkdown: true,
    });
  });

  it('只有 long-form 默认允许分段与句号', () => {
    for (const scene of STYLE_SCENE_ORDER) {
      expect(SCENE_DEFAULTS[scene].noMarkdown).toBe(scene !== 'long-form');
    }
  });
});

describe('resolveConstraints', () => {
  it('无覆盖时返回场景默认值', () => {
    expect(resolveConstraints('chat')).toEqual({
      maxChars: 60,
      maxSentences: 3,
      maxCommas: 2,
      noMarkdown: true,
      maxQuestions: 1,
    });
  });

  it('缺失的 minSentences 不强制', () => {
    expect('minSentences' in resolveConstraints('chat')).toBe(false);
    expect('minSentences' in resolveConstraints('post')).toBe(false);
  });

  it('long-form 默认带 minSentences 并允许分段', () => {
    const resolved = resolveConstraints('long-form');
    expect(resolved.minSentences).toBe(3);
    expect(resolved.noMarkdown).toBe(false);
    expect(resolved.maxQuestions).toBe(2);
  });

  it('覆盖值优先，0 与 false 是有效覆盖', () => {
    const resolved = resolveConstraints('chat', {
      maxChars: 30,
      maxSentences: 1,
      maxCommas: 0,
      noMarkdown: false,
      allowQuestions: false,
    });
    expect(resolved.maxChars).toBe(30);
    expect(resolved.maxSentences).toBe(1);
    expect(resolved.maxCommas).toBe(0);
    expect(resolved.noMarkdown).toBe(false);
    expect(resolved.allowQuestions).toBe(false);
  });

  it('部分覆盖时其余字段保持默认', () => {
    const resolved = resolveConstraints('post', { maxChars: 40 });
    expect(resolved.maxChars).toBe(40);
    expect(resolved.maxSentences).toBe(2);
    expect(resolved.maxQuestions).toBe(0);
  });

  it('显式问句上限覆盖场景默认', () => {
    expect(resolveConstraints('chat', { maxQuestions: 0 }).maxQuestions).toBe(0);
    expect(resolveConstraints('thought', { maxQuestions: 2 }).maxQuestions).toBe(2);
  });
});

describe('resolveLintLimits', () => {
  it('按倍率放宽字数与逗号并给出 AI 分上限', () => {
    const limits = resolveLintLimits('chat');
    expect(limits.maxChars).toBe(Math.round(SCENE_DEFAULTS.chat.maxChars * LINT_MAX_CHARS_RATIO));
    expect(limits.maxCommas).toBe(SCENE_DEFAULTS.chat.maxCommas * LINT_MAX_COMMAS_RATIO);
    expect(limits.maxQuestions).toBe(1);
    expect(limits.aiScoreLimit).toBe(DEFAULT_AI_SCORE_LIMIT);
  });

  it('long-form 放宽 AI 分上限', () => {
    const limits = resolveLintLimits('long-form');
    expect(limits.maxChars).toBe(900);
    expect(limits.maxCommas).toBe(12);
    expect(limits.maxQuestions).toBe(2);
    expect(limits.aiScoreLimit).toBe(LONG_FORM_AI_SCORE_LIMIT);
  });

  it('约束覆盖影响硬上限', () => {
    const limits = resolveLintLimits('chat', { maxChars: 40, maxCommas: 1, maxQuestions: 3 });
    expect(limits.maxChars).toBe(60);
    expect(limits.maxCommas).toBe(2);
    expect(limits.maxQuestions).toBe(3);
  });

  it('allowQuestions false 时问句上限归零', () => {
    expect(resolveLintLimits('chat', { allowQuestions: false }).maxQuestions).toBe(0);
  });

  it('内心念头场景给出收紧后的上限', () => {
    expect(resolveLintLimits('thought')).toEqual({
      maxChars: 90,
      maxCommas: 2,
      maxQuestions: 0,
      aiScoreLimit: 60,
    });
  });
});

describe('场景标签与说明', () => {
  it('中英切换返回不同文案', () => {
    expect(getSceneLabel('chat', 'zh')).toBe('对话');
    expect(getSceneLabel('chat', 'en')).toBe('Chat');
    expect(getSceneLabel('long-form', 'zh')).toBe('长文');
    expect(getSceneLabel('thought', 'en')).toBe('Inner thought');
  });

  it('五种场景都有非空的中英说明', () => {
    for (const scene of STYLE_SCENE_ORDER) {
      expect(getSceneDescription(scene, 'zh').length).toBeGreaterThan(0);
      expect(getSceneDescription(scene, 'en').length).toBeGreaterThan(0);
      expect(getSceneDescription(scene, 'zh')).not.toBe(getSceneDescription(scene, 'en'));
    }
  });
});
