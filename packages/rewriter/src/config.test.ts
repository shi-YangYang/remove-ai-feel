/**
 * 提供方配置解析测试：默认值、环境变量覆盖、空白归一化、错误信息不含密钥。
 */

import { describe, expect, it } from 'vitest';
import {
  ProviderConfigError,
  LlmRequestError,
  LlmTimeoutError,
  resolveProviderConfig,
} from './config.ts';
import { createDeepSeekClient } from './clients/deepseek.ts';

describe('resolveProviderConfig', () => {
  it('DeepSeek 在空环境变量下使用默认 base URL / model，且 apiKey 缺省', () => {
    const config = resolveProviderConfig('deepseek', {});
    expect(config.provider).toBe('deepseek');
    expect(config.label).toBe('DeepSeek');
    expect(config.apiKey).toBeUndefined();
    expect(config.baseUrl).toBe('https://api.deepseek.com');
    expect(config.model).toBe('deepseek-flash');
    expect(config.apiKeyEnv).toBe('DEEPSEEK_API_KEY');
    expect(config.baseUrlEnv).toBe('DEEPSEEK_BASE_URL');
    expect(config.modelEnv).toBe('DEEPSEEK_MODEL');
    expect(config.defaultBaseUrl).toBe('https://api.deepseek.com');
    expect(config.defaultModel).toBe('deepseek-flash');
  });

  it('ChatGPT 在空环境变量下使用 OpenAI 默认配置', () => {
    const config = resolveProviderConfig('chatgpt', {});
    expect(config.apiKey).toBeUndefined();
    expect(config.baseUrl).toBe('https://api.openai.com/v1');
    expect(config.model).toBe('gpt-5-mini');
    expect(config.apiKeyEnv).toBe('OPENAI_API_KEY');
    expect(config.baseUrlEnv).toBe('OPENAI_BASE_URL');
    expect(config.modelEnv).toBe('OPENAI_MODEL');
  });

  it('环境变量覆盖 key / base URL / model，并去除 base URL 末尾斜杠', () => {
    const config = resolveProviderConfig('deepseek', {
      DEEPSEEK_API_KEY: 'sk-test-value',
      DEEPSEEK_BASE_URL: 'https://proxy.example.com/v1///',
      DEEPSEEK_MODEL: 'deepseek-custom',
    });
    expect(config.apiKey).toBe('sk-test-value');
    expect(config.baseUrl).toBe('https://proxy.example.com/v1');
    expect(config.model).toBe('deepseek-custom');
  });

  it('空白环境变量按未配置处理，回退默认值', () => {
    const config = resolveProviderConfig('chatgpt', {
      OPENAI_API_KEY: '   ',
      OPENAI_BASE_URL: '  ',
      OPENAI_MODEL: '',
    });
    expect(config.apiKey).toBeUndefined();
    expect(config.baseUrl).toBe('https://api.openai.com/v1');
    expect(config.model).toBe('gpt-5-mini');
  });
});

describe('错误类型', () => {
  it('缺少密钥抛 ProviderConfigError：提示环境变量名且不含密钥', () => {
    let error: unknown;
    try {
      createDeepSeekClient({ env: {} });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ProviderConfigError);
    const configError = error as ProviderConfigError;
    expect(configError.provider).toBe('deepseek');
    expect(configError.envVar).toBe('DEEPSEEK_API_KEY');
    expect(configError.message).toContain('DEEPSEEK_API_KEY');
    expect(configError.name).toBe('ProviderConfigError');
  });

  it('LlmTimeoutError 是 LlmRequestError 的子类并带 timeoutMs', () => {
    const timeout = new LlmTimeoutError('deepseek', 1234);
    expect(timeout).toBeInstanceOf(LlmRequestError);
    expect(timeout.timeoutMs).toBe(1234);
    expect(timeout.name).toBe('LlmTimeoutError');
    expect(timeout.message).toContain('1234');
  });
});
