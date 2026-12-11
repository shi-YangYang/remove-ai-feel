/**
 * benchmark 报告产物测试：JSON / Markdown 结构、Prettier 可校验格式、写盘（含错误路径）
 * 与两次生成字节一致。
 *
 * 写盘测试全部使用临时目录，绝不写仓库内被跟踪文件。
 */

import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CliError } from '../errors.ts';
import type { CorpusSample } from '../io.ts';
import type { BenchmarkConfig, BenchmarkDatasetConfig } from './config.ts';
import { evaluateDataset } from './metrics.ts';
import type { BenchmarkDatasetResult } from './metrics.ts';
import { renderBenchmarkChart } from './chart.ts';
import {
  buildBenchmarkReport,
  renderBenchmarkJson,
  renderBenchmarkMarkdown,
  writeBenchmarkArtifacts,
} from './report.ts';
import type { BenchmarkReport } from './report.ts';

/** 已创建的临时目录，测试结束后统一清理。 */
const createdDirs: string[] = [];

afterEach(async () => {
  for (const dir of createdDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

/** 创建临时目录。 */
async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'raf-bench-report-'));
  createdDirs.push(dir);
  return dir;
}

/** 构造语料样本。 */
function makeSamples(): CorpusSample[] {
  return [
    {
      id: 'a1',
      text: '总的来说，这不是一段普通的对话，而是充满温度的交流。首先我们需要理解，其次需要感受。',
      label: 'ai',
      language: 'zh',
      scene: 'chat',
    },
    {
      id: 'a2',
      text: '行 那明天下午吧 我看看时间再回你',
      label: 'ai',
      language: 'zh',
      scene: 'chat',
    },
    {
      id: 'h1',
      text: "In conclusion, it's not just a tool, it's a journey. I hope this helps!",
      label: 'human',
      language: 'en',
      scene: 'reply',
    },
    {
      id: 'h2',
      text: '行 那明天下午吧 我看看时间再回你',
      label: 'human',
      language: 'zh',
      scene: 'chat',
    },
  ];
}

/** 构造一份结果（走真实检测器，指标为 4 条样本的真实值）。 */
function makeResult(id: string, name: string): BenchmarkDatasetResult {
  return evaluateDataset(makeSamples(), {
    id,
    name,
    corpus: '/tmp/raf-report-test-corpus.jsonl',
    provider: 'deepseek',
    gate: true,
  });
}

/** 构造报告（4 条样本：TP/FN/FP/TN 各 1 → accuracy 0.5）。 */
function makeReport(): BenchmarkReport {
  return buildBenchmarkReport('remove-ai-feel detection benchmark', [
    makeResult('deepseek-zh', 'DeepSeek 中文标注测试集'),
  ]);
}

/** 构造写盘用配置。 */
function makeConfig(dir: string): BenchmarkConfig {
  return {
    title: 'remove-ai-feel detection benchmark',
    datasets: [
      {
        id: 'deepseek-zh',
        name: 'DeepSeek 中文标注测试集',
        corpus: join(dir, 'corpus.jsonl'),
        provider: 'deepseek',
        gate: true,
        chart: join(dir, 'assets', 'chart-deepseek.svg'),
      },
    ],
    outputs: {
      json: join(dir, 'reports', 'benchmark.json'),
      markdown: join(dir, 'reports', 'benchmark.md'),
    },
    configDir: dir,
    configPath: join(dir, 'benchmark.config.json'),
  };
}

describe('renderBenchmarkJson', () => {
  it('输出结构完整、可解析、数字数组单行且不含运行环境路径', () => {
    const report = makeReport();
    const text = renderBenchmarkJson(report);
    const parsed = JSON.parse(text) as {
      title: string;
      passed: boolean;
      datasets: Array<{
        id: string;
        gate: boolean;
        reportOnly: boolean;
        total: number;
        accuracy: number;
        confusion: unknown;
        scoreDistribution: { bins: number[]; ai: number[]; human: number[] };
        byScene: Record<string, unknown>;
        byLanguage: Record<string, unknown>;
        thresholds: Record<string, number>;
        passed: boolean;
      }>;
    };

    expect(parsed.title).toBe('remove-ai-feel detection benchmark');
    expect(parsed.passed).toBe(false);
    expect(parsed.datasets).toHaveLength(1);
    const dataset = parsed.datasets[0];
    expect(dataset?.id).toBe('deepseek-zh');
    expect(dataset?.gate).toBe(true);
    expect(dataset?.reportOnly).toBe(false);
    expect(dataset?.total).toBe(4);
    expect(dataset?.accuracy).toBe(0.5);
    expect(dataset?.confusion).toEqual({
      ai: { human: 1, mild: 0, ai: 1 },
      human: { human: 1, mild: 0, ai: 1 },
    });
    expect(dataset?.scoreDistribution.bins).toHaveLength(10);
    expect(Object.keys(dataset?.byScene ?? {})).toEqual(['chat', 'reply']);
    expect(Object.keys(dataset?.byLanguage ?? {})).toEqual(['en', 'zh']);
    expect(dataset?.thresholds).toEqual({
      minAccuracy: 0.85,
      minRecall: 0.8,
      maxFalsePositiveRate: 0.2,
    });
    // Prettier 兼容：10 项数字数组收成单行（否则 pnpm format:check 会失败）。
    expect(text).toContain('"bins": [0, 10, 20, 30, 40, 50, 60, 70, 80, 90]');
    expect(text.trimEnd().endsWith('}')).toBe(true);
    // 不写时间戳 / 绝对路径，保证跨机器可复现。
    expect(/\d{4}-\d{2}-\d{2}T/u.test(text)).toBe(false);
    expect(text.includes(tmpdir())).toBe(false);
    expect(text.includes('/Users/')).toBe(false);
  });

  it('同一报告两次生成字节一致', () => {
    expect(renderBenchmarkJson(makeReport())).toBe(renderBenchmarkJson(makeReport()));
  });
});

describe('renderBenchmarkMarkdown', () => {
  it('包含摘要表、数据集说明、指标、混淆矩阵、分组与阈值判定', () => {
    const markdown = renderBenchmarkMarkdown(makeReport());
    expect(markdown).toContain('# remove-ai-feel detection benchmark');
    expect(markdown).toContain('## 摘要');
    expect(markdown).toContain('| 数据集');
    expect(markdown).toContain('| 用途');
    expect(markdown).toContain('DeepSeek 中文标注测试集');
    expect(markdown).toContain('## 数据集 1：DeepSeek 中文标注测试集');
    expect(markdown).toContain('- id：`deepseek-zh`');
    expect(markdown).toContain('- provider：deepseek');
    expect(markdown).toContain('- 用途：gate（参与总体判定与退出码）');
    expect(markdown).toContain('### 指标');
    expect(markdown).toContain('| 指标');
    expect(markdown).toContain('### 混淆矩阵');
    expect(markdown).toMatch(/\| 标注 \\ 判定 \| human \| mild \| ai\s+\|/u);
    expect(markdown).toContain('### 按场景分组');
    expect(markdown).toContain('| chat');
    expect(markdown).toContain('### 按语言分组');
    expect(markdown).toContain('### 阈值判定');
    expect(markdown).toContain('FAIL');
    expect(markdown).toContain('准确率 50.00% 低于门槛 ≥ 85.00%');
    expect(markdown).toContain('## 复现');
    expect(markdown).toContain('pnpm benchmark');
    expect(markdown.trimEnd().endsWith('（产物仍写出）。')).toBe(true);
  });

  it('全部达标时显示 PASS 与规模提示', () => {
    const samples: CorpusSample[] = [
      {
        id: 'a1',
        text: '总的来说，这不是一段普通的对话，而是充满温度的交流。',
        label: 'ai',
      },
      { id: 'h1', text: '行 那明天下午吧 我看看时间再回你', label: 'human' },
    ];
    const result = evaluateDataset(samples, {
      id: 'x',
      name: '小样本',
      corpus: '/tmp/x.jsonl',
      provider: 'deepseek',
      gate: true,
    });
    const markdown = renderBenchmarkMarkdown(buildBenchmarkReport('benchmark', [result]));
    expect(markdown).toContain('1 个 gate 数据集全部达标（1/1）');
    expect(markdown).toContain('- PASS：');
    expect(markdown).toContain('当前样本 2 条');
  });

  it('report-only 未达标不参与总体判定；gate 未达标才使 passed=false', () => {
    const easySamples: CorpusSample[] = [
      {
        id: 'a1',
        text: '总的来说，这不是一段普通的对话，而是充满温度的交流。',
        label: 'ai',
      },
      { id: 'h1', text: '行 那明天下午吧 我看看时间再回你', label: 'human' },
    ];
    const hardSamples: CorpusSample[] = [
      { id: 'a2', text: '行 那明天下午吧 我看看时间再回你', label: 'ai' },
      { id: 'h2', text: '行 那明天下午吧 我看看时间再回你', label: 'human' },
    ];
    const makeDataset = (id: string, gate: boolean): BenchmarkDatasetConfig => ({
      id,
      name: id,
      corpus: '/tmp/x.jsonl',
      provider: 'deepseek',
      gate,
    });

    const gatePass = evaluateDataset(easySamples, makeDataset('gate-pass', true));
    const reportOnlyFail = evaluateDataset(hardSamples, makeDataset('report-only-fail', false));
    const report = buildBenchmarkReport('benchmark', [gatePass, reportOnlyFail]);
    expect(gatePass.passed).toBe(true);
    expect(reportOnlyFail.passed).toBe(false);
    expect(report.passed).toBe(true);
    const markdown = renderBenchmarkMarkdown(report);
    expect(markdown).toContain('1 个 gate 数据集全部达标（1/1）');
    expect(markdown).toContain('report-only 数据集仅报告');
    expect(markdown).toContain('- 用途：report-only（仅报告 / 交叉验证，不参与总体判定与退出码）');
    expect(markdown).toContain(
      '- report-only：仅用于交叉验证 / 限制记录，不参与总体判定与退出码。',
    );

    const gateFail = evaluateDataset(hardSamples, makeDataset('gate-fail', true));
    const reportOnlyPass = evaluateDataset(easySamples, makeDataset('report-only-pass', false));
    const failedReport = buildBenchmarkReport('benchmark', [gateFail, reportOnlyPass]);
    expect(failedReport.passed).toBe(false);
    expect(renderBenchmarkMarkdown(failedReport)).toContain('gate 数据集存在未达标项（0/1 达标）');
  });

  it('全部为 report-only 时总体判定视为通过', () => {
    const result = makeResult('external', '外部集');
    const reportOnly: BenchmarkDatasetResult = { ...result, gate: false, reportOnly: true };
    const report = buildBenchmarkReport('benchmark', [reportOnly]);
    expect(report.passed).toBe(true);
    expect(renderBenchmarkMarkdown(report)).toContain('没有 gate 数据集');
  });

  it('同一报告两次生成字节一致', () => {
    expect(renderBenchmarkMarkdown(makeReport())).toBe(renderBenchmarkMarkdown(makeReport()));
  });
});

describe('writeBenchmarkArtifacts', () => {
  it('自动创建目录并写出 JSON / Markdown / SVG，内容与渲染函数一致', async () => {
    const dir = await createTempDir();
    const config = makeConfig(dir);
    const report = makeReport();
    const paths = await writeBenchmarkArtifacts(config, report);

    expect(paths.json).toBe(config.outputs.json);
    expect(paths.markdown).toBe(config.outputs.markdown);
    expect(paths.charts).toEqual([join(dir, 'assets', 'chart-deepseek.svg')]);

    await expect(access(paths.json)).resolves.toBeUndefined();
    await expect(access(paths.markdown)).resolves.toBeUndefined();
    await expect(access(paths.charts[0] ?? '')).resolves.toBeUndefined();

    expect(await readFile(paths.json, 'utf8')).toBe(renderBenchmarkJson(report));
    expect(await readFile(paths.markdown, 'utf8')).toBe(renderBenchmarkMarkdown(report));
    expect(await readFile(paths.charts[0] ?? '', 'utf8')).toBe(
      renderBenchmarkChart(report.datasets[0] as BenchmarkDatasetResult, {
        title: config.title,
        command: 'pnpm benchmark',
      }),
    );

    // 再写一次：字节一致（确定性）。
    const firstJson = await readFile(paths.json, 'utf8');
    const firstMarkdown = await readFile(paths.markdown, 'utf8');
    const firstChart = await readFile(paths.charts[0] ?? '', 'utf8');
    await writeBenchmarkArtifacts(config, report);
    expect(await readFile(paths.json, 'utf8')).toBe(firstJson);
    expect(await readFile(paths.markdown, 'utf8')).toBe(firstMarkdown);
    expect(await readFile(paths.charts[0] ?? '', 'utf8')).toBe(firstChart);
  });

  it('未配置 chart 的数据集不生成结果图', async () => {
    const dir = await createTempDir();
    const config = makeConfig(dir);
    config.datasets[0] = {
      ...config.datasets[0],
      chart: undefined,
    } as BenchmarkConfig['datasets'][number];
    const report = makeReport();
    const paths = await writeBenchmarkArtifacts(config, report);
    expect(paths.charts).toEqual([]);
    await expect(access(join(dir, 'assets', 'chart-deepseek.svg'))).rejects.toThrow();
  });

  it('多数据集按配置生成各自的图表', async () => {
    const dir = await createTempDir();
    const config = makeConfig(dir);
    const secondChart = join(dir, 'assets', 'eval-chatgpt.svg');
    config.datasets.push({
      id: 'chatgpt-en',
      name: 'ChatGPT 英文标注测试集',
      corpus: join(dir, 'corpus-chatgpt.jsonl'),
      provider: 'chatgpt',
      gate: true,
      chart: secondChart,
    });
    const report = buildBenchmarkReport(config.title, [
      makeResult('deepseek-zh', 'DeepSeek 中文标注测试集'),
      makeResult('chatgpt-en', 'ChatGPT 英文标注测试集'),
    ]);
    const paths = await writeBenchmarkArtifacts(config, report);
    expect(paths.charts).toEqual([join(dir, 'assets', 'chart-deepseek.svg'), secondChart]);
    await expect(access(secondChart)).resolves.toBeUndefined();
  });

  it('report-only 数据集配置 chart 时仍生成结果图，但不影响总体判定', async () => {
    const dir = await createTempDir();
    const config = makeConfig(dir);
    config.datasets = [
      {
        id: 'external-report-only',
        name: '外部 report-only 数据集',
        corpus: join(dir, 'external.jsonl'),
        provider: 'chatgpt',
        gate: false,
        chart: join(dir, 'assets', 'chart-external.svg'),
      },
    ];
    const result = makeResult('external-report-only', '外部 report-only 数据集');
    const report = buildBenchmarkReport(config.title, [
      { ...result, gate: false, reportOnly: true },
    ]);
    expect(report.passed).toBe(true);
    const paths = await writeBenchmarkArtifacts(config, report);
    expect(paths.charts).toEqual([join(dir, 'assets', 'chart-external.svg')]);
    const chart = await readFile(paths.charts[0] ?? '', 'utf8');
    expect(chart).toContain('report-only（不参与总体判定）');
  });

  it('输出路径不可写：退出码 2 的中文错误，且不写后续产物', async () => {
    const dir = await createTempDir();
    const config = makeConfig(dir);
    // 用一个普通文件占住 reports 目录位置，使 mkdir 失败。
    await writeFile(join(dir, 'reports'), 'blocked', 'utf8');
    const report = makeReport();

    let caught: unknown;
    try {
      await writeBenchmarkArtifacts(config, report);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(CliError);
    const cliError = caught as CliError;
    expect(cliError.exitCode).toBe(2);
    expect(cliError.message).toContain('无法写入产物');
    expect(cliError.message).toContain('benchmark.json');
    // JSON 先写失败，Markdown / SVG 不应产生。
    await expect(access(config.outputs.markdown)).rejects.toThrow();
    await expect(access(join(dir, 'assets', 'chart-deepseek.svg'))).rejects.toThrow();
  });
});
