/**
 * benchmark 指标测试：用人工构造样本断言 accuracy / precision / recall / FPR / F1、
 * 混淆矩阵、平均分、10 桶分数分布、按场景 / 语言分组与阈值判定。
 *
 * 判定阈值依赖 core 的确定性规则；测试里同时用 `detectAiFlavor` 复算期望值，
 * 避免把规则分数写死导致规则调整后测试失真。
 */

import { describe, expect, it } from 'vitest';
import { detectAiFlavor } from '@remove-ai-feel/core';
import type { CorpusSample } from '../io.ts';
import type { BenchmarkDatasetConfig } from './config.ts';
import { DEFAULT_BENCHMARK_THRESHOLDS } from './config.ts';
import {
  describeThresholdFailures,
  evaluateBenchmark,
  evaluateDataset,
  formatPercent,
} from './metrics.ts';

/** 典型中文 AI 腔文本（deepseek 判定为 ai）。 */
const AI_TEXT =
  '总的来说，这不是一段普通的对话，而是充满温度的交流。首先我们需要理解，其次需要感受。';

/** 典型中文人类文本（判定为 human）。 */
const HUMAN_TEXT = '行 那明天下午吧 我看看时间再回你';

/** 典型英文 AI 腔文本（判定为 ai）。 */
const AI_TEXT_EN = "In conclusion, it's not just a tool, it's a journey. I hope this helps!";

/** 英文人类文本（判定为 human）。 */
const HUMAN_TEXT_EN = 'ok cool see ya';

/** 构造数据集配置。 */
function makeDataset(overrides: Partial<BenchmarkDatasetConfig> = {}): BenchmarkDatasetConfig {
  return {
    id: 'deepseek-zh',
    name: '测试集',
    corpus: '/tmp/raf-metrics-test-corpus.jsonl',
    provider: 'deepseek',
    gate: true,
    ...overrides,
  };
}

/** 构造语料样本。 */
function makeSample(
  id: string,
  text: string,
  label: 'ai' | 'human',
  extra: Partial<CorpusSample> = {},
): CorpusSample {
  return { id, text, label, ...extra };
}

describe('evaluateDataset：五项指标与混淆矩阵', () => {
  const samples: CorpusSample[] = [
    makeSample('a1', AI_TEXT, 'ai', { language: 'zh', scene: 'chat' }),
    makeSample('a2', HUMAN_TEXT, 'ai', { language: 'zh', scene: 'long-form' }),
    makeSample('h1', AI_TEXT_EN, 'human', { language: 'en', scene: 'reply' }),
    makeSample('h2', HUMAN_TEXT, 'human', { language: 'zh', scene: 'chat' }),
  ];

  it('TP / FN / FP / TN 各 1 条时的五项指标', () => {
    const result = evaluateDataset(samples, makeDataset());
    expect(result.gate).toBe(true);
    expect(result.reportOnly).toBe(false);
    expect(result.total).toBe(4);
    expect(result.ai).toBe(2);
    expect(result.human).toBe(2);
    expect(result.aiDetected).toBe(1);
    expect(result.humanDetected).toBe(1);
    expect(result.accuracy).toBe(0.5);
    expect(result.precision).toBe(0.5);
    expect(result.recall).toBe(0.5);
    expect(result.falsePositiveRate).toBe(0.5);
    expect(result.f1).toBe(0.5);
    expect(result.confusion).toEqual({
      ai: { human: 1, mild: 0, ai: 1 },
      human: { human: 1, mild: 0, ai: 1 },
    });
  });

  it('平均分按检测器实际分计算（AI / human 分开）', () => {
    const result = evaluateDataset(samples, makeDataset());
    const aiScore = detectAiFlavor(AI_TEXT, { provider: 'deepseek' }).score;
    const humanScore = detectAiFlavor(HUMAN_TEXT, { provider: 'deepseek' }).score;
    const humanEnScore = detectAiFlavor(AI_TEXT_EN, { provider: 'deepseek' }).score;
    expect(result.avgAiScore).toBe(Math.round(((aiScore + humanScore) / 2) * 100) / 100);
    expect(result.avgHumanScore).toBe(Math.round(((humanEnScore + humanScore) / 2) * 100) / 100);
  });

  it('10 桶分数分布：0–9 … 90–100，分数 100 落入最后一桶', () => {
    const result = evaluateDataset(samples, makeDataset());
    expect(result.scoreDistribution.bins).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 90]);
    expect(result.scoreDistribution.ai).toHaveLength(10);
    expect(result.scoreDistribution.human).toHaveLength(10);
    // AI 标注：AI_TEXT 100 分 → 第 10 桶；HUMAN_TEXT 0 分 → 第 1 桶。
    expect(result.scoreDistribution.ai[9]).toBe(1);
    expect(result.scoreDistribution.ai[0]).toBe(1);
    expect(result.scoreDistribution.ai.reduce((sum, count) => sum + count, 0)).toBe(2);
    // human 标注：英文 AI 文本 62 分 → 第 7 桶（60–69）；人类文本 0 分 → 第 1 桶。
    expect(result.scoreDistribution.human[6]).toBe(1);
    expect(result.scoreDistribution.human[0]).toBe(1);
    expect(result.scoreDistribution.human.reduce((sum, count) => sum + count, 0)).toBe(2);
  });

  it('按场景 / 语言分组，键按码点排序保证确定性', () => {
    const result = evaluateDataset(samples, makeDataset());
    expect(Object.keys(result.byScene)).toEqual(['chat', 'long-form', 'reply']);
    expect(result.byScene.chat).toMatchObject({ total: 2, accuracy: 1, recall: 1 });
    expect(result.byScene['long-form']).toMatchObject({ total: 1, accuracy: 0, recall: 0 });
    expect(result.byScene.reply).toMatchObject({
      total: 1,
      accuracy: 0,
      recall: 0,
      falsePositiveRate: 1,
    });
    expect(Object.keys(result.byLanguage)).toEqual(['en', 'zh']);
    expect(result.byLanguage.zh?.total).toBe(3);
    expect(result.byLanguage.en?.total).toBe(1);
  });

  it('默认阈值下未达标：passed=false 且列出三项未达标原因', () => {
    const result = evaluateDataset(samples, makeDataset());
    expect(result.thresholds).toEqual({ ...DEFAULT_BENCHMARK_THRESHOLDS });
    expect(result.passed).toBe(false);
    const failures = describeThresholdFailures(result);
    expect(failures).toHaveLength(3);
    expect(failures[0]).toContain('准确率');
    expect(failures[0]).toContain('50.00%');
    expect(failures[1]).toContain('AI 检出率');
    expect(failures[2]).toContain('human 误报率');
  });

  it('全部样本判定正确时达标', () => {
    const easy: CorpusSample[] = [
      makeSample('a1', AI_TEXT, 'ai'),
      makeSample('h1', HUMAN_TEXT, 'human'),
    ];
    const result = evaluateDataset(easy, makeDataset());
    expect(result.accuracy).toBe(1);
    expect(result.recall).toBe(1);
    expect(result.falsePositiveRate).toBe(0);
    expect(result.passed).toBe(true);
    expect(describeThresholdFailures(result)).toEqual([]);
  });
});

describe('evaluateDataset：provider 选择与边界情况', () => {
  it('样本 provider 优先于数据集 provider（ChatGPT 阈值分数不同）', () => {
    const samples: CorpusSample[] = [
      makeSample('a1', AI_TEXT, 'ai', { provider: 'chatgpt' }),
      makeSample('a2', AI_TEXT, 'ai'),
    ];
    const result = evaluateDataset(samples, makeDataset({ provider: 'deepseek' }));
    const chatgptScore = detectAiFlavor(AI_TEXT, { provider: 'chatgpt' }).score;
    const deepseekScore = detectAiFlavor(AI_TEXT, { provider: 'deepseek' }).score;
    expect(chatgptScore).not.toBe(deepseekScore);
    expect(result.avgAiScore).toBe(Math.round(((chatgptScore + deepseekScore) / 2) * 100) / 100);
    expect(result.provider).toBe('deepseek');
  });

  it('多数据集按输入顺序评测，provider 各自独立', () => {
    const results = evaluateBenchmark([
      {
        dataset: makeDataset({ id: 'ds', provider: 'deepseek' }),
        samples: [makeSample('a1', AI_TEXT, 'ai')],
      },
      {
        dataset: makeDataset({
          id: 'gpt',
          provider: 'chatgpt',
          thresholds: { minAccuracy: 1, minRecall: 1, maxFalsePositiveRate: 0 },
        }),
        samples: [makeSample('a2', AI_TEXT_EN, 'ai')],
      },
    ]);
    expect(results.map((result) => result.id)).toEqual(['ds', 'gpt']);
    expect(results.map((result) => result.provider)).toEqual(['deepseek', 'chatgpt']);
    expect(results[1]?.thresholds.minAccuracy).toBe(1);
  });

  it('只有 human 标注：recall / precision / F1 为 0，FPR 正常计算', () => {
    const samples: CorpusSample[] = [makeSample('h1', HUMAN_TEXT, 'human')];
    const result = evaluateDataset(samples, makeDataset());
    expect(result.ai).toBe(0);
    expect(result.human).toBe(1);
    expect(result.recall).toBe(0);
    expect(result.precision).toBe(0);
    expect(result.f1).toBe(0);
    expect(result.falsePositiveRate).toBe(0);
    expect(result.avgAiScore).toBe(0);
    expect(result.passed).toBe(false);
  });

  it('只有 ai 标注：FPR 为 0，precision / F1 正常', () => {
    const samples: CorpusSample[] = [makeSample('a1', AI_TEXT, 'ai')];
    const result = evaluateDataset(samples, makeDataset());
    expect(result.human).toBe(0);
    expect(result.falsePositiveRate).toBe(0);
    expect(result.precision).toBe(1);
    expect(result.f1).toBe(1);
    expect(result.passed).toBe(true);
  });

  it('未标注 scene 归入「未标注」，未标注语言使用检测器判定语言', () => {
    const samples: CorpusSample[] = [makeSample('a1', AI_TEXT, 'ai')];
    const result = evaluateDataset(samples, makeDataset());
    expect(Object.keys(result.byScene)).toEqual(['未标注']);
    expect(Object.keys(result.byLanguage)).toEqual(['zh']);
  });

  it('gate:false 数据集仍完整评测，结果标记 report-only', () => {
    const samples: CorpusSample[] = [
      makeSample('a1', AI_TEXT, 'ai'),
      makeSample('h1', HUMAN_TEXT, 'human'),
    ];
    const result = evaluateDataset(samples, makeDataset({ gate: false }));
    expect(result.gate).toBe(false);
    expect(result.reportOnly).toBe(true);
    expect(result.total).toBe(2);
    expect(result.accuracy).toBe(1);
    expect(result.passed).toBe(true);
  });

  it('阈值可覆盖且判定使用覆盖后的值', () => {
    const samples: CorpusSample[] = [makeSample('a1', HUMAN_TEXT, 'ai')];
    const result = evaluateDataset(
      samples,
      makeDataset({ thresholds: { minAccuracy: 0, minRecall: 0, maxFalsePositiveRate: 1 } }),
    );
    expect(result.thresholds).toEqual({
      minAccuracy: 0,
      minRecall: 0,
      maxFalsePositiveRate: 1,
    });
    expect(result.passed).toBe(true);
  });
});

describe('formatPercent', () => {
  it('固定两位小数，不依赖 locale', () => {
    expect(formatPercent(1)).toBe('100.00%');
    expect(formatPercent(0)).toBe('0.00%');
    expect(formatPercent(0.8567)).toBe('85.67%');
  });
});
