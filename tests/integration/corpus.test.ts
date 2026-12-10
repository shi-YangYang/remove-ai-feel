/**
 * 语料集成测试：校验三份 JSONL 标注语料的质量与检测门槛（AC-2 / AC-9）。
 *
 * 门槛（docs/evaluation.md）：
 * - AI 类检出率（recall）≥ 80%：label=ai 中 verdict !== human 的比例；
 * - human 类误判率（FPR）≤ 20%：label=human 中被判 mild / ai 的比例；
 * - 语料本身：每份 human / ai 各 ≥ 10 条、id 唯一、provider / language / scene 合法、
 *   AI 样本覆盖已知 AI 腔规则类别。
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { detectAiFlavor } from '../../packages/core/src/index.ts';
import type { AiFlavorResult, ProviderId } from '../../packages/core/src/index.ts';

/** 语料目录（从 tests/integration 解析到仓库根）。 */
const CORPUS_DIR = fileURLToPath(new URL('../fixtures/corpus/', import.meta.url));

/** 最小语料门槛。 */
const MIN_AI_RECALL = 0.8;
const MIN_HUMAN_FPR = 0.2;
const MIN_SAMPLES_PER_LABEL = 10;

/** 一行语料。 */
interface CorpusRow {
  id: string;
  text: string;
  label: 'ai' | 'human';
  provider?: ProviderId;
  language?: string;
  scene?: string;
  note?: string;
}

/** 读取 JSONL 语料。 */
function readCorpus(name: string): CorpusRow[] {
  const content = readFileSync(`${CORPUS_DIR}${name}`, 'utf8');
  return content
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as CorpusRow);
}

/** 检测一条语料（provider 缺省 deepseek）。 */
function detect(row: CorpusRow): AiFlavorResult {
  return detectAiFlavor(row.text, { provider: row.provider ?? 'deepseek' });
}

/** 语料检测统计。 */
interface CorpusStats {
  ai: number;
  human: number;
  aiDetected: number;
  humanDetected: number;
  recall: number;
  falsePositiveRate: number;
  accuracy: number;
}

/** 计算语料统计。 */
function computeStats(rows: readonly CorpusRow[]): CorpusStats {
  let ai = 0;
  let human = 0;
  let aiDetected = 0;
  let humanDetected = 0;
  for (const row of rows) {
    const verdict = detect(row).verdict;
    if (row.label === 'ai') {
      ai += 1;
      if (verdict !== 'human') aiDetected += 1;
    } else {
      human += 1;
      if (verdict !== 'human') humanDetected += 1;
    }
  }
  return {
    ai,
    human,
    aiDetected,
    humanDetected,
    recall: ai === 0 ? 0 : aiDetected / ai,
    falsePositiveRate: human === 0 ? 0 : humanDetected / human,
    accuracy: (aiDetected + (human - humanDetected)) / rows.length,
  };
}

/** 收集 AI 样本命中的所有规则 id。 */
function aiHitRuleIds(rows: readonly CorpusRow[]): Set<string> {
  const ids = new Set<string>();
  for (const row of rows) {
    if (row.label !== 'ai') continue;
    for (const hit of detect(row).hits) ids.add(hit.ruleId);
  }
  return ids;
}

/** 三份语料配置。 */
const CORPORA: ReadonlyArray<{
  name: string;
  minRows: number;
  check: (rows: CorpusRow[]) => void;
}> = [
  {
    name: 'deepseek.jsonl',
    minRows: 20,
    check: (rows) => {
      expect(rows.every((row) => row.provider === 'deepseek')).toBe(true);
      expect(rows.every((row) => row.language === 'zh')).toBe(true);
      const ruleIds = aiHitRuleIds(rows);
      for (const ruleId of [
        'summary-tone',
        'service-tone',
        'written-connector',
        'negation-parallel',
        'meta-ai',
        'emotion-narration',
        'official-tone',
        'therapist-tone',
        'marketing-hype',
        'guide-tone',
        'mirror-echo',
      ]) {
        expect(ruleIds.has(ruleId), `中文语料缺少 ${ruleId} 规则样本`).toBe(true);
      }
    },
  },
  {
    name: 'chatgpt.jsonl',
    minRows: 20,
    check: (rows) => {
      expect(rows.every((row) => row.provider === 'chatgpt')).toBe(true);
      expect(rows.some((row) => row.language === 'en')).toBe(true);
      expect(rows.some((row) => row.language === 'zh')).toBe(true);
      const ruleIds = aiHitRuleIds(rows);
      for (const ruleId of [
        'en-assistant-preamble',
        'en-closing-offer',
        'en-delve-cliche',
        'en-in-conclusion',
        'en-not-just-but',
        'en-markdown',
        'en-hedging',
        'en-moralizing',
      ]) {
        expect(ruleIds.has(ruleId), `英文语料缺少 ${ruleId} 规则样本`).toBe(true);
      }
    },
  },
  {
    name: 'benchmark.jsonl',
    minRows: 40,
    check: (rows) => {
      const providers = new Set(rows.map((row) => row.provider));
      expect(providers.has('deepseek')).toBe(true);
      expect(providers.has('chatgpt')).toBe(true);
    },
  },
];

describe('标注语料结构', () => {
  for (const corpus of CORPORA) {
    it(`${corpus.name}：合法、id 唯一、human / ai 各 ≥ ${MIN_SAMPLES_PER_LABEL} 条`, () => {
      const rows = readCorpus(corpus.name);
      expect(rows.length).toBeGreaterThanOrEqual(corpus.minRows);
      expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
      expect(rows.filter((row) => row.label === 'ai').length).toBeGreaterThanOrEqual(
        MIN_SAMPLES_PER_LABEL,
      );
      expect(rows.filter((row) => row.label === 'human').length).toBeGreaterThanOrEqual(
        MIN_SAMPLES_PER_LABEL,
      );
      for (const row of rows) {
        expect(row.text.trim()).not.toBe('');
        expect(row.label === 'ai' || row.label === 'human').toBe(true);
        expect(['deepseek', 'chatgpt']).toContain(row.provider);
        expect(['zh', 'en', 'mixed']).toContain(row.language);
        expect(['chat', 'post', 'reply', 'long-form', 'thought']).toContain(row.scene);
      }
      corpus.check(rows);
    });
  }

  it('benchmark.jsonl 是三份语料的合并视图，id 与内容一致', () => {
    const deepseek = readCorpus('deepseek.jsonl');
    const chatgpt = readCorpus('chatgpt.jsonl');
    const benchmark = readCorpus('benchmark.jsonl');
    const expectedIds = new Set([...deepseek, ...chatgpt].map((row) => row.id));
    expect(benchmark.map((row) => row.id).sort()).toEqual([...expectedIds].sort());
  });
});

describe('检测准确率门槛（AC-2 / AC-9）', () => {
  for (const corpus of CORPORA) {
    it(`${corpus.name}：AI 检出率 ≥ ${MIN_AI_RECALL * 100}%、human 误判率 ≤ ${MIN_HUMAN_FPR * 100}%`, () => {
      const stats = computeStats(readCorpus(corpus.name));
      expect(stats.recall).toBeGreaterThanOrEqual(MIN_AI_RECALL);
      expect(stats.falsePositiveRate).toBeLessThanOrEqual(MIN_HUMAN_FPR);
      expect(stats.accuracy).toBeGreaterThanOrEqual(MIN_AI_RECALL);
    });
  }

  it('benchmark 综合：AI / human 平均分有明显区分度', () => {
    const rows = readCorpus('benchmark.jsonl');
    const aiScores = rows.filter((row) => row.label === 'ai').map((row) => detect(row).score);
    const humanScores = rows.filter((row) => row.label === 'human').map((row) => detect(row).score);
    const average = (values: readonly number[]): number =>
      values.reduce((total, value) => total + value, 0) / values.length;
    expect(average(aiScores)).toBeGreaterThan(average(humanScores) + 30);
  });
});
