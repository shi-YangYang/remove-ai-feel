/**
 * 文风评分与目标对照。
 *
 * - `styleScore`：0–100，越高越像人；从 100 分开始按结构指标相对提供方目标扣分，
 *   只用于评测趋势与告警，不作为唯一质量目标（见 constitution/mission.md 非目标）。
 * - `evaluateStyleTargets`：按提供方画像逐项判定 PASS / FAIL，供评测 / CLI 退出码使用。
 *
 * 中文使用 `profile.targets`，英文使用 `profile.englishTargets`，mixed 按字符口径用中文目标。
 */

import type {
  ProviderId,
  StyleProfile,
  StyleScoreOptions,
  StyleTargetCheck,
  StyleTargetEvaluation,
  StyleTargets,
  StructureMetrics,
} from '../types.ts';
import { getStyleProfile } from '../profiles.ts';

/** 取指标对应的目标：英文文本用英文目标，其余用中文目标。 */
function targetsFor(profile: StyleProfile, metrics: StructureMetrics): StyleTargets {
  return metrics.language === 'en' ? profile.englishTargets : profile.targets;
}

/**
 * 结构文风分（0–100，越高越像人）。
 *
 * 扣分项：平均句长超目标、短句占比不足、逗号密度过高、问句率不足、重复开头过多、
 * 破折号过密、列表过多、角色相似度超目标。
 */
export function styleScore(metrics: StructureMetrics, options: StyleScoreOptions = {}): number {
  const profile = getStyleProfile(options.provider ?? 'deepseek');
  const targets = targetsFor(profile, metrics);
  let score = 100;

  if (metrics.avgSentenceLength > targets.avgSentenceLength) {
    score -= Math.min(30, (metrics.avgSentenceLength - targets.avgSentenceLength) * 2);
  }
  if (metrics.shortSentenceRatio < targets.shortSentenceRatio) {
    score -= Math.min(25, (targets.shortSentenceRatio - metrics.shortSentenceRatio) * 150);
  }
  if (metrics.commasPerKilo > targets.commasPerKilo) {
    score -= Math.min(20, (metrics.commasPerKilo - targets.commasPerKilo) / 5);
  }
  if (metrics.questionRatio < targets.questionRatio) {
    score -= Math.min(10, (targets.questionRatio - metrics.questionRatio) * 200);
  }
  if (metrics.repeatOpeningRatio > 0.2) {
    score -= Math.min(10, (metrics.repeatOpeningRatio - 0.2) * 25);
  }
  if (metrics.emDashPerKilo > targets.emDashPerKilo) {
    score -= Math.min(10, (metrics.emDashPerKilo - targets.emDashPerKilo) * 2);
  }
  if (metrics.bulletRatio > targets.bulletRatio) {
    score -= Math.min(10, (metrics.bulletRatio - targets.bulletRatio) * 20);
  }
  const roleSimilarity = options.roleSimilarity;
  if (roleSimilarity !== undefined && roleSimilarity > targets.roleSimilarity) {
    score -= Math.min(15, (roleSimilarity - targets.roleSimilarity) * 200);
  }

  return Math.max(0, Math.min(100, Math.round(score)));
}

/** 按方向判定单项是否达标。 */
function passes(direction: 'max' | 'min', value: number, target: number): boolean {
  return direction === 'max' ? value <= target : value >= target;
}

/**
 * 按提供方画像逐项对照目标（7 项：平均句长、短句率、逗号密度、问句率、
 * 角色相似度、破折号密度、列表行占比）。
 */
export function evaluateStyleTargets(
  metrics: StructureMetrics,
  roleSimilarity: number,
  provider: ProviderId = 'deepseek',
): StyleTargetEvaluation {
  const profile = getStyleProfile(provider);
  const targets = targetsFor(profile, metrics);
  const englishUnits = metrics.language === 'en';
  const charUnit = englishUnits ? '词' : '字';
  const densityUnit = englishUnits ? '每千词' : '每千字';

  const checks: StyleTargetCheck[] = [
    {
      key: 'avgSentenceLength',
      label: `平均句长（${charUnit}/句）`,
      value: metrics.avgSentenceLength,
      target: targets.avgSentenceLength,
      direction: 'max',
      passed: passes('max', metrics.avgSentenceLength, targets.avgSentenceLength),
    },
    {
      key: 'shortSentenceRatio',
      label: `短句占比（≤${englishUnits ? 5 : 6} ${charUnit}）`,
      value: metrics.shortSentenceRatio,
      target: targets.shortSentenceRatio,
      direction: 'min',
      passed: passes('min', metrics.shortSentenceRatio, targets.shortSentenceRatio),
    },
    {
      key: 'commasPerKilo',
      label: `逗号密度（${densityUnit}）`,
      value: metrics.commasPerKilo,
      target: targets.commasPerKilo,
      direction: 'max',
      passed: passes('max', metrics.commasPerKilo, targets.commasPerKilo),
    },
    {
      key: 'questionRatio',
      label: '问句率',
      value: metrics.questionRatio,
      target: targets.questionRatio,
      direction: 'min',
      passed: passes('min', metrics.questionRatio, targets.questionRatio),
    },
    {
      key: 'roleSimilarity',
      label: '角色两两相似度',
      value: roleSimilarity,
      target: targets.roleSimilarity,
      direction: 'max',
      // 相似度要求严格小于目标：等于目标即不算达标。
      passed: roleSimilarity < targets.roleSimilarity,
    },
    {
      key: 'emDashPerKilo',
      label: '破折号密度（每千字符）',
      value: metrics.emDashPerKilo,
      target: targets.emDashPerKilo,
      direction: 'max',
      passed: passes('max', metrics.emDashPerKilo, targets.emDashPerKilo),
    },
    {
      key: 'bulletRatio',
      label: '列表行占比',
      value: metrics.bulletRatio,
      target: targets.bulletRatio,
      direction: 'max',
      passed: passes('max', metrics.bulletRatio, targets.bulletRatio),
    },
  ];

  return { passed: checks.every((check) => check.passed), checks };
}
