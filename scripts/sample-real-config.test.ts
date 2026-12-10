/**
 * 采样脚本参数解析与提供方配置测试（`scripts/sample-real-config.ts`）。
 *
 * 全部离线：不发起网络请求、不读取真实密钥。
 */

import { describe, expect, it } from 'vitest';
import {
  getProviderEnvNames,
  parseHeaderOption,
  parseSampleRealArgs,
  renderUsage,
  resolveSamplingConfig,
  SampleRealError,
  SAMPLE_REAL_DEFAULT_COUNT,
  SAMPLE_REAL_DEFAULT_DELAY_MS,
  SAMPLE_REAL_DEFAULT_OUTPUT,
  SAMPLE_REAL_MAX_COUNT,
} from './sample-real-config.ts';

/** 断言抛出 SampleRealError 且退出码 / 消息符合预期。 */
function expectSampleError(run: () => unknown, exitCode: number, pattern?: RegExp): void {
  let error: unknown;
  try {
    run();
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(SampleRealError);
  expect((error as SampleRealError).exitCode).toBe(exitCode);
  if (pattern !== undefined) expect((error as Error).message).toMatch(pattern);
}

describe('parseSampleRealArgs', () => {
  it('默认值：deepseek / 20 条 / 默认输出 / 200ms / 非 dry-run', () => {
    const options = parseSampleRealArgs([]);
    expect(options).toEqual({
      provider: 'deepseek',
      count: SAMPLE_REAL_DEFAULT_COUNT,
      output: SAMPLE_REAL_DEFAULT_OUTPUT,
      headers: [],
      rewrite: false,
      dryRun: false,
      delayMs: SAMPLE_REAL_DEFAULT_DELAY_MS,
      help: false,
    });
  });

  it('支持全量参数与短选项 -p / -h', () => {
    const options = parseSampleRealArgs([
      '-p',
      'chatgpt',
      '--count',
      '3',
      '--output',
      '/tmp/x.jsonl',
      '--delay-ms',
      '0',
      '--rewrite',
      '--dry-run',
      '--header',
      'x-opencode-session: session-1',
    ]);
    expect(options.provider).toBe('chatgpt');
    expect(options.count).toBe(3);
    expect(options.output).toBe('/tmp/x.jsonl');
    expect(options.delayMs).toBe(0);
    expect(options.rewrite).toBe(true);
    expect(options.dryRun).toBe(true);
    expect(options.headers).toEqual([{ name: 'x-opencode-session', value: 'session-1' }]);
    expect(parseSampleRealArgs(['-h']).help).toBe(true);
  });

  it('--count 只接受 1–100 的整数', () => {
    expect(parseSampleRealArgs(['--count', '1']).count).toBe(1);
    expect(parseSampleRealArgs(['--count', String(SAMPLE_REAL_MAX_COUNT)]).count).toBe(
      SAMPLE_REAL_MAX_COUNT,
    );
    expectSampleError(() => parseSampleRealArgs(['--count', '0']), 2, /--count/);
    expectSampleError(() => parseSampleRealArgs(['--count', '101']), 2, /--count/);
    expectSampleError(() => parseSampleRealArgs(['--count', 'abc']), 2, /--count/);
    expectSampleError(() => parseSampleRealArgs(['--count', '1.5']), 2, /--count/);
  });

  it('--provider / --delay-ms / 未知参数 / 缺少取值 校验为退出码 2', () => {
    expectSampleError(() => parseSampleRealArgs(['--provider', 'gemini']), 2, /未知 provider/);
    expectSampleError(() => parseSampleRealArgs(['--delay-ms', '-1']), 2, /--delay-ms/);
    expectSampleError(() => parseSampleRealArgs(['--delay-ms', '100000']), 2, /--delay-ms/);
    expectSampleError(() => parseSampleRealArgs(['--unknown']), 2, /未知参数/);
    expectSampleError(() => parseSampleRealArgs(['--count']), 2, /--count 需要一个值/);
  });

  it('--header 支持重复、允许值内含冒号，且不打印值', () => {
    const headers = [
      parseHeaderOption('x-opencode-session: abc-123'),
      parseHeaderOption('User-Agent: deepseek-harness/1.0 (+https://github.com/deepseek-ai/x)'),
    ];
    expect(headers[0]).toEqual({ name: 'x-opencode-session', value: 'abc-123' });
    expect(headers[1]?.value).toContain('https://github.com/deepseek-ai/x');
  });

  it('--header 非法格式 / 非法名称 / 空值 / 换行 均为退出码 2 且不回显值', () => {
    expectSampleError(() => parseHeaderOption('sk-secret-value'), 2, /格式错误/);
    expect(() => parseHeaderOption('sk-secret-value')).toThrowError(/^(?!.*sk-secret-value).*$/u);

    expectSampleError(() => parseHeaderOption(' : value'), 2, /名称不能为空/);
    expectSampleError(() => parseHeaderOption('bad name: value'), 2, /名称非法/);
    expectSampleError(() => parseHeaderOption('x-test:  '), 2, /值不能为空/);
    expectSampleError(() => parseHeaderOption('x-test: a\nb'), 2, /不能包含换行/);
  });
});
describe('resolveSamplingConfig / getProviderEnvNames', () => {
  it('缺少 API key 时退出码 2，提示环境变量名且不含密钥', () => {
    expectSampleError(() => resolveSamplingConfig('deepseek', {}), 2, /DEEPSEEK_API_KEY/);
    expectSampleError(
      () => resolveSamplingConfig('chatgpt', { OPENAI_API_KEY: '   ' }),
      2,
      /OPENAI_API_KEY/,
    );
  });

  it('从环境变量读取并给出默认 base URL / 模型', () => {
    const config = resolveSamplingConfig('deepseek', {
      DEEPSEEK_API_KEY: 'sk-in-memory',
      DEEPSEEK_MODEL: 'deepseek-v4.1-flash',
    });
    expect(config.apiKey).toBe('sk-in-memory');
    expect(config.baseUrl).toBe('https://api.deepseek.com');
    expect(config.model).toBe('deepseek-v4.1-flash');
    expect(getProviderEnvNames('deepseek')).toMatchObject({
      apiKeyEnv: 'DEEPSEEK_API_KEY',
      label: 'DeepSeek',
    });
  });
});
describe('renderUsage', () => {
  it('帮助文本覆盖全部参数与退出码', () => {
    const usage = renderUsage();
    for (const flag of [
      '--provider',
      '--count',
      '--output',
      '--header',
      '--rewrite',
      '--dry-run',
      '--delay-ms',
      '--help',
    ]) {
      expect(usage).toContain(flag);
    }
    expect(usage).toContain('退出码');
  });
});
