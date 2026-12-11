/**
 * pipeline 语言感知 lint 上限测试（spec-007 FR-1/FR-2）。
 *
 * 英文按词、中文按字符；pipeline 必须用实际 prompt.language 计算 lint 上限，
 * 避免英文文本套用中文「字」上限被误判超长。全部使用假 LlmClient，不联网。
 */

import { describe, expect, it } from 'vitest';
import type { ProviderId } from '@remove-ai-feel/core';
import { rewriteText } from '../pipeline.ts';
import type { LlmClient, LlmRequest, LlmResponse, RewriteTextOptions } from '../types.ts';

/** 英文 AI 腔输入（8 词，分数 >2，不会触发干净跳过）。 */
const EN_AI_INPUT = 'It is important to note this journey matters.';

/** 68 词英文人类文本：超过 en chat 的 60 词 lint 上限，但低于中文 90 字上限口径。 */
const EN_OUTPUT_68_WORDS =
  'We walked to the market in the morning and bought tomatoes, eggs and bread. On the way back we met a neighbor who was fixing a bicycle and talked about the weather. In the evening I watered the plants on the balcony and sorted old newspapers for recycling tomorrow. Before going to bed I checked the forecast and put an umbrella by the door in case it rains.';

/** 中文 AI 腔输入。 */
const ZH_AI_INPUT = '总的来说，这不是一段普通的对话，而是充满温度的交流。';

/** 中文输出：100 个可见字符，超过 zh chat 的 90 字 lint 上限。 */
const ZH_OUTPUT_100_CHARS =
  '今天下午去了菜市场买了西红柿和鸡蛋回来煮汤路上碰到邻居聊了几句天气晚上把阳台的花浇了顺手整理旧报纸准备明天回收天气预报说明天可能下雨出门记得带伞别忘收衣服今天下午去了菜市场买了西红柿和鸡蛋回来煮汤';

interface FakeClient extends LlmClient {
  requests: LlmRequest[];
}

/** 固定返回同一文本的假客户端。 */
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

/** 构造改写选项。 */
function rewriteOptions(client: LlmClient, text: string): RewriteTextOptions {
  return {
    provider: 'deepseek',
    scene: 'chat',
    text,
    client,
  };
}

describe('pipeline 语言感知 lint 限制', () => {
  it('英文 chat 使用 40 词软目标 / 60 词硬上限：68 词触发 too_long', async () => {
    const client = createFakeClient('deepseek', EN_OUTPUT_68_WORDS);
    const result = await rewriteText({
      ...rewriteOptions(client, EN_AI_INPUT),
      language: 'en',
    });

    expect(result.language).toBe('en');
    expect(result.prompt.system).toContain('no more than 40 words');
    expect(result.issues.map((issue) => issue.code)).toContain('too_long');
  });

  it('ChatGPT 默认语言 en 同样使用英文词上限', async () => {
    const client = createFakeClient('chatgpt', EN_OUTPUT_68_WORDS);
    const result = await rewriteText({
      provider: 'chatgpt',
      scene: 'chat',
      text: EN_AI_INPUT,
      client,
    });

    expect(result.language).toBe('en');
    expect(result.prompt.system).toContain('no more than 40 words');
    expect(result.issues.map((issue) => issue.code)).toContain('too_long');
  });

  it('中文 chat 仍按 90 字硬上限：100 字触发 too_long', async () => {
    const client = createFakeClient('deepseek', ZH_OUTPUT_100_CHARS);
    const result = await rewriteText(rewriteOptions(client, ZH_AI_INPUT));

    expect(result.language).toBe('zh');
    expect(result.prompt.system).toContain('不超过 60 字');
    expect(result.issues.map((issue) => issue.code)).toContain('too_long');
  });

  it('英文 constraints 覆盖仍优先于英文默认值', async () => {
    const client = createFakeClient('deepseek', EN_OUTPUT_68_WORDS);
    const result = await rewriteText({
      ...rewriteOptions(client, EN_AI_INPUT),
      language: 'en',
      constraints: { maxChars: 100 },
    });

    expect(result.prompt.system).toContain('no more than 100 words');
    expect(result.issues.map((issue) => issue.code)).not.toContain('too_long');
  });
});
