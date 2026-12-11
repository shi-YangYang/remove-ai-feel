import { describe, expect, it } from 'vitest';
import { lintConversation, lintSpeech, needsStyleRetry, structureMetrics } from '../index.ts';

describe('lintSpeech（单条文本 lint）', () => {
  it('干净短句无 issue', () => {
    expect(lintSpeech('今天有点累，我先回去了', { maxChars: 22 })).toEqual([]);
    expect(lintSpeech('嗯', { maxChars: 22 })).toEqual([]);
  });

  it('空文本报 empty', () => {
    expect(lintSpeech('   ', { maxChars: 10 })).toEqual([
      { code: 'empty', severity: 'error', message: '内容为空' },
    ]);
  });

  it('超长 / 逗号过多 / 问句超限分别报 error', () => {
    const tooLong = lintSpeech('今'.repeat(30), { maxChars: 22 });
    expect(tooLong.map((issue) => issue.code)).toContain('too_long');

    const commas = lintSpeech('一，二，三，四', { maxChars: 22, maxCommas: 2 });
    expect(commas.map((issue) => issue.code)).toContain('too_many_commas');

    const questions = lintSpeech('真的吗？真的吗？真的吗？', { maxChars: 40, maxQuestions: 2 });
    expect(questions.map((issue) => issue.code)).toContain('too_many_questions');
  });

  it('AI 腔分数与场景规则组都会报 error', () => {
    const issues = lintSpeech('首先，我们要明确目标；其次，拆解步骤。', { maxChars: 40 });
    const codes = issues.map((issue) => issue.code);
    expect(codes).toContain('ai_flavor');
    expect(codes).toContain('written_connector');
  });

  it('客服腔 / 旁白 / 总结 / 否定平行 / 导览 / 格式装饰各有对应组', () => {
    const cases: ReadonlyArray<readonly [string, string]> = [
      ['很高兴为您服务', 'customer_service'],
      ['（他笑了笑，转身走开）', 'narrative'],
      ['总的来说，今天很充实', 'summary'],
      ['不是因为你不够努力，而是因为方法不对', 'negation_parallel'],
      ['接下来，我们一起看看', 'guide'],
      ['今天真开心😄', 'format_decor'],
    ];
    for (const [text, code] of cases) {
      expect(lintSpeech(text, { maxChars: 40 }).map((issue) => issue.code)).toContain(code);
    }
  });

  it('单条文本的重复开头会报 error', () => {
    const issues = lintSpeech('我先走。我先忙。我先说。', { maxChars: 40 });
    expect(issues.map((issue) => issue.code)).toContain('repeated_opening');
  });

  it('long-form 场景放宽默认逗号数与 AI 腔上限', () => {
    const text = '在一定程度上，进一步建立健全';
    expect(lintSpeech(text, { maxChars: 40 }).map((issue) => issue.code)).toContain('ai_flavor');
    expect(lintSpeech(text, { maxChars: 40, scene: 'long-form' })).toEqual([]);
  });

  it('thought 场景放宽默认逗号数与 AI 腔上限', () => {
    const text = '在一定程度上，认真做，慢慢来';
    expect(lintSpeech(text, { maxChars: 40 }).map((issue) => issue.code)).toContain('ai_flavor');
    expect(lintSpeech(text, { maxChars: 40, scene: 'thought' })).toEqual([]);
  });

  it('引号内的台词引用不触发规则组', () => {
    expect(lintSpeech('他说「很高兴为您服务」，然后走了', { maxChars: 40 })).toEqual([]);
  });

  it('英文助手套话与书面连接词会触发英文规则', () => {
    const assistant = lintSpeech('Certainly! I hope this helps.', { maxChars: 100 });
    expect(assistant.map((issue) => issue.code)).toContain('customer_service');
    expect(assistant.map((issue) => issue.code)).toContain('ai_flavor');

    const connector = lintSpeech('Furthermore, this is important.', { maxChars: 100 });
    expect(connector.map((issue) => issue.code)).toContain('written_connector');
  });

  it('显式 language 覆盖自动判定（英文文本按中文规则检查）', () => {
    expect(
      lintSpeech('Furthermore, this is important.', { maxChars: 100, language: 'zh' }),
    ).toEqual([]);
  });
});

describe('needsStyleRetry', () => {
  it('只有 error 触发重写', () => {
    expect(needsStyleRetry([{ code: 'warn', severity: 'warn', message: 'x' }])).toBe(false);
    expect(needsStyleRetry([{ code: 'err', severity: 'error', message: 'x' }])).toBe(true);
    expect(needsStyleRetry([])).toBe(false);
    expect(
      needsStyleRetry([
        { code: 'warn', severity: 'warn', message: 'x' },
        { code: 'err', severity: 'error', message: 'y' },
      ]),
    ).toBe(true);
  });
});

describe('lintConversation（整段 lint）', () => {
  it('短句对话只有 warn，不触发重写', () => {
    const result = lintConversation(['嗯', '今天有点累', '我先回去了', '明天见？']);
    expect(needsStyleRetry(result.issues)).toBe(false);
    expect(result.issues.every((issue) => issue.severity === 'warn')).toBe(true);
    expect(result.metrics.avgSentenceLength).toBeLessThanOrEqual(18);
  });

  it('长句堆叠触发逐句超长与批次平均句长 error', () => {
    const result = lintConversation(
      [
        '今天早上我先把场地仔细检查了一遍，然后带着大家把热身训练也做完了',
        '我觉得这样的安排对每个人来说都比较稳妥一些，也不容易出什么岔子',
        '等下午有空的时候我们再把明天的流程完整地过一遍，确认没有问题',
        '那就先这样定下来，回头有什么问题的话我们再随时沟通和调整',
      ],
      { maxLineChars: 30 },
    );
    const codes = result.issues.map((issue) => issue.code);
    expect(codes).toContain('batch_avg_too_long');
    expect(codes).toContain('too_long');
    expect(needsStyleRetry(result.issues)).toBe(true);
  });

  it('重复开头触发 error；缺少短句只是 warn', () => {
    const repeated = lintConversation(['我去看看。', '我去拿点东西。', '我先走了。', '嗯']);
    expect(repeated.issues.map((issue) => issue.code)).toContain('batch_repeated_opening');
    expect(needsStyleRetry(repeated.issues)).toBe(true);

    const noShort = lintConversation([
      '今天天气真的很不错',
      '我去场地那边看一看',
      '等一会儿再聊这件事',
      '那就先这样定下来吧',
    ]);
    const warn = noShort.issues.find((issue) => issue.code === 'batch_no_short_line');
    expect(warn?.severity).toBe('warn');
    expect(needsStyleRetry(noShort.issues)).toBe(false);
  });

  it('过度碎片化只给 warn（不触发重写）', () => {
    const choppy = lintConversation(['嗯', '行', '走', '好']);
    expect(choppy.issues.map((issue) => issue.code)).toContain('batch_avg_too_short');
    expect(choppy.issues.map((issue) => issue.code)).toContain('batch_too_choppy');
    expect(choppy.issues.every((issue) => issue.severity === 'warn')).toBe(true);
    expect(needsStyleRetry(choppy.issues)).toBe(false);
  });

  it('lineIssues 下标与输入一致，聚合 issues 带句子序号，metrics 与 structureMetrics 一致', () => {
    const texts = ['嗯', '今天有点累，我先回去了', '首先，我们要明确目标'];
    const result = lintConversation(texts);
    expect(result.lineIssues).toHaveLength(texts.length);
    expect(result.lineIssues[0]).toEqual([]);
    expect(result.lineIssues[2]?.map((issue) => issue.code)).toContain('written_connector');
    for (const issue of result.issues.filter((entry) => !entry.code.startsWith('batch_'))) {
      expect(issue.message).toMatch(/^第 \d+ 句：/u);
    }
    expect(result.metrics).toEqual(structureMetrics(texts));
  });

  it('英文对话按英文口径统计批次指标', () => {
    const result = lintConversation(['I went home. I ate dinner.']);
    expect(result.metrics.language).toBe('en');
    expect(result.metrics.latinWords).toBe(6);
    expect(result.issues.map((issue) => issue.code)).not.toContain('batch_avg_too_long');
  });

  it('显式阈值覆盖默认值（maxAvgChars / maxLineCommas / aiScoreLimit）', () => {
    const result = lintConversation(
      ['I went home. I ate dinner.', 'I read a book. I went to bed.'],
      { maxAvgChars: 2, maxLineCommas: 0, aiScoreLimit: 1 },
    );
    expect(result.issues.map((issue) => issue.code)).toContain('batch_avg_too_long');
  });
});

describe('lintSpeech 语言感知长度单位', () => {
  it('60 词英文不被字符上限误判，中文仍按字符', () => {
    const words60 = Array.from({ length: 60 }, () => 'word').join(' ');
    expect(
      lintSpeech(words60, { maxChars: 60, language: 'en' }).map((issue) => issue.code),
    ).not.toContain('too_long');
    expect(
      lintSpeech(words60, { maxChars: 60, language: 'zh' }).map((issue) => issue.code),
    ).toContain('too_long');
  });

  it('英文超限文案使用 words，中文使用「字」', () => {
    const en = lintSpeech('one two three four five', { maxChars: 4, language: 'en' });
    const enTooLong = en.find((issue) => issue.code === 'too_long');
    expect(enTooLong?.message).toContain('words');
    expect(enTooLong?.message).not.toContain('字');

    const zh = lintSpeech('今'.repeat(30), { maxChars: 22, language: 'zh' });
    const zhTooLong = zh.find((issue) => issue.code === 'too_long');
    expect(zhTooLong?.message).toContain('字');
  });

  it('mixed 按中文（可见字符）计量', () => {
    const issues = lintSpeech('hello 世界', { maxChars: 5, language: 'mixed' });
    const tooLong = issues.find((issue) => issue.code === 'too_long');
    expect(tooLong).toBeDefined();
    expect(tooLong?.message).toContain('字');
  });

  it('英文 maxCommas / maxQuestions 仍按标点与句数', () => {
    expect(
      lintSpeech('one, two, three, four', {
        maxChars: 100,
        maxCommas: 2,
        language: 'en',
      }).map((issue) => issue.code),
    ).toContain('too_many_commas');
    expect(
      lintSpeech('Really? Are you sure? Why not?', {
        maxChars: 100,
        maxQuestions: 2,
        language: 'en',
      }).map((issue) => issue.code),
    ).toContain('too_many_questions');
  });
});
