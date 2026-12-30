import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const path = 'datasets/public-qa/questions-human.jsonl';
const rows = readFileSync(path, 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line) as Record<string, string>);

describe('公共数据集 questions + human replies', () => {
  it('至少 1000 条，字段完整且 id 唯一', () => {
    expect(rows.length).toBeGreaterThanOrEqual(1000);
    expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
    for (const row of rows) {
      expect(row.question?.trim()).toBeTruthy();
      expect(row.human_reply?.trim()).toBeTruthy();
      expect(row.source).toBeTruthy();
      expect(row.language).toMatch(/^(zh|en)$/u);
      expect(row.license).toBe('CC-BY-SA-4.0');
    }
  });

  it('按五个来源各 240 条分层，问题唯一', () => {
    expect(rows.length).toBe(1200);
    const sources = new Set(rows.map((row) => row.source));
    expect([...sources].sort()).toEqual([
      'finance',
      'medicine',
      'open_qa',
      'reddit_eli5',
      'wiki_csai',
    ]);
    for (const source of sources) {
      expect(rows.filter((row) => row.source === source)).toHaveLength(240);
    }
    expect(new Set(rows.map((row) => row.question)).size).toBe(rows.length);
  });
});
