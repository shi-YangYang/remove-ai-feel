/**
 * 采样脚本共享逻辑测试（`scripts/sample-real-lib.ts`）。
 *
 * 全部离线：假客户端 + 注入的 sleep，不发起任何网络请求，也不读取真实密钥。
 */

import { describe, expect, it } from 'vitest';
import type { ProviderId, StyleScene } from '@remove-ai-feel/core';
import type { LlmClient, LlmRequest, LlmResponse } from '@remove-ai-feel/rewriter';
import { parseSampleRealArgs, SampleRealError } from './sample-real-config.ts';
import {
  buildSamplingParameters,
  createSecretRedactor,
  describeSamplingParameters,
  formatSamplingDate,
  formatSamplingNote,
  parseCorpusRows,
  planSampling,
  renderDryRunText,
  runSampling,
  serializeCorpusRows,
  SAMPLE_REAL_RETRY_BACKOFF_MS,
  SAMPLE_REAL_RETRY_LIMIT,
  SAMPLE_REAL_SCENES,
  SAMPLING_MAX_TOKENS,
  SAMPLING_SYSTEM_PROMPT,
  SAMPLING_TOPICS,
} from './sample-real-lib.ts';

/** 假客户端：按顺序返回文本 / 抛错，并记录每次请求。 */
interface RecordingClient extends LlmClient {
  requests: LlmRequest[];
}

/** 创建假客户端。 */
function createRecordingClient(
  provider: ProviderId,
  responses: ReadonlyArray<string | Error>,
  model = provider === 'deepseek' ? 'deepseek-flash' : 'gpt-5-mini',
): RecordingClient {
  const requests: LlmRequest[] = [];
  let index = 0;
  return {
    provider,
    model,
    requests,
    async complete(request: LlmRequest): Promise<LlmResponse> {
      requests.push(request);
      const response = responses[Math.min(index, responses.length - 1)] ?? '';
      index += 1;
      if (response instanceof Error) throw response;
      return { content: response };
    },
  };
}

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

/** 异步版本的错误断言。 */
async function expectSampleErrorAsync(
  run: () => Promise<unknown>,
  exitCode: number,
  pattern?: RegExp,
): Promise<void> {
  let error: unknown;
  try {
    await run();
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(SampleRealError);
  expect((error as SampleRealError).exitCode).toBe(exitCode);
  if (pattern !== undefined) expect((error as Error).message).toMatch(pattern);
}
describe('话题库与采样参数', () => {
  it('5 个场景每个至少 4 个非空中文话题', () => {
    expect(Object.keys(SAMPLING_TOPICS).sort()).toEqual([...SAMPLE_REAL_SCENES].sort());
    for (const scene of SAMPLE_REAL_SCENES) {
      const topics = SAMPLING_TOPICS[scene];
      expect(topics.length).toBeGreaterThanOrEqual(4);
      for (const topic of topics) expect(topic.trim().length).toBeGreaterThan(0);
    }
  });

  it('DeepSeek 采样参数：temperature 1.0、thinking 关闭、按场景 max_tokens', () => {
    const chat = buildSamplingParameters('deepseek', 'chat');
    expect(chat.temperature).toBe(1);
    expect(chat.thinking).toBe('disabled');
    expect(chat.maxOutputTokens).toBe(SAMPLING_MAX_TOKENS.chat);
    expect(buildSamplingParameters('deepseek', 'long-form').maxOutputTokens).toBe(1600);
  });

  it('ChatGPT 采样参数：不发送 temperature，使用 reasoning_effort / verbosity', () => {
    const parameters = buildSamplingParameters('chatgpt', 'post');
    expect(parameters.temperature).toBeUndefined();
    expect(parameters.reasoningEffort).toBe('minimal');
    expect(parameters.verbosity).toBe('low');
    expect(parameters.maxOutputTokens).toBe(SAMPLING_MAX_TOKENS.post);
  });
});
describe('planSampling', () => {
  it('按场景顺序轮转并生成稳定唯一 id', () => {
    const plans = planSampling('deepseek', 7);
    expect(plans.map((plan) => plan.scene)).toEqual([
      'chat',
      'post',
      'reply',
      'long-form',
      'thought',
      'chat',
      'post',
    ]);
    expect(plans[0]?.id).toBe('real-deepseek-chat-01');
    expect(plans[5]?.id).toBe('real-deepseek-chat-02');
    expect(new Set(plans.map((plan) => plan.id)).size).toBe(plans.length);
    expect(planSampling('deepseek', 7)).toEqual(plans);
  });

  it('30 条时每场景 6 条，场景内话题轮转覆盖全部话题', () => {
    const plans = planSampling('deepseek', 30);
    const byScene = new Map<StyleScene, string[]>();
    for (const plan of plans) {
      const list = byScene.get(plan.scene) ?? [];
      list.push(plan.topic);
      byScene.set(plan.scene, list);
    }
    for (const scene of SAMPLE_REAL_SCENES) {
      const topics = byScene.get(scene) ?? [];
      expect(topics).toHaveLength(6);
      expect(new Set(topics).size).toBe(SAMPLING_TOPICS[scene].length);
    }
  });

  it('每条计划使用普通助手系统提示且不注入去 AI 味契约', () => {
    for (const plan of planSampling('deepseek', 10)) {
      expect(plan.system).toBe(SAMPLING_SYSTEM_PROMPT);
      expect(plan.user).toContain(plan.topic);
      expect(plan.system).not.toMatch(/AI 腔|去 AI 味|不要/);
    }
  });
});
describe('describeSamplingParameters', () => {
  it('从采样计划与实际参数生成快照：温度 / 按场景 max_tokens / 系统提示 / 间隔 / 请求头名称', () => {
    const plans = planSampling('deepseek', 7);
    const parameters = describeSamplingParameters(plans, {
      requestedCount: 7,
      delayMs: 200,
      headers: ['x-opencode-session', 'User-Agent'],
    });
    expect(parameters.requestedCount).toBe(7);
    expect(parameters.temperature).toBe(1);
    expect(parameters.maxTokensByScene).toEqual({
      chat: 200,
      post: 200,
      reply: 200,
      'long-form': 1600,
      thought: 150,
    });
    expect(parameters.systemPrompt).toBe(SAMPLING_SYSTEM_PROMPT);
    expect(parameters.delayMs).toBe(200);
    expect(parameters.headers).toEqual(['x-opencode-session', 'User-Agent']);
    expect(parameters.note).toContain('直接记录');
  });

  it('chatgpt 计划没有 temperature 时记录 null；只覆盖实际出现的场景', () => {
    const plans = planSampling('chatgpt', 2);
    const parameters = describeSamplingParameters(plans, {
      requestedCount: 2,
      delayMs: 0,
      headers: [],
    });
    expect(parameters.temperature).toBeNull();
    expect(parameters.maxTokensByScene).toEqual({ chat: 200, post: 200 });
    expect(parameters.headers).toEqual([]);
  });
});
describe('renderDryRunText', () => {
  it('展示条数 / 话题 / 输出路径 / 请求头名称，但不打印请求头值', () => {
    const options = parseSampleRealArgs([
      '--dry-run',
      '--count',
      '5',
      '--header',
      'x-opencode-session: super-secret-header-value',
      '--rewrite',
    ]);
    const text = renderDryRunText(
      options,
      planSampling(options.provider, options.count),
      'tests/fixtures/corpus/real/deepseek/deepseek-sampled.jsonl',
    );
    expect(text).toContain('计划采样：5 条');
    expect(text).toContain('重写评估：开启');
    expect(text).toContain('x-opencode-session');
    expect(text).not.toContain('super-secret-header-value');
    expect(text).toContain('DEEPSEEK_API_KEY');
    expect(text).toContain('tests/fixtures/corpus/real/deepseek/deepseek-sampled.jsonl');
    expect(text).toContain('[05] thought');
  });
});
describe('采样 note / JSONL 读写', () => {
  it('日期为 UTC YYYY-MM-DD，note 记录模型与日期', () => {
    expect(formatSamplingDate(new Date('2026-12-10T05:06:07Z'))).toBe('2026-12-10');
    expect(formatSamplingNote('deepseek-v4.1-flash', '2026-12-10')).toBe(
      'real model sampling · deepseek-v4.1-flash · 2026-12-10',
    );
  });

  it('序列化字段稳定、末尾换行，且可被 parseCorpusRows 读回', () => {
    const rows = [
      {
        id: 'real-deepseek-chat-01',
        text: '行 那明天下午吧',
        label: 'ai' as const,
        provider: 'deepseek' as const,
        language: 'zh' as const,
        scene: 'chat' as const,
        note: 'real model sampling · deepseek-flash · 2026-12-10',
      },
    ];
    const content = serializeCorpusRows(rows);
    expect(content.endsWith('\n')).toBe(true);
    expect(content.trim().split('\n')).toHaveLength(1);
    expect(Object.keys(JSON.parse(content.trim()) as Record<string, unknown>)).toEqual([
      'id',
      'text',
      'label',
      'provider',
      'language',
      'scene',
      'note',
    ]);
    expect(parseCorpusRows(content)).toEqual(rows);
    expect(serializeCorpusRows([])).toBe('');
  });

  it('parseCorpusRows 跳过空行，非法 JSON / 缺字段 / 非法枚举均退出码 2', () => {
    expect(parseCorpusRows('\n\n')).toEqual([]);
    expectSampleError(() => parseCorpusRows('not-json'), 2, /第 1 行不是合法 JSON/);
    expectSampleError(
      () => parseCorpusRows('{"id":"x","text":"t","label":"ai","provider":"deepseek"}'),
      2,
      /language 非法/,
    );
    expectSampleError(
      () =>
        parseCorpusRows(
          '{"id":"x","text":"","label":"ai","provider":"deepseek","language":"zh","scene":"chat"}',
        ),
      2,
      /缺少合法 text/,
    );
    expectSampleError(
      () =>
        parseCorpusRows(
          '{"id":"x","text":"t","label":"other","provider":"deepseek","language":"zh","scene":"chat"}',
        ),
      2,
      /label 必须是 ai 或 human/,
    );
  });

  it('通用人类文本缺省 provider 时可指定 fallback；显式非法 provider 不被掩盖', () => {
    const genericLine =
      '{"id":"generic-human-001","text":"今天加班到八点，回家路上买了个煎饼","label":"human","language":"zh","scene":"post","note":"generic human · from curated corpus"}';
    const rows = parseCorpusRows(genericLine, { fallbackProvider: 'deepseek' });
    expect(rows).toEqual([
      {
        id: 'generic-human-001',
        text: '今天加班到八点，回家路上买了个煎饼',
        label: 'human',
        provider: 'deepseek',
        language: 'zh',
        scene: 'post',
        note: 'generic human · from curated corpus',
      },
    ]);
    // 不传 fallback 时仍要求 provider（采样语料必须自带来源）。
    expectSampleError(() => parseCorpusRows(genericLine), 2, /provider 非法/);
    expectSampleError(
      () =>
        parseCorpusRows(genericLine.replace('"label"', '"provider":"generic","label"'), {
          fallbackProvider: 'deepseek',
        }),
      2,
      /provider 非法/,
    );
  });
});

describe('runSampling', () => {
  const plans = planSampling('deepseek', 2);

  it('成功采样：字段与现有语料兼容，请求使用普通助手提示与采样参数', async () => {
    const client = createRecordingClient('deepseek', ['第一条输出', '第二条输出']);
    const rows = await runSampling({
      client,
      plans,
      note: 'real model sampling · deepseek-flash · 2026-12-10',
      delayMs: 0,
    });
    expect(rows).toEqual([
      {
        id: 'real-deepseek-chat-01',
        text: '第一条输出',
        label: 'ai',
        provider: 'deepseek',
        language: 'zh',
        scene: 'chat',
        note: 'real model sampling · deepseek-flash · 2026-12-10',
      },
      {
        id: 'real-deepseek-post-01',
        text: '第二条输出',
        label: 'ai',
        provider: 'deepseek',
        language: 'zh',
        scene: 'post',
        note: 'real model sampling · deepseek-flash · 2026-12-10',
      },
    ]);
    expect(client.requests).toHaveLength(2);
    expect(client.requests[0]?.system).toBe(SAMPLING_SYSTEM_PROMPT);
    expect(client.requests[0]?.user).toContain(plans[0]?.topic ?? '');
    expect(client.requests[0]?.parameters.temperature).toBe(1);
    expect(client.requests[0]?.parameters.thinking).toBe('disabled');
  });

  it('重试上限为 4 次（共 5 次尝试），退避基数为 500ms', () => {
    expect(SAMPLE_REAL_RETRY_LIMIT).toBe(4);
    expect(SAMPLE_REAL_RETRY_BACKOFF_MS).toBe(500);
  });

  it('单条请求失败后重试成功，并输出重试进度与退避', async () => {
    const client = createRecordingClient('deepseek', [new Error('网络抖动'), '重试后成功']);
    const progress: string[] = [];
    const sleeps: number[] = [];
    const rows = await runSampling({
      client,
      plans: plans.slice(0, 1),
      note: 'note',
      delayMs: 0,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      onProgress: (line) => progress.push(line),
    });
    expect(rows[0]?.text).toBe('重试后成功');
    expect(client.requests).toHaveLength(2);
    expect(sleeps).toEqual([500]);
    expect(progress.some((line) => line.includes('后重试'))).toBe(true);
  });

  it('空文本前几次失败后成功：按线性退避重试并恢复', async () => {
    const client = createRecordingClient('deepseek', ['', '   ', '', '空文本后成功']);
    const sleeps: number[] = [];
    const rows = await runSampling({
      client,
      plans: plans.slice(0, 1),
      note: 'note',
      delayMs: 0,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    expect(rows[0]?.text).toBe('空文本后成功');
    expect(client.requests).toHaveLength(4);
    expect(sleeps).toEqual([500, 1000, 1500]);
  });

  it('连续失败 / 空输出达到重试上限：抛退出码 3 且不返回部分结果', async () => {
    const failing = createRecordingClient('deepseek', [new Error('HTTP 500 服务不可用')]);
    const failingSleeps: number[] = [];
    await expectSampleErrorAsync(
      () =>
        runSampling({
          client: failing,
          plans,
          note: 'note',
          delayMs: 0,
          sleep: async (ms) => {
            failingSleeps.push(ms);
          },
        }),
      3,
      /第 1 条采样失败.*已尝试 5 次.*HTTP 500/,
    );
    expect(failing.requests).toHaveLength(5);
    expect(failingSleeps).toEqual([500, 1000, 1500, 2000]);

    const empty = createRecordingClient('deepseek', ['   ', '']);
    const emptySleeps: number[] = [];
    await expectSampleErrorAsync(
      () =>
        runSampling({
          client: empty,
          plans,
          note: 'note',
          delayMs: 0,
          sleep: async (ms) => {
            emptySleeps.push(ms);
          },
        }),
      3,
      /模型返回空文本/,
    );
    expect(empty.requests).toHaveLength(5);
    expect(emptySleeps).toEqual([500, 1000, 1500, 2000]);
  });

  it('按 --delay-ms 在请求之间等待，最后一条后不等待', async () => {
    const sleeps: number[] = [];
    const client = createRecordingClient('deepseek', ['a', 'b', 'c']);
    await runSampling({
      client,
      plans: planSampling('deepseek', 3),
      note: 'note',
      delayMs: 250,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    expect(sleeps).toEqual([250, 250]);
  });
});

describe('createSecretRedactor', () => {
  it('替换全部已知密钥，忽略空值，长密钥优先（避免部分泄露）', () => {
    const redact = createSecretRedactor(['sk-short', 'sk-short-longer', undefined, '  ']);
    expect(redact('错误：sk-short-longer 与 sk-short 都出现')).toBe('错误：*** 与 *** 都出现');
    expect(redact('没有密钥')).toBe('没有密钥');
    expect(createSecretRedactor([])('原样')).toBe('原样');
  });
});
