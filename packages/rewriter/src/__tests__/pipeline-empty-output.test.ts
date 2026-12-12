/**
 * 改写管线的空输出保护测试（task-21 可选加固）。
 *
 * 默认 maxRetries=0：空输出直接回退原文，不额外调用模型；显式 maxRetries>0 时才带
 * empty_output 问题重写。全部使用假 LlmClient，不联网。
 */

import { describe, expect, it } from 'vitest';
import type { ProviderId } from '@remove-ai-feel/core';
import { generateStyled, rewriteText } from '../pipeline.ts';
import type { LlmClient, LlmRequest, LlmResponse } from '../types.ts';

/** 典型 AI 腔文本（改写场景的输入原文）。 */
const AI_TEXT = '总的来说，这不是一段普通的对话，而是充满温度的交流。';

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

describe('rewriteText 空输出保护', () => {
  it('默认 maxRetries=0：空输出由代码兜底重试一次，仍空则回退原文并保留 issues', async () => {
    const client = createFakeClient('deepseek', ['']);
    const result = await rewriteText({
      provider: 'deepseek',
      scene: 'chat',
      text: AI_TEXT,
      client,
    });

    expect(result.attempts).toBe(2);
    expect(result.styleRetries).toBe(1);
    expect(result.text).toBe(AI_TEXT);
    expect(result.cleaned).toBe(false);
    expect(result.issues.length).toBeGreaterThan(0);
    expect(client.requests).toHaveLength(2);
  });

  it('显式 maxRetries=1：首次空串时带 empty_output 问题重写一次，返回第二次结果', async () => {
    const client = createFakeClient('deepseek', ['', '行 那明天下午吧']);
    const result = await rewriteText({
      provider: 'deepseek',
      scene: 'chat',
      text: AI_TEXT,
      client,
      maxRetries: 1,
    });

    expect(result.attempts).toBe(2);
    expect(result.styleRetries).toBe(1);
    expect(result.text).toBe('行 那明天下午吧');
    expect(client.requests).toHaveLength(2);

    const retryRequest = client.requests[1];
    expect(retryRequest?.system).toContain('第 2 次尝试');
    expect(retryRequest?.user).toContain('上一轮输出为空');
    expect(retryRequest?.user).toContain('【待改写文本开始】');
    expect(retryRequest?.user).toContain(AI_TEXT);
  });

  it('显式 maxRetries=1 后仍为空时回退原文，不返回空串', async () => {
    const client = createFakeClient('deepseek', ['', '']);
    const result = await rewriteText({
      provider: 'deepseek',
      scene: 'chat',
      text: AI_TEXT,
      client,
      maxRetries: 1,
    });

    expect(result.attempts).toBe(2);
    expect(result.text).toBe(AI_TEXT);
    expect(result.rawText).toBe('');
    expect(result.cleaned).toBe(false);
    expect(result.issues.length).toBeGreaterThan(0);
    expect(result.metrics.totalChars).toBeGreaterThan(0);
  });

  it('生成场景不受影响：空输出仍按原语义返回空串', async () => {
    const client = createFakeClient('deepseek', ['']);
    const result = await generateStyled({
      provider: 'deepseek',
      scene: 'chat',
      topic: '回复朋友约饭',
      client,
      maxRetries: 0,
    });

    expect(result.attempts).toBe(1);
    expect(result.text).toBe('');
  });
});
