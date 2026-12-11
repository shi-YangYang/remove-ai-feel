/**
 * CLI 跨包集成测试：进程内调用七个命令，验证真实语料文件、退出码与 --json 输出。
 *
 * 只使用离线命令与 `rewrite --dry-run`；测试开始前删除 API key 环境变量，
 * 证明这些路径不需要密钥、也不会联网。
 */

import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { runCli } from '../../packages/cli/src/index.ts';
import type { CliIo } from '../../packages/cli/src/index.ts';

/** 语料目录（从 tests/integration 解析到仓库根）。 */
const CORPUS_DIR = fileURLToPath(new URL('../fixtures/corpus/', import.meta.url));
/** C-ReD DeepSeek Q&A 子集（spec-008 / decision-010 后仓库唯一评测语料）。 */
const CRED_BENCHMARK = `${CORPUS_DIR}external/cred/deepseek-qa-benchmark.jsonl`;

/** 典型 AI 腔文本。 */
const AI_TEXT =
  '总的来说，这不是一段普通的对话，而是充满温度的交流。首先我们需要理解，其次需要感受。';

/** 自然人类文本。 */
const HUMAN_TEXT = '行 那明天下午吧 我看看时间再回你';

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

/** 在无 API key 的环境下运行 CLI。 */
async function runWithoutApiKeys(
  argv: readonly string[],
  stdin = '',
): Promise<{ code: number; output: string; errors: string }> {
  const savedDeepseek = process.env.DEEPSEEK_API_KEY;
  const savedOpenai = process.env.OPENAI_API_KEY;
  delete process.env.DEEPSEEK_API_KEY;
  delete process.env.OPENAI_API_KEY;
  try {
    const captured = createCapturedIo(stdin);
    const code = await runCli(argv, captured.io);
    return { code, output: captured.output(), errors: captured.errors() };
  } finally {
    if (savedDeepseek === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = savedDeepseek;
    if (savedOpenai === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = savedOpenai;
  }
}

describe('CLI 离线命令（无需密钥、不联网）', () => {
  it('--help 与 --version 可用', async () => {
    const help = await runWithoutApiKeys(['--help']);
    expect(help.code).toBe(0);
    expect(help.output).toContain('lint');
    expect(help.output).toContain('providers');

    const version = await runWithoutApiKeys(['--version']);
    expect(version.code).toBe(0);
    expect(version.output.trim()).toContain('remove-ai-feel');
  });

  it('providers 列出两个提示词包与各自默认模型', async () => {
    const result = await runWithoutApiKeys(['providers', '--json']);
    expect(result.code).toBe(0);
    const data = JSON.parse(result.output) as {
      providers: Array<{ provider: string; defaultModel: string; apiKeyEnv: string }>;
    };
    expect(data.providers.map((item) => item.provider)).toEqual(['deepseek', 'chatgpt']);
    expect(data.providers[0]?.defaultModel).toBe('deepseek-flash');
    expect(data.providers[1]?.defaultModel).toBe('gpt-5-mini');
    expect(data.providers[0]?.apiKeyEnv).toBe('DEEPSEEK_API_KEY');
  });

  it('prompt 预览两个提供方：默认语言与参数差异可见', async () => {
    const deepseek = await runWithoutApiKeys(['prompt', '--provider', 'deepseek', '--json']);
    expect(deepseek.code).toBe(0);
    const deepseekPrompt = JSON.parse(deepseek.output) as {
      language: string;
      parameters: { temperature?: number; thinking?: string };
    };
    expect(deepseekPrompt.language).toBe('zh');
    expect(deepseekPrompt.parameters.temperature).toBe(1.1);
    expect(deepseekPrompt.parameters.thinking).toBe('disabled');

    const chatgpt = await runWithoutApiKeys(['prompt', '--provider', 'chatgpt', '--json']);
    const chatgptPrompt = JSON.parse(chatgpt.output) as {
      language: string;
      parameters: Record<string, unknown>;
    };
    expect(chatgptPrompt.language).toBe('en');
    expect(chatgptPrompt.parameters.reasoningEffort).toBe('minimal');
    expect(chatgptPrompt.parameters).not.toHaveProperty('temperature');
  });

  it('lint 用 stdin 检测：人类文本 0、AI 腔 1，--json 含命中与 summary', async () => {
    const human = await runWithoutApiKeys(['lint'], HUMAN_TEXT);
    expect(human.code).toBe(0);
    expect(human.output).toContain('[human]');

    const ai = await runWithoutApiKeys(['lint', '--provider', 'deepseek', '--json'], AI_TEXT);
    expect(ai.code).toBe(1);
    const data = JSON.parse(ai.output) as {
      ok: boolean;
      results: Array<{ verdict: string; hits: unknown[] }>;
      summary: { passed: boolean };
    };
    expect(data.ok).toBe(false);
    expect(data.results[0]?.verdict).toBe('ai');
    expect(data.results[0]?.hits.length).toBeGreaterThan(0);
    expect(data.summary.passed).toBe(false);
  });

  it('clean 清洗 Markdown / emoji，score 输出评分与目标检查', async () => {
    const clean = await runWithoutApiKeys(['clean'], '**今天有点累** 😄（笑了笑）');
    expect(clean.code).toBe(0);
    expect(clean.output.trim()).toBe('今天有点累');

    const score = await runWithoutApiKeys(['score', '--json'], HUMAN_TEXT);
    const scoreData = JSON.parse(score.output) as {
      results: Array<{
        metrics: { sentenceCount: number };
        styleScore: number;
        targets: { checks: unknown[] };
      }>;
    };
    expect(scoreData.results[0]?.metrics.sentenceCount).toBeGreaterThan(0);
    expect(typeof scoreData.results[0]?.styleScore).toBe('number');
    expect(scoreData.results[0]?.targets.checks).toHaveLength(7);
  });

  it('eval C-ReD 子集：默认门槛不达标，降低门槛后退出码 0', async () => {
    const result = await runWithoutApiKeys(['eval', CRED_BENCHMARK, '--json']);
    expect(result.code).toBe(1);
    const data = JSON.parse(result.output) as {
      total: number;
      passed: boolean;
      accuracy: number;
      recall: number;
      falsePositiveRate: number;
      groups: Array<{ provider: string; total: number }>;
    };
    // 200 组问答展开为 400 行；规则检测器在真实 Q&A 文本上 recall 很低，如实返回。
    expect(data.total).toBe(400);
    expect(data.passed).toBe(false);
    expect(data.accuracy).toBeCloseTo(0.495, 6);
    expect(data.recall).toBe(0);
    expect(data.falsePositiveRate).toBeCloseTo(0.01, 6);
    expect(data.groups).toHaveLength(1);
    expect(data.groups[0]?.provider).toBe('deepseek');

    const relaxed = await runWithoutApiKeys([
      'eval',
      CRED_BENCHMARK,
      '--min-accuracy',
      '0.4',
      '--json',
    ]);
    expect(relaxed.code).toBe(0);
  });

  it('eval --provider 过滤后按提供方分组输出', async () => {
    const result = await runWithoutApiKeys([
      'eval',
      CRED_BENCHMARK,
      '--provider',
      'deepseek',
      '--json',
    ]);
    expect(result.code).toBe(1);
    const data = JSON.parse(result.output) as {
      provider: string;
      total: number;
      groups: Array<{ provider: string }>;
    };
    expect(data.provider).toBe('deepseek');
    expect(data.total).toBe(400);
    expect(data.groups).toHaveLength(1);
    expect(data.groups[0]?.provider).toBe('deepseek');
  });

  it('rewrite --dry-run 不需要密钥即可输出提示词与请求体', async () => {
    const result = await runWithoutApiKeys(['rewrite', '--provider', 'deepseek', '--dry-run']);
    expect(result.code).toBe(0);
    expect(result.output).toContain('----- system -----');
    expect(result.output).toContain('----- requestBody -----');
    expect(result.output).toContain('"temperature": 1.1');
    expect(result.errors).toBe('');
  });

  it('rewrite 真实调用缺少密钥时退出码 2，且不发起网络请求', async () => {
    const result = await runWithoutApiKeys(['rewrite', '--provider', 'deepseek'], HUMAN_TEXT);
    expect(result.code).toBe(2);
    expect(result.errors).toContain('DEEPSEEK_API_KEY');
  });
});
