/**
 * OpenAI 兼容客户端测试：请求体映射、鉴权与 URL、错误类型、密钥不泄露。
 *
 * 全部使用注入的假 fetch，不发起真实网络请求。
 */

import { describe, expect, it } from 'vitest';
import { getPromptPack } from '@remove-ai-feel/prompts';
import { LlmRequestError, LlmTimeoutError, ProviderConfigError } from '../config.ts';
import {
  buildRequestBody,
  createOpenAICompatibleClient,
  mergeRequestHeaders,
} from './openai-compatible.ts';
import { createChatGPTClient } from './chatgpt.ts';
import { createDeepSeekClient } from './deepseek.ts';
import { createClient } from './index.ts';
import { resolveProviderConfig } from '../config.ts';
import type { HttpClientOptions, LlmRequest } from '../types.ts';

const deepseekParameters = getPromptPack('deepseek').parametersFor('chat');
const chatgptParameters = getPromptPack('chatgpt').parametersFor('chat');

interface CapturedRequest {
  url: string;
  init: RequestInit;
}

/** 假 fetch：记录请求并返回固定响应 / 抛错。 */
function createFetchMock(
  handler: (url: string, init: RequestInit) => Promise<Response> | Response,
): { fetchImpl: typeof fetch; calls: CapturedRequest[] } {
  const calls: CapturedRequest[] = [];
  const fetchImpl = (async (...args: Parameters<typeof fetch>): Promise<Response> => {
    const input = args[0];
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const init = args[1] ?? {};
    calls.push({ url, init });
    return handler(url, init);
  }) as typeof fetch;
  return { fetchImpl, calls };
}

/** 成功响应体。 */
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** 构造一个直接返回客户端的选项。 */
function optionsWith(fetchImpl: typeof fetch, extra: HttpClientOptions = {}): HttpClientOptions {
  return { apiKey: 'sk-test-key', fetchImpl, env: {}, ...extra };
}

/** 一次标准补全请求。 */
function chatRequest(provider: 'deepseek' | 'chatgpt'): LlmRequest {
  return {
    provider,
    model: provider === 'deepseek' ? 'deepseek-flash' : 'gpt-5-mini',
    system: 'system prompt',
    user: 'user prompt',
    parameters: provider === 'deepseek' ? deepseekParameters : chatgptParameters,
  };
}

describe('buildRequestBody', () => {
  it('DeepSeek：携带 temperature / max_tokens，不发送 top_p / penalty / thinking', () => {
    const body = buildRequestBody('deepseek', 'deepseek-flash', 'sys', 'user', deepseekParameters);
    expect(body.model).toBe('deepseek-flash');
    expect(body.messages).toEqual([
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'user' },
    ]);
    expect(body.stream).toBe(false);
    expect(body.temperature).toBe(1.1);
    expect(body.max_tokens).toBe(deepseekParameters.maxOutputTokens);
    expect(body).not.toHaveProperty('top_p');
    expect(body).not.toHaveProperty('frequency_penalty');
    expect(body).not.toHaveProperty('presence_penalty');
    expect(body).not.toHaveProperty('thinking');
  });

  it('DeepSeek：显式开启 thinking 时才发送 thinking 字段', () => {
    const body = buildRequestBody('deepseek', 'deepseek-flash', 'sys', 'user', {
      ...deepseekParameters,
      thinking: 'enabled',
    });
    expect(body.thinking).toEqual({ type: 'enabled' });
  });

  it('ChatGPT：携带 reasoning_effort / verbosity / max_tokens，不发送 temperature', () => {
    const body = buildRequestBody('chatgpt', 'gpt-5-mini', 'sys', 'user', chatgptParameters);
    expect(body.reasoning_effort).toBe('minimal');
    expect(body.verbosity).toBe('low');
    expect(body.max_tokens).toBe(chatgptParameters.maxOutputTokens);
    expect(body).not.toHaveProperty('temperature');
  });
});

describe('mergeRequestHeaders', () => {
  it('默认头保留、自定义头追加，未传自定义头时行为不变', () => {
    const defaults = { 'Content-Type': 'application/json', Authorization: 'Bearer sk-test-key' };
    expect(mergeRequestHeaders(defaults)).toEqual(defaults);
    expect(
      mergeRequestHeaders(defaults, {
        'x-opencode-session': 'session-abc',
        'User-Agent': 'raf/1.0',
      }),
    ).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer sk-test-key',
      'x-opencode-session': 'session-abc',
      'User-Agent': 'raf/1.0',
    });
  });

  it('同名头大小写不敏感覆盖，结果只保留一个头', () => {
    const merged = mergeRequestHeaders(
      { 'Content-Type': 'application/json', Authorization: 'Bearer sk-test-key' },
      { authorization: 'Custom token', 'content-type': 'application/merge-patch+json' },
    );
    expect(merged).toEqual({
      'content-type': 'application/merge-patch+json',
      authorization: 'Custom token',
    });
    expect(Object.keys(merged).map((name) => name.toLowerCase())).toHaveLength(2);
  });
});

describe('createOpenAICompatibleClient', () => {
  it('POST 到 baseUrl/chat/completions，携带 Bearer 鉴权与 JSON body，并解析文本与 usage', async () => {
    const { fetchImpl, calls } = createFetchMock(() =>
      jsonResponse({
        choices: [{ message: { content: '  模型输出  ' } }],
        usage: { prompt_tokens: 11, completion_tokens: 7, total_tokens: 18 },
      }),
    );
    const client = createDeepSeekClient(
      optionsWith(fetchImpl, { baseUrl: 'https://example.com/v1/', model: 'deepseek-flash' }),
    );
    const response = await client.complete(chatRequest('deepseek'));

    expect(client.provider).toBe('deepseek');
    expect(client.model).toBe('deepseek-flash');
    expect(response.content).toBe('  模型输出  ');
    expect(response.usage).toEqual({ promptTokens: 11, completionTokens: 7, totalTokens: 18 });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://example.com/v1/chat/completions');
    expect(calls[0]?.init.method).toBe('POST');
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers.Authorization).toBe('Bearer sk-test-key');
    const body = JSON.parse(String(calls[0]?.init.body)) as Record<string, unknown>;
    expect(body.model).toBe('deepseek-flash');
    expect(body.stream).toBe(false);
    expect(body.temperature).toBe(1.1);
  });

  it('ChatGPT 客户端走 OPENAI_BASE_URL 并把参数映射为 reasoning_effort / verbosity', async () => {
    const { fetchImpl, calls } = createFetchMock(() =>
      jsonResponse({ choices: [{ message: { content: 'plain answer' } }] }),
    );
    const client = createChatGPTClient(
      optionsWith(fetchImpl, { baseUrl: 'https://api.openai.com/v1', model: 'gpt-5-mini' }),
    );
    const response = await client.complete(chatRequest('chatgpt'));
    expect(response.content).toBe('plain answer');
    expect(response.usage).toBeUndefined();

    const body = JSON.parse(String(calls[0]?.init.body)) as Record<string, unknown>;
    expect(body.reasoning_effort).toBe('minimal');
    expect(body.verbosity).toBe('low');
    expect(body).not.toHaveProperty('temperature');
  });

  it('兼容 content parts 数组格式', async () => {
    const { fetchImpl } = createFetchMock(() =>
      jsonResponse({
        choices: [
          {
            message: {
              content: [
                { type: 'text', text: '部分一' },
                { type: 'text', text: '部分二' },
              ],
            },
          },
        ],
      }),
    );
    const client = createDeepSeekClient(optionsWith(fetchImpl));
    const response = await client.complete(chatRequest('deepseek'));
    expect(response.content).toBe('部分一部分二');
  });

  it('模型返回空文本 / 缺 choices 时不抛错，返回空串（由管线回退并重写）', async () => {
    const empty = createFetchMock(() => jsonResponse({ choices: [{ message: { content: '' } }] }));
    const client = createDeepSeekClient(optionsWith(empty.fetchImpl));
    await expect(client.complete(chatRequest('deepseek'))).resolves.toEqual({ content: '' });

    const missing = createFetchMock(() => jsonResponse({}));
    const client2 = createDeepSeekClient(optionsWith(missing.fetchImpl));
    await expect(client2.complete(chatRequest('deepseek'))).resolves.toEqual({ content: '' });
  });

  it('非 2xx 抛 LlmRequestError：含 status 与截断响应体，信息不含密钥', async () => {
    const longBody = 'x'.repeat(600);
    const { fetchImpl } = createFetchMock(
      () => new Response(longBody, { status: 429, headers: { 'Content-Type': 'text/plain' } }),
    );
    const client = createDeepSeekClient(optionsWith(fetchImpl));
    let error: unknown;
    try {
      await client.complete(chatRequest('deepseek'));
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(LlmRequestError);
    const requestError = error as LlmRequestError;
    expect(requestError.status).toBe(429);
    expect(requestError.provider).toBe('deepseek');
    expect(requestError.message).toContain('HTTP 429');
    expect(requestError.responseBody).toBeDefined();
    expect(Array.from(requestError.responseBody ?? '').length).toBeLessThanOrEqual(500);
    expect(requestError.responseBody?.endsWith('…')).toBe(true);
    expect(requestError.message).not.toContain('sk-test-key');
  });

  it('超时（TimeoutError）抛 LlmTimeoutError', async () => {
    const { fetchImpl } = createFetchMock(() => {
      const error = new Error('The operation was aborted due to timeout');
      error.name = 'TimeoutError';
      return Promise.reject(error);
    });
    const client = createDeepSeekClient(optionsWith(fetchImpl, { timeoutMs: 50 }));
    let error: unknown;
    try {
      await client.complete(chatRequest('deepseek'));
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(LlmTimeoutError);
    expect((error as LlmTimeoutError).timeoutMs).toBe(50);
  });

  it('网络失败抛 LlmRequestError（不是超时），错误信息不含密钥', async () => {
    const { fetchImpl } = createFetchMock(() => Promise.reject(new Error('network down')));
    const client = createDeepSeekClient(optionsWith(fetchImpl));
    let error: unknown;
    try {
      await client.complete(chatRequest('deepseek'));
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(LlmRequestError);
    expect(error).not.toBeInstanceOf(LlmTimeoutError);
    expect((error as Error).message).toContain('network down');
    expect((error as Error).message).not.toContain('sk-test-key');
  });

  it('响应不是合法 JSON 抛 LlmRequestError', async () => {
    const { fetchImpl } = createFetchMock(() => new Response('not-json', { status: 200 }));
    const client = createDeepSeekClient(optionsWith(fetchImpl));
    await expect(client.complete(chatRequest('deepseek'))).rejects.toBeInstanceOf(LlmRequestError);
  });

  it('缺少密钥时创建客户端即抛 ProviderConfigError，且不发生 fetch', () => {
    const { fetchImpl, calls } = createFetchMock(() => jsonResponse({}));
    expect(() => createDeepSeekClient({ fetchImpl, env: {} })).toThrow(ProviderConfigError);
    expect(calls).toHaveLength(0);
  });

  it('createClient 按 provider 分发并带上各自默认模型', () => {
    const { fetchImpl } = createFetchMock(() => jsonResponse({}));
    const deepseek = createClient('deepseek', optionsWith(fetchImpl));
    const chatgpt = createClient('chatgpt', optionsWith(fetchImpl));
    expect(deepseek.provider).toBe('deepseek');
    expect(deepseek.model).toBe('deepseek-flash');
    expect(chatgpt.provider).toBe('chatgpt');
    expect(chatgpt.model).toBe('gpt-5-mini');
  });

  it('显式 apiKey 覆盖环境变量解析结果；空白 apiKey 回退环境变量', async () => {
    const config = resolveProviderConfig('deepseek', { DEEPSEEK_API_KEY: 'env-key' });
    const { fetchImpl, calls } = createFetchMock(() => jsonResponse({ choices: [] }));
    const client = createOpenAICompatibleClient('deepseek', config, {
      apiKey: 'explicit-key',
      fetchImpl,
      env: {},
    });
    await client.complete(chatRequest('deepseek'));
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer explicit-key');

    const fallback = createOpenAICompatibleClient('deepseek', config, {
      apiKey: '   ',
      fetchImpl,
      env: {},
    });
    await fallback.complete(chatRequest('deepseek'));
    const fallbackHeaders = calls[1]?.init.headers as Record<string, string>;
    expect(fallbackHeaders.Authorization).toBe('Bearer env-key');
  });

  it('显式 apiKey 与配置都缺失时抛 ProviderConfigError', () => {
    const config = resolveProviderConfig('deepseek', {});
    const { fetchImpl } = createFetchMock(() => jsonResponse({}));
    expect(() =>
      createOpenAICompatibleClient('deepseek', config, { apiKey: '  ', fetchImpl, env: {} }),
    ).toThrow(ProviderConfigError);
  });

  it('自定义 headers 合并进请求头，保留默认 Content-Type / Authorization', async () => {
    const { fetchImpl, calls } = createFetchMock(() => jsonResponse({ choices: [] }));
    const client = createDeepSeekClient(
      optionsWith(fetchImpl, {
        headers: {
          'x-opencode-session': 'session-abc',
          'x-deepseek-harness-session-id': 'harness-123',
          'User-Agent': 'deepseek-harness/1.0',
        },
      }),
    );
    await client.complete(chatRequest('deepseek'));

    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers['x-opencode-session']).toBe('session-abc');
    expect(headers['x-deepseek-harness-session-id']).toBe('harness-123');
    expect(headers['User-Agent']).toBe('deepseek-harness/1.0');
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers.Authorization).toBe('Bearer sk-test-key');
  });

  it('自定义 headers 大小写不敏感覆盖默认头，且不重复发送同名头', async () => {
    const { fetchImpl, calls } = createFetchMock(() => jsonResponse({ choices: [] }));
    const client = createDeepSeekClient(
      optionsWith(fetchImpl, {
        headers: { authorization: 'Custom token', 'content-type': 'application/merge-patch+json' },
      }),
    );
    await client.complete(chatRequest('deepseek'));

    const headers = calls[0]?.init.headers as Record<string, string>;
    const headerNames = Object.keys(headers).map((name) => name.toLowerCase());
    expect(new Set(headerNames).size).toBe(headerNames.length);
    expect(headers.authorization).toBe('Custom token');
    expect(headers['content-type']).toBe('application/merge-patch+json');
    expect(headers.Authorization).toBeUndefined();
  });

  it('自定义 headers 适用于 ChatGPT 客户端；请求错误信息不包含自定义头值', async () => {
    const { fetchImpl, calls } = createFetchMock(() => jsonResponse({ choices: [] }));
    const chatgpt = createChatGPTClient(
      optionsWith(fetchImpl, { headers: { 'x-session-id': 'chatgpt-session' } }),
    );
    await chatgpt.complete(chatRequest('chatgpt'));
    expect((calls[0]?.init.headers as Record<string, string>)['x-session-id']).toBe(
      'chatgpt-session',
    );

    const failing = createFetchMock(() => Promise.reject(new Error('connection refused')));
    const failingClient = createDeepSeekClient(
      optionsWith(failing.fetchImpl, { headers: { 'x-session-id': 'header-secret-value' } }),
    );
    let error: unknown;
    try {
      await failingClient.complete(chatRequest('deepseek'));
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(LlmRequestError);
    expect((error as Error).message).not.toContain('header-secret-value');
  });
});
