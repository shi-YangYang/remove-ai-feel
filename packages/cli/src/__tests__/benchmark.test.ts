/**
 * `benchmark` 命令进程内测试：帮助、退出码 0 / 1 / 2、--json、产物写出与确定性、
 * 多数据集多 provider、配置 / 语料错误不写 partial 产物。
 *
 * 所有写盘都在临时目录；真实配置只由 config.test.ts 做只读加载断言，
 * 仓库内 reports / docs/assets 产物由协调 Agent 实际运行生成。
 */

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runCli } from '../index.ts';
import type { CliIo } from '../io.ts';

/** 典型中文 AI 腔文本。 */
const AI_TEXT =
  '总的来说，这不是一段普通的对话，而是充满温度的交流。首先我们需要理解，其次需要感受。';

/** 典型人类文本。 */
const HUMAN_TEXT = '行 那明天下午吧 我看看时间再回你';

/** 已创建的临时目录，测试结束后统一清理。 */
const createdDirs: string[] = [];

afterEach(async () => {
  for (const dir of createdDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

/** 创建临时目录。 */
async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'raf-bench-cli-'));
  createdDirs.push(dir);
  return dir;
}

/** 捕获输出的测试 I/O。 */
interface CapturedIo {
  io: CliIo;
  output: () => string;
  errors: () => string;
}

/** 创建内存 I/O。 */
function createCapturedIo(): CapturedIo {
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
      readStdin: async () => '',
    },
    output: () => out.join(''),
    errors: () => err.join(''),
  };
}

/** 在进程内运行 CLI。 */
async function run(
  argv: readonly string[],
): Promise<{ code: number; output: string; errors: string }> {
  const captured = createCapturedIo();
  const code = await runCli(argv, captured.io);
  return { code, output: captured.output(), errors: captured.errors() };
}

/** 写 JSONL 语料并返回绝对路径。 */
async function writeCorpus(
  dir: string,
  name: string,
  rows: ReadonlyArray<Record<string, unknown>>,
): Promise<string> {
  const path = join(dir, name);
  await writeFile(path, `${rows.map((row) => JSON.stringify(row)).join('\n')}\n`, 'utf8');
  return path;
}

/** 生成 AI 标注行。 */
function aiRow(id: string, provider: 'deepseek' | 'chatgpt' = 'deepseek'): Record<string, unknown> {
  return { id, text: AI_TEXT, label: 'ai', provider, language: 'zh', scene: 'chat' };
}

/** 生成 human 标注行。 */
function humanRow(
  id: string,
  provider: 'deepseek' | 'chatgpt' = 'deepseek',
): Record<string, unknown> {
  return { id, text: HUMAN_TEXT, label: 'human', provider, language: 'zh', scene: 'chat' };
}

/** 写 benchmark 配置并返回绝对路径；dataset 路径相对配置文件目录。 */
async function writeBenchmarkConfig(
  dir: string,
  datasets: ReadonlyArray<Record<string, unknown>>,
  options: { title?: string; json?: string; markdown?: string } = {},
): Promise<string> {
  const configPath = join(dir, 'benchmark.config.json');
  const config = {
    title: options.title ?? 'test benchmark',
    datasets,
    outputs: {
      json: options.json ?? './out/benchmark.json',
      markdown: options.markdown ?? './out/benchmark.md',
    },
  };
  await writeFile(configPath, JSON.stringify(config, null, 2), 'utf8');
  return configPath;
}

/** 读取文件文本。 */
async function readText(path: string): Promise<string> {
  return readFile(path, 'utf8');
}

/** 断言文件不存在。 */
async function expectMissing(path: string): Promise<void> {
  await expect(readText(path)).rejects.toThrow();
}

describe('benchmark --help 与参数错误', () => {
  it('--help 输出用法与选项并退出码 0', async () => {
    const result = await run(['benchmark', '--help']);
    expect(result.code).toBe(0);
    expect(result.output).toContain('用法：remove-ai-feel benchmark');
    expect(result.output).toContain('--config');
    expect(result.output).toContain('--json');
    expect(result.output).toContain('退出码');
    expect(result.errors).toBe('');
  });

  it('未知选项 / 位置参数：退出码 2', async () => {
    const unknown = await run(['benchmark', '--bogus']);
    expect(unknown.code).toBe(2);
    expect(unknown.errors).toContain('参数错误');

    const positional = await run(['benchmark', 'extra.jsonl']);
    expect(positional.code).toBe(2);
    expect(positional.errors).toContain('不接受位置参数');
  });

  it('配置文件不存在：退出码 2 的中文错误', async () => {
    const dir = await createTempDir();
    const result = await run(['benchmark', '--config', join(dir, 'missing.json')]);
    expect(result.code).toBe(2);
    expect(result.errors).toContain('无法读取文件');
    expect(result.errors).toContain('missing.json');
  });
});

describe('benchmark 正常路径', () => {
  it('临时配置：生成 JSON / Markdown / SVG，退出码 0，两次运行字节一致', async () => {
    const dir = await createTempDir();
    await writeCorpus(dir, 'corpus.jsonl', [
      aiRow('a1'),
      aiRow('a2'),
      humanRow('h1'),
      humanRow('h2'),
    ]);
    const configPath = await writeBenchmarkConfig(dir, [
      {
        id: 'deepseek-zh',
        name: 'DeepSeek 中文标注测试集',
        corpus: './corpus.jsonl',
        provider: 'deepseek',
        chart: './assets/chart-deepseek.svg',
      },
    ]);

    const result = await run(['benchmark', '--config', configPath]);
    expect(result.code).toBe(0);
    expect(result.errors).toBe('');
    expect(result.output).toContain('gate 数据集全部达标（1/1），退出码 0');
    expect(result.output).toContain('阈值：PASS');
    expect(result.output).toContain('产物：');

    const jsonPath = join(dir, 'out', 'benchmark.json');
    const markdownPath = join(dir, 'out', 'benchmark.md');
    const chartPath = join(dir, 'assets', 'chart-deepseek.svg');
    const firstJson = await readText(jsonPath);
    const firstMarkdown = await readText(markdownPath);
    const firstChart = await readText(chartPath);

    const parsed = JSON.parse(firstJson) as {
      title: string;
      passed: boolean;
      datasets: Array<{
        id: string;
        total: number;
        accuracy: number;
        recall: number;
        passed: boolean;
      }>;
    };
    expect(parsed.title).toBe('test benchmark');
    expect(parsed.passed).toBe(true);
    expect(parsed.datasets).toHaveLength(1);
    expect(parsed.datasets[0]?.total).toBe(4);
    expect(parsed.datasets[0]?.accuracy).toBe(1);
    expect(parsed.datasets[0]?.recall).toBe(1);
    expect(firstMarkdown).toContain('| 数据集');
    expect(firstMarkdown).toContain('DeepSeek 中文标注测试集');
    expect(firstChart).toContain('<svg');
    expect(firstChart).toContain('DeepSeek 中文标注测试集');

    // 再运行一次：产物字节一致（无时间戳 / 随机数）。
    const second = await run(['benchmark', '--config', configPath]);
    expect(second.code).toBe(0);
    expect(await readText(jsonPath)).toBe(firstJson);
    expect(await readText(markdownPath)).toBe(firstMarkdown);
    expect(await readText(chartPath)).toBe(firstChart);
  });

  it('--json 输出完整报告且不输出人读摘要', async () => {
    const dir = await createTempDir();
    await writeCorpus(dir, 'corpus.jsonl', [aiRow('a1'), humanRow('h1')]);
    const configPath = await writeBenchmarkConfig(dir, [
      { id: 'deepseek-zh', name: '测试集', corpus: './corpus.jsonl', provider: 'deepseek' },
    ]);

    const result = await run(['benchmark', '--config', configPath, '--json']);
    expect(result.code).toBe(0);
    expect(result.errors).toBe('');
    expect(result.output.trimStart().startsWith('{')).toBe(true);
    const parsed = JSON.parse(result.output) as {
      title: string;
      passed: boolean;
      datasets: Array<{ id: string; total: number; confusion: unknown }>;
    };
    expect(parsed.title).toBe('test benchmark');
    expect(parsed.passed).toBe(true);
    expect(parsed.datasets[0]?.total).toBe(2);
    expect(parsed.datasets[0]?.confusion).toBeDefined();
    // 产物仍按配置写出。
    await expect(readText(join(dir, 'out', 'benchmark.json'))).resolves.toContain('deepseek-zh');
  });

  it('阈值未达标：退出码 1 但产物仍写出', async () => {
    const dir = await createTempDir();
    // 2 条 human 文本标成 ai（检测不出）→ recall 0、accuracy 0.5，低于默认门槛。
    await writeCorpus(dir, 'corpus.jsonl', [
      { id: 'a1', text: HUMAN_TEXT, label: 'ai', provider: 'deepseek' },
      { id: 'a2', text: HUMAN_TEXT, label: 'ai', provider: 'deepseek' },
      humanRow('h1'),
      humanRow('h2'),
    ]);
    const configPath = await writeBenchmarkConfig(dir, [
      {
        id: 'deepseek-zh',
        name: '难例测试集',
        corpus: './corpus.jsonl',
        provider: 'deepseek',
        chart: './assets/chart-deepseek.svg',
      },
    ]);

    const result = await run(['benchmark', '--config', configPath]);
    expect(result.code).toBe(1);
    expect(result.errors).toBe('');
    expect(result.output).toContain('gate 数据集未全部达标（0/1 达标，退出码 1）');
    expect(result.output).toContain('阈值：FAIL');

    const parsed = JSON.parse(await readText(join(dir, 'out', 'benchmark.json'))) as {
      passed: boolean;
      datasets: Array<{ passed: boolean; recall: number }>;
    };
    expect(parsed.passed).toBe(false);
    expect(parsed.datasets[0]?.passed).toBe(false);
    expect(parsed.datasets[0]?.recall).toBe(0);
    // 失败仍写全部产物。
    await expect(readText(join(dir, 'out', 'benchmark.md'))).resolves.toContain('FAIL');
    await expect(readText(join(dir, 'assets', 'chart-deepseek.svg'))).resolves.toContain('FAIL');
  });

  it('多数据集 + 多 provider：逐个评测，仅 chart 配置的数据集出图', async () => {
    const dir = await createTempDir();
    await writeCorpus(dir, 'corpus-deepseek.jsonl', [aiRow('d1'), humanRow('d2')]);
    await writeCorpus(dir, 'corpus-chatgpt.jsonl', [
      { id: 'c1', text: AI_TEXT, label: 'ai', provider: 'chatgpt', language: 'zh' },
      { id: 'c2', text: HUMAN_TEXT, label: 'human', provider: 'chatgpt', language: 'zh' },
    ]);
    const configPath = await writeBenchmarkConfig(dir, [
      {
        id: 'deepseek-zh',
        name: 'DeepSeek 测试集',
        corpus: './corpus-deepseek.jsonl',
        provider: 'deepseek',
        chart: './assets/chart-deepseek.svg',
      },
      {
        id: 'chatgpt-zh',
        name: 'ChatGPT 测试集',
        corpus: './corpus-chatgpt.jsonl',
        provider: 'chatgpt',
      },
    ]);

    const result = await run(['benchmark', '--config', configPath, '--json']);
    expect(result.code).toBe(0);
    const parsed = JSON.parse(result.output) as {
      datasets: Array<{ id: string; provider: string; total: number }>;
    };
    expect(parsed.datasets.map((dataset) => dataset.id)).toEqual(['deepseek-zh', 'chatgpt-zh']);
    expect(parsed.datasets.map((dataset) => dataset.provider)).toEqual(['deepseek', 'chatgpt']);
    await expect(readText(join(dir, 'assets', 'chart-deepseek.svg'))).resolves.toContain('<svg');
    // 未配置 chart 的 chatgpt 数据集不出图。
    await expectMissing(join(dir, 'assets', 'eval-chatgpt.svg'));
  });

  it('report-only 数据集不影响总体判定与退出码，且配置 chart 时仍出图', async () => {
    const dir = await createTempDir();
    await writeCorpus(dir, 'gate.jsonl', [aiRow('g1'), humanRow('g2')]);
    // 外部集：human 文本标成 ai → accuracy 0.5、recall 0，默认阈值不达标。
    await writeCorpus(dir, 'external.jsonl', [
      { id: 'e1', text: HUMAN_TEXT, label: 'ai', provider: 'deepseek' },
      { id: 'e2', text: HUMAN_TEXT, label: 'human', provider: 'deepseek' },
    ]);
    const configPath = await writeBenchmarkConfig(dir, [
      { id: 'gate-pass', name: 'gate 数据集', corpus: './gate.jsonl', provider: 'deepseek' },
      {
        id: 'external-report-only',
        name: '外部 report-only 数据集',
        corpus: './external.jsonl',
        provider: 'deepseek',
        gate: false,
        chart: './assets/report-only.svg',
      },
    ]);

    const jsonRun = await run(['benchmark', '--config', configPath, '--json']);
    expect(jsonRun.code).toBe(0);
    const parsed = JSON.parse(jsonRun.output) as {
      passed: boolean;
      datasets: Array<{
        id: string;
        gate: boolean;
        reportOnly: boolean;
        passed: boolean;
        accuracy: number;
        recall: number;
      }>;
    };
    expect(parsed.passed).toBe(true);
    expect(parsed.datasets[0]).toMatchObject({ id: 'gate-pass', gate: true, reportOnly: false });
    expect(parsed.datasets[1]).toMatchObject({
      id: 'external-report-only',
      gate: false,
      reportOnly: true,
      passed: false,
      accuracy: 0.5,
      recall: 0,
    });

    const textRun = await run(['benchmark', '--config', configPath]);
    expect(textRun.code).toBe(0);
    expect(textRun.output).toContain('[report-only]');
    expect(textRun.output).toContain('阈值：FAIL');
    expect(textRun.output).toContain('report-only，不影响退出码');
    expect(textRun.output).toContain('report-only 数据集 1 个仅报告（未达标 1 个，不影响退出码）');

    // report-only 数据集配置 chart 时仍生成图，并在图上标注 report-only。
    const chart = await readText(join(dir, 'assets', 'report-only.svg'));
    expect(chart).toContain('<svg');
    expect(chart).toContain('report-only（不参与总体判定）');

    const markdown = await readText(join(dir, 'out', 'benchmark.md'));
    expect(markdown).toContain('| 用途');
    expect(markdown).toContain('- 用途：report-only（仅报告 / 交叉验证，不参与总体判定与退出码）');
    expect(markdown).toContain('report-only 数据集仅报告');
  });

  it('gate 数据集未达标仍退出码 1（report-only 达标不能豁免）', async () => {
    const dir = await createTempDir();
    // gate 数据集不达标：human 文本标成 ai → recall 0、accuracy 0.5。
    await writeCorpus(dir, 'gate-fail.jsonl', [
      { id: 'g1', text: HUMAN_TEXT, label: 'ai', provider: 'deepseek' },
      { id: 'g2', text: HUMAN_TEXT, label: 'human', provider: 'deepseek' },
    ]);
    await writeCorpus(dir, 'report-pass.jsonl', [aiRow('r1'), humanRow('r2')]);
    const configPath = await writeBenchmarkConfig(dir, [
      {
        id: 'gate-fail',
        name: '未达标 gate 数据集',
        corpus: './gate-fail.jsonl',
        provider: 'deepseek',
      },
      {
        id: 'report-pass',
        name: '达标 report-only 数据集',
        corpus: './report-pass.jsonl',
        provider: 'deepseek',
        gate: false,
      },
    ]);

    const result = await run(['benchmark', '--config', configPath]);
    expect(result.code).toBe(1);
    expect(result.output).toContain('gate 数据集未全部达标（0/1 达标，退出码 1）');
    const parsed = JSON.parse(await readText(join(dir, 'out', 'benchmark.json'))) as {
      passed: boolean;
      datasets: Array<{ gate: boolean; passed: boolean }>;
    };
    expect(parsed.passed).toBe(false);
    expect(parsed.datasets[0]?.passed).toBe(false);
    expect(parsed.datasets[1]?.gate).toBe(false);
    expect(await readText(join(dir, 'out', 'benchmark.md'))).toContain(
      'gate 数据集存在未达标项（0/1 达标）',
    );
  });
});

describe('benchmark 错误路径（不写 partial 产物）', () => {
  it('配置文件 JSON 非法 / 缺 datasets：退出码 2 且不写产物', async () => {
    const dir = await createTempDir();
    const invalidPath = join(dir, 'invalid.config.json');
    await writeFile(invalidPath, '{ bad json', 'utf8');
    const invalid = await run(['benchmark', '--config', invalidPath]);
    expect(invalid.code).toBe(2);
    expect(invalid.errors).toContain('不是合法 JSON');
    await expectMissing(join(dir, 'out', 'benchmark.json'));

    const noDatasetsPath = join(dir, 'no-datasets.config.json');
    await writeFile(
      noDatasetsPath,
      JSON.stringify({
        title: 'x',
        outputs: { json: './out/benchmark.json', markdown: './out/benchmark.md' },
      }),
      'utf8',
    );
    const noDatasets = await run(['benchmark', '--config', noDatasetsPath]);
    expect(noDatasets.code).toBe(2);
    expect(noDatasets.errors).toContain('datasets 必须是非空数组');
    await expectMissing(join(dir, 'out', 'benchmark.json'));
  });

  it('语料为空 / 非法 JSON / id 重复：退出码 2 且不写产物', async () => {
    const dir = await createTempDir();
    const cases: Array<{ name: string; expected: string }> = [
      { name: 'empty.jsonl', expected: '语料为空' },
      { name: 'bad.jsonl', expected: '不是合法 JSON' },
    ];
    for (const { name, expected } of cases) {
      const corpusPath = join(dir, name);
      if (name === 'empty.jsonl') {
        await writeFile(corpusPath, '   \n', 'utf8');
      } else {
        await writeFile(corpusPath, '{"id":"a","text":"x","label":"ai"}\nnot-json\n', 'utf8');
      }
      const outputName = `out-${name.split('.')[0] ?? 'case'}`;
      const configPath = await writeBenchmarkConfig(
        dir,
        [{ id: 'x', name: 'x', corpus: `./${name}`, provider: 'deepseek' }],
        {
          json: `./${outputName}/benchmark.json`,
          markdown: `./${outputName}/benchmark.md`,
        },
      );
      const result = await run(['benchmark', '--config', configPath]);
      expect(result.code).toBe(2);
      expect(result.errors).toContain(expected);
      await expectMissing(join(dir, outputName, 'benchmark.json'));
    }

    const duplicateCorpus = join(dir, 'duplicate.jsonl');
    await writeFile(
      duplicateCorpus,
      '{"id":"dup","text":"x","label":"ai"}\n{"id":"dup","text":"y","label":"human"}\n',
      'utf8',
    );
    const duplicateConfig = await writeBenchmarkConfig(dir, [
      { id: 'x', name: 'x', corpus: './duplicate.jsonl', provider: 'deepseek' },
    ]);
    const duplicate = await run(['benchmark', '--config', duplicateConfig]);
    expect(duplicate.code).toBe(2);
    expect(duplicate.errors).toContain('id 重复');
    await expectMissing(join(dir, 'out', 'benchmark.json'));
  });

  it('多数据集任一语料失败：整体退出码 2，不写 partial 产物', async () => {
    const dir = await createTempDir();
    await writeCorpus(dir, 'good.jsonl', [aiRow('a1'), humanRow('h1')]);
    const configPath = await writeBenchmarkConfig(
      dir,
      [
        {
          id: 'first',
          name: '第一个数据集',
          corpus: './good.jsonl',
          provider: 'deepseek',
          chart: './assets/first.svg',
        },
        {
          id: 'second',
          name: '第二个数据集',
          corpus: './missing.jsonl',
          provider: 'chatgpt',
        },
      ],
      { json: './out/benchmark.json', markdown: './out/benchmark.md' },
    );

    const result = await run(['benchmark', '--config', configPath]);
    expect(result.code).toBe(2);
    expect(result.errors).toContain('无法读取文件');
    expect(result.errors).toContain('missing.jsonl');
    // 整体失败：JSON / Markdown / 第一个数据集的图表都不应写出。
    await expectMissing(join(dir, 'out', 'benchmark.json'));
    await expectMissing(join(dir, 'out', 'benchmark.md'));
    await expectMissing(join(dir, 'assets', 'first.svg'));
  });

  it('输出目录不可写：退出码 2 的中文错误', async () => {
    const dir = await createTempDir();
    await writeCorpus(dir, 'corpus.jsonl', [aiRow('a1'), humanRow('h1')]);
    // 用普通文件占住 blocked 目录位置，使写盘时 mkdir 失败。
    await writeFile(join(dir, 'blocked'), 'x', 'utf8');
    const configPath = await writeBenchmarkConfig(
      dir,
      [{ id: 'x', name: 'x', corpus: './corpus.jsonl', provider: 'deepseek' }],
      { json: './blocked/benchmark.json' },
    );
    const result = await run(['benchmark', '--config', configPath]);
    expect(result.code).toBe(2);
    expect(result.errors).toContain('无法写入产物');
    await expectMissing(join(dir, 'out', 'benchmark.md'));
  });
});
