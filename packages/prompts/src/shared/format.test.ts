/**
 * 提示词拼装工具测试。
 */

import { describe, expect, it } from 'vitest';
import type { LintIssue } from '@remove-ai-feel/core';
import {
  MAX_REWRITE_ISSUES,
  joinSections,
  renderAntiPatterns,
  renderAudienceBlock,
  renderBulletList,
  renderConstraintSummary,
  renderExtraInstructionsBlock,
  renderIssuesBlock,
  renderLanguageDirective,
  renderNumbered,
  renderPersonaBlock,
  renderSampleLines,
  renderTopicBlock,
} from './format.ts';

describe('joinSections', () => {
  it('跳过空片段并用空行分隔', () => {
    expect(joinSections(['第一段', '', undefined, false, '  ', null, '第二段'])).toBe(
      '第一段\n\n第二段',
    );
  });

  it('全部为空时返回空串', () => {
    expect(joinSections([undefined, ''])).toBe('');
  });
});

describe('列表与语言指令', () => {
  it('渲染编号列表', () => {
    expect(renderNumbered(['甲', '乙', '丙'])).toBe('1. 甲\n2. 乙\n3. 丙');
  });

  it('渲染短横线列表', () => {
    expect(renderBulletList(['甲', '乙'])).toBe('- 甲\n- 乙');
  });

  it('语言指令与提示词语言一致', () => {
    expect(renderLanguageDirective('zh')).toContain('简体中文');
    expect(renderLanguageDirective('en')).toContain('English');
  });
});

describe('renderConstraintSummary', () => {
  it('中文按字数与中文标点描述', () => {
    const text = renderConstraintSummary(
      { maxChars: 60, maxSentences: 3, maxCommas: 2, noMarkdown: true, maxQuestions: 1 },
      'zh',
    );
    expect(text).toContain('不超过 60 字');
    expect(text).toContain('最多 3 句');
    expect(text).toContain('每句最多 2 个逗号');
    expect(text).toContain('最多 1 句问句');
    expect(text).toContain('不用 Markdown');
  });

  it('英文按词数描述并支持最少句数 / 禁止提问', () => {
    const text = renderConstraintSummary(
      {
        maxChars: 600,
        maxSentences: 12,
        maxCommas: 6,
        noMarkdown: false,
        minSentences: 3,
        allowQuestions: false,
      },
      'en',
    );
    expect(text).toContain('no more than 600 words');
    expect(text).toContain('at least 3 sentences');
    expect(text).toContain('ask no questions');
    expect(text).toContain('paragraph breaks and periods allowed');
  });

  it('long-form 中文摘要允许分段但禁止分点', () => {
    const text = renderConstraintSummary(
      {
        maxChars: 600,
        maxSentences: 12,
        maxCommas: 6,
        noMarkdown: false,
        minSentences: 3,
      },
      'zh',
    );
    expect(text).toContain('允许分段和句末句号');
    expect(text).toContain('不用标题、分点、加粗');
    expect(text).not.toContain('不用 Markdown');
  });
});

describe('renderSampleLines', () => {
  it('中文用「」包裹，最多 3 条', () => {
    const text = renderSampleLines(['一', '二', '三', '四'], 'zh');
    expect(text).toContain('人类样句');
    expect(text).toContain('1. 「一」');
    expect(text).toContain('2. 「二」');
    expect(text).toContain('3. 「三」');
    expect(text).not.toContain('「四」');
  });

  it('英文用双引号包裹', () => {
    const text = renderSampleLines(['yeah, maybe', 'too tired'], 'en');
    expect(text).toContain('Human samples');
    expect(text).toContain('1. "yeah, maybe"');
  });

  it('空样句返回空串', () => {
    expect(renderSampleLines(undefined, 'zh')).toBe('');
    expect(renderSampleLines(['', '  '], 'zh')).toBe('');
  });
});

describe('renderIssuesBlock', () => {
  const errorIssue: LintIssue = {
    code: 'max_chars',
    severity: 'error',
    message: '超过字数上限',
  };

  it('中文标注「第 n 轮未通过」并带问题码', () => {
    const text = renderIssuesBlock([errorIssue], 'zh', 2);
    expect(text).toContain('上一轮未通过的问题');
    expect(text).toContain('- 第 1 轮未通过：超过字数上限（max_chars）');
  });

  it('英文标注 Round 并带问题码', () => {
    const text = renderIssuesBlock([errorIssue], 'en', 3);
    expect(text).toContain('Issues flagged last round');
    expect(text).toContain('- Round 2 check failed: 超过字数上限 [max_chars]');
  });

  it('最多 8 条且 error 优先', () => {
    const many: LintIssue[] = [
      ...Array.from({ length: 6 }, (_, index) => ({
        code: `warn_${index}`,
        severity: 'warn' as const,
        message: `警告 ${index}`,
      })),
      { code: 'err_a', severity: 'error', message: '错误 A' },
      { code: 'warn_b', severity: 'warn', message: '警告 B' },
      { code: 'warn_c', severity: 'warn', message: '警告 C' },
      { code: 'warn_d', severity: 'warn', message: '警告 D' },
    ];
    const text = renderIssuesBlock(many, 'zh', 2);
    expect(text.match(/轮未通过：/g)?.length).toBe(MAX_REWRITE_ISSUES);
    expect(text.indexOf('错误 A')).toBeLessThan(text.indexOf('警告 0'));
  });

  it('没有问题列表时给出兜底提示', () => {
    expect(renderIssuesBlock([], 'zh', 2)).toContain('上一轮没有返回具体问题');
    expect(renderIssuesBlock([], 'en', 2)).toContain('No specific issues were returned');
  });
});

describe('renderAntiPatterns', () => {
  it('渲染标签、说明与示例', () => {
    const text = renderAntiPatterns(
      [{ id: 'service', label: '客服腔', description: '礼貌得像客服', examples: ['您好'] }],
      'zh',
    );
    expect(text).toContain('反模式清单');
    expect(text).toContain('- 客服腔：礼貌得像客服，例如「您好」');
  });

  it('英文用英文标点', () => {
    const text = renderAntiPatterns(
      [
        {
          id: 'cliche',
          label: 'Cliché vocabulary',
          description: 'overused words',
          examples: ['delve'],
        },
      ],
      'en',
    );
    expect(text).toContain('- Cliché vocabulary: overused words, e.g. "delve"');
  });
});

describe('话题 / 人设 / 受众 / 额外要求区块', () => {
  it('按语言渲染并保留原始内容', () => {
    expect(renderTopicBlock('回应朋友约饭', 'zh')).toContain('【要写什么】\n回应朋友约饭');
    expect(renderPersonaBlock('话少的程序员', 'zh')).toContain('说话的人设 / 声音');
    expect(renderAudienceBlock('老朋友', 'zh')).toContain('说给谁听');
    expect(renderExtraInstructionsBlock('别用「呀」', 'zh')).toContain('额外要求');
    expect(renderTopicBlock('reply to a friend', 'en')).toContain('[What to write]');
    expect(renderPersonaBlock('a blunt engineer', 'en')).toContain('[Persona and voice]');
    expect(renderAudienceBlock('a close friend', 'en')).toContain('[Audience]');
    expect(renderExtraInstructionsBlock('keep it short', 'en')).toContain('[Extra requirements]');
  });

  it('缺省或空白时返回空片段', () => {
    for (const render of [
      renderTopicBlock,
      renderPersonaBlock,
      renderAudienceBlock,
      renderExtraInstructionsBlock,
    ]) {
      expect(render(undefined, 'zh')).toBe('');
      expect(render('   ', 'en')).toBe('');
    }
  });
});
