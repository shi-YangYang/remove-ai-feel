/**
 * 质量门测试（decision-013）：改写后 AI 分不低于输入时默认回退原文。
 */

import { describe, expect, it } from 'vitest';
import type { ProviderId } from '@remove-ai-feel/core';
import { rewriteText } from '../pipeline.ts';
import type { LlmClient, LlmRequest, LlmResponse } from '../types.ts';

const AI_TEXT = '总的来说，这不是一段普通的对话，而是充满温度的交流。';
const SAME_SCORE_REWRITE = '总的来说，这不是普通的对话，而是充满温度的交流';
const LOWER_SCORE_INPUT =
  '不是因为你不够努力，而是因为方法不对。我们需要理解对方，也需要感受对方。';
const HIGHER_SCORE_REWRITE = '首先要理解对方，其次要感受对方，最后才是表达自己';
const HUMAN_TEXT = '行 那明天下午吧 我看看时间再回你';

interface FakeClient extends LlmClient {
  requests: LlmRequest[];
}

function createFakeClient(provider: ProviderId, content: string): FakeClient {
  const requests: LlmRequest[] = [];
  return {
    provider,
    model: 'fake-model',
    requests,
    async complete(request: LlmRequest): Promise<LlmResponse> {
      requests.push(request);
      return { content };
    },
  };
}

describe('rewriteText 质量门', () => {
  it('改写后 AI 分与输入相同：默认回退原文并记录 no_improvement，不额外调用', async () => {
    const client = createFakeClient('deepseek', SAME_SCORE_REWRITE);
    const result = await rewriteText({
      provider: 'deepseek',
      scene: 'chat',
      text: AI_TEXT,
      client,
    });

    expect(result.text).toBe(AI_TEXT);
    expect(result.attempts).toBe(1);
    expect(result.qualityGateApplied).toBe(true);
    expect(result.issues.map((issue) => issue.code)).toContain('no_improvement');
    expect(client.requests).toHaveLength(1);
  });

  it('改写后 AI 分升高：同样回退原文并记录 no_improvement', async () => {
    const client = createFakeClient('deepseek', HIGHER_SCORE_REWRITE);
    const result = await rewriteText({
      provider: 'deepseek',
      scene: 'chat',
      text: LOWER_SCORE_INPUT,
      client,
    });

    expect(result.text).toBe(LOWER_SCORE_INPUT);
    expect(result.qualityGateApplied).toBe(true);
    expect(result.issues.map((issue) => issue.code)).toContain('no_improvement');
    expect(client.requests).toHaveLength(1);
  });

  it('显式 qualityGate:false 时保留未降分结果', async () => {
    const client = createFakeClient('deepseek', SAME_SCORE_REWRITE);
    const result = await rewriteText({
      provider: 'deepseek',
      scene: 'chat',
      text: AI_TEXT,
      client,
      qualityGate: false,
    });

    expect(result.text).toBe(SAME_SCORE_REWRITE);
    expect(result.qualityGateApplied).toBe(false);
    expect(result.issues.map((issue) => issue.code)).not.toContain('no_improvement');
  });

  it('改写后 AI 分下降时保留改写结果', async () => {
    const client = createFakeClient('deepseek', HUMAN_TEXT);
    const result = await rewriteText({
      provider: 'deepseek',
      scene: 'chat',
      text: AI_TEXT,
      client,
    });

    expect(result.text).toBe(HUMAN_TEXT);
    expect(result.qualityGateApplied).toBe(false);
    expect(result.issues.map((issue) => issue.code)).not.toContain('no_improvement');
  });
});
