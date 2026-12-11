/**
 * 评测语料提供方隔离检查（spec-004 FR-9）。
 *
 * 断言仓库内已提交的语料符合 decision-007：
 * - DeepSeek 目录只含 DeepSeek 生成文本；
 * - ChatGPT / HC3 外部目录只含 ChatGPT 对比语料；
 * - generic 目录只含人工撰写、无模型生成的通用人类文本；
 * - benchmark 配置引用新路径，旧混合路径已删除。
 *
 * 全部为只读检查，不联网、不写仓库文件。
 */

import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = process.cwd();

/** 读取 JSONL 并解析为对象数组。 */
async function readJsonl(relativePath: string): Promise<Record<string, unknown>[]> {
  const content = await readFile(join(REPO_ROOT, relativePath), 'utf8');
  return content
    .split(/\r?\n/u)
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

/** 判断路径是否存在。 */
async function exists(relativePath: string): Promise<boolean> {
  try {
    await access(join(REPO_ROOT, relativePath));
    return true;
  } catch {
    return false;
  }
}

describe('通用人类文本（generic/）', () => {
  it('30 条全部为 human、无 provider / generic 标记，note 标注来源与 id 唯一', async () => {
    const rows = await readJsonl('tests/fixtures/corpus/generic/human.jsonl');
    expect(rows).toHaveLength(30);
    expect(rows.every((row) => row.label === 'human')).toBe(true);
    expect(rows.every((row) => row.language === 'zh')).toBe(true);
    expect(rows.every((row) => row.provider === undefined || row.provider === 'generic')).toBe(
      true,
    );
    expect(
      rows.every(
        (row) =>
          typeof row.note === 'string' &&
          row.note.startsWith('generic human · from curated corpus'),
      ),
    ).toBe(true);
    expect(rows.every((row) => typeof row.text === 'string' && row.text.trim() !== '')).toBe(true);
    expect(rows.map((row) => row.id)).toEqual(
      Array.from(
        { length: 30 },
        (_, index) => `generic-human-${String(index + 1).padStart(3, '0')}`,
      ),
    );

    // 来源可追溯：通用人类文本逐条来自人工标注语料的 human 样本，而非 AI 样本。
    const curated = await readJsonl('tests/fixtures/corpus/deepseek.jsonl');
    const curatedHumanTexts = new Set(
      curated.filter((row) => row.label === 'human').map((row) => row.text),
    );
    expect(rows.every((row) => curatedHumanTexts.has(row.text))).toBe(true);
  });

  it('不含任何 DeepSeek / ChatGPT 生成文本（与两份 AI 语料正文无交集）', async () => {
    const generic = await readJsonl('tests/fixtures/corpus/generic/human.jsonl');
    const genericTexts = new Set(generic.map((row) => row.text));
    const deepseekAi = await readJsonl(
      'tests/fixtures/corpus/real/deepseek/deepseek-sampled.jsonl',
    );
    const hc3 = await readJsonl('tests/fixtures/corpus/external/chatgpt/hc3-zh-sample.jsonl');
    const modelTexts = [
      ...deepseekAi.map((row) => row.text),
      ...hc3.filter((row) => row.label === 'ai').map((row) => row.text),
    ];
    expect(modelTexts.some((text) => genericTexts.has(text))).toBe(false);
  });
});

describe('DeepSeek 专属目录（real/deepseek/）', () => {
  it('只含 DeepSeek 提供的样本，真实评测集为 30 ai + 30 generic human', async () => {
    const sampled = await readJsonl('tests/fixtures/corpus/real/deepseek/deepseek-sampled.jsonl');
    const rewrite = await readJsonl(
      'tests/fixtures/corpus/real/deepseek/deepseek-sampled-rewrite.jsonl',
    );
    const benchmark = await readJsonl(
      'tests/fixtures/corpus/real/deepseek/deepseek-real-vs-generic-human.jsonl',
    );

    expect(sampled).toHaveLength(30);
    expect(rewrite).toHaveLength(20);
    expect([...sampled, ...rewrite].every((row) => row.provider === 'deepseek')).toBe(true);
    expect([...sampled, ...rewrite].every((row) => row.label === 'ai')).toBe(true);

    const ai = benchmark.filter((row) => row.label === 'ai');
    const human = benchmark.filter((row) => row.label === 'human');
    expect(ai).toHaveLength(30);
    expect(human).toHaveLength(30);
    expect(benchmark.every((row) => row.provider === 'deepseek')).toBe(true);
    expect(new Set(benchmark.map((row) => row.id)).size).toBe(60);

    // human 半必须是 generic human，不得再出现 HC3 / ChatGPT 来源。
    expect(
      human.every(
        (row) =>
          typeof row.note === 'string' &&
          row.note.startsWith('generic human · from curated corpus'),
      ),
    ).toBe(true);
    expect(benchmark.some((row) => typeof row.note === 'string' && row.note.includes('HC3'))).toBe(
      false,
    );
    expect(
      benchmark.some((row) => typeof row.note === 'string' && row.note.includes('CC BY-NC')),
    ).toBe(false);

    // AI 半正文与真实采样一致（只移动 / 组装，不重新采样）。
    expect(ai.map((row) => row.text)).toEqual(sampled.map((row) => row.text));
    const generic = await readJsonl('tests/fixtures/corpus/generic/human.jsonl');
    expect(human.map((row) => row.text)).toEqual(generic.map((row) => row.text));
  });
});

describe('DeepSeek 大样本目录（real/deepseek/，spec-005）', () => {
  it('100 条独立采样全为 DeepSeek ai；大样本评测集为 100 ai + 30 generic human，无 GPT 混入', async () => {
    const sampled = await readJsonl(
      'tests/fixtures/corpus/real/deepseek/deepseek-sampled-large.jsonl',
    );
    const benchmark = await readJsonl(
      'tests/fixtures/corpus/real/deepseek/deepseek-real-large-vs-generic-human.jsonl',
    );

    expect(sampled).toHaveLength(100);
    expect(sampled.every((row) => row.provider === 'deepseek')).toBe(true);
    expect(sampled.every((row) => row.label === 'ai')).toBe(true);
    expect(new Set(sampled.map((row) => row.id)).size).toBe(100);
    // 五场景各 20 条，note 含模型 / 日期。
    const scenes = new Map<string, number>();
    for (const row of sampled) {
      const scene = String(row.scene);
      scenes.set(scene, (scenes.get(scene) ?? 0) + 1);
    }
    expect([...scenes.values()]).toEqual([20, 20, 20, 20, 20]);
    expect(sampled.every((row) => String(row.note).includes('deepseek-v4.1-flash'))).toBe(true);
    expect(sampled.every((row) => String(row.note).includes('2026-12-10'))).toBe(true);

    const ai = benchmark.filter((row) => row.label === 'ai');
    const human = benchmark.filter((row) => row.label === 'human');
    expect(benchmark).toHaveLength(130);
    expect(ai).toHaveLength(100);
    expect(human).toHaveLength(30);
    expect(benchmark.every((row) => row.provider === 'deepseek')).toBe(true);
    expect(new Set(benchmark.map((row) => row.id)).size).toBe(130);
    expect(
      human.every(
        (row) =>
          typeof row.note === 'string' &&
          row.note.startsWith('generic human · from curated corpus') &&
          row.note.endsWith('evaluated with deepseek profile'),
      ),
    ).toBe(true);
    expect(
      benchmark.some(
        (row) =>
          typeof row.note === 'string' &&
          (row.note.includes('HC3') || row.note.includes('chatgpt')),
      ),
    ).toBe(false);

    // AI 半正文与 100 条独立采样完全一致（只组装，不重新采样）。
    expect(ai.map((row) => row.text)).toEqual(sampled.map((row) => row.text));
    const generic = await readJsonl('tests/fixtures/corpus/generic/human.jsonl');
    expect(human.map((row) => row.text)).toEqual(generic.map((row) => row.text));
  });
});

describe('ChatGPT 外部目录（external/chatgpt/）', () => {
  it('HC3 样本只标 chatgpt，60 human + 60 ChatGPT 回答，归属文件随目录迁移', async () => {
    const rows = await readJsonl('tests/fixtures/corpus/external/chatgpt/hc3-zh-sample.jsonl');
    expect(rows).toHaveLength(120);
    expect(rows.every((row) => row.provider === 'chatgpt')).toBe(true);
    expect(rows.filter((row) => row.label === 'human')).toHaveLength(60);
    expect(rows.filter((row) => row.label === 'ai')).toHaveLength(60);
    expect(
      rows.every((row) => typeof row.note === 'string' && row.note.startsWith('HC3-Chinese/')),
    ).toBe(true);
    expect(
      rows.some(
        (row) =>
          row.label === 'ai' && typeof row.note === 'string' && row.note.includes('deepseek'),
      ),
    ).toBe(false);

    const notice = await readFile(
      join(REPO_ROOT, 'tests/fixtures/corpus/external/chatgpt/HC3-NOTICE.md'),
      'utf8',
    );
    expect(notice).toContain('CC BY-SA 4.0');
    expect(notice).toContain('CC BY-NC 4.0');
    expect(notice).toContain('external/chatgpt/hc3-zh-sample.jsonl');
  });
});

describe('旧路径与 benchmark 配置', () => {
  it('旧混合 / 旧层级文件已删除', async () => {
    for (const relativePath of [
      'tests/fixtures/corpus/real/deepseek-real-vs-human.jsonl',
      'tests/fixtures/corpus/real/deepseek-sampled.jsonl',
      'tests/fixtures/corpus/real/deepseek-sampled-rewrite.jsonl',
      'tests/fixtures/corpus/external/hc3-zh-sample.jsonl',
      'tests/fixtures/corpus/external/HC3-NOTICE.md',
    ]) {
      expect(await exists(relativePath)).toBe(false);
    }
  });

  it('benchmark 报告包含大样本 report-only 指标（100 AI / 30 human）', async () => {
    const report = JSON.parse(
      await readFile(join(REPO_ROOT, 'reports/benchmark.json'), 'utf8'),
    ) as {
      datasets: Array<Record<string, unknown>>;
    };
    const large = report.datasets.find((dataset) => dataset.id === 'deepseek-real-large');
    expect(large).toMatchObject({
      provider: 'deepseek',
      gate: false,
      reportOnly: true,
      total: 130,
      ai: 100,
      human: 30,
      aiDetected: 16,
      humanDetected: 0,
      recall: 0.16,
      falsePositiveRate: 0,
    });
    expect(large?.confusion).toEqual({
      ai: { human: 84, mild: 11, ai: 5 },
      human: { human: 30, mild: 0, ai: 0 },
    });
    // 大样本不影响整体判定：两个 gate 数据集仍全部通过。
    const gateDatasets = report.datasets.filter((dataset) => dataset.gate === true);
    expect(gateDatasets.length).toBe(2);
    expect(gateDatasets.every((dataset) => dataset.passed === true)).toBe(true);
  });

  it('benchmark 配置按提供方引用新语料，gate / report-only 语义不变', async () => {
    const config = JSON.parse(
      await readFile(join(REPO_ROOT, 'eval/benchmark.config.json'), 'utf8'),
    ) as {
      datasets: Array<{
        id: string;
        corpus: string;
        provider: string;
        gate?: boolean;
        chart?: string;
      }>;
    };
    const byId = new Map(config.datasets.map((dataset) => [dataset.id, dataset]));
    expect([...byId.keys()]).toEqual([
      'deepseek-zh',
      'deepseek-real',
      'deepseek-real-large',
      'chatgpt-hc3',
    ]);

    const real = byId.get('deepseek-real');
    expect(real?.provider).toBe('deepseek');
    expect(real?.gate).toBe(true);
    expect(real?.corpus.endsWith('real/deepseek/deepseek-real-vs-generic-human.jsonl')).toBe(true);

    const large = byId.get('deepseek-real-large');
    expect(large?.provider).toBe('deepseek');
    expect(large?.gate).toBe(false);
    expect(large?.chart).toBeUndefined();
    expect(large?.corpus.endsWith('real/deepseek/deepseek-real-large-vs-generic-human.jsonl')).toBe(
      true,
    );

    const chatgpt = byId.get('chatgpt-hc3');
    expect(chatgpt?.provider).toBe('chatgpt');
    expect(chatgpt?.gate).toBe(false);
    expect(chatgpt?.chart).toBeUndefined();
    expect(chatgpt?.corpus.endsWith('external/chatgpt/hc3-zh-sample.jsonl')).toBe(true);

    // 配置里的相对路径都能解析到真实文件（相对 eval/ 目录）。
    for (const dataset of config.datasets) {
      expect(await exists(join('eval', dataset.corpus))).toBe(true);
    }
  });
});
