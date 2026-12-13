/**
 * 改写模型 fallback 测试（task-31）。
 *
 * primary 成功且分数下降时不 fallback；原样 / 分数未降时用 fallbackClient 从原文再改，
 * 选 AI 分更低者（同分选长度更接近原文）；fallback 空 / 原样 / 抛错保留 primary。
 * 全部使用假 LlmClient，不联网。
 */

import { describe, expect, it } from 'vitest';
import type { ProviderId } from '@remove-ai-feel/core';
import { rewriteTextWithFallback } from '../pipeline.ts';
import type { LlmClient, LlmRequest, LlmResponse, RewriteTextOptions } from '../types.ts';

/** 高 AI 分原文（100）。 */
const INPUT_HIGH =
  '总的来说，这不是一段普通的对话，而是充满温度的交流。首先我们需要理解，其次需要感受。';
/** 中等 AI 分原文（55）。 */
const INPUT_MID = '不是因为你不够努力，而是因为方法不对。我们需要理解对方，也需要感受对方。';
/** 低 AI 分原文（35）。 */
const INPUT_MILD = '在一定程度上，这取决于我们怎么理解对方，也取决于我们怎么感受。';
/** 干净人类文本（0，会触发 attempts=0 跳过）。 */
const CLEAN_TEXT = '行 那明天下午吧 我看看时间再回你';
/** 较好的改写结果（15）。 */
const GOOD_REWRITE = '说白了，这不只是一段普通的对话，更像一场有温度的交流。先理解对方，再去感受';
/** 更差的改写结果（70）。 */
const WORSE_REWRITE = '首先要理解对方，其次要感受对方，最后才是表达自己';

interface FakeClient extends LlmClient {
  /** 客户端收到的全部请求（按调用顺序）。 */
  requests: LlmRequest[];
}

/** 创建按顺序返回文本 / 抛错的假客户端；响应耗尽后重复最后一条。 */
function createFakeClient(
  provider: ProviderId,
  model: string,
  responses: readonly (string | Error)[],
): FakeClient {
  const requests: LlmRequest[] = [];
  let index = 0;
  return {
    provider,
    model,
    requests,
    async complete(request: LlmRequest): Promise<LlmResponse> {
      requests.push(request);
      const response = responses[Math.min(index, responses.length - 1)];
      index += 1;
      if (response instanceof Error) throw response;
      return { content: response ?? '' };
    },
  };
}

/** 构造改写选项。 */
function rewriteOptions(client: LlmClient, text: string): RewriteTextOptions {
  return {
    provider: 'deepseek',
    scene: 'chat',
    text,
    client,
  };
}

describe('rewriteTextWithFallback', () => {
  it('primary 成功且分数下降时不 fallback', async () => {
    const primary = createFakeClient('deepseek', 'deepseek-flash', [GOOD_REWRITE]);
    const fallback = createFakeClient('deepseek', 'deepseek-pro', [GOOD_REWRITE]);

    const result = await rewriteTextWithFallback(rewriteOptions(primary, INPUT_MID), fallback);

    expect(result.text).toBe(GOOD_REWRITE);
    expect(result.model).toBe('deepseek-flash');
    expect(primary.requests).toHaveLength(1);
    expect(fallback.requests).toHaveLength(0);
  });

  it('primary 原样返回时触发 fallback 并选更优结果', async () => {
    const primary = createFakeClient('deepseek', 'deepseek-flash', [INPUT_HIGH]);
    const fallback = createFakeClient('deepseek', 'deepseek-pro', [GOOD_REWRITE]);

    const result = await rewriteTextWithFallback(rewriteOptions(primary, INPUT_HIGH), fallback);

    expect(primary.requests).toHaveLength(2); // 空/原样兜底重试一次后仍原样
    expect(fallback.requests).toHaveLength(1);
    expect(result.text).toBe(GOOD_REWRITE);
    expect(result.model).toBe('deepseek-pro');
  });

  it('primary 分数未下降时触发 fallback 并选更优结果', async () => {
    const primary = createFakeClient('deepseek', 'deepseek-flash', [WORSE_REWRITE]);
    const fallback = createFakeClient('deepseek', 'deepseek-pro', [GOOD_REWRITE]);

    const result = await rewriteTextWithFallback(rewriteOptions(primary, INPUT_MILD), fallback);

    expect(fallback.requests).toHaveLength(1);
    expect(result.text).toBe(GOOD_REWRITE);
    expect(result.model).toBe('deepseek-pro');
  });

  it('fallback 更差时保留 primary', async () => {
    const primary = createFakeClient('deepseek', 'deepseek-flash', [WORSE_REWRITE]);
    const fallback = createFakeClient('deepseek', 'deepseek-pro', [INPUT_HIGH]);

    const result = await rewriteTextWithFallback(
      { ...rewriteOptions(primary, INPUT_MILD), qualityGate: false },
      fallback,
    );

    expect(result.text).toBe(WORSE_REWRITE);
    expect(result.model).toBe('deepseek-flash');
  });

  it('primary attempts=0（干净跳过）时不触发 fallback', async () => {
    const primary = createFakeClient('deepseek', 'deepseek-flash', [GOOD_REWRITE]);
    const fallback = createFakeClient('deepseek', 'deepseek-pro', [GOOD_REWRITE]);

    const result = await rewriteTextWithFallback(rewriteOptions(primary, CLEAN_TEXT), fallback);

    expect(result.attempts).toBe(0);
    expect(result.text).toBe(CLEAN_TEXT);
    expect(primary.requests).toHaveLength(0);
    expect(fallback.requests).toHaveLength(0);
  });

  it('fallback 抛错时保留 primary，不向上抛', async () => {
    const primary = createFakeClient('deepseek', 'deepseek-flash', [INPUT_HIGH]);
    const fallback = createFakeClient('deepseek', 'deepseek-pro', [new Error('fallback down')]);

    const result = await rewriteTextWithFallback(rewriteOptions(primary, INPUT_HIGH), fallback);

    expect(result.text).toBe(INPUT_HIGH);
    expect(result.model).toBe('deepseek-flash');
    expect(fallback.requests).toHaveLength(1);
  });

  it('fallback 返回空文本时保留 primary', async () => {
    const primary = createFakeClient('deepseek', 'deepseek-flash', [INPUT_HIGH]);
    const fallback = createFakeClient('deepseek', 'deepseek-pro', ['']);

    const result = await rewriteTextWithFallback(rewriteOptions(primary, INPUT_HIGH), fallback);

    expect(result.text).toBe(INPUT_HIGH);
    expect(result.model).toBe('deepseek-flash');
  });
});
