/**
 * AI 腔检测器：规则命中 + 引号豁免 + 密度归一化 + 0–100 分 + 提供方阈值。
 *
 * 评分公式（与 agent-town 一致，plan.md 已确认）：
 * - rawWeight = Σ weight × min(matches, 2)（同一规则最多计 2 次，避免复读文本推爆分数）；
 * - effectiveLength = max(可见长度, 提供方短文本下限)；
 * - density = rawWeight / effectiveLength × 100；
 * - score = min(100, round(density × scoreMultiplier))，默认倍率 2；
 * - 极短文本（可见长度 ≤ 4）分数上限 10，避免「嗯」「行」被重罚。
 *
 * 判定阈值来自提供方画像 `detection`：deepseek（mild 30 / ai 55）、chatgpt（mild 28 / ai 50）。
 */

import type {
  AiFlavorHit,
  AiFlavorResult,
  AiFlavorVerdict,
  AiTellRule,
  DetectOptions,
  TextLanguage,
} from '../types.ts';
import { getStyleProfile } from '../profiles.ts';
import { countMatches, matchExamples } from '../shared/regex.ts';
import { detectLanguage } from './language.ts';
import { rulesForLanguage } from './rules.ts';
import { stripQuotedContent, visibleLength } from './text.ts';

/** 极短文本保护阈值（可见字符）：不超过该长度时分数上限 10。 */
const TINY_TEXT_LENGTH = 4;

/** 默认密度 → 分数倍率。 */
const DEFAULT_SCORE_MULTIPLIER = 2;

/** 单条规则命中转为展示结构。 */
function toHit(rule: AiTellRule, text: string, matches: number): AiFlavorHit {
  return {
    ruleId: rule.id,
    name: rule.name,
    category: rule.category,
    weight: rule.weight,
    matches,
    examples: matchExamples(text, rule.pattern),
  };
}

/** 按分数与提供方阈值判定 human / mild / ai。 */
function verdictOf(score: number, profile: ReturnType<typeof getStyleProfile>): AiFlavorVerdict {
  if (score >= profile.detection.verdictAi) return 'ai';
  if (score >= profile.detection.verdictMild) return 'mild';
  return 'human';
}

/**
 * 检测文本的 AI 腔程度。
 *
 * 空文本固定返回 human / 0 分；引号内内容不参与规则扫描；语言缺省自动判定。
 */
export function detectAiFlavor(text: string, options: DetectOptions = {}): AiFlavorResult {
  const profile = getStyleProfile(options.provider ?? 'deepseek');
  const language: TextLanguage = options.language ?? detectLanguage(text);
  const stripped = stripQuotedContent(text);
  const length = visibleLength(stripped);
  const minLength = options.minLength ?? profile.detection.minLength;
  const effectiveLength = Math.max(length, minLength);
  const scoreMultiplier = options.scoreMultiplier ?? DEFAULT_SCORE_MULTIPLIER;

  if (length === 0) {
    return { score: 0, verdict: 'human', hits: [], language, effectiveLength };
  }

  const hits: AiFlavorHit[] = [];
  let rawWeight = 0;
  for (const rule of rulesForLanguage(language)) {
    const matches = countMatches(stripped, rule.pattern);
    if (matches === 0) continue;
    hits.push(toHit(rule, stripped, matches));
    rawWeight += rule.weight * Math.min(matches, 2);
  }

  const density = (rawWeight / effectiveLength) * 100;
  let score = Math.min(100, Math.round(density * scoreMultiplier));
  if (length <= TINY_TEXT_LENGTH) score = Math.min(score, 10);

  return { score, verdict: verdictOf(score, profile), hits, language, effectiveLength };
}
