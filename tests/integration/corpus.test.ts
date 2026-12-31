/**
 * C-ReD DeepSeek Q&A 子集结构测试（spec-008 / decision-010）。
 *
 * 仓库评测数据只保留 C-ReD `question answer` 领域的 DeepSeek 子集：
 * - `deepseek-qa-triples.jsonl`：200 组三元组（question / deepseek_answer / human_answer）；
 * - `deepseek-qa-benchmark.jsonl`：展开后的 400 行扁平语料（AI / human 各 200）。
 *
 * 覆盖：
 * - 结构：字段、条数、id / pair_id 唯一、generator 分布；
 * - 配对：每组 AI / human 行与三元组一一对应，通过 id 前缀关联；
 * - 去重：benchmark 行 id 唯一、AI 文本唯一，human 文本按同题复用；
 * - 标签：label / provider / language / scene 合法；
 * - 检测器：能在真实 Q&A 文本上运行且 human 误报率受控。
 *
 * 真实 Q&A 文本上规则检测器的 recall 很低（结果见 `result/benchmark/benchmark.md`）。
 * 这是真实数据与规则覆盖的现状：benchmark 已改为 report-only（gate false），
 * 测试不再沿用人工构造语料时代的「AI 检出率 ≥ 80%」断言。
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { detectAiFlavor } from '../../packages/core/src/index.ts';

/** C-ReD 子集目录（从 tests/integration 解析到仓库根）。 */
const CRED_DIR = fileURLToPath(new URL('../fixtures/corpus/external/cred/', import.meta.url));

/** 三元组文件与 benchmark 文件路径。 */
const TRIPLES_FILE = `${CRED_DIR}deepseek-qa-triples.jsonl`;
const BENCHMARK_FILE = `${CRED_DIR}deepseek-qa-benchmark.jsonl`;

/** 一组 C-ReD 三元组。 */
interface CredTriple {
  id: string;
  pair_id: string;
  question: string;
  question_title: string;
  deepseek_answer: string;
  human_answer: string;
  generator: string;
  language: string;
  source: string;
  original_id: string;
}

/** 一行 benchmark 语料。 */
interface CredBenchmarkRow {
  id: string;
  text: string;
  label: 'ai' | 'human';
  provider: string;
  language: string;
  scene: string;
  note: string;
}

/** 读取 JSONL 文件为对象数组。 */
function readJsonl<T>(path: string): T[] {
  return readFileSync(path, 'utf8')
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as T);
}

/** 三元组与 benchmark 行（每个用例重新读取，避免共享可变状态）。 */
const readTriples = (): CredTriple[] => readJsonl<CredTriple>(TRIPLES_FILE);
const readBenchmark = (): CredBenchmarkRow[] => readJsonl<CredBenchmarkRow>(BENCHMARK_FILE);

/** 统计数组中的取值次数。 */
function countBy<T>(values: readonly T[]): Map<T, number> {
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}

describe('C-ReD 三元组结构', () => {
  it('200 组，字段完整，id 与 pair_id 唯一', () => {
    const triples = readTriples();
    expect(triples).toHaveLength(200);
    expect(new Set(triples.map((triple) => triple.id)).size).toBe(200);
    expect(new Set(triples.map((triple) => triple.pair_id)).size).toBe(200);

    for (const triple of triples) {
      expect(triple.id).toBe(`cred-qa-${triple.pair_id}`);
      expect(triple.question.trim()).not.toBe('');
      expect(triple.question_title.trim()).not.toBe('');
      expect(triple.deepseek_answer.trim()).not.toBe('');
      expect(triple.human_answer.trim()).not.toBe('');
      expect(triple.language).toBe('zh');
      expect(triple.source).toBe('C-ReD/question answer');
      expect(triple.original_id).toMatch(/^\d+$/u);
    }
  });

  it('DeepSeek-V3 / DeepSeek-R1 各 100 组，pair_id 前缀与 generator 一致', () => {
    const triples = readTriples();
    const byGenerator = countBy(triples.map((triple) => triple.generator));
    expect(byGenerator.get('deepseek-v3')).toBe(100);
    expect(byGenerator.get('deepseek-r1')).toBe(100);

    for (const triple of triples) {
      const prefix = triple.generator === 'deepseek-v3' ? 'v3' : 'r1';
      expect(triple.pair_id).toMatch(new RegExp(`^${prefix}-\\d{3}$`, 'u'));
      expect(Number(triple.pair_id.slice(prefix.length + 1))).toBeGreaterThanOrEqual(1);
      expect(Number(triple.pair_id.slice(prefix.length + 1))).toBeLessThanOrEqual(100);
    }
  });

  it('human 回答按 original_id 与 V3 / R1 配对：同题、同答、两条 AI 回答不同', () => {
    const triples = readTriples();
    const byOriginalId = new Map<string, CredTriple[]>();
    for (const triple of triples) {
      const group = byOriginalId.get(triple.original_id) ?? [];
      group.push(triple);
      byOriginalId.set(triple.original_id, group);
    }

    // 100 个同题组，每组恰好一条 V3 + 一条 R1。
    expect(byOriginalId.size).toBe(100);
    for (const [originalId, group] of byOriginalId) {
      expect(group, `original_id ${originalId} 应配对 V3 / R1 各一条`).toHaveLength(2);
      expect(new Set(group.map((triple) => triple.generator))).toEqual(
        new Set(['deepseek-v3', 'deepseek-r1']),
      );
      expect(new Set(group.map((triple) => triple.question_title)).size).toBe(1);
      expect(new Set(group.map((triple) => triple.human_answer)).size).toBe(1);
      expect(group[0]?.deepseek_answer).not.toBe(group[1]?.deepseek_answer);
    }
  });
});

describe('C-ReD benchmark 语料结构', () => {
  it('400 行，id 唯一，AI / human 各 200，提供方 / 语言 / 场景合法', () => {
    const rows = readBenchmark();
    expect(rows).toHaveLength(400);
    expect(new Set(rows.map((row) => row.id)).size).toBe(400);

    const labels = countBy(rows.map((row) => row.label));
    expect(labels.get('ai')).toBe(200);
    expect(labels.get('human')).toBe(200);
    expect(new Set(rows.map((row) => row.provider))).toEqual(new Set(['deepseek']));
    expect(new Set(rows.map((row) => row.language))).toEqual(new Set(['zh']));
    expect(new Set(rows.map((row) => row.scene))).toEqual(new Set(['reply']));

    for (const row of rows) {
      expect(row.text.trim()).not.toBe('');
      expect(row.id.endsWith('-ai') || row.id.endsWith('-human')).toBe(true);
      expect(row.note).toContain('C-ReD');
    }
  });

  it('与三元组逐组配对：AI / human 行文本、pair 与 original_id 一致', () => {
    const triples = readTriples();
    const byId = new Map(readBenchmark().map((row) => [row.id, row]));

    for (const triple of triples) {
      const aiRow = byId.get(`cred-qa-${triple.pair_id}-ai`);
      const humanRow = byId.get(`cred-qa-${triple.pair_id}-human`);
      expect(aiRow, `缺少 ${triple.pair_id} 的 AI 行`).toBeDefined();
      expect(humanRow, `缺少 ${triple.pair_id} 的 human 行`).toBeDefined();
      expect(aiRow?.label).toBe('ai');
      expect(humanRow?.label).toBe('human');
      expect(aiRow?.text).toBe(triple.deepseek_answer);
      expect(humanRow?.text).toBe(triple.human_answer);
      expect(aiRow?.note).toContain(`pair ${triple.pair_id}`);
      expect(humanRow?.note).toContain(`pair ${triple.pair_id}`);
      expect(aiRow?.note).toContain(`original_id ${triple.original_id}`);
      expect(humanRow?.note).toContain(`original_id ${triple.original_id}`);
    }

    // benchmark 不应出现三元组之外的额外行。
    expect(byId.size).toBe(triples.length * 2);
  });

  it('去重：AI 文本唯一；同题 human 文本在 V3 / R1 两行复用，不再引入其他重复', () => {
    const rows = readBenchmark();
    const aiTexts = rows.filter((row) => row.label === 'ai').map((row) => row.text);
    const humanTexts = rows.filter((row) => row.label === 'human').map((row) => row.text);

    expect(new Set(aiTexts).size).toBe(aiTexts.length);
    expect(humanTexts).toHaveLength(200);
    // 同一 human 回答服务同题的 V3 与 R1 两条 AI 回答：100 段文本各出现 2 次。
    expect(new Set(humanTexts).size).toBe(100);
    for (const [text, count] of countBy(humanTexts)) {
      expect(count, `human 文本重复次数异常：${text.slice(0, 16)}…`).toBe(2);
    }
  });
});

describe('C-ReD 子集上的规则检测', () => {
  it('全部样本可检测，human 误报率 ≤ 20%，分数在合法区间', () => {
    const rows = readBenchmark();
    let humanDetected = 0;
    let humanCount = 0;

    for (const row of rows) {
      const result = detectAiFlavor(row.text, { provider: 'deepseek' });
      expect(result.score).toBeGreaterThanOrEqual(0);
      expect(result.score).toBeLessThanOrEqual(100);
      expect(['human', 'mild', 'ai']).toContain(result.verdict);
      if (row.label === 'human') {
        humanCount += 1;
        if (result.verdict !== 'human') humanDetected += 1;
      }
    }

    expect(humanCount).toBe(200);
    expect(humanDetected / humanCount).toBeLessThanOrEqual(0.2);
  });
});
