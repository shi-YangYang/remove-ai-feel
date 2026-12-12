/**
 * 跨包集成测试：core 检测 + prompts 提示词 + rewriter 管线。
 *
 * 通过各包公共入口消费能力（不直接引用内部实现文件）；模型客户端全部为假实现，
 * 不联网、不读取真实密钥。
 */

import { describe, expect, it } from 'vitest';
import { buildHumanizePrompt, getPromptPack } from '../../packages/prompts/src/index.ts';
import type { ProviderId } from '../../packages/core/src/index.ts';
import {
  buildRequestBody,
  generateStyled,
  rewriteText,
} from '../../packages/rewriter/src/index.ts';
import type {
  GenerateOptions,
  LlmClient,
  LlmRequest,
  LlmResponse,
  RewriteTextOptions,
} from '../../packages/rewriter/src/index.ts';

/** 典型 AI 腔文本。 */
const AI_TEXT =
  '总的来说，这不是一段普通的对话，而是充满温度的交流。首先我们需要理解，其次需要感受。';

/** 自然人类文本。 */
const HUMAN_TEXT = '行 那明天下午吧 我看看时间再回你';

/** 假响应：文本或异常。 */
type FakeResponse = string | Error;

/** 可观测假客户端：记录每次请求，按顺序返回响应。 */
interface RecordingClient extends LlmClient {
  requests: LlmRequest[];
}

/** 创建假客户端。 */
function createRecordingClient(
  provider: ProviderId,
  responses: readonly FakeResponse[],
): RecordingClient {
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
      return { content: response ?? '' };
    },
  };
}

/** 生成选项。 */
function options(client: LlmClient, extra: Partial<GenerateOptions> = {}): GenerateOptions {
  return { provider: 'deepseek', scene: 'chat', topic: '回复朋友约饭', client, ...extra };
}

describe('core + prompts + rewriter 管线链路', () => {
  it('假客户端先返回 AI 腔、后返回人类文本：恰好重写一次并返回人类文本', async () => {
    const client = createRecordingClient('deepseek', [AI_TEXT, HUMAN_TEXT]);
    const result = await generateStyled(options(client, { maxRetries: 1 }));

    expect(result.attempts).toBe(2);
    expect(result.styleRetries).toBe(1);
    expect(result.text).toBe(HUMAN_TEXT);
    expect(result.aiFlavor.verdict).toBe('human');
    expect(result.issues).toHaveLength(0);
    expect(result.packVersion).toBe('0.1.0');
    // 第一次请求必须与 prompts 包直接构建的生成提示词一致。
    const expected = buildHumanizePrompt({
      provider: 'deepseek',
      scene: 'chat',
      topic: '回复朋友约饭',
    });
    expect(client.requests[0]?.system).toBe(expected.system);
    expect(client.requests[0]?.user).toBe(expected.user);
    expect(client.requests[0]?.parameters).toEqual(getPromptPack('deepseek').parametersFor('chat'));
    // 第二次请求来自 buildRewritePrompt：带上一轮文本与具体问题。
    expect(client.requests[1]?.system).toContain('第 2 次尝试');
    expect(client.requests[1]?.user).toContain('总的来说');
    expect(client.requests[1]?.user).toContain('未通过');
  });

  it('首次即达标时不触发重写', async () => {
    const client = createRecordingClient('deepseek', [HUMAN_TEXT]);
    const result = await generateStyled(options(client));
    expect(result.attempts).toBe(1);
    expect(result.styleRetries).toBe(0);
    expect(client.requests).toHaveLength(1);
    expect(result.metrics.sentenceCount).toBeGreaterThan(0);
  });

  it('连续不达标时返回最后一次结果并保留 issues，不抛文风错误', async () => {
    const client = createRecordingClient('deepseek', [AI_TEXT, AI_TEXT]);
    const result = await generateStyled(options(client, { maxRetries: 1 }));
    expect(result.attempts).toBe(2);
    expect(result.text.length).toBeGreaterThan(0);
    expect(result.issues.length).toBeGreaterThan(0);
    expect(result.issues.some((issue) => issue.severity === 'error')).toBe(true);
    expect(result.aiFlavor.verdict).not.toBe('human');
  });

  it('客户端异常向上抛出，不被文风层吞掉', async () => {
    const client = createRecordingClient('deepseek', [new Error('LLM 服务不可用')]);
    await expect(generateStyled(options(client))).rejects.toThrow('LLM 服务不可用');
  });

  it('rewriteText：先检测原文问题，再带问题改写，返回完整元数据', async () => {
    const client = createRecordingClient('deepseek', [HUMAN_TEXT]);
    const rewriteOptions: RewriteTextOptions = {
      provider: 'deepseek',
      scene: 'chat',
      text: AI_TEXT,
      client,
    };
    const result = await rewriteText(rewriteOptions);
    expect(result.attempts).toBe(1);
    expect(result.styleRetries).toBe(0);
    expect(result.text).toBe(HUMAN_TEXT);
    expect(client.requests[0]?.system).toContain('第 1 次尝试');
    expect(client.requests[0]?.user).toContain('总的来说');
  });

  it('ChatGPT 管线使用英文提示词包默认语言与 reasoning 参数', async () => {
    const client = createRecordingClient('chatgpt', ['yeah sure, see you at seven']);
    const result = await generateStyled(
      options(client, { provider: 'chatgpt', scene: 'reply', topic: 'reply to a friend' }),
    );
    expect(result.language).toBe('en');
    expect(result.prompt.system).toContain('delve');
    expect(client.requests[0]?.parameters.reasoningEffort).toBe('minimal');
    expect(client.requests[0]?.parameters).not.toHaveProperty('temperature');
  });
});

describe('dry-run 请求体映射（--dry-run 与实际调用共用 buildRequestBody）', () => {
  it('DeepSeek：temperature / max_tokens，不发送 top_p / penalty / thinking', () => {
    const prompt = buildHumanizePrompt({ provider: 'deepseek', scene: 'chat', topic: '下班' });
    const body = buildRequestBody(
      'deepseek',
      'deepseek-flash',
      prompt.system,
      prompt.user,
      prompt.parameters,
    );
    expect(body.temperature).toBe(1.1);
    expect(body.max_tokens).toBe(160);
    expect(body.stream).toBe(false);
    expect(body).not.toHaveProperty('top_p');
    expect(body).not.toHaveProperty('frequency_penalty');
    expect(body).not.toHaveProperty('presence_penalty');
    expect(body).not.toHaveProperty('thinking');
  });

  it('ChatGPT：reasoning_effort / verbosity / max_tokens，不发送 temperature', () => {
    const prompt = buildHumanizePrompt({
      provider: 'chatgpt',
      scene: 'long-form',
      language: 'en',
      topic: 'a long post',
    });
    const body = buildRequestBody(
      'chatgpt',
      'gpt-5-mini',
      prompt.system,
      prompt.user,
      prompt.parameters,
    );
    expect(body.reasoning_effort).toBe('low');
    expect(body.verbosity).toBe('low');
    expect(body.max_tokens).toBe(2000);
    expect(body).not.toHaveProperty('temperature');
  });
});
