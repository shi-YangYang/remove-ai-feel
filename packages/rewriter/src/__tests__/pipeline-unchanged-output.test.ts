/**
 * 改写管线的「原样返回」保护测试（task-23 / task-26）。
 *
 * 真实 C-ReD 复测中部分样本被原样返回（bigram=1.0），lint 未必能识别；
 * 管线在改写场景检测 trim 后与输入一致的输出，带 unchanged_output 问题与
 * 「从头重写」方法提示重试一次，仍原样则回退原文并保留检测结果。
 * 全部使用假 LlmClient，不联网。
 */

import { describe, expect, it } from 'vitest';
import type { ProviderId } from '@remove-ai-feel/core';
import { generateStyled, rewriteText } from '../pipeline.ts';
import type { LlmClient, LlmRequest, LlmResponse } from '../types.ts';

/** 人类文本（无 AI 腔，不会触发 lint 重写）。 */
const HUMAN_TEXT = '行 那明天下午吧 我看看时间再回你';
/** HUMAN_TEXT 的改写版本（用词与句式有变化）。 */
const HUMAN_REWRITTEN = '明天下午吧 我晚点看下时间再回你';
/** 带句末句号的人类文本：清洗会去掉句号，用于验证 rawText 比较。 */
const HUMAN_TEXT_WITH_PERIOD = '今天去了菜市场，买了点西红柿，回来做了个汤。';
/** HUMAN_TEXT_WITH_PERIOD 的改写版本。 */
const HUMAN_REWRITTEN_WITH_PERIOD = '今天去了趟菜市场，买了西红柿，回来煮了个汤';
/** 典型 AI 腔文本（用于验证回退后保留检测结果）。 */
const AI_TEXT = '总的来说，这不是一段普通的对话，而是充满温度的交流。';
/** 英文人类文本（用于验证英文方法提示）。 */
const HUMAN_TEXT_EN = 'yeah, friday works for me, I will check my calendar';
/** HUMAN_TEXT_EN 的改写版本。 */
const HUMAN_REWRITTEN_EN = 'friday sounds good, let me look at my schedule first';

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

describe('rewriteText 原样返回保护', () => {
  it('首次原样返回时带明确提示重试，第二次改写成功（attempts=2）', async () => {
    const client = createFakeClient('deepseek', [HUMAN_TEXT, HUMAN_REWRITTEN]);
    const result = await rewriteText({
      provider: 'deepseek',
      scene: 'chat',
      text: HUMAN_TEXT,
      client,
      skipIfClean: false,
    });

    expect(result.attempts).toBe(2);
    expect(result.styleRetries).toBe(1);
    expect(result.text).toBe(HUMAN_REWRITTEN);
    expect(client.requests).toHaveLength(2);

    const retryRequest = client.requests[1];
    expect(retryRequest?.system).toContain('第 2 次尝试');
    expect(retryRequest?.user).toContain('上一次你原样返回了原文；这次必须真正改写，不能原样返回');
    expect(retryRequest?.user).toContain('【待改写文本开始】');
    expect(retryRequest?.user).toContain(HUMAN_TEXT);
    // 除 issue 文案外，还要带「从头重写」的方法提示。
    expect(retryRequest?.user).toContain('【额外要求】');
    expect(retryRequest?.user).toContain('不要参考原句的句式');
    expect(retryRequest?.user).toContain('先提取全部信息点');
    expect(retryRequest?.user).toContain('再用一个普通人的口吻从头重写');
    expect(retryRequest?.user).toContain('开头必须与原文不同');
    expect(retryRequest?.user).toContain('改写后长度不得少于原文的 70%');
    expect(retryRequest?.user).toContain('保留所有细节与结尾');
  });

  it('英文原样返回时追加英文「从头重写」方法提示', async () => {
    const client = createFakeClient('deepseek', [HUMAN_TEXT_EN, HUMAN_REWRITTEN_EN]);
    const result = await rewriteText({
      provider: 'deepseek',
      scene: 'chat',
      language: 'en',
      text: HUMAN_TEXT_EN,
      client,
      skipIfClean: false,
    });

    expect(result.attempts).toBe(2);
    expect(result.text).toBe(HUMAN_REWRITTEN_EN);
    const retryRequest = client.requests[1];
    expect(retryRequest?.user).toContain('Last time you returned the original text unchanged');
    expect(retryRequest?.user).toContain('Do not copy the original sentence patterns');
    expect(retryRequest?.user).toContain('first extract every information point');
    expect(retryRequest?.user).toContain("ordinary person's voice");
    expect(retryRequest?.user).toContain('the opening must differ from the original');
    expect(retryRequest?.user).toContain(
      'the rewrite must be at least 70% as long as the original',
    );
    expect(retryRequest?.user).toContain('keep all details and the ending');
  });

  it('原文带句末句号时，清洗掉句号仍视为原样返回', async () => {
    // 该文本无 AI 腔，不会触发 lint 重写；只能靠 rawText 与原文的比较识别原样返回。
    const client = createFakeClient('deepseek', [
      HUMAN_TEXT_WITH_PERIOD,
      HUMAN_REWRITTEN_WITH_PERIOD,
    ]);
    const result = await rewriteText({
      provider: 'deepseek',
      scene: 'long-form',
      text: HUMAN_TEXT_WITH_PERIOD,
      client,
      skipIfClean: false,
    });

    expect(result.attempts).toBe(2);
    expect(result.text).toBe(HUMAN_REWRITTEN_WITH_PERIOD);
    expect(client.requests[1]?.user).toContain('上一次你原样返回了原文');
    expect(client.requests[1]?.user).toContain(HUMAN_TEXT_WITH_PERIOD);
  });

  it('始终原样返回时回退原文，保留检测结果且不抛错', async () => {
    const client = createFakeClient('deepseek', [AI_TEXT, AI_TEXT]);
    const result = await rewriteText({
      provider: 'deepseek',
      scene: 'chat',
      text: AI_TEXT,
      client,
    });

    expect(result.attempts).toBe(2);
    expect(result.text).toBe(AI_TEXT);
    expect(result.cleaned).toBe(false);
    expect(result.issues.length).toBeGreaterThan(0);
    expect(result.aiFlavor.verdict).not.toBe('human');

    // 重试提示保留原文与上一轮问题清单，并明确要求不能原样返回。
    const retryRequest = client.requests[1];
    expect(retryRequest?.user).toContain(AI_TEXT);
    expect(retryRequest?.user).toContain('第 1 轮未通过');
    expect(retryRequest?.user).toContain('ai_flavor');
    expect(retryRequest?.user).toContain('上一次你原样返回了原文；这次必须真正改写，不能原样返回');
  });

  it('maxRetries=0 时原样返回直接回退，不额外调用模型', async () => {
    const client = createFakeClient('deepseek', [HUMAN_TEXT]);
    const result = await rewriteText({
      provider: 'deepseek',
      scene: 'chat',
      text: HUMAN_TEXT,
      client,
      maxRetries: 0,
      skipIfClean: false,
    });

    expect(result.attempts).toBe(1);
    expect(result.text).toBe(HUMAN_TEXT);
    expect(result.cleaned).toBe(false);
    expect(client.requests).toHaveLength(1);
  });

  it('空输出后原样返回：重试耗尽后回退原文', async () => {
    const client = createFakeClient('deepseek', ['', AI_TEXT]);
    const result = await rewriteText({
      provider: 'deepseek',
      scene: 'chat',
      text: AI_TEXT,
      client,
    });

    expect(result.attempts).toBe(2);
    expect(result.text).toBe(AI_TEXT);
    expect(result.cleaned).toBe(false);
  });

  it('生成场景不触发原样返回保护', async () => {
    const client = createFakeClient('deepseek', [HUMAN_TEXT, HUMAN_REWRITTEN]);
    const result = await generateStyled({
      provider: 'deepseek',
      scene: 'chat',
      topic: HUMAN_TEXT,
      client,
    });

    expect(result.attempts).toBe(1);
    expect(result.text).toBe(HUMAN_TEXT);
    expect(client.requests).toHaveLength(1);
  });
});
