/**
 * benchmark 结果图测试：关键数字 / 标签、XML 转义、主题尺寸、阈值刻度与确定性。
 *
 * 图表是纯字符串生成（零依赖 SVG），这里不引入 XML 解析库：用关键片段断言 + 未转义
 * `&` 正则检查保证生成结果可被浏览器解析。
 */

import { describe, expect, it } from 'vitest';
import { evaluateDataset } from './metrics.ts';
import type { BenchmarkDatasetResult } from './metrics.ts';
import { DEFAULT_BENCHMARK_THRESHOLDS } from './config.ts';
import { escapeXml, renderBenchmarkChart } from './chart.ts';
import type { CorpusSample } from '../io.ts';

/** 构造一个可断言的评测结果（混淆矩阵计数各不相同，方便定位文本）。 */
function makeResult(overrides: Partial<BenchmarkDatasetResult> = {}): BenchmarkDatasetResult {
  return {
    id: 'deepseek-zh',
    name: '<AI & "human"> 测试集',
    provider: 'deepseek',
    gate: true,
    reportOnly: false,
    total: 10,
    ai: 6,
    human: 4,
    aiDetected: 5,
    humanDetected: 1,
    accuracy: 0.8,
    precision: 0.8333,
    recall: 0.8333,
    falsePositiveRate: 0.25,
    f1: 0.8333,
    avgAiScore: 72.31,
    avgHumanScore: 8.4,
    confusion: {
      ai: { human: 1, mild: 1, ai: 4 },
      human: { human: 3, mild: 0, ai: 1 },
    },
    scoreDistribution: {
      bins: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90],
      ai: [1, 0, 0, 0, 0, 2, 0, 0, 0, 3],
      human: [2, 0, 0, 0, 0, 1, 0, 0, 0, 1],
    },
    byScene: {
      chat: { total: 10, ai: 6, human: 4, accuracy: 0.8, recall: 0.8333, falsePositiveRate: 0.25 },
    },
    byLanguage: {
      zh: { total: 10, ai: 6, human: 4, accuracy: 0.8, recall: 0.8333, falsePositiveRate: 0.25 },
    },
    thresholds: { ...DEFAULT_BENCHMARK_THRESHOLDS },
    passed: false,
    ...overrides,
  };
}

/** 生成一段评测结果（走真实检测器）。 */
function makeEvaluatedResult(): BenchmarkDatasetResult {
  const samples: CorpusSample[] = [
    { id: 'a1', text: '总的来说，这不是一段普通的对话，而是充满温度的交流。', label: 'ai' },
    { id: 'h1', text: '行 那明天下午吧 我看看时间再回你', label: 'human' },
  ];
  return evaluateDataset(samples, {
    id: 'deepseek-zh',
    name: 'DeepSeek 中文标注测试集',
    corpus: '/tmp/raf-chart-test.jsonl',
    provider: 'deepseek',
    gate: true,
  });
}

describe('escapeXml', () => {
  it('转义 XML 预定义实体', () => {
    expect(escapeXml('a & b < c > d " e \' f')).toBe('a &amp; b &lt; c &gt; d &quot; e &apos; f');
    expect(escapeXml('普通中文，无特殊字符')).toBe('普通中文，无特殊字符');
  });
});

describe('renderBenchmarkChart', () => {
  it('输出 1040×560 的 SVG，包含标题、数据集规模与五项指标', () => {
    const svg = renderBenchmarkChart(makeResult());
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg.trimEnd().endsWith('</svg>')).toBe(true);
    expect(svg).toContain('width="1040" height="560"');
    expect(svg).toContain('viewBox="0 0 1040 560"');
    expect(svg).toContain('remove-ai-feel detection benchmark');
    expect(svg).toContain('样本 10（AI 6 / human 4）');
    expect(svg).toContain('provider deepseek');
    for (const label of ['accuracy', 'precision', 'recall', 'FPR', 'F1']) {
      expect(svg).toContain(label);
    }
    // 五项指标百分比与门槛刻度线（accuracy / recall / FPR 三项有门槛）。
    expect(svg).toContain('80.00%');
    expect(svg).toContain('83.33%');
    expect(svg).toContain('25.00%');
    expect(svg.split('stroke-dasharray="2 2"')).toHaveLength(4);
  });

  it('包含 2×3 混淆矩阵与 AI vs human 分数分布', () => {
    const svg = renderBenchmarkChart(makeResult());
    expect(svg).toContain('混淆矩阵');
    expect(svg).toContain('行 = 标注，列 = 判定');
    for (const column of ['human', 'mild', 'ai']) {
      expect(svg).toContain(column);
    }
    expect(svg).toContain('ai 标注');
    expect(svg).toContain('human 标注');
    // 混淆矩阵计数：ai 行 1 / 1 / 4，human 行 3 / 0 / 1。
    expect(svg).toContain('>4</text>');
    expect(svg).toContain('>3</text>');
    expect(svg).toContain('AI vs human 分数分布');
    expect(svg).toContain('AI 样本');
    expect(svg).toContain('human 样本');
    // 横轴刻度 0 / 20 / … / 100。
    for (const tick of ['0', '20', '40', '60', '80', '100']) {
      expect(svg).toContain(`>${tick}</text>`);
    }
    expect(svg).toContain('平均分 AI 72.31 · human 8.40');
  });

  it('阈值未达标时展示 FAIL 与原因；达标时展示 PASS', () => {
    const failed = renderBenchmarkChart(makeResult());
    expect(failed).toContain('>FAIL</text>');
    expect(failed).toContain('阈值未达标');
    expect(failed).toContain('准确率 80.00% 低于门槛 ≥ 85.00%');

    const passed = renderBenchmarkChart(
      makeResult({
        accuracy: 1,
        precision: 1,
        recall: 1,
        falsePositiveRate: 0,
        f1: 1,
        passed: true,
      }),
    );
    expect(passed).toContain('>PASS</text>');
    expect(passed).toContain('阈值：全部达标');
  });

  it('数据集名 / 标题中的 XML 特殊字符被正确转义', () => {
    const svg = renderBenchmarkChart(makeResult(), { title: '标题 <benchmark> & "demo"' });
    expect(svg).toContain('&lt;AI &amp; &quot;human&quot;&gt; 测试集');
    expect(svg).toContain('标题 &lt;benchmark&gt; &amp; &quot;demo&quot;');
    expect(svg).not.toContain('<AI');
    // 除预定义实体外不应出现裸 &，否则 XML 解析失败。
    expect(/&(?!(?:amp|lt|gt|quot|apos);)/u.test(svg)).toBe(false);
  });

  it('脚注包含生成命令，支持自定义尺寸与命令', () => {
    const svg = renderBenchmarkChart(makeResult());
    expect(svg).toContain('Generated by pnpm benchmark · remove-ai-feel');

    const custom = renderBenchmarkChart(makeResult(), {
      width: 800,
      height: 450,
      command: 'pnpm benchmark --config custom.json',
    });
    expect(custom).toContain('width="800" height="450"');
    expect(custom).toContain('viewBox="0 0 1040 560"');
    expect(custom).toContain('Generated by pnpm benchmark --config custom.json · remove-ai-feel');
  });

  it('report-only 数据集在元信息中标注，gate 数据集不标注', () => {
    const reportOnly = renderBenchmarkChart(makeResult({ gate: false, reportOnly: true }));
    expect(reportOnly).toContain('report-only（不参与总体判定）');
    const gate = renderBenchmarkChart(makeResult());
    expect(gate).not.toContain('report-only（不参与总体判定）');
  });

  it('同一输入两次生成字节一致（确定性）', () => {
    const first = renderBenchmarkChart(makeResult());
    const second = renderBenchmarkChart(makeResult());
    expect(first).toBe(second);
    // 不包含时间戳 / ISO 日期。
    expect(/\d{4}-\d{2}-\d{2}/u.test(first)).toBe(false);
  });

  it('真实评测结果可直接生成图表', () => {
    const result = makeEvaluatedResult();
    const svg = renderBenchmarkChart(result, { title: 'remove-ai-feel detection benchmark' });
    expect(svg).toContain('DeepSeek 中文标注测试集');
    expect(svg).toContain('样本 2（AI 1 / human 1）');
    expect(svg).toContain('>PASS</text>');
  });
});
