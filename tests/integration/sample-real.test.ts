/**
 * 真实采样入口脚本进程内测试（`scripts/sample-real.ts`）。
 *
 * 全部使用假 fetch / 注入依赖；不联网、不读取真实密钥；写盘只落在临时目录。
 */

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { LlmClient } from '@remove-ai-feel/rewriter';
import type { ProviderId } from '@remove-ai-feel/core';
import { runSampleReal } from '../../scripts/sample-real.ts';
import type { SampleRealDeps, SampleRealIo } from '../../scripts/sample-real.ts';
import {
  SAMPLING_PARAMETER_RUN_NOTE,
  SAMPLING_SYSTEM_PROMPT,
  serializeCorpusRows,
} from '../../scripts/sample-real-lib.ts';
import { REWRITE_REPORT_SCHEMA_VERSION } from '../../scripts/real-rewrite-eval.ts';

/** 测试用假密钥（只出现在内存，断言不会泄露）。 */
const API_KEY = 'sk-test-secret-value';

/** 采样模型返回的 AI 腔文本。 */
const SAMPLE_TEXT = '总的来说，这是一段充满温度的交流，希望对你有所帮助。';

/** 改写模型返回的人类文本。 */
const HUMAN_TEXT = '行 那明天下午吧 我看看时间再回你';

/** 已创建的临时目录，测试结束后清理。 */
const createdDirs: string[] = [];

afterEach(async () => {
  for (const dir of createdDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

/** 创建临时工作目录。 */
async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'raf-sample-real-'));
  createdDirs.push(dir);
  return dir;
}

/** 捕获输出的测试 I/O。 */
interface CapturedIo {
  io: SampleRealIo;
  output: () => string;
  errors: () => string;
  all: () => string;
}

/** 创建内存 I/O。 */
function createCapturedIo(): CapturedIo {
  const out: string[] = [];
  const err: string[] = [];
  return {
    io: {
      out: (text) => {
        out.push(text);
      },
      err: (text) => {
        err.push(text);
      },
    },
    output: () => out.join(''),
    errors: () => err.join(''),
    all: () => [...out, ...err].join(''),
  };
}

/** 一次捕获的 fetch 调用。 */
interface CapturedCall {
  url: string;
  init: RequestInit;
  body: Record<string, unknown>;
  /** 首条 message 的 system 内容（区分采样 / 改写）。 */
  system: string;
}

/** 假 fetch 工厂。 */
function createFetchMock(
  handler: (call: CapturedCall, index: number) => Response | Promise<Response>,
): { fetchImpl: typeof fetch; calls: CapturedCall[] } {
  const calls: CapturedCall[] = [];
  const fetchImpl = (async (...args: Parameters<typeof fetch>): Promise<Response> => {
    const [input, init] = args;
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    const messages = (body.messages ?? []) as Array<{ role?: string; content?: string }>;
    const call: CapturedCall = {
      url,
      init: init ?? {},
      body,
      system: messages[0]?.content ?? '',
    };
    calls.push(call);
    return handler(call, calls.length - 1);
  }) as typeof fetch;
  return { fetchImpl, calls };
}

/** JSON 成功响应。 */
function jsonResponse(content: string): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** 假 fetch：采样请求返回 AI 腔文本，改写请求返回人类文本。 */
function createHappyFetch(): { fetchImpl: typeof fetch; calls: CapturedCall[] } {
  return createFetchMock((call) =>
    jsonResponse(call.system === SAMPLING_SYSTEM_PROMPT ? SAMPLE_TEXT : HUMAN_TEXT),
  );
}

/** 注入依赖：临时工作目录 + 固定日期 + 无实际等待。 */
function createDeps(
  dir: string,
  env: NodeJS.ProcessEnv,
  fetchImpl: typeof fetch | undefined,
  extra: Partial<SampleRealDeps> = {},
): SampleRealDeps {
  return {
    cwd: dir,
    env,
    fetchImpl,
    now: () => new Date('2026-12-10T04:00:00Z'),
    sleep: async () => {},
    reportPaths: {
      json: 'samples/rewrite/real-rewrite.json',
      markdown: 'samples/rewrite/real-rewrite.md',
      svg: 'samples/rewrite/real-rewrite.svg',
    },
    ...extra,
  };
}

/** 读取文件文本（不存在时返回 undefined）。 */
async function readText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return undefined;
  }
}

/** 断言字符串中不包含任何密钥 / 自定义头值。 */
function expectNoSecrets(...texts: string[]): void {
  for (const text of texts) {
    expect(text).not.toContain(API_KEY);
    expect(text).not.toContain('header-secret-value');
  }
}

describe('runSampleReal：帮助 / dry-run / 配置错误', () => {
  it('--help 退出码 0，输出用法且不发起请求', async () => {
    const dir = await createTempDir();
    const captured = createCapturedIo();
    const { fetchImpl, calls } = createHappyFetch();
    const code = await runSampleReal(['--help'], captured.io, createDeps(dir, {}, fetchImpl));
    expect(code).toBe(0);
    expect(captured.output()).toContain('用法：node scripts/sample-real.ts');
    expect(captured.output()).toContain('--dry-run');
    expect(calls).toHaveLength(0);
  });

  it('--dry-run 不读密钥、不联网、不写文件，请求头只显示名称', async () => {
    const dir = await createTempDir();
    const captured = createCapturedIo();
    const fetchImpl = (async () => {
      throw new Error('dry-run 不应发起请求');
    }) as typeof fetch;
    const options = createDeps(dir, {}, fetchImpl);
    const code = await runSampleReal(
      [
        '--dry-run',
        '--count',
        '5',
        '--header',
        'x-opencode-session: header-secret-value',
        '--rewrite',
      ],
      captured.io,
      options,
    );
    expect(code).toBe(0);
    const output = captured.output();
    expect(output).toContain('计划采样：5 条');
    expect(output).toContain('重写评估：开启');
    expect(output).toContain('x-opencode-session');
    expect(output).not.toContain('header-secret-value');
    expect(output).toContain('DEEPSEEK_API_KEY');
    expect(await readText(join(dir, 'samples/deepseek/deepseek-sampled.jsonl'))).toBe(undefined);
  });

  it('缺少密钥：退出码 2、中文提示、不发起请求、不写语料', async () => {
    const dir = await createTempDir();
    const captured = createCapturedIo();
    const { fetchImpl, calls } = createHappyFetch();
    const code = await runSampleReal(
      ['--count', '1', '--output', 'corpus/sampled.jsonl'],
      captured.io,
      createDeps(dir, {}, fetchImpl),
    );
    expect(code).toBe(2);
    expect(captured.errors()).toContain('DEEPSEEK_API_KEY');
    expect(calls).toHaveLength(0);
    expect(await readText(join(dir, 'corpus/sampled.jsonl'))).toBe(undefined);
  });

  it('非法 --header：退出码 2 且不回显值', async () => {
    const dir = await createTempDir();
    const captured = createCapturedIo();
    const { fetchImpl, calls } = createHappyFetch();
    const code = await runSampleReal(
      ['--count', '1', '--header', 'header-secret-value'],
      captured.io,
      createDeps(dir, {}, fetchImpl),
    );
    expect(code).toBe(2);
    expect(captured.all()).not.toContain('header-secret-value');
    expect(calls).toHaveLength(0);
  });
});

describe('runSampleReal：采样成功 / 失败路径', () => {
  it('成功采样：写 JSONL、携带自定义头与 Bearer 鉴权、日志不泄露密钥', async () => {
    const dir = await createTempDir();
    const captured = createCapturedIo();
    const { fetchImpl, calls } = createHappyFetch();
    const code = await runSampleReal(
      [
        '--provider',
        'deepseek',
        '--count',
        '2',
        '--output',
        'corpus/deepseek-sampled.jsonl',
        '--header',
        'x-opencode-session: header-secret-value',
        '--header',
        'x-deepseek-harness-session-id: harness-session-1',
        '--delay-ms',
        '0',
      ],
      captured.io,
      createDeps(
        dir,
        { DEEPSEEK_API_KEY: API_KEY, DEEPSEEK_MODEL: 'deepseek-v4.1-flash' },
        fetchImpl,
      ),
    );
    expect(code).toBe(0);
    expect(calls).toHaveLength(2);

    // 请求头：自定义头 + 默认 Content-Type / Authorization。
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers['x-opencode-session']).toBe('header-secret-value');
    expect(headers['x-deepseek-harness-session-id']).toBe('harness-session-1');
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers.Authorization).toBe(`Bearer ${API_KEY}`);
    expect(calls[0]?.body.model).toBe('deepseek-v4.1-flash');
    expect(calls[0]?.system).toBe(SAMPLING_SYSTEM_PROMPT);

    // 语料内容与字段。
    const corpusPath = join(dir, 'corpus/deepseek-sampled.jsonl');
    const corpus = await readText(corpusPath);
    expect(corpus).toBeDefined();
    const rows = (corpus ?? '')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      id: 'real-deepseek-chat-01',
      text: SAMPLE_TEXT,
      label: 'ai',
      provider: 'deepseek',
      language: 'zh',
      scene: 'chat',
      note: 'real model sampling · deepseek-v4.1-flash · 2026-12-10',
    });
    expect(rows[1]?.scene).toBe('post');

    // 日志与语料均不泄露密钥 / 自定义头值。
    expectNoSecrets(captured.all(), corpus ?? '');
    expect(captured.output()).toContain('采样完成：2 条');
  });

  it('HTTP 错误：重试 4 次后退出码 3、错误中文且响应体中的密钥被脱敏、不写 partial 语料', async () => {
    const dir = await createTempDir();
    const captured = createCapturedIo();
    const { fetchImpl, calls } = createFetchMock(
      () =>
        new Response(`服务端错误，回显密钥 ${API_KEY}`, {
          status: 500,
          headers: { 'Content-Type': 'text/plain' },
        }),
    );
    const sleeps: number[] = [];
    const code = await runSampleReal(
      ['--count', '2', '--output', 'corpus/sampled.jsonl'],
      captured.io,
      createDeps(dir, { DEEPSEEK_API_KEY: API_KEY }, fetchImpl, {
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      }),
    );
    expect(code).toBe(3);
    expect(calls).toHaveLength(5); // 第 1 条共 5 次尝试（1 + 4 次重试）
    expect(sleeps).toEqual([500, 1000, 1500, 2000]);
    expect(captured.errors()).toContain('HTTP 500');
    expectNoSecrets(captured.all());
    expect(await readText(join(dir, 'corpus/sampled.jsonl'))).toBe(undefined);
  });

  it('空文本前几次失败后成功：按线性退避重试并正常写出语料', async () => {
    const dir = await createTempDir();
    const captured = createCapturedIo();
    let samplingCalls = 0;
    const { fetchImpl, calls } = createFetchMock((call) => {
      if (call.system !== SAMPLING_SYSTEM_PROMPT) return jsonResponse(HUMAN_TEXT);
      samplingCalls += 1;
      // 前 3 次采样返回空文本，第 4 次成功。
      return jsonResponse(samplingCalls <= 3 ? '' : SAMPLE_TEXT);
    });
    const sleeps: number[] = [];
    const code = await runSampleReal(
      ['--count', '1', '--output', 'corpus/sampled.jsonl'],
      captured.io,
      createDeps(dir, { DEEPSEEK_API_KEY: API_KEY }, fetchImpl, {
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      }),
    );
    expect(code).toBe(0);
    expect(calls).toHaveLength(4);
    expect(sleeps).toEqual([500, 1000, 1500]);
    const corpus = (await readText(join(dir, 'corpus/sampled.jsonl'))) ?? '';
    expect(corpus).toContain(SAMPLE_TEXT);
    expect(captured.output()).toContain('采样完成：1 条');
    expectNoSecrets(captured.all(), corpus);
  });

  it('写盘失败：退出码 2', async () => {
    const dir = await createTempDir();
    const captured = createCapturedIo();
    const { fetchImpl } = createHappyFetch();
    // 用普通文件挡住输出目录，mkdir 必然失败。
    await mkdir(join(dir, 'blocked'));
    await writeFile(join(dir, 'blocked/file'), 'not a directory', 'utf8');
    const code = await runSampleReal(
      ['--count', '1', '--output', 'blocked/file/sampled.jsonl'],
      captured.io,
      createDeps(dir, { DEEPSEEK_API_KEY: API_KEY }, fetchImpl),
    );
    expect(code).toBe(2);
    expect(captured.errors()).toContain('写入文件失败');
  });

  it('--delay-ms 在请求之间生效', async () => {
    const dir = await createTempDir();
    const captured = createCapturedIo();
    const { fetchImpl } = createHappyFetch();
    const sleeps: number[] = [];
    const code = await runSampleReal(
      ['--count', '3', '--delay-ms', '123', '--output', 'corpus/sampled.jsonl'],
      captured.io,
      createDeps(dir, { DEEPSEEK_API_KEY: API_KEY }, fetchImpl, {
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      }),
    );
    expect(code).toBe(0);
    expect(sleeps).toEqual([123, 123]);
  });
});

describe('runSampleReal：--rewrite 重写效果评估', () => {
  it('采样 + 改写成功：生成 JSON / Markdown / SVG 报告，产物确定且来源信息完整', async () => {
    const dir = await createTempDir();
    const captured = createCapturedIo();
    const happy = createHappyFetch();
    const code = await runSampleReal(
      [
        '--count',
        '2',
        '--output',
        'corpus/deepseek-sampled.jsonl',
        '--rewrite',
        '--delay-ms',
        '0',
        '--header',
        'x-opencode-session: header-secret-value',
      ],
      captured.io,
      createDeps(
        dir,
        { DEEPSEEK_API_KEY: API_KEY, DEEPSEEK_MODEL: 'deepseek-v4.1-flash' },
        happy.fetchImpl,
      ),
    );
    expect(code).toBe(0);
    // 2 次采样 + 2 次改写（改写后文本即达标，不再重写）。
    expect(happy.calls).toHaveLength(4);
    const rewriteCalls = happy.calls.filter((call) => call.system !== SAMPLING_SYSTEM_PROMPT);
    expect(rewriteCalls).toHaveLength(2);
    expect(JSON.stringify(rewriteCalls[0]?.body)).toContain('总的来说');

    const jsonPath = join(dir, 'samples/rewrite/real-rewrite.json');
    const markdownPath = join(dir, 'samples/rewrite/real-rewrite.md');
    const svgPath = join(dir, 'samples/rewrite/real-rewrite.svg');
    const json = await readText(jsonPath);
    const markdown = await readText(markdownPath);
    const svg = await readText(svgPath);
    expect(json).toBeDefined();
    expect(markdown).toBeDefined();
    expect(svg).toBeDefined();
    expectNoSecrets(json ?? '', markdown ?? '', svg ?? '', captured.all());

    const report = JSON.parse(json ?? '{}') as {
      schemaVersion: number;
      source: Record<string, unknown> & {
        samplingParameters: Record<string, unknown>;
      };
      summary: { before: { avgAiScore: number }; after: { avgAiScore: number } };
      samples: Array<{ failed: boolean }>;
    };
    expect(report.schemaVersion).toBe(REWRITE_REPORT_SCHEMA_VERSION);
    expect(report.source.samplingParameters).toEqual({
      requestedCount: 2,
      temperature: 1,
      maxTokensByScene: { chat: 200, post: 200 },
      systemPrompt: SAMPLING_SYSTEM_PROMPT,
      delayMs: 0,
      headers: ['x-opencode-session'],
      note: SAMPLING_PARAMETER_RUN_NOTE,
    });
    expect(report.source).toMatchObject({
      corpus: 'corpus/deepseek-sampled.jsonl',
      provider: 'deepseek',
      model: 'deepseek-v4.1-flash',
      note: 'real model sampling · deepseek-v4.1-flash · 2026-12-10',
      packVersion: '0.1.0',
      sampleCount: 2,
      evaluatedCount: 2,
      failedCount: 0,
    });
    expect(report.source.corpus).not.toContain(dir);
    expect(report.samples.every((sample) => sample.failed === false)).toBe(true);
    expect(report.summary.after.avgAiScore).toBeLessThan(report.summary.before.avgAiScore);
    expect(markdown).toContain('# 真实模型输出重写效果');
    expect(markdown).toContain('pnpm sample:real --provider deepseek');
    expect(markdown).toContain('采样参数：temperature 1');
    expect(markdown).toContain('--output corpus/deepseek-sampled.jsonl');
    expect(svg?.startsWith('<svg ')).toBe(true);
    expect(captured.output()).toContain('报告：samples/rewrite/real-rewrite.json');

    // 同一输入再跑一次：产物字节一致（确定性，无时间戳）。
    const before = { json, markdown, svg };
    const second = createHappyFetch();
    const secondCode = await runSampleReal(
      [
        '--count',
        '2',
        '--output',
        'corpus/deepseek-sampled.jsonl',
        '--rewrite',
        '--delay-ms',
        '0',
        '--header',
        'x-opencode-session: header-secret-value',
      ],
      captured.io,
      createDeps(
        dir,
        { DEEPSEEK_API_KEY: API_KEY, DEEPSEEK_MODEL: 'deepseek-v4.1-flash' },
        second.fetchImpl,
      ),
    );
    expect(secondCode).toBe(0);
    expect(await readText(jsonPath)).toBe(before.json);
    expect(await readText(markdownPath)).toBe(before.markdown);
    expect(await readText(svgPath)).toBe(before.svg);
  });

  it('改写失败样本保留原文、报告如实记录失败数、退出码仍为 0', async () => {
    const dir = await createTempDir();
    const captured = createCapturedIo();
    const happy = createHappyFetch();
    const failingRewrite = async (): Promise<never> => {
      throw new Error(`改写服务失败，回显 ${API_KEY}`);
    };
    const code = await runSampleReal(
      ['--count', '2', '--output', 'corpus/deepseek-sampled.jsonl', '--rewrite', '--delay-ms', '0'],
      captured.io,
      createDeps(dir, { DEEPSEEK_API_KEY: API_KEY }, happy.fetchImpl, {
        rewriteRunner: failingRewrite,
      }),
    );
    expect(code).toBe(0);
    expect(captured.errors()).toContain('2 条样本重写失败');
    expectNoSecrets(captured.all());

    const json = (await readText(join(dir, 'samples/rewrite/real-rewrite.json'))) ?? '';
    const report = JSON.parse(json) as {
      source: { evaluatedCount: number; failedCount: number };
      summary: { after: { avgAiScore: number } };
      samples: Array<{ failed: boolean; error?: string; after: unknown }>;
    };
    expect(report.source).toMatchObject({ evaluatedCount: 0, failedCount: 2 });
    expect(report.summary.after.avgAiScore).toBe(0);
    expect(report.samples.every((sample) => sample.failed && sample.after === null)).toBe(true);
    expect(report.samples[0]?.error).toContain('***');
    expect(json).not.toContain(API_KEY);
    expect(report.samples[0]?.error).not.toContain(API_KEY);
  });
});

describe('runSampleReal：provider / 模型注入', () => {
  it('chatgpt 路径使用 OPENAI_* 环境变量与 chatgpt 默认模型（假客户端，不联网）', async () => {
    const dir = await createTempDir();
    const captured = createCapturedIo();
    const requests: Array<{ provider: ProviderId; model: string }> = [];
    const fakeClient: LlmClient = {
      provider: 'chatgpt',
      model: 'gpt-5-mini',
      async complete(request) {
        requests.push({ provider: request.provider, model: request.model });
        return { content: 'plain output' };
      },
    };
    const code = await runSampleReal(
      ['--provider', 'chatgpt', '--count', '1', '--output', 'corpus/sampled-chatgpt.jsonl'],
      captured.io,
      createDeps(dir, { OPENAI_API_KEY: API_KEY }, undefined, {
        clientFactory: () => fakeClient,
        now: () => new Date('2026-12-10T04:00:00Z'),
      }),
    );
    expect(code).toBe(0);
    expect(requests).toEqual([{ provider: 'chatgpt', model: 'gpt-5-mini' }]);
    const corpus = (await readText(join(dir, 'corpus/sampled-chatgpt.jsonl'))) ?? '';
    expect(corpus).toContain('"provider":"chatgpt"');
    expectNoSecrets(captured.all(), corpus);
  });

  it('默认语料序列化与现有语料格式兼容（字段顺序稳定）', () => {
    const content = serializeCorpusRows([
      {
        id: 'real-deepseek-chat-01',
        text: 'x',
        label: 'ai',
        provider: 'deepseek',
        language: 'zh',
        scene: 'chat',
        note: 'n',
      },
    ]);
    expect(content).toBe(
      '{"id":"real-deepseek-chat-01","text":"x","label":"ai","provider":"deepseek","language":"zh","scene":"chat","note":"n"}\n',
    );
  });
});
