/**
 * 管线测试：清洗 → 检测 → 最多一次重写的语义与完整元数据（decision-004）。
 *
 * 全部使用假 LlmClient，不联网；重点断言 attempts / styleRetries / issues / clean 回退 /
 * 提示词与参数透传 / 错误上抛。
 */

import { describe, expect, it } from 'vitest';
import type { ProviderId } from '@remove-ai-feel/core';
import { buildHumanizePrompt, getPromptPack } from '@remove-ai-feel/prompts';
import { generateStyled, rewriteText } from './pipeline.ts';
import type { GenerateOptions, LlmClient, LlmRequest, LlmResponse, LlmUsage } from './types.ts';

/** 典型 AI 腔文本（检测为 ai，触发重写）。 */
const AI_TEXT =
  '总的来说，这不是一段普通的对话，而是充满温度的交流。首先我们需要理解，其次需要感受。';

/** 自然人类文本（检测为 human，无需重写）。 */
const HUMAN_TEXT = '行 那明天下午吧 我看看时间再回你';

/** 假响应：文本或文本 + usage；也可以是异常（模拟网络失败）。 */
type FakeResponse = string | { content: string; usage?: LlmUsage } | Error;

interface FakeClient extends LlmClient {
  /** 客户端收到的全部请求（按调用顺序）。 */
  requests: LlmRequest[];
}

/** 创建按顺序返回假响应的客户端；响应耗尽后重复最后一条。 */
function createFakeClient(provider: ProviderId, responses: readonly FakeResponse[]): FakeClient {
  const requests: LlmRequest[] = [];
  let index = 0;
  return {
    provider,
    model: provider === 'deepseek' ? 'deepseek-flash' : 'gpt-5-mini',
    requests,
    async complete(request: LlmRequest): Promise<LlmResponse> {
      requests.push(request);
      const response = responses[Math.min(index, responses.length - 1)];
      index += 1;
      if (response instanceof Error) throw response;
      if (typeof response === 'string') return { content: response };
      if (response === undefined) return { content: '' };
      return response;
    },
  };
}

/** 构造生成选项。 */
function generateOptions(client: LlmClient, extra: Partial<GenerateOptions> = {}): GenerateOptions {
  return {
    provider: 'deepseek',
    scene: 'chat',
    topic: '回复朋友约饭',
    client,
    ...extra,
  };
}

describe('generateStyled', () => {
  it('首次 AI 腔、重写后人类文本：恰好重写 1 次并返回人类文本', async () => {
    const client = createFakeClient('deepseek', [AI_TEXT, HUMAN_TEXT]);
    const result = await generateStyled(generateOptions(client, { maxRetries: 1 }));

    expect(result.attempts).toBe(2);
    expect(result.styleRetries).toBe(1);
    expect(result.text).toBe(HUMAN_TEXT);
    expect(result.rawText).toBe(HUMAN_TEXT);
    expect(result.issues).toEqual([]);
    expect(result.aiFlavor.verdict).toBe('human');
    expect(result.cleaned).toBe(true);
    expect(client.requests).toHaveLength(2);

    // 第二次调用使用带问题的改写提示词，并把上一轮文本交给模型。
    const rewriteRequest = client.requests[1];
    expect(rewriteRequest?.user).toContain('总的来说');
    expect(rewriteRequest?.user).toContain('第 1 轮未通过');
    expect(rewriteRequest?.system).toContain('第 2 次尝试');
    expect(rewriteRequest?.system).not.toBe(client.requests[0]?.system);
  });

  it('首次即达标：不重写（attempts=1、styleRetries=0）', async () => {
    const client = createFakeClient('deepseek', [HUMAN_TEXT]);
    const result = await generateStyled(generateOptions(client));
    expect(result.attempts).toBe(1);
    expect(result.styleRetries).toBe(0);
    expect(client.requests).toHaveLength(1);
    expect(result.issues).toEqual([]);
  });

  it('连续不达标：达到 maxRetries 后返回最后一次结果，不抛文风错误', async () => {
    const client = createFakeClient('deepseek', [AI_TEXT, AI_TEXT, AI_TEXT]);
    const result = await generateStyled(generateOptions(client, { maxRetries: 1 }));
    expect(result.attempts).toBe(2);
    expect(result.styleRetries).toBe(1);
    expect(result.issues.some((issue) => issue.code === 'ai_flavor')).toBe(true);
    expect(result.aiFlavor.verdict).not.toBe('human');
  });

  it('maxRetries=0 时即使不达标也只调用一次', async () => {
    const client = createFakeClient('deepseek', [AI_TEXT, HUMAN_TEXT]);
    const result = await generateStyled(generateOptions(client, { maxRetries: 0 }));
    expect(result.attempts).toBe(1);
    expect(result.styleRetries).toBe(0);
    expect(client.requests).toHaveLength(1);
  });

  it('默认 maxRetries=0：不因 lint 问题自动再生成', async () => {
    const client = createFakeClient('deepseek', [AI_TEXT, HUMAN_TEXT]);
    const result = await generateStyled(generateOptions(client));
    expect(result.attempts).toBe(1);
    expect(result.styleRetries).toBe(0);
    expect(client.requests).toHaveLength(1);
    expect(result.issues.some((issue) => issue.code === 'ai_flavor')).toBe(true);
  });

  it('maxRetries=2 时最多重写两次（attempts=3）', async () => {
    const client = createFakeClient('deepseek', [AI_TEXT, AI_TEXT, AI_TEXT, HUMAN_TEXT]);
    const result = await generateStyled(generateOptions(client, { maxRetries: 2 }));
    expect(result.attempts).toBe(3);
    expect(result.styleRetries).toBe(2);
    expect(client.requests).toHaveLength(3);
  });

  it('客户端异常向上抛出，不吞成文风结果', async () => {
    const client = createFakeClient('deepseek', [new Error('network down')]);
    await expect(generateStyled(generateOptions(client))).rejects.toThrow('network down');
  });

  it('clean:false 时保留模型原始装饰文本', async () => {
    const raw = `**${AI_TEXT}** 😄`;
    const client = createFakeClient('deepseek', [raw]);
    const result = await generateStyled(generateOptions(client, { clean: false, maxRetries: 0 }));
    expect(result.text).toBe(raw.trim());
    expect(result.rawText).toBe(raw);
    expect(result.cleaned).toBe(false);
  });

  it('默认清洗去除 Markdown 装饰后再检测', async () => {
    const client = createFakeClient('deepseek', ['**今天有点累** 想早点睡']);
    const result = await generateStyled(generateOptions(client));
    expect(result.text).toBe('今天有点累 想早点睡');
    expect(result.cleaned).toBe(true);
    expect(result.attempts).toBe(1);
  });

  it('清洗为空时回退模型原始输出，并保留检测出的 issues', async () => {
    const raw = '😄😄';
    const client = createFakeClient('deepseek', [raw]);
    const result = await generateStyled(generateOptions(client, { maxRetries: 0 }));
    expect(result.text).toBe(raw);
    expect(result.cleaned).toBe(false);
    expect(result.issues.length).toBeGreaterThan(0);
  });

  it('lint:false 时不做 lint、也不触发重写', async () => {
    const client = createFakeClient('deepseek', [AI_TEXT, HUMAN_TEXT]);
    const result = await generateStyled(generateOptions(client, { lint: false }));
    expect(result.attempts).toBe(1);
    expect(result.issues).toEqual([]);
    expect(result.aiFlavor.verdict).toBe('ai');
  });

  it('constraints 通过场景 lint 上限生效：过短上限触发重写', async () => {
    const client = createFakeClient('deepseek', [HUMAN_TEXT, HUMAN_TEXT]);
    const result = await generateStyled(
      generateOptions(client, { constraints: { maxChars: 5 }, maxRetries: 1 }),
    );
    expect(result.attempts).toBe(2);
    expect(result.issues.some((issue) => issue.code === 'too_long')).toBe(true);
  });

  it('请求透传 provider / model / 提示词 / 场景参数', async () => {
    const client = createFakeClient('deepseek', [HUMAN_TEXT]);
    const expected = buildHumanizePrompt({
      provider: 'deepseek',
      scene: 'chat',
      topic: '回复朋友约饭',
    });
    const result = await generateStyled(generateOptions(client));

    const request = client.requests[0];
    expect(request?.provider).toBe('deepseek');
    expect(request?.model).toBe('deepseek-flash');
    expect(request?.system).toBe(expected.system);
    expect(request?.user).toBe(expected.user);
    expect(request?.parameters).toEqual(getPromptPack('deepseek').parametersFor('chat'));
    expect(request?.parameters.temperature).toBe(1.1);
    expect(request?.parameters.thinking).toBe('disabled');

    expect(result.prompt).toEqual(expected);
    expect(result.packVersion).toBe('0.1.0');
    expect(result.provider).toBe('deepseek');
    expect(result.model).toBe('deepseek-flash');
    expect(result.scene).toBe('chat');
    expect(result.metrics.messages).toBe(1);
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('usage 从最后一次调用透传', async () => {
    const usage: LlmUsage = { promptTokens: 10, completionTokens: 5, totalTokens: 15 };
    const client = createFakeClient('deepseek', [{ content: HUMAN_TEXT, usage }]);
    const result = await generateStyled(generateOptions(client));
    expect(result.usage).toEqual(usage);
  });

  it('提示词语言：缺省用提供方默认语言，可显式覆盖', async () => {
    const deepseek = createFakeClient('deepseek', [HUMAN_TEXT]);
    const zh = await generateStyled(generateOptions(deepseek, { topic: 'x' }));
    expect(zh.language).toBe('zh');

    const override = createFakeClient('deepseek', [HUMAN_TEXT]);
    const en = await generateStyled(generateOptions(override, { language: 'en' }));
    expect(en.language).toBe('en');

    const chatgptClient = createFakeClient('chatgpt', ['yeah sounds good, see you then']);
    const chatgpt = await generateStyled(
      generateOptions(chatgptClient, { provider: 'chatgpt', topic: 'reply to a friend' }),
    );
    expect(chatgpt.provider).toBe('chatgpt');
    expect(chatgpt.language).toBe('en');
    expect(chatgpt.model).toBe('gpt-5-mini');
  });

  it('long-form 场景保留换行', async () => {
    const client = createFakeClient('deepseek', ['第一段内容\n\n第二段内容']);
    const result = await generateStyled(
      generateOptions(client, { scene: 'long-form', maxRetries: 0 }),
    );
    expect(result.text).toContain('\n');
    expect(result.scene).toBe('long-form');
  });
});

describe('rewriteText', () => {
  it('先检测原文问题，第一次调用即使用带问题的改写提示词', async () => {
    const client = createFakeClient('deepseek', [HUMAN_TEXT]);
    const result = await rewriteText({
      provider: 'deepseek',
      scene: 'chat',
      text: AI_TEXT,
      client,
    });

    expect(result.attempts).toBe(1);
    expect(result.styleRetries).toBe(0);
    expect(result.text).toBe(HUMAN_TEXT);
    expect(client.requests).toHaveLength(1);
    const request = client.requests[0];
    expect(request?.user).toContain('总的来说');
    expect(request?.user).toContain('未通过');
    expect(request?.system).toContain('第 1 次尝试');
    expect(request?.parameters.temperature).toBe(1.1);
  });

  it('改写结果仍不达标时带新 issues 再重写一次', async () => {
    const client = createFakeClient('deepseek', [AI_TEXT, HUMAN_TEXT]);
    const result = await rewriteText({
      provider: 'deepseek',
      scene: 'chat',
      text: AI_TEXT,
      client,
      maxRetries: 1,
    });
    expect(result.attempts).toBe(2);
    expect(result.styleRetries).toBe(1);
    expect(result.text).toBe(HUMAN_TEXT);
    expect(client.requests).toHaveLength(2);
    expect(client.requests[1]?.system).toContain('第 2 次尝试');
  });

  it('client 异常向上抛出', async () => {
    const client = createFakeClient('chatgpt', [new Error('bad gateway')]);
    await expect(
      rewriteText({
        provider: 'chatgpt',
        scene: 'reply',
        text: 'hello',
        client,
        skipIfClean: false,
      }),
    ).rejects.toThrow('bad gateway');
  });
});
