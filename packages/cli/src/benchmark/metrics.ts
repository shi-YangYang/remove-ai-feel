/**
 * benchmark 指标：对标注语料逐条运行 `detectAiFlavor` 并聚合。
 *
 * 指标口径与 `eval` 命令一致（docs/evaluation.md）：
 * - AI 类检出率（recall）= label=ai 中 verdict !== 'human' 的比例；
 * - human 误报率（FPR）= label=human 中被判 mild / ai 的比例；
 * - 准确率 = (AI 正确检出 + human 正确判 human) / 总数；
 * - 精确率 = 检出为 AI 的样本中真实 label=ai 的比例；
 * - F1 = precision / recall 的调和平均；
 * - 另外输出 2×3 混淆矩阵、AI / human 平均分、10 桶分数分布与按场景 / 语言分组。
 *
 * 纯函数：不读文件、不写文件、不依赖时间或随机数；同一输入结果恒定。
 */

import { detectAiFlavor } from '@remove-ai-feel/core';
import type { AiFlavorVerdict, ProviderId, TextLanguage } from '@remove-ai-feel/core';
import type { CorpusLabel, CorpusSample } from '../io.ts';
import type { BenchmarkDatasetConfig, BenchmarkThresholds } from './config.ts';
import { resolveThresholds } from './config.ts';

/** 分数分布桶数（0–9、10–19 … 90–100）。 */
export const SCORE_DISTRIBUTION_BINS = 10;

/** 未标注场景 / 语言的归组键。 */
const UNLABELED_GROUP = '未标注';

/** 一个判定列计数。 */
export type VerdictCount = Record<AiFlavorVerdict, number>;

/** 2×3 混淆矩阵：行 = 标注，列 = 判定。 */
export interface ConfusionMatrix {
  ai: VerdictCount;
  human: VerdictCount;
}

/** 10 桶分数分布；`bins` 为每桶下界（0 / 10 / … / 90）。 */
export interface ScoreDistribution {
  bins: number[];
  /** label=ai 的样本在各桶的计数。 */
  ai: number[];
  /** label=human 的样本在各桶的计数。 */
  human: number[];
}

/** 单组（总体 / 按场景 / 按语言）统计。 */
export interface BenchmarkGroupStats {
  total: number;
  ai: number;
  human: number;
  accuracy: number;
  recall: number;
  falsePositiveRate: number;
}

/** 单个数据集的评测结果（写入 JSON / Markdown / SVG 的完整指标）。 */
export interface BenchmarkDatasetResult {
  id: string;
  name: string;
  provider: ProviderId;
  /** 是否参与总体判定与退出码（false = report-only）。 */
  gate: boolean;
  /** 是否 report-only（`!gate`；写报告与 CLI 摘要用，语义更直观）。 */
  reportOnly: boolean;
  total: number;
  ai: number;
  human: number;
  /** label=ai 中被检出（mild / ai）的条数。 */
  aiDetected: number;
  /** label=human 中被误报（mild / ai）的条数。 */
  humanDetected: number;
  accuracy: number;
  precision: number;
  recall: number;
  falsePositiveRate: number;
  f1: number;
  avgAiScore: number;
  avgHumanScore: number;
  confusion: ConfusionMatrix;
  scoreDistribution: ScoreDistribution;
  byScene: Record<string, BenchmarkGroupStats>;
  byLanguage: Record<string, BenchmarkGroupStats>;
  thresholds: BenchmarkThresholds;
  passed: boolean;
}

/** 单个数据集的评测输入。 */
export interface BenchmarkDatasetInput {
  dataset: BenchmarkDatasetConfig;
  samples: readonly CorpusSample[];
}

/** 一条已计算的样本判定。 */
interface EvaluatedSample {
  label: CorpusLabel;
  verdict: AiFlavorVerdict;
  score: number;
  scene: string;
  language: string;
}

/** 四舍五入到指定小数位。 */
function roundTo(value: number, digits = 4): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** 空判定计数。 */
function emptyVerdictCount(): VerdictCount {
  return { human: 0, mild: 0, ai: 0 };
}

/** 分数 → 桶下标（100 分落入最后一个桶）。 */
function binIndexOf(score: number): number {
  const index = Math.floor(score / (100 / SCORE_DISTRIBUTION_BINS));
  return Math.min(SCORE_DISTRIBUTION_BINS - 1, Math.max(0, index));
}

/** 分数桶下界数组。 */
function scoreBinLowerBounds(): number[] {
  return Array.from({ length: SCORE_DISTRIBUTION_BINS }, (_, index) => {
    return (index * 100) / SCORE_DISTRIBUTION_BINS;
  });
}

/** 计算一组已判定样本的统计。 */
function computeGroupStats(entries: readonly EvaluatedSample[]): BenchmarkGroupStats {
  let ai = 0;
  let human = 0;
  let aiDetected = 0;
  let humanDetected = 0;
  for (const entry of entries) {
    const detected = entry.verdict !== 'human';
    if (entry.label === 'ai') {
      ai += 1;
      if (detected) aiDetected += 1;
    } else {
      human += 1;
      if (detected) humanDetected += 1;
    }
  }
  const total = entries.length;
  const correct = aiDetected + (human - humanDetected);
  return {
    total,
    ai,
    human,
    accuracy: total === 0 ? 0 : roundTo(correct / total),
    recall: ai === 0 ? 0 : roundTo(aiDetected / ai),
    falsePositiveRate: human === 0 ? 0 : roundTo(humanDetected / human),
  };
}

/** 按给定分组键聚合，键按码点排序保证产物确定性。 */
function groupBy(
  entries: readonly EvaluatedSample[],
  keyOf: (entry: EvaluatedSample) => string,
): Record<string, BenchmarkGroupStats> {
  const groups = new Map<string, EvaluatedSample[]>();
  for (const entry of entries) {
    const key = keyOf(entry);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [entry]);
    else group.push(entry);
  }
  const result: Record<string, BenchmarkGroupStats> = {};
  for (const key of [...groups.keys()].sort()) {
    result[key] = computeGroupStats(groups.get(key) ?? []);
  }
  return result;
}

/** 计算五项指标与阈值判定。 */
function computeOverall(entries: readonly EvaluatedSample[]): {
  stats: BenchmarkGroupStats;
  precision: number;
  f1: number;
  aiDetected: number;
  humanDetected: number;
  avgAiScore: number;
  avgHumanScore: number;
} {
  const stats = computeGroupStats(entries);
  const aiDetected = entries.filter(
    (entry) => entry.label === 'ai' && entry.verdict !== 'human',
  ).length;
  const humanDetected = entries.filter(
    (entry) => entry.label === 'human' && entry.verdict !== 'human',
  ).length;
  const precision =
    aiDetected + humanDetected === 0 ? 0 : roundTo(aiDetected / (aiDetected + humanDetected));
  const denominator = precision + stats.recall;
  const f1 = denominator === 0 ? 0 : roundTo((2 * precision * stats.recall) / denominator);

  const aiScores = entries.filter((entry) => entry.label === 'ai').map((entry) => entry.score);
  const humanScores = entries
    .filter((entry) => entry.label === 'human')
    .map((entry) => entry.score);
  const average = (values: readonly number[]): number => {
    if (values.length === 0) return 0;
    return roundTo(values.reduce((sum, value) => sum + value, 0) / values.length, 2);
  };

  return {
    stats,
    precision,
    f1,
    aiDetected,
    humanDetected,
    avgAiScore: average(aiScores),
    avgHumanScore: average(humanScores),
  };
}

/** 统计 10 桶分数分布。 */
function computeScoreDistribution(entries: readonly EvaluatedSample[]): ScoreDistribution {
  const distribution: ScoreDistribution = {
    bins: scoreBinLowerBounds(),
    ai: new Array<number>(SCORE_DISTRIBUTION_BINS).fill(0),
    human: new Array<number>(SCORE_DISTRIBUTION_BINS).fill(0),
  };
  for (const entry of entries) {
    const bucket = binIndexOf(entry.score);
    const counts = entry.label === 'ai' ? distribution.ai : distribution.human;
    counts[bucket] = (counts[bucket] ?? 0) + 1;
  }
  return distribution;
}

/** 阈值检查：三组「指标名 / 实际值 / 门槛 / 比较方向」。 */
function thresholdChecks(result: BenchmarkDatasetResult): Array<{
  label: string;
  value: number;
  threshold: number;
  comparison: 'min' | 'max';
  passed: boolean;
}> {
  return [
    {
      label: '准确率',
      value: result.accuracy,
      threshold: result.thresholds.minAccuracy,
      comparison: 'min',
      passed: result.accuracy >= result.thresholds.minAccuracy,
    },
    {
      label: 'AI 检出率',
      value: result.recall,
      threshold: result.thresholds.minRecall,
      comparison: 'min',
      passed: result.recall >= result.thresholds.minRecall,
    },
    {
      label: 'human 误报率',
      value: result.falsePositiveRate,
      threshold: result.thresholds.maxFalsePositiveRate,
      comparison: 'max',
      passed: result.falsePositiveRate <= result.thresholds.maxFalsePositiveRate,
    },
  ];
}

/** 百分比文本（保留两位小数）。 */
export function formatPercent(value: number): string {
  return `${(value * 100).toFixed(2)}%`;
}

/**
 * 描述未达标的阈值（空数组表示全部达标）。
 *
 * 供 CLI 摘要与 Markdown 报告复用，避免两处各写一套判定文案。
 */
export function describeThresholdFailures(result: BenchmarkDatasetResult): string[] {
  return thresholdChecks(result)
    .filter((check) => !check.passed)
    .map((check) => {
      const operator = check.comparison === 'min' ? '低于' : '高于';
      const sign = check.comparison === 'min' ? '≥' : '≤';
      return `${check.label} ${formatPercent(check.value)} ${operator}门槛 ${sign} ${formatPercent(check.threshold)}`;
    });
}

/**
 * 评测单个数据集。
 *
 * 每条样本的检测 provider = 样本 `provider` ?? 数据集 `provider`（spec-002 FR-3）；
 * 样本未标注 scene / language 时分别归入「未标注」与检测器判定的语言。
 *
 * @param samples 已解析的语料样本（非空由调用方保证）
 * @param dataset 数据集配置（阈值缺省时使用默认值）
 */
export function evaluateDataset(
  samples: readonly CorpusSample[],
  dataset: BenchmarkDatasetConfig,
): BenchmarkDatasetResult {
  const thresholds = resolveThresholds(dataset.thresholds);
  const evaluated: EvaluatedSample[] = samples.map((sample) => {
    const provider = sample.provider ?? dataset.provider;
    const flavor = detectAiFlavor(sample.text, { provider });
    const language: TextLanguage = sample.language ?? flavor.language;
    return {
      label: sample.label,
      verdict: flavor.verdict,
      score: flavor.score,
      scene: sample.scene ?? UNLABELED_GROUP,
      language,
    };
  });

  const overall = computeOverall(evaluated);
  const confusion: ConfusionMatrix = { ai: emptyVerdictCount(), human: emptyVerdictCount() };
  for (const entry of evaluated) {
    confusion[entry.label][entry.verdict] += 1;
  }

  const result: BenchmarkDatasetResult = {
    id: dataset.id,
    name: dataset.name,
    provider: dataset.provider,
    gate: dataset.gate,
    reportOnly: !dataset.gate,
    total: overall.stats.total,
    ai: overall.stats.ai,
    human: overall.stats.human,
    aiDetected: overall.aiDetected,
    humanDetected: overall.humanDetected,
    accuracy: overall.stats.accuracy,
    precision: overall.precision,
    recall: overall.stats.recall,
    falsePositiveRate: overall.stats.falsePositiveRate,
    f1: overall.f1,
    avgAiScore: overall.avgAiScore,
    avgHumanScore: overall.avgHumanScore,
    confusion,
    scoreDistribution: computeScoreDistribution(evaluated),
    byScene: groupBy(evaluated, (entry) => entry.scene),
    byLanguage: groupBy(evaluated, (entry) => entry.language),
    thresholds,
    passed: false,
  };
  result.passed = describeThresholdFailures(result).length === 0;
  return result;
}

/** 按输入顺序逐个评测多个数据集。 */
export function evaluateBenchmark(
  inputs: readonly BenchmarkDatasetInput[],
): BenchmarkDatasetResult[] {
  return inputs.map((input) => evaluateDataset(input.samples, input.dataset));
}
