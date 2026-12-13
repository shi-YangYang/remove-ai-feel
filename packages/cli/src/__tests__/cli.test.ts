/**
 * CLI 进程内测试：七个命令、退出码 0 / 1 / 2 / 3、--json 输出与错误提示。
 *
 * 全部通过 `runCli(argv, io)` 在进程内调用，不启动子进程、不联网；
 * rewrite 真实调用通过测试钩子注入假客户端。
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { LlmRequestError, LlmTimeoutError, ProviderConfigError } from '@remove-ai-feel/rewriter';
import type { HttpClientOptions, LlmClient } from '@remove-ai-feel/rewriter';
import type { ProviderId } from '@remove-ai-feel/core';
import { runCli } from '../index.ts';
import type { CliIo } from '../io.ts';
import { setRewriteClientFactoryForTest } from '../commands/rewrite.ts';

/** 语料路径（从本测试文件解析到仓库根）。 */
const CORPUS_DIR = fileURLToPath(new URL('../../../../tests/fixtures/corpus/', import.meta.url));
/** C-ReD DeepSeek Q&A 子集（spec-008 / decision-010 后仓库唯一评测语料）。 */
const CRED_BENCHMARK = join(CORPUS_DIR, 'external/cred/deepseek-qa-benchmark.jsonl');

/** 典型 AI 腔文本。 */
const AI_TEXT =
  '总的来说，这不是一段普通的对话，而是充满温度的交流。首先我们需要理解，其次需要感受。';

/** 自然人类文本。 */
const HUMAN_TEXT = '行 那明天下午吧 我看看时间再回你';

/** 与 AI_TEXT 同 AI 分、但文字不同的改写结果（用于质量门）。 */
const SAME_SCORE_REWRITE = '总的来说，这不是普通的对话，而是充满温度的交流';

/** fallback 测试用高质量改写（AI 分低）。 */
const FALLBACK_REWRITE =
  '说白了，这不只是一段普通的对话，更像一场有温度的交流。先理解对方，再去感受';

/** 结构目标可以全过的人类样句（多句、有短句与问句）。 */
const SCORE_PASS_TEXT = '走吧？\n行。\n那明天见吧，我先把东西收拾一下。';

/** 捕获输出的测试 I/O。 */
interface CapturedIo {
  io: CliIo;
  output: () => string;
  errors: () => string;
}

/** 创建内存 I/O。 */
function createCapturedIo(stdin = ''): CapturedIo {
  const out: string[] = [];
  const err: string[] = [];
  return {
    io: {
      stdout: (text) => {
        out.push(text);
      },
      stderr: (text) => {
        err.push(text);
      },
      readStdin: async () => stdin,
    },
    output: () => out.join(''),
    errors: () => err.join(''),
  };
}

/** 在进程内运行 CLI。 */
async function run(
  argv: readonly string[],
  stdin = '',
): Promise<{ code: number; output: string; errors: string }> {
  const captured = createCapturedIo(stdin);
  const code = await runCli(argv, captured.io);
  return { code, output: captured.output(), errors: captured.errors() };
}

/** 在临时目录里创建文件并执行回调，结束后清理。 */
async function withTempDir(runWithDir: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'raf-cli-test-'));
  try {
    await runWithDir(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** 临时删除 API key 环境变量执行回调，结束后恢复。 */
async function withoutApiKeys(runWithoutKeys: () => Promise<void>): Promise<void> {
  const savedDeepseek = process.env.DEEPSEEK_API_KEY;
  const savedOpenai = process.env.OPENAI_API_KEY;
  delete process.env.DEEPSEEK_API_KEY;
  delete process.env.OPENAI_API_KEY;
  try {
    await runWithoutKeys();
  } finally {
    if (savedDeepseek === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = savedDeepseek;
    if (savedOpenai === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = savedOpenai;
  }
}

/** 假客户端：返回固定文本。 */
function createFakeClient(provider: ProviderId, content: string): LlmClient {
  return {
    provider,
    model: 'fake-model',
    complete: async () => ({ content }),
  };
}

/** 假客户端：指定 model 与固定文本（用于区分 primary / fallback）。 */
function createClientWithModel(provider: ProviderId, model: string, content: string): LlmClient {
  return {
    provider,
    model,
    complete: async () => ({ content }),
  };
}

afterEach(() => {
  setRewriteClientFactoryForTest(undefined);
  delete process.env.DEEPSEEK_FALLBACK_MODEL;
  delete process.env.OPENAI_FALLBACK_MODEL;
});

describe('全局入口', () => {
  it('--help 输出命令列表并退出码 0', async () => {
    const result = await run(['--help']);
    expect(result.code).toBe(0);
    expect(result.output).toContain('remove-ai-feel');
    expect(result.output).toContain('lint');
    expect(result.output).toContain('rewrite');
    expect(result.errors).toBe('');
  });

  it('--version 输出版本并退出码 0', async () => {
    const result = await run(['--version']);
    expect(result.code).toBe(0);
    expect(result.output.trim()).toBe('remove-ai-feel 0.1.0');
  });

  it('无参数时显示帮助并退出码 0', async () => {
    const result = await run([]);
    expect(result.code).toBe(0);
    expect(result.output).toContain('用法：');
  });

  it('忽略 pnpm 传入的前导 --（支持 pnpm raf -- <命令> 用法）', async () => {
    const version = await run(['--', '--version']);
    expect(version.code).toBe(0);
    expect(version.output.trim()).toBe('remove-ai-feel 0.1.0');

    const lint = await run(['--', 'lint'], HUMAN_TEXT);
    expect(lint.code).toBe(0);
    expect(lint.output).toContain('[human]');
  });

  it('未知命令退出码 2 并提示用法', async () => {
    const result = await run(['unknown-command']);
    expect(result.code).toBe(2);
    expect(result.errors).toContain('未知命令');
  });

  it('未知选项退出码 2', async () => {
    const result = await run(['lint', '--bogus']);
    expect(result.code).toBe(2);
    expect(result.errors).toContain('参数错误');
  });
});

describe('providers 命令', () => {
  it('文本输出两个提供方、默认模型与环境变量', async () => {
    const result = await run(['providers']);
    expect(result.code).toBe(0);
    expect(result.output).toContain('DeepSeek');
    expect(result.output).toContain('ChatGPT');
    expect(result.output).toContain('DEEPSEEK_API_KEY');
    expect(result.output).toContain('OPENAI_API_KEY');
    expect(result.output).toContain('deepseek-flash');
    expect(result.output).toContain('gpt-5-mini');
  });

  it('--json 输出两包元信息与五个场景参数', async () => {
    const result = await run(['providers', '--json']);
    expect(result.code).toBe(0);
    const data = JSON.parse(result.output) as {
      providers: Array<{
        provider: string;
        version: string;
        defaultLanguage: string;
        apiKeyEnv: string;
        parameters: Array<{ scene: string; notes: string[] }>;
      }>;
    };
    expect(data.providers).toHaveLength(2);
    expect(data.providers[0]?.provider).toBe('deepseek');
    expect(data.providers[0]?.defaultLanguage).toBe('zh');
    expect(data.providers[0]?.version).toBe('0.1.0');
    expect(data.providers[0]?.apiKeyEnv).toBe('DEEPSEEK_API_KEY');
    expect(data.providers[1]?.defaultLanguage).toBe('en');
    expect(data.providers[0]?.parameters).toHaveLength(5);
    expect(data.providers[0]?.parameters.every((item) => item.notes.length > 0)).toBe(true);
  });
});

describe('prompt 命令', () => {
  it('DeepSeek 中文提示词：包含契约与 thinking 参数', async () => {
    const result = await run([
      'prompt',
      '--provider',
      'deepseek',
      '--scene',
      'chat',
      '--topic',
      '回复朋友约饭',
      '--json',
    ]);
    expect(result.code).toBe(0);
    const prompt = JSON.parse(result.output) as {
      provider: string;
      language: string;
      system: string;
      user: string;
      packVersion: string;
      parameters: { temperature?: number; thinking?: string; notes: string[] };
    };
    expect(prompt.provider).toBe('deepseek');
    expect(prompt.language).toBe('zh');
    expect(prompt.packVersion).toBe('0.1.0');
    expect(prompt.system).toContain('说人话');
    expect(prompt.system).toContain('不总结');
    expect(prompt.user).toContain('回复朋友约饭');
    expect(prompt.parameters.temperature).toBe(1.1);
    expect(prompt.parameters.thinking).toBe('disabled');
  });

  it('ChatGPT 英文提示词：包含英文反模式且不设置 temperature', async () => {
    const result = await run(['prompt', '--provider', 'chatgpt', '--language', 'en', '--json']);
    expect(result.code).toBe(0);
    const prompt = JSON.parse(result.output) as {
      provider: string;
      language: string;
      system: string;
      parameters: Record<string, unknown>;
    };
    expect(prompt.provider).toBe('chatgpt');
    expect(prompt.language).toBe('en');
    expect(prompt.system).toContain('delve');
    expect(prompt.parameters.reasoningEffort).toBe('minimal');
    expect(prompt.parameters.verbosity).toBe('low');
    expect(prompt.parameters).not.toHaveProperty('temperature');
  });

  it('文本模式按 system / user / parameters 分段展示', async () => {
    const result = await run(['prompt', '--provider', 'chatgpt']);
    expect(result.code).toBe(0);
    expect(result.output).toContain('----- system -----');
    expect(result.output).toContain('----- user -----');
    expect(result.output).toContain('----- parameters -----');
  });

  it('非法 provider / scene 退出码 2', async () => {
    const unknownProvider = await run(['prompt', '--provider', 'gemini']);
    expect(unknownProvider.code).toBe(2);
    expect(unknownProvider.errors).toContain('未知 provider');

    const unknownScene = await run(['prompt', '--scene', 'essay']);
    expect(unknownScene.code).toBe(2);
    expect(unknownScene.errors).toContain('未知 scene');
  });
});

describe('lint 命令', () => {
  it('人类文本：退出码 0 并输出 [human]', async () => {
    const result = await run(['lint'], HUMAN_TEXT);
    expect(result.code).toBe(0);
    expect(result.output).toContain('[human]');
    expect(result.output).toContain('score=0');
  });

  it('AI 腔文本：退出码 1 并输出判定与命中', async () => {
    const result = await run(['lint'], AI_TEXT);
    expect(result.code).toBe(1);
    expect(result.output).toContain('[ai]');
    expect(result.output).toContain('命中：');
    expect(result.output).toContain('小结');
  });

  it('--json 输出分数、判定与命中细节', async () => {
    const result = await run(['lint', '--provider', 'deepseek', '--json'], AI_TEXT);
    expect(result.code).toBe(1);
    const data = JSON.parse(result.output) as {
      provider: string;
      scene: string;
      ok: boolean;
      results: Array<{
        source: string;
        score: number;
        verdict: string;
        hits: Array<{ ruleId: string }>;
        issues: Array<{ code: string; severity: string }>;
      }>;
      summary: { human: number; ai: number; errorIssues: number };
    };
    expect(data.provider).toBe('deepseek');
    expect(data.scene).toBe('chat');
    expect(data.ok).toBe(false);
    expect(data.results[0]?.source).toBe('stdin');
    expect(data.results[0]?.verdict).toBe('ai');
    expect(data.results[0]?.score).toBeGreaterThan(0);
    expect(data.results[0]?.hits.length).toBeGreaterThan(0);
    expect(data.summary.ai).toBe(1);
    expect(data.summary.errorIssues).toBeGreaterThan(0);
  });

  it('空 stdin 退出码 2', async () => {
    const result = await run(['lint'], '   ');
    expect(result.code).toBe(2);
    expect(result.errors).toContain('输入为空');
  });

  it('文件不存在退出码 2', async () => {
    const result = await run(['lint', join(tmpdir(), 'raf-not-exists-12345.txt')]);
    expect(result.code).toBe(2);
    expect(result.output).toBe('');
    expect(result.errors).toContain('无法读取文件');
  });

  it('多文件逐文件处理，退出码取最严重值', async () => {
    await withTempDir(async (dir) => {
      const humanPath = join(dir, 'human.txt');
      const aiPath = join(dir, 'ai.txt');
      await writeFile(humanPath, HUMAN_TEXT, 'utf8');
      await writeFile(aiPath, AI_TEXT, 'utf8');
      const result = await run(['lint', aiPath, humanPath]);
      expect(result.code).toBe(1);
      expect(result.output).toContain('[ai]');
      expect(result.output).toContain('[human]');
      expect(result.output).toContain('共 2 条');
    });
  });

  it('多文件含不可读文件：保留可读结果、stderr 报错、退出码 2', async () => {
    await withTempDir(async (dir) => {
      const humanPath = join(dir, 'human.txt');
      const aiPath = join(dir, 'ai.txt');
      const missingPath = join(dir, 'missing.txt');
      await writeFile(humanPath, HUMAN_TEXT, 'utf8');
      await writeFile(aiPath, AI_TEXT, 'utf8');
      const result = await run(['lint', humanPath, missingPath, aiPath]);
      expect(result.code).toBe(2);
      expect(result.output).toContain('[human]');
      expect(result.output).toContain('[ai]');
      expect(result.output).toContain('共 2 条');
      expect(result.output).toContain('失败 1 个输入');
      expect(result.errors).toContain('无法读取文件');
      expect(result.errors).toContain(missingPath);
    });
  });

  it('多文件含不可读文件 --json：保留结果并附带错误清单', async () => {
    await withTempDir(async (dir) => {
      const humanPath = join(dir, 'human.txt');
      const aiPath = join(dir, 'ai.txt');
      const missingPath = join(dir, 'missing.txt');
      await writeFile(humanPath, HUMAN_TEXT, 'utf8');
      await writeFile(aiPath, AI_TEXT, 'utf8');
      const result = await run(['lint', humanPath, missingPath, aiPath, '--json']);
      expect(result.code).toBe(2);
      const data = JSON.parse(result.output) as {
        ok: boolean;
        results: Array<{ source: string; verdict: string }>;
        summary: { sources: number; passed: boolean };
        errors: Array<{ source: string; message: string }>;
      };
      expect(data.ok).toBe(false);
      expect(data.results).toHaveLength(2);
      expect(data.results.map((item) => item.source)).toEqual([humanPath, aiPath]);
      expect(data.summary.sources).toBe(2);
      expect(data.summary.passed).toBe(false);
      expect(data.errors).toHaveLength(1);
      expect(data.errors[0]?.source).toBe(missingPath);
      expect(data.errors[0]?.message).toContain('无法读取文件');
    });
  });

  it('多文件全部不可读：逐文件报错、退出码 2、stdout 为空', async () => {
    await withTempDir(async (dir) => {
      const firstMissing = join(dir, 'missing-a.txt');
      const secondMissing = join(dir, 'missing-b.txt');
      const result = await run(['lint', firstMissing, secondMissing]);
      expect(result.code).toBe(2);
      expect(result.output).toBe('');
      expect(result.errors.split('无法读取文件')).toHaveLength(3);
      expect(result.errors).toContain(firstMissing);
      expect(result.errors).toContain(secondMissing);
    });
  });

  it('多文件中空文件按失败隔离，其余文件照常输出', async () => {
    await withTempDir(async (dir) => {
      const humanPath = join(dir, 'human.txt');
      const emptyPath = join(dir, 'empty.txt');
      const aiPath = join(dir, 'ai.txt');
      await writeFile(humanPath, HUMAN_TEXT, 'utf8');
      await writeFile(emptyPath, '   ', 'utf8');
      await writeFile(aiPath, AI_TEXT, 'utf8');
      const result = await run(['lint', humanPath, emptyPath, aiPath]);
      expect(result.code).toBe(2);
      expect(result.output).toContain('[human]');
      expect(result.output).toContain('[ai]');
      expect(result.errors).toContain('输入为空');
      expect(result.errors).toContain(emptyPath);
    });
  });
});

describe('clean 命令', () => {
  it('去除 Markdown / emoji / 旁白并输出清洗文本', async () => {
    const result = await run(['clean'], '**今天有点累** 😄（笑了笑）');
    expect(result.code).toBe(0);
    expect(result.output.trim()).toBe('今天有点累');
  });

  it('--json 输出清洗前后信息', async () => {
    const result = await run(['clean', '--json'], '**好的** 没问题');
    expect(result.code).toBe(0);
    const data = JSON.parse(result.output) as {
      results: Array<{
        source: string;
        text: string;
        originalLength: number;
        cleanedLength: number;
      }>;
    };
    expect(data.results[0]?.source).toBe('stdin');
    expect(data.results[0]?.text).toBe('好的 没问题');
    expect(data.results[0]?.originalLength).toBeGreaterThan(data.results[0]?.cleanedLength ?? 0);
  });

  it('--keep-line-breaks 保留换行', async () => {
    const result = await run(['clean', '--keep-line-breaks'], '第一行\n第二行');
    expect(result.code).toBe(0);
    expect(result.output).toContain('\n');
    expect(result.output).toContain('第一行');
    expect(result.output).toContain('第二行');
  });

  it('空输入退出码 2', async () => {
    const result = await run(['clean'], '');
    expect(result.code).toBe(2);
    expect(result.errors).toContain('输入为空');
  });

  it('单文件不存在退出码 2 且无 stdout（保持单文件行为）', async () => {
    const result = await run(['clean', join(tmpdir(), 'raf-not-exists-clean.txt')]);
    expect(result.code).toBe(2);
    expect(result.output).toBe('');
    expect(result.errors).toContain('无法读取文件');
  });

  it('多文件含不可读文件：清洗可读文件、stderr 报错、退出码 2', async () => {
    await withTempDir(async (dir) => {
      const readablePath = join(dir, 'draft.txt');
      const missingPath = join(dir, 'missing.txt');
      await writeFile(readablePath, '**今天有点累** 😄（笑了笑）', 'utf8');
      const result = await run(['clean', readablePath, missingPath]);
      expect(result.code).toBe(2);
      expect(result.output).toContain(`> ${readablePath}`);
      expect(result.output).toContain('今天有点累');
      expect(result.output).not.toContain('**');
      expect(result.errors).toContain('无法读取文件');
      expect(result.errors).toContain(missingPath);
    });
  });

  it('多文件含不可读文件 --json：保留清洗结果与错误清单', async () => {
    await withTempDir(async (dir) => {
      const readablePath = join(dir, 'draft.txt');
      const missingPath = join(dir, 'missing.txt');
      await writeFile(readablePath, '**今天有点累** 😄（笑了笑）', 'utf8');
      const result = await run(['clean', readablePath, missingPath, '--json']);
      expect(result.code).toBe(2);
      const data = JSON.parse(result.output) as {
        results: Array<{ source: string; text: string }>;
        errors: Array<{ source: string; message: string }>;
      };
      expect(data.results).toHaveLength(1);
      expect(data.results[0]?.source).toBe(readablePath);
      expect(data.results[0]?.text).toBe('今天有点累');
      expect(data.errors).toHaveLength(1);
      expect(data.errors[0]?.source).toBe(missingPath);
      expect(data.errors[0]?.message).toContain('无法读取文件');
    });
  });
});

describe('score 命令', () => {
  it('目标全过时退出码 0，输出指标与检查项', async () => {
    const result = await run(['score'], SCORE_PASS_TEXT);
    expect(result.code).toBe(0);
    expect(result.output).toContain('目标：PASS');
    expect(result.output).toContain('文风分=');
    expect(result.output).toContain('PASS');
  });

  it('目标未过时退出码 1', async () => {
    const result = await run(['score'], HUMAN_TEXT);
    expect(result.code).toBe(1);
    expect(result.output).toContain('目标：FAIL');
  });

  it('--json 输出结构指标、评分与 7 项目标检查', async () => {
    const result = await run(
      ['score', '--provider', 'chatgpt', '--role-similarity', '0.5', '--json'],
      SCORE_PASS_TEXT,
    );
    expect(result.code).toBe(1);
    const data = JSON.parse(result.output) as {
      provider: string;
      roleSimilarity: number;
      passed: boolean;
      results: Array<{
        source: string;
        metrics: { sentenceCount: number };
        styleScore: number;
        targets: { passed: boolean; checks: Array<{ key: string; passed: boolean }> };
      }>;
    };
    expect(data.provider).toBe('chatgpt');
    expect(data.roleSimilarity).toBe(0.5);
    expect(data.results[0]?.metrics.sentenceCount).toBe(3);
    expect(typeof data.results[0]?.styleScore).toBe('number');
    expect(data.results[0]?.targets.checks).toHaveLength(7);
    expect(data.results[0]?.targets.passed).toBe(false);
  });

  it('非法 --role-similarity 退出码 2', async () => {
    const result = await run(['score', '--role-similarity', '2'], SCORE_PASS_TEXT);
    expect(result.code).toBe(2);
    expect(result.errors).toContain('--role-similarity');
  });

  it('单文件不存在退出码 2 且无 stdout（保持单文件行为）', async () => {
    const result = await run(['score', join(tmpdir(), 'raf-not-exists-score.txt')]);
    expect(result.code).toBe(2);
    expect(result.output).toBe('');
    expect(result.errors).toContain('无法读取文件');
  });

  it('多文件含不可读文件：保留各文件评分结果、stderr 报错、退出码 2', async () => {
    await withTempDir(async (dir) => {
      const passPath = join(dir, 'pass.txt');
      const failPath = join(dir, 'fail.txt');
      const missingPath = join(dir, 'missing.txt');
      await writeFile(passPath, SCORE_PASS_TEXT, 'utf8');
      await writeFile(failPath, HUMAN_TEXT, 'utf8');
      const result = await run(['score', passPath, missingPath, failPath]);
      expect(result.code).toBe(2);
      expect(result.output).toContain(`source=${passPath}`);
      expect(result.output).toContain(`source=${failPath}`);
      expect(result.output).toContain('目标：PASS');
      expect(result.output).toContain('目标：FAIL');
      expect(result.errors).toContain('无法读取文件');
      expect(result.errors).toContain(missingPath);
    });
  });

  it('多文件含不可读文件 --json：保留结果与错误清单', async () => {
    await withTempDir(async (dir) => {
      const passPath = join(dir, 'pass.txt');
      const missingPath = join(dir, 'missing.txt');
      await writeFile(passPath, SCORE_PASS_TEXT, 'utf8');
      const result = await run(['score', passPath, missingPath, '--json']);
      expect(result.code).toBe(2);
      const data = JSON.parse(result.output) as {
        passed: boolean;
        results: Array<{ source: string; targets: { passed: boolean } }>;
        errors: Array<{ source: string; message: string }>;
      };
      expect(data.passed).toBe(false);
      expect(data.results).toHaveLength(1);
      expect(data.results[0]?.source).toBe(passPath);
      expect(data.results[0]?.targets.passed).toBe(true);
      expect(data.errors).toHaveLength(1);
      expect(data.errors[0]?.source).toBe(missingPath);
      expect(data.errors[0]?.message).toContain('无法读取文件');
    });
  });
});

describe('eval 命令', () => {
  it('C-ReD 真实语料：默认门槛不达标退出码 1，指标与混淆矩阵可见', async () => {
    const result = await run(['eval', CRED_BENCHMARK]);
    expect(result.code).toBe(1);
    expect(result.output).toContain('准确率');
    expect(result.output).toContain('AI 检出率');
    expect(result.output).toContain('human 误报率');
    expect(result.output).toContain('混淆矩阵');
    expect(result.output).toContain('deepseek');
    expect(result.output).toContain('未达标');
  });

  it('--json 输出总体、分组与混淆矩阵，指标与真实语料一致', async () => {
    const result = await run(['eval', CRED_BENCHMARK, '--json']);
    expect(result.code).toBe(1);
    const data = JSON.parse(result.output) as {
      corpus: string;
      provider: string | null;
      passed: boolean;
      total: number;
      accuracy: number;
      recall: number;
      falsePositiveRate: number;
      avgAiScore: number;
      confusion: { ai: Record<string, number>; human: Record<string, number> };
      groups: Array<{ provider: string; total: number; accuracy: number }>;
    };
    expect(data.passed).toBe(false);
    // C-ReD DeepSeek Q&A 子集：200 组问答展开为 400 行（AI / human 各 200）。
    expect(data.total).toBe(400);
    expect(data.accuracy).toBeCloseTo(0.495, 6);
    expect(data.recall).toBe(0);
    expect(data.falsePositiveRate).toBeCloseTo(0.01, 6);
    expect(data.avgAiScore).toBeCloseTo(2.88, 6);
    expect(data.confusion.ai.human).toBe(200);
    expect(data.confusion.human.human).toBe(198);
    expect(data.groups).toHaveLength(1);
    expect(data.groups[0]?.provider).toBe('deepseek');
  });

  it('--provider 过滤后只评测该提供方样本，并输出分组', async () => {
    const result = await run(['eval', CRED_BENCHMARK, '--provider', 'deepseek', '--json']);
    expect(result.code).toBe(1);
    const data = JSON.parse(result.output) as {
      provider: string;
      total: number;
      groups: Array<{ provider: string; total: number }>;
    };
    expect(data.provider).toBe('deepseek');
    expect(data.total).toBe(400);
    expect(data.groups).toHaveLength(1);
    expect(data.groups[0]?.provider).toBe('deepseek');
  });

  it('准确率未达门槛时退出码 1（门槛可调）', async () => {
    const invalid = await run(['eval', CRED_BENCHMARK, '--min-accuracy', '1.1']);
    expect(invalid.code).toBe(2);
    expect(invalid.errors).toContain('--min-accuracy');

    // 构造语料：human 文本被标成 ai（检测不出），准确率不足 0.8。
    await withTempDir(async (dir) => {
      const corpusPath = join(dir, 'hard.jsonl');
      const rows: string[] = [];
      for (let index = 1; index <= 5; index += 1) {
        rows.push(
          JSON.stringify({
            id: `ai-${index}`,
            text: HUMAN_TEXT,
            label: 'ai',
            provider: 'deepseek',
          }),
        );
        rows.push(
          JSON.stringify({
            id: `human-${index}`,
            text: HUMAN_TEXT,
            label: 'human',
            provider: 'deepseek',
          }),
        );
      }
      await writeFile(corpusPath, `${rows.join('\n')}\n`, 'utf8');
      const below = await run(['eval', corpusPath]);
      expect(below.code).toBe(1);
      expect(below.output).toContain('未达标');
    });

    // C-ReD 子集 accuracy 0.495：0.4 门槛通过，0.5 门槛不通过。
    const strict = await run(['eval', CRED_BENCHMARK, '--min-accuracy', '0.4']);
    expect(strict.code).toBe(0);
    const boundary = await run(['eval', CRED_BENCHMARK, '--min-accuracy', '0.5']);
    expect(boundary.code).toBe(1);
  });

  it('非法语料退出码 2（不 partial 输出）', async () => {
    await withTempDir(async (dir) => {
      const invalidJson = join(dir, 'invalid.jsonl');
      await writeFile(invalidJson, '{"id":"a","text":"x","label":"ai"}\nnot-json\n', 'utf8');
      const result = await run(['eval', invalidJson]);
      expect(result.code).toBe(2);
      expect(result.errors).toContain('不是合法 JSON');

      const badLabel = join(dir, 'bad-label.jsonl');
      await writeFile(badLabel, '{"id":"a","text":"x","label":"robot"}\n', 'utf8');
      const labelResult = await run(['eval', badLabel]);
      expect(labelResult.code).toBe(2);
      expect(labelResult.errors).toContain('label');

      const duplicate = join(dir, 'duplicate.jsonl');
      await writeFile(
        duplicate,
        '{"id":"a","text":"x","label":"ai"}\n{"id":"a","text":"y","label":"human"}\n',
        'utf8',
      );
      const duplicateResult = await run(['eval', duplicate]);
      expect(duplicateResult.code).toBe(2);
      expect(duplicateResult.errors).toContain('id 重复');
    });
  });

  it('缺少语料路径退出码 2', async () => {
    const result = await run(['eval']);
    expect(result.code).toBe(2);
    expect(result.errors).toContain('语料文件路径');
  });
});

describe('rewrite 命令', () => {
  it('--help 退出码 0', async () => {
    const result = await run(['rewrite', '--help']);
    expect(result.code).toBe(0);
    expect(result.output).toContain('--dry-run');
    expect(result.output).toContain('--force');
    expect(result.output).toContain('--fallback-model');
    expect(result.output).toContain('--no-quality-gate');
  });

  it('--dry-run 无需密钥、不联网，输出提示词与请求体预览', async () => {
    await withoutApiKeys(async () => {
      const result = await run(['rewrite', '--provider', 'deepseek', '--dry-run']);
      expect(result.code).toBe(0);
      expect(result.output).toContain('请求预览');
      expect(result.output).toContain('----- system -----');
      expect(result.output).toContain('----- requestBody -----');
      expect(result.output).toContain('"temperature": 1.1');
      expect(result.output).toContain('"stream": false');
    });
  });

  it('--dry-run --json 输出提示词与请求体；ChatGPT 不含 temperature', async () => {
    await withoutApiKeys(async () => {
      const result = await run([
        'rewrite',
        '--provider',
        'chatgpt',
        '--scene',
        'reply',
        '--language',
        'en',
        '--dry-run',
        '--json',
      ]);
      expect(result.code).toBe(0);
      const data = JSON.parse(result.output) as {
        dryRun: boolean;
        provider: string;
        model: string;
        prompt: { language: string; system: string; parameters: Record<string, unknown> };
        requestBody: Record<string, unknown>;
      };
      expect(data.dryRun).toBe(true);
      expect(data.provider).toBe('chatgpt');
      expect(data.prompt.language).toBe('en');
      expect(data.requestBody.reasoning_effort).toBe('minimal');
      expect(data.requestBody).not.toHaveProperty('temperature');
    });
  });

  it('--dry-run 带文件时使用带检测问题的改写提示词', async () => {
    await withoutApiKeys(async () => {
      await withTempDir(async (dir) => {
        const inputPath = join(dir, 'draft.txt');
        await writeFile(inputPath, AI_TEXT, 'utf8');
        const result = await run(['rewrite', inputPath, '--dry-run', '--json']);
        expect(result.code).toBe(0);
        const data = JSON.parse(result.output) as {
          prompt: { system: string; user: string };
        };
        expect(data.prompt.system).toContain('第 1 次尝试');
        expect(data.prompt.user).toContain('总的来说');
        expect(data.prompt.user).toContain('未通过');
      });
    });
  });

  it('无密钥时真实调用退出码 2，不联网', async () => {
    await withoutApiKeys(async () => {
      const result = await run(['rewrite', '--provider', 'deepseek'], HUMAN_TEXT);
      expect(result.code).toBe(2);
      expect(result.errors).toContain('DEEPSEEK_API_KEY');
    });
  });

  it('注入假客户端：真实调用成功，stdout 只输出最终文本，stderr 输出元数据', async () => {
    setRewriteClientFactoryForTest((provider) =>
      createFakeClient(provider, '改了以后的说法 就这样吧'),
    );
    const result = await run(['rewrite', '--provider', 'deepseek'], AI_TEXT);
    expect(result.code).toBe(0);
    expect(result.output.trim()).toBe('改了以后的说法 就这样吧');
    expect(result.errors).toContain('attempts=');
    expect(result.errors).toContain('styleRetries=');
    expect(result.errors).toContain('packVersion=0.1.0');
  });

  it('注入假客户端：--json 输出完整结果（text / attempts / prompt / metrics）', async () => {
    setRewriteClientFactoryForTest((provider) => createFakeClient(provider, HUMAN_TEXT));
    const result = await run(
      ['rewrite', '--provider', 'chatgpt', '--language', 'en', '--json'],
      AI_TEXT,
    );
    expect(result.code).toBe(0);
    const data = JSON.parse(result.output) as {
      text: string;
      rawText: string;
      attempts: number;
      styleRetries: number;
      packVersion: string;
      model: string;
      prompt: { provider: string };
      metrics: { sentenceCount: number };
    };
    expect(data.text).toBe(HUMAN_TEXT);
    expect(data.rawText).toBe(HUMAN_TEXT);
    expect(data.attempts).toBe(1);
    expect(data.styleRetries).toBe(0);
    expect(data.packVersion).toBe('0.1.0');
    expect(data.model).toBe('fake-model');
    expect(data.prompt.provider).toBe('chatgpt');
    expect(data.metrics.sentenceCount).toBeGreaterThan(0);
  });

  it('默认跳过干净文本（不调用模型、输出原文）；--force 强制调用', async () => {
    let calls = 0;
    setRewriteClientFactoryForTest((provider) => ({
      provider,
      model: 'fake-model',
      complete: async () => {
        calls += 1;
        return { content: '强制改写后的说法' };
      },
    }));

    const skipped = await run(['rewrite', '--provider', 'deepseek'], HUMAN_TEXT);
    expect(skipped.code).toBe(0);
    expect(skipped.output.trim()).toBe(HUMAN_TEXT);
    expect(skipped.errors).toContain('attempts=0');
    expect(skipped.errors).toContain('cleaned=false');
    expect(calls).toBe(0);

    const forced = await run(
      ['rewrite', '--provider', 'deepseek', '--force', '--no-quality-gate'],
      HUMAN_TEXT,
    );
    expect(forced.code).toBe(0);
    expect(forced.output.trim()).toBe('强制改写后的说法');
    expect(forced.errors).toContain('attempts=1');
    expect(calls).toBe(1);
  });

  it('默认质量门回退未降分结果，--no-quality-gate 保留', async () => {
    setRewriteClientFactoryForTest((provider) => createFakeClient(provider, SAME_SCORE_REWRITE));

    const gated = await run(['rewrite', '--provider', 'deepseek'], AI_TEXT);
    expect(gated.code).toBe(0);
    expect(gated.output.trim()).toBe(AI_TEXT);

    const ungated = await run(['rewrite', '--provider', 'deepseek', '--no-quality-gate'], AI_TEXT);
    expect(ungated.code).toBe(0);
    expect(ungated.output.trim()).toBe(SAME_SCORE_REWRITE);
  });

  it('--fallback-model 时创建 fallback 客户端并选择更优结果', async () => {
    const created: (string | undefined)[] = [];
    setRewriteClientFactoryForTest((provider, options) => {
      created.push(options.model);
      return options.model === 'deepseek-pro'
        ? createClientWithModel(provider, 'deepseek-pro', FALLBACK_REWRITE)
        : createClientWithModel(provider, 'deepseek-flash', AI_TEXT);
    });

    const result = await run(
      ['rewrite', '--provider', 'deepseek', '--fallback-model', 'deepseek-pro'],
      AI_TEXT,
    );
    expect(result.code).toBe(0);
    expect(created).toEqual([undefined, 'deepseek-pro']);
    expect(result.output.trim()).toBe(FALLBACK_REWRITE);
    expect(result.errors).toContain('model=deepseek-pro');
  });

  it('环境变量 DEEPSEEK_FALLBACK_MODEL 配置 fallback 客户端', async () => {
    process.env.DEEPSEEK_FALLBACK_MODEL = 'deepseek-env-pro';
    const created: (string | undefined)[] = [];
    setRewriteClientFactoryForTest((provider, options) => {
      created.push(options.model);
      return options.model === 'deepseek-env-pro'
        ? createClientWithModel(provider, 'deepseek-env-pro', FALLBACK_REWRITE)
        : createClientWithModel(provider, 'deepseek-flash', AI_TEXT);
    });

    const result = await run(['rewrite', '--provider', 'deepseek'], AI_TEXT);
    expect(result.code).toBe(0);
    expect(created).toEqual([undefined, 'deepseek-env-pro']);
    expect(result.output.trim()).toBe(FALLBACK_REWRITE);
  });

  it('ChatGPT 使用 OPENAI_FALLBACK_MODEL 配置 fallback 客户端', async () => {
    process.env.OPENAI_FALLBACK_MODEL = 'gpt-5-pro';
    const created: (string | undefined)[] = [];
    setRewriteClientFactoryForTest((provider, options) => {
      created.push(options.model);
      return options.model === 'gpt-5-pro'
        ? createClientWithModel(provider, 'gpt-5-pro', FALLBACK_REWRITE)
        : createClientWithModel(provider, 'gpt-5-mini', AI_TEXT);
    });

    const result = await run(['rewrite', '--provider', 'chatgpt'], AI_TEXT);
    expect(result.code).toBe(0);
    expect(created).toEqual([undefined, 'gpt-5-pro']);
    expect(result.output.trim()).toBe(FALLBACK_REWRITE);
  });

  it('未配置 fallback 时只创建一个客户端（默认行为不变）', async () => {
    const created: (string | undefined)[] = [];
    setRewriteClientFactoryForTest((provider, options) => {
      created.push(options.model);
      return createClientWithModel(provider, 'deepseek-flash', FALLBACK_REWRITE);
    });

    const result = await run(['rewrite', '--provider', 'deepseek'], AI_TEXT);
    expect(result.code).toBe(0);
    expect(created).toEqual([undefined]);
    expect(result.output.trim()).toBe(FALLBACK_REWRITE);
  });

  it('模型超时 / HTTP 错误映射退出码 3', async () => {
    const timeoutClient: LlmClient = {
      provider: 'deepseek',
      model: 'fake-model',
      complete: async () => {
        throw new LlmTimeoutError('deepseek', 30_000);
      },
    };
    setRewriteClientFactoryForTest(() => timeoutClient);
    const timeoutResult = await run(['rewrite', '--force'], HUMAN_TEXT);
    expect(timeoutResult.code).toBe(3);
    expect(timeoutResult.errors).toContain('超时');

    const requestErrorClient: LlmClient = {
      provider: 'deepseek',
      model: 'fake-model',
      complete: async () => {
        throw new LlmRequestError('HTTP 500', { provider: 'deepseek', status: 500 });
      },
    };
    setRewriteClientFactoryForTest(() => requestErrorClient);
    const requestResult = await run(['rewrite', '--force'], HUMAN_TEXT);
    expect(requestResult.code).toBe(3);
    expect(requestResult.errors).toContain('模型请求失败');
  });

  it('客户端工厂抛配置错误映射退出码 2', async () => {
    setRewriteClientFactoryForTest(() => {
      throw new ProviderConfigError('deepseek', 'DeepSeek', 'DEEPSEEK_API_KEY');
    });
    const result = await run(['rewrite'], HUMAN_TEXT);
    expect(result.code).toBe(2);
    expect(result.errors).toContain('DEEPSEEK_API_KEY');
  });

  it('输入为空退出码 2', async () => {
    await withoutApiKeys(async () => {
      await withTempDir(async (dir) => {
        const emptyPath = join(dir, 'empty.txt');
        await writeFile(emptyPath, '   ', 'utf8');
        const dryRunResult = await run(['rewrite', '--dry-run', emptyPath]);
        expect(dryRunResult.code).toBe(2);
        expect(dryRunResult.errors).toContain('输入为空');

        const realResult = await run(['rewrite'], '   ');
        expect(realResult.code).toBe(2);
        expect(realResult.errors).toContain('输入为空');
      });
    });
  });
});

describe('注入客户端工厂的参数传递', () => {
  it('createClient 工厂收到 provider 与 --model 覆盖值', async () => {
    const received: HttpClientOptions[] = [];
    setRewriteClientFactoryForTest((provider, options) => {
      received.push(options);
      return createFakeClient(provider, HUMAN_TEXT);
    });
    const result = await run(
      ['rewrite', '--provider', 'deepseek', '--model', 'my-model'],
      HUMAN_TEXT,
    );
    expect(result.code).toBe(0);
    expect(received[0]?.model).toBe('my-model');
    expect(received).toHaveLength(1);
  });
});
