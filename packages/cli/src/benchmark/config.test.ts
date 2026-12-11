/**
 * benchmark 配置测试：合法配置解析、相对路径基准、严格校验错误路径与真实配置可加载。
 *
 * 全部使用临时目录 / 仓库只读引用，不写仓库内文件。
 */

import { access, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { CliError } from '../errors.ts';
import { DEFAULT_BENCHMARK_THRESHOLDS, loadBenchmarkConfig, resolveThresholds } from './config.ts';

/** 仓库根目录（本测试位于 packages/cli/src/benchmark）。 */
const REPO_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));

/** 已创建的临时目录，测试结束后统一清理。 */
const createdDirs: string[] = [];

afterEach(async () => {
  for (const dir of createdDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

/** 创建临时目录。 */
async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'raf-bench-config-'));
  createdDirs.push(dir);
  return dir;
}

/** 在目录中写文件并返回绝对路径。 */
async function writeFileIn(dir: string, name: string, content: string): Promise<string> {
  const path = join(dir, name);
  await writeFile(path, content, 'utf8');
  return path;
}

/** 最小合法配置（相对路径以配置文件所在目录解析）。 */
function minimalConfig(): Record<string, unknown> {
  return {
    title: 'test benchmark',
    datasets: [
      {
        id: 'deepseek-zh',
        name: '测试集',
        corpus: './corpus.jsonl',
        provider: 'deepseek',
        chart: './chart.svg',
      },
    ],
    outputs: { json: './out/benchmark.json', markdown: './out/benchmark.md' },
  };
}

/** 断言调用抛出退出码 2 且消息命中正则的中文 CliError。 */
async function expectCliError(action: () => Promise<unknown>, expected: RegExp): Promise<void> {
  let caught: unknown;
  try {
    await action();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(CliError);
  const cliError = caught as CliError;
  expect(cliError.exitCode).toBe(2);
  expect(cliError.message).toMatch(expected);
}

describe('loadBenchmarkConfig', () => {
  it('加载合法配置：相对路径以配置文件目录解析为绝对路径', async () => {
    const dir = await createTempDir();
    const configPath = await writeFileIn(
      dir,
      'benchmark.config.json',
      JSON.stringify(minimalConfig()),
    );
    const config = await loadBenchmarkConfig(configPath);

    expect(config.title).toBe('test benchmark');
    expect(config.configPath).toBe(configPath);
    expect(config.configDir).toBe(dir);
    expect(config.datasets).toHaveLength(1);
    const dataset = config.datasets[0];
    expect(dataset?.id).toBe('deepseek-zh');
    expect(dataset?.corpus).toBe(join(dir, 'corpus.jsonl'));
    expect(dataset?.chart).toBe(join(dir, 'chart.svg'));
    expect(dataset?.provider).toBe('deepseek');
    expect(dataset?.gate).toBe(true);
    expect(dataset?.thresholds).toBeUndefined();
    expect(config.outputs.json).toBe(join(dir, 'out', 'benchmark.json'));
    expect(config.outputs.markdown).toBe(join(dir, 'out', 'benchmark.md'));
  });

  it('绝对路径原样保留，阈值与默认值合并', async () => {
    const dir = await createTempDir();
    const absoluteCorpus = join(dir, 'elsewhere', 'corpus.jsonl');
    const config = minimalConfig();
    const datasets = config.datasets as Array<Record<string, unknown>>;
    datasets[0] = {
      ...datasets[0],
      corpus: absoluteCorpus,
      chart: join(dir, 'elsewhere', 'chart.svg'),
      thresholds: { minAccuracy: 0.95, maxFalsePositiveRate: 0.1 },
    };
    const configPath = await writeFileIn(dir, 'benchmark.config.json', JSON.stringify(config));
    const loaded = await loadBenchmarkConfig(configPath);

    expect(loaded.datasets[0]?.corpus).toBe(absoluteCorpus);
    expect(loaded.datasets[0]?.thresholds).toEqual({
      minAccuracy: 0.95,
      minRecall: DEFAULT_BENCHMARK_THRESHOLDS.minRecall,
      maxFalsePositiveRate: 0.1,
    });
    expect(loaded.outputs.json).toBe(join(dir, 'out', 'benchmark.json'));
  });

  it('配置文件不存在：退出码 2 的中文错误', async () => {
    const dir = await createTempDir();
    await expectCliError(
      () => loadBenchmarkConfig(join(dir, 'missing.config.json')),
      /无法读取文件/u,
    );
  });

  it('非法 JSON：退出码 2 并提示不是合法 JSON', async () => {
    const dir = await createTempDir();
    const configPath = await writeFileIn(dir, 'benchmark.config.json', '{ not json');
    await expectCliError(() => loadBenchmarkConfig(configPath), /不是合法 JSON/u);
  });

  it('根节点不是对象 / 缺少 title / 未知字段：退出码 2', async () => {
    const dir = await createTempDir();

    const arrayPath = await writeFileIn(dir, 'array.json', '[]');
    await expectCliError(() => loadBenchmarkConfig(arrayPath), /根节点必须是 JSON 对象/u);

    const noTitle = minimalConfig();
    delete noTitle.title;
    const noTitlePath = await writeFileIn(dir, 'no-title.json', JSON.stringify(noTitle));
    await expectCliError(() => loadBenchmarkConfig(noTitlePath), /title 必须是非空字符串/u);

    const unknownField = { ...minimalConfig(), extra: true };
    const unknownPath = await writeFileIn(dir, 'unknown.json', JSON.stringify(unknownField));
    await expectCliError(() => loadBenchmarkConfig(unknownPath), /未知字段 "extra"/u);
  });

  it('datasets 缺失 / 为空 / 不是数组：退出码 2', async () => {
    const dir = await createTempDir();
    for (const [name, datasets] of [
      ['missing-datasets.json', undefined],
      ['empty-datasets.json', []],
      ['object-datasets.json', {}],
    ] as const) {
      const config = { ...minimalConfig(), datasets };
      if (datasets === undefined) delete (config as Record<string, unknown>).datasets;
      const configPath = await writeFileIn(dir, name, JSON.stringify(config));
      await expectCliError(() => loadBenchmarkConfig(configPath), /datasets 必须是非空数组/u);
    }
  });

  it('数据集缺 corpus / provider 或含未知字段：退出码 2', async () => {
    const dir = await createTempDir();
    const baseDataset = {
      id: 'x',
      name: 'x',
      corpus: './corpus.jsonl',
      provider: 'deepseek',
    };

    const cases: Array<[string, Record<string, unknown>, RegExp]> = [
      [
        'no-corpus.json',
        { ...baseDataset, corpus: undefined },
        /datasets\[0\]\.corpus 必须是非空字符串/u,
      ],
      [
        'no-provider.json',
        { ...baseDataset, provider: undefined },
        /datasets\[0\]\.provider 非法/u,
      ],
      [
        'unknown-dataset-field.json',
        { ...baseDataset, unknown: 1 },
        /datasets\[0\] 含未知字段 "unknown"/u,
      ],
    ];
    for (const [name, dataset, expected] of cases) {
      const config = { ...minimalConfig(), datasets: [dataset] };
      const configPath = await writeFileIn(dir, name, JSON.stringify(config));
      await expectCliError(() => loadBenchmarkConfig(configPath), expected);
    }
  });

  it('gate 缺省为 true；显式 false 归一为 report-only；非布尔值退出码 2', async () => {
    const dir = await createTempDir();
    const dataset = {
      id: 'x',
      name: 'x',
      corpus: './corpus.jsonl',
      provider: 'deepseek',
    };

    const reportOnlyPath = await writeFileIn(
      dir,
      'report-only.json',
      JSON.stringify({
        ...minimalConfig(),
        datasets: [{ ...dataset, gate: false }],
      }),
    );
    const reportOnly = await loadBenchmarkConfig(reportOnlyPath);
    expect(reportOnly.datasets[0]?.gate).toBe(false);

    const gateTruePath = await writeFileIn(
      dir,
      'gate-true.json',
      JSON.stringify({
        ...minimalConfig(),
        datasets: [{ ...dataset, gate: true }],
      }),
    );
    expect((await loadBenchmarkConfig(gateTruePath)).datasets[0]?.gate).toBe(true);

    const invalidPath = await writeFileIn(
      dir,
      'bad-gate.json',
      JSON.stringify({
        ...minimalConfig(),
        datasets: [{ ...dataset, gate: 'no' }],
      }),
    );
    await expectCliError(() => loadBenchmarkConfig(invalidPath), /gate 必须是布尔值/u);
  });

  it('provider / 阈值 / outputs / chart 非法：退出码 2', async () => {
    const dir = await createTempDir();
    const dataset = {
      id: 'x',
      name: 'x',
      corpus: './corpus.jsonl',
      provider: 'deepseek',
    };

    const cases: Array<[string, unknown, RegExp]> = [
      [
        'bad-provider.json',
        { ...minimalConfig(), datasets: [{ ...dataset, provider: 'gemini' }] },
        /provider 非法/u,
      ],
      [
        'bad-threshold-range.json',
        { ...minimalConfig(), datasets: [{ ...dataset, thresholds: { minAccuracy: 1.5 } }] },
        /minAccuracy 必须是 0–1 之间的数字/u,
      ],
      [
        'bad-threshold-type.json',
        {
          ...minimalConfig(),
          datasets: [{ ...dataset, thresholds: { maxFalsePositiveRate: '20%' } }],
        },
        /maxFalsePositiveRate 必须是 0–1 之间的数字/u,
      ],
      [
        'unknown-threshold.json',
        { ...minimalConfig(), datasets: [{ ...dataset, thresholds: { minPrecision: 0.9 } }] },
        /thresholds 含未知字段 "minPrecision"/u,
      ],
      [
        'bad-outputs.json',
        { ...minimalConfig(), outputs: { json: './out/a.json' } },
        /outputs\.markdown 必须是非空字符串/u,
      ],
      [
        'unknown-outputs.json',
        { ...minimalConfig(), outputs: { json: './a.json', markdown: './a.md', chart: './x' } },
        /outputs 含未知字段 "chart"/u,
      ],
      [
        'blank-chart.json',
        { ...minimalConfig(), datasets: [{ ...dataset, chart: '  ' }] },
        /datasets\[0\]\.chart 必须是非空字符串/u,
      ],
    ];
    for (const [name, config, expected] of cases) {
      const configPath = await writeFileIn(dir, name, JSON.stringify(config));
      await expectCliError(() => loadBenchmarkConfig(configPath), expected);
    }
  });

  it('重复数据集 id：退出码 2', async () => {
    const dir = await createTempDir();
    const config = minimalConfig();
    config.datasets = [
      { id: 'dup', name: 'a', corpus: './a.jsonl', provider: 'deepseek' },
      { id: 'dup', name: 'b', corpus: './b.jsonl', provider: 'chatgpt' },
    ];
    const configPath = await writeFileIn(dir, 'dup.json', JSON.stringify(config));
    await expectCliError(() => loadBenchmarkConfig(configPath), /id 重复（dup）/u);
  });

  it('仓库真实配置可加载，引用的语料文件存在、图表与产物指向预期目录', async () => {
    const config = await loadBenchmarkConfig(join(REPO_ROOT, 'eval/benchmark.config.json'));
    expect(config.title.length).toBeGreaterThan(0);
    expect(config.datasets.length).toBeGreaterThanOrEqual(1);
    // 产物与图表父目录应存在（写盘时还会自动创建缺失目录）。
    await expect(access(dirname(config.outputs.json))).resolves.toBeUndefined();
    await expect(access(dirname(config.outputs.markdown))).resolves.toBeUndefined();

    for (const dataset of config.datasets) {
      await expect(access(dataset.corpus)).resolves.toBeUndefined();
      expect(dataset.corpus.includes('tests/fixtures/corpus/')).toBe(true);
      if (dataset.chart !== undefined) {
        expect(dataset.chart.includes('docs/assets/')).toBe(true);
        await expect(access(dirname(dataset.chart))).resolves.toBeUndefined();
      }
    }
    expect(config.outputs.json.endsWith('reports/benchmark.json')).toBe(true);
    expect(config.outputs.markdown.endsWith('reports/benchmark.md')).toBe(true);

    const byId = new Map(config.datasets.map((dataset) => [dataset.id, dataset]));
    const real = byId.get('deepseek-real');
    expect(real?.gate).toBe(true);
    expect(real?.thresholds).toEqual({
      minAccuracy: 0.55,
      minRecall: 0.2,
      maxFalsePositiveRate: 0.1,
    });
    expect(
      real?.corpus.endsWith(
        'tests/fixtures/corpus/real/deepseek/deepseek-real-vs-generic-human.jsonl',
      ),
    ).toBe(true);
    expect(real?.chart?.endsWith('docs/assets/eval-deepseek-real.svg')).toBe(true);

    const large = byId.get('deepseek-real-large');
    expect(large?.provider).toBe('deepseek');
    expect(large?.gate).toBe(false);
    expect(large?.chart).toBeUndefined();
    expect(large?.thresholds).toBeUndefined();
    expect(
      large?.corpus.endsWith(
        'tests/fixtures/corpus/real/deepseek/deepseek-real-large-vs-generic-human.jsonl',
      ),
    ).toBe(true);

    const external = byId.get('chatgpt-hc3');
    expect(external?.gate).toBe(false);
    expect(external?.chart).toBeUndefined();
    expect(
      external?.corpus.endsWith('tests/fixtures/corpus/external/chatgpt/hc3-zh-sample.jsonl'),
    ).toBe(true);
  });
});

describe('resolveThresholds', () => {
  it('缺省或部分覆盖时合并默认阈值', () => {
    expect(resolveThresholds(undefined)).toEqual({ ...DEFAULT_BENCHMARK_THRESHOLDS });
    expect(
      resolveThresholds({ minAccuracy: 0.9, minRecall: 0.7, maxFalsePositiveRate: 0.3 }),
    ).toEqual({ minAccuracy: 0.9, minRecall: 0.7, maxFalsePositiveRate: 0.3 });
  });
});
