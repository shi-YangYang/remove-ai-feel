/**
 * 改写管线的「干净文本跳过」测试（task-29）。
 *
 * 输入 AI 腔分数 ≤ 2 且 lint 无问题时，rewriteText 不调用模型、原样返回
 * （attempts=0、cleaned=false），避免把本来就干净的文本改出新 AI 腔；
 * skipIfClean:false 可强制改写；生成场景不受影响。全部使用假 LlmClient，不联网。
 */

import { describe, expect, it } from 'vitest';
import type { ProviderId } from '@remove-ai-feel/core';
import { generateStyled, rewriteText } from '../pipeline.ts';
import type { LlmClient, LlmRequest, LlmResponse } from '../types.ts';

/** 干净人类文本：AI 分 0、lint 无问题。 */
const CLEAN_TEXT = '行 那明天下午吧 我看看时间再回你';
/** CLEAN_TEXT 的改写版本（skipIfClean:false 时使用）。 */
const CLEAN_REWRITTEN = '明天下午吧 我晚点看下时间再回你';
/** 典型 AI 腔文本：AI 分远高于 2。 */
const AI_TEXT = '总的来说，这不是一段普通的对话，而是充满温度的交流。';
/** 低 AI 分但 lint 有问题的长文本（超过 chat 场景 maxChars / 逗号上限）。 */
const LONG_HUMAN_WITH_LINT =
  '今天下午去了趟菜市场，买了西红柿和鸡蛋，回来煮了一锅汤。路上碰到邻居在修自行车，聊了几句最近的天气。晚上把阳台的花浇了，顺手把旧报纸整理好，准备明天拿去回收。天气预报说明天可能下雨，出门记得带伞，别把晾在外面的衣服忘了收。';

interface FakeClient extends LlmClient {
  /** 客户端收到的全部请求（按调用顺序）。 */
  requests: LlmRequest[];
}

/** 创建按顺序返回文本的假客户端；响应耗尽后重复最后一条。 */
function createFakeClient(provider: ProviderId, responses: readonly string[]): FakeClient {
  const requests: LlmRequest[] = [];
  let index = 0;
  return {
    provider,
    model: provider === 'deepseek' ? 'deepseek-flash' : 'gpt-5-mini',
    requests,
    async complete(request: LlmRequest): Promise<LlmResponse> {
      requests.push(request);
      const content = responses[Math.min(index, responses.length - 1)] ?? '';
      index += 1;
      return { content };
    },
  };
}

describe('rewriteText 干净文本跳过', () => {
  it('低分且 lint 无问题时跳过模型调用，原样返回（attempts=0）', async () => {
    const client = createFakeClient('deepseek', [CLEAN_REWRITTEN]);
    const result = await rewriteText({
      provider: 'deepseek',
      scene: 'chat',
      text: CLEAN_TEXT,
      client,
    });

    expect(client.requests).toHaveLength(0);
    expect(result.attempts).toBe(0);
    expect(result.styleRetries).toBe(0);
    expect(result.text).toBe(CLEAN_TEXT);
    expect(result.rawText).toBe(CLEAN_TEXT);
    expect(result.cleaned).toBe(false);
    expect(result.issues).toEqual([]);
    expect(result.aiFlavor.score).toBeLessThanOrEqual(2);
    expect(result.aiFlavor.verdict).toBe('human');
    expect(result.metrics.messages).toBe(1);
    expect(result.metrics.totalChars).toBeGreaterThan(0);
    expect(result.prompt.packVersion).toBe('0.1.0');
  });

  it('高分文本正常调用模型', async () => {
    const client = createFakeClient('deepseek', [CLEAN_REWRITTEN]);
    const result = await rewriteText({
      provider: 'deepseek',
      scene: 'chat',
      text: AI_TEXT,
      client,
    });

    expect(client.requests.length).toBeGreaterThan(0);
    expect(result.attempts).toBeGreaterThanOrEqual(1);
  });

  it('skipIfClean:false 时强制改写干净文本', async () => {
    const client = createFakeClient('deepseek', [CLEAN_REWRITTEN]);
    const result = await rewriteText({
      provider: 'deepseek',
      scene: 'chat',
      text: CLEAN_TEXT,
      client,
      skipIfClean: false,
      qualityGate: false,
    });

    expect(client.requests).toHaveLength(1);
    expect(result.attempts).toBe(1);
    expect(result.text).toBe(CLEAN_REWRITTEN);
  });

  it('低分但 lint 有问题时仍调用模型', async () => {
    const client = createFakeClient('deepseek', [CLEAN_TEXT]);
    const result = await rewriteText({
      provider: 'deepseek',
      scene: 'chat',
      text: LONG_HUMAN_WITH_LINT,
      client,
    });

    expect(client.requests.length).toBeGreaterThan(0);
    expect(result.attempts).toBeGreaterThanOrEqual(1);
  });

  it('生成场景不受影响：仍调用模型', async () => {
    const client = createFakeClient('deepseek', [CLEAN_TEXT]);
    const result = await generateStyled({
      provider: 'deepseek',
      scene: 'chat',
      topic: CLEAN_TEXT,
      client,
    });

    expect(client.requests).toHaveLength(1);
    expect(result.attempts).toBe(1);
    expect(result.text).toBe(CLEAN_TEXT);
  });
});
