/**
 * 提供方文风画像：检测阈值、中文 / 英文目标、实测基线与说明。
 *
 * - deepseek：中文目标与基线沿用 agent-town 895 条真实 DeepSeek 输出标定值
 *   （avg 23.8 字 / 短句 0.5% / 逗号 88 每千字 / 问句 1.1% / 角色相似度 0.135）；
 *   英文基线来自 2026-12-11 的 32 条真实 DeepSeek 英文输出（deepseek-v4.1-flash）；
 * - chatgpt：中文 / 英文基线均待标定（englishBaseline 明确为 null），不伪造实测数据；
 * - 英文目标仍基于通用人类写作经验，Phase 2 用真实语料重新标定；englishBaseline 只记录、
 *   不参与 styleScore / 检测阈值。
 */

import type { ProviderId, StyleProfile } from './types.ts';

/** DeepSeek 画像（中文有实测基线）。 */
const DEEPSEEK_PROFILE: StyleProfile = {
  id: 'deepseek',
  label: 'DeepSeek',
  defaultLanguage: 'zh',
  detection: {
    minLength: 40,
    verdictAi: 55,
    verdictMild: 30,
  },
  targets: {
    avgSentenceLength: 18,
    shortSentenceRatio: 0.1,
    commasPerKilo: 70,
    questionRatio: 0.03,
    roleSimilarity: 0.11,
    emDashPerKilo: 6,
    bulletRatio: 0.05,
  },
  englishTargets: {
    avgSentenceLength: 22,
    shortSentenceRatio: 0.1,
    commasPerKilo: 80,
    questionRatio: 0.02,
    roleSimilarity: 0.11,
    emDashPerKilo: 4,
    bulletRatio: 0.05,
  },
  baseline: {
    avgSentenceLength: 23.8,
    shortSentenceRatio: 0.005,
    commasPerKilo: 88,
    questionRatio: 0.011,
    particlesPerKilo: 2.98,
    roleSimilarity: 0.135,
  },
  englishBaseline: {
    avgSentenceLength: 7.99875,
    shortSentenceRatio: 0.35603125,
    commasPerKilo: 68.0903125,
    questionRatio: 0.015625,
    particlesPerKilo: 0,
    roleSimilarity: 0,
  },
  notes: [
    '中文基线来自 agent-town 895 条真实 DeepSeek 输出（2026-12），目标值经真实改造后输出验证。',
    '英文基线来自 deepseek-v4.1-flash 于 2026-12-11 的 32 条五场景英文真实输出（files: tests/fixtures/corpus/real/deepseek/deepseek-en-sampled.jsonl）；平均句长 8.0 词、短句率 35.6%、逗号 68.1/千词、问句率 1.6%；角色相似度未测量（记 0）。',
    '英文短句率 35.6% 与通用目标 ≥10% 差异大，且样本为普通助手提示下的真实输出；englishBaseline 只记录、不参与 styleScore / 检测阈值，Phase 2 再按语料 p90 复核。',
    '英文目标仍为通用人类写作经验的初始值，尚未用本项目语料标定；检测阈值：mild 30 分起、ai 55 分起，短文本密度下限 40 字符。',
  ],
};

/** ChatGPT 画像（中文基线待标定）。 */
const CHATGPT_PROFILE: StyleProfile = {
  id: 'chatgpt',
  label: 'ChatGPT',
  defaultLanguage: 'en',
  detection: {
    minLength: 120,
    verdictAi: 50,
    verdictMild: 28,
  },
  targets: {
    avgSentenceLength: 18,
    shortSentenceRatio: 0.1,
    commasPerKilo: 70,
    questionRatio: 0.03,
    roleSimilarity: 0.11,
    emDashPerKilo: 6,
    bulletRatio: 0.05,
  },
  englishTargets: {
    avgSentenceLength: 22,
    shortSentenceRatio: 0.1,
    commasPerKilo: 80,
    questionRatio: 0.02,
    roleSimilarity: 0.11,
    emDashPerKilo: 4,
    bulletRatio: 0.05,
  },
  baseline: null,
  englishBaseline: null,
  notes: [
    '初始目标，待真实语料标定：中文目标沿用通用人类写作结构值，尚未用 ChatGPT 中文语料实测。',
    '英文目标基于 ChatGPT 英文 AI 腔特征整理；englishBaseline 为 null，表示英文基线待真实语料标定。',
    '检测阈值：mild 28 分起、ai 50 分起，短文本密度下限 120 字符（英文文本更长，避免短文本误判）。',
  ],
};

/** 两个提供方的文风画像表。 */
export const STYLE_PROFILES: Readonly<Record<ProviderId, StyleProfile>> = {
  deepseek: DEEPSEEK_PROFILE,
  chatgpt: CHATGPT_PROFILE,
};

/** 按提供方取画像。 */
export function getStyleProfile(provider: ProviderId): StyleProfile {
  return STYLE_PROFILES[provider];
}
