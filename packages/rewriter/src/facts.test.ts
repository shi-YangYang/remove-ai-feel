/**
 * 确定性事实提取 / 对比测试（decision-013）。
 */

import { describe, expect, it } from 'vitest';
import { diffFacts, extractFacts, formatFactTokens } from './facts.ts';

describe('extractFacts', () => {
  it('提取数字、百分比、日期、引号专名与大写缩写', () => {
    const facts = extractFacts(
      '2026年12月11日，预算 1,000 万元，增长 25%，引用《三体》和 NASA 的 GPT-6.3 报告。',
    );
    expect(facts).toContainEqual({ category: 'date', value: '2026-12-11' });
    expect(facts).toContainEqual({ category: 'number', value: '1000' });
    expect(facts).toContainEqual({ category: 'percent', value: '25%' });
    expect(facts).toContainEqual({ category: 'quoted', value: '三体' });
    expect(facts).toContainEqual({ category: 'abbreviation', value: 'NASA' });
    expect(facts).toContainEqual({ category: 'abbreviation', value: 'GPT-6.3' });
  });

  it('全角数字 / 百分号与千分位归一化', () => {
    const facts = extractFacts('２０２６-１２-１１ 收入 １，０００ 元，增长 ５０％');
    expect(facts).toContainEqual({ category: 'date', value: '2026-12-11' });
    expect(facts).toContainEqual({ category: 'number', value: '1000' });
    expect(facts).toContainEqual({ category: 'percent', value: '50%' });
  });

  it('普通小写英文与普通句子不产生大写缩写', () => {
    const facts = extractFacts('this is a normal sentence with an apple');
    expect(facts).toEqual([]);
  });
});

describe('diffFacts', () => {
  it('识别缺失与新增事实', () => {
    const diff = diffFacts(
      '2026-12-11 预算 1,000 元，增长 25%，引用《三体》。',
      '预算 1000 元，增长 30%，引用《三体》和 NASA。',
    );
    expect(diff.missing).toEqual([
      { category: 'date', value: '2026-12-11' },
      { category: 'percent', value: '25%' },
    ]);
    expect(diff.added).toEqual([
      { category: 'abbreviation', value: 'NASA' },
      { category: 'percent', value: '30%' },
    ]);
    // 1,000 与 1000 归一化后视为同一事实。
    expect(diff.missing.some((token) => token.value === '1000')).toBe(false);
  });

  it('事实完全一致时无差异', () => {
    expect(diffFacts('预算 1,000 元，增长 25%', '增长 25%，预算 1000 元')).toEqual({
      missing: [],
      added: [],
    });
  });
});

describe('formatFactTokens', () => {
  it('格式化并限制条数', () => {
    const tokens = Array.from({ length: 10 }, (_, index) => ({
      category: 'number' as const,
      value: String(index),
    }));
    expect(formatFactTokens(tokens)).toBe('0、1、2、3、4、5、6、7');
  });
});
