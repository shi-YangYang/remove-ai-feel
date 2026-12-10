/**
 * 真实输出重写效果报告渲染测试（`scripts/real-rewrite-report.ts`）。
 *
 * 全部离线：固定评估结果 + 纯函数渲染，不调用真实模型。
 */

import { describe, expect, it } from 'vitest';
import type { ProviderId, StyleScene } from '@remove-ai-feel/core';
import {
  buildRewriteReport,
  evaluateRewrites,
  REWRITE_REPORT_SCHEMA_VERSION,
} from './real-rewrite-eval.ts';
import type {
  RealRewriteReport,
  RewriteInputRow,
  RewriteOutputLike,
  RewriteSampleResult,
  RewriteSamplingParameters,
} from './real-rewrite-eval.ts';
import {
  formatMaxTokensByScene,
  formatPercent,
  formatSamplingTemperature,
  renderPrettierJsonValue,
  renderRealRewriteJson,
  renderRealRewriteMarkdown,
  renderRealRewriteSvg,
  renderReproduceCommand,
  renderRewriteSummaryLines,
  shellQuote,
} from './real-rewrite-report.ts';

/** 典型 AI 腔文本。 */
const AI_TEXT =
  '总的来说，这不是一段普通的对话，而是充满温度的交流。首先我们需要理解，其次需要感受。';

/** 典型人类文本（改写目标）。 */
const HUMAN_TEXT = '行 那明天下午吧 我看看时间再回你';

/** 固定采样参数（模拟真实运行记录：5 场景、20 条、3 个归属头）。 */
const SAMPLING: RewriteSamplingParameters = {
  requestedCount: 20,
  temperature: 1,
  maxTokensByScene: { chat: 200, post: 200, reply: 200, 'long-form': 1600, thought: 150 },
  systemPrompt: '你是一个乐于助人的 AI 助手。',
  delayMs: 200,
  headers: ['x-opencode-session', 'x-deepseek-harness-session-id', 'User-Agent'],
  note: '采样运行时直接记录（--delay-ms / --header 名称来自本次调用）',
};

/** 固定来源信息（模拟真实采样语料）。 */
const SOURCE = {
  corpus: 'tests/fixtures/corpus/real/deepseek/deepseek-sampled-rewrite.jsonl',
  provider: 'deepseek' as ProviderId,
  model: 'deepseek-v4.1-flash',
  note: 'real model sampling · deepseek-v4.1-flash · 2026-12-10',
  samplingParameters: SAMPLING,
};

/** 成功的假改写结果。 */
const SUCCESS_OUTPUT: RewriteOutputLike = {
  text: HUMAN_TEXT,
  packVersion: '0.1.0',
  attempts: 2,
  styleRetries: 1,
  cleaned: true,
};

/** 输入行工厂。 */
function row(id: string, text: string, scene: StyleScene = 'chat'): RewriteInputRow {
  return { id, scene, text };
}

/** 评估两行（第二行失败）后的样本，供聚合 / 渲染测试复用。 */
async function createMixedSamples(): Promise<RewriteSampleResult[]> {
  const rows = [row('real-deepseek-chat-01', AI_TEXT), row('real-deepseek-chat-02', AI_TEXT)];
  return evaluateRewrites({
    rows,
    provider: 'deepseek',
    rewrite: async (input) => {
      if (input.id.endsWith('02')) throw new Error('请求超时（mock）');
      return SUCCESS_OUTPUT;
    },
  });
}
describe('renderPrettierJsonValue / renderRealRewriteJson', () => {
  it('按 Prettier 习惯折叠短数组与短对象、展开长结构', () => {
    expect(renderPrettierJsonValue({ a: 1, b: [1, 2], c: {} })).toBe(
      '{ "a": 1, "b": [1, 2], "c": {} }',
    );
    const longArray = Array.from({ length: 30 }, (_, index) => index);
    const rendered = renderPrettierJsonValue(longArray);
    expect(rendered.startsWith('[\n')).toBe(true);
    expect(rendered.endsWith('\n]')).toBe(true);
  });

  it('JSON 报告确定性、末尾换行、可解析且不含运行环境路径', async () => {
    const report = buildRewriteReport({ ...SOURCE, samples: await createMixedSamples() });
    const first = renderRealRewriteJson(report);
    const second = renderRealRewriteJson(report);
    expect(first).toBe(second);
    expect(first.endsWith('\n')).toBe(true);
    const parsed = JSON.parse(first) as RealRewriteReport;
    expect(parsed.schemaVersion).toBe(REWRITE_REPORT_SCHEMA_VERSION);
    expect(parsed.source.samplingParameters).toEqual(SAMPLING);
    expect(parsed.samples).toHaveLength(2);
    expect(first).not.toContain(process.cwd());
    expect(first).not.toContain(tmpdirPrefix());
  });
});
describe('renderRealRewriteMarkdown', () => {
  it('包含来源、汇总表、样本明细与复现命令，且确定性', async () => {
    const samples = await createMixedSamples();
    const report = buildRewriteReport({ ...SOURCE, samples });
    const markdown = renderRealRewriteMarkdown(report);
    expect(markdown).toBe(renderRealRewriteMarkdown(report));
    expect(markdown.endsWith('\n')).toBe(true);
    expect(markdown).toContain('# 真实模型输出重写效果');
    expect(markdown).toContain('deepseek-v4.1-flash');
    expect(markdown).toContain('AI 腔平均分');
    expect(markdown).toContain('lint 通过率');
    expect(markdown).toContain('## 样本明细');
    expect(markdown).toContain('real-deepseek-chat-01');
    expect(markdown).toContain('## 失败样本');
    expect(markdown).toContain('请求超时（mock）');
    expect(markdown).toContain('pnpm sample:real --provider deepseek');
    expect(markdown).toContain('成功评估 1 / 失败 1');
    // R-1：采样参数写入报告来源。
    expect(markdown).toContain('采样参数：temperature 1');
    expect(markdown).toContain(
      'max_tokens chat 200 / post 200 / reply 200 / long-form 1600 / thought 150',
    );
    expect(markdown).toContain('采样系统提示：你是一个乐于助人的 AI 助手。');
    expect(markdown).toContain(
      '自定义请求头（仅名称）：x-opencode-session、x-deepseek-harness-session-id、User-Agent（值不入库）',
    );
    expect(markdown).toContain('参数记录：采样运行时直接记录');
    // R-2：复现命令的输出来自 source.corpus，不是硬编码的采样文件。
    expect(markdown).toContain(
      '--output tests/fixtures/corpus/real/deepseek/deepseek-sampled-rewrite.jsonl',
    );
    expect(markdown).not.toContain(
      '--output tests/fixtures/corpus/real/deepseek/deepseek-sampled.jsonl',
    );
    expect(markdown).toContain('--count 20');
  });

  it('全部成功时不出现失败章节，摘要写明成功数', async () => {
    const samples = await evaluateRewrites({
      rows: [row('real-deepseek-chat-01', AI_TEXT)],
      provider: 'deepseek',
      rewrite: async () => ({ ...SUCCESS_OUTPUT, text: HUMAN_TEXT }),
    });
    const report = buildRewriteReport({ ...SOURCE, samples });
    const markdown = renderRealRewriteMarkdown(report);
    expect(markdown).not.toContain('## 失败样本');
    expect(markdown).toContain('成功评估 1 / 失败 0');
    expect(markdown).toContain('## 复现');
  });
});
describe('renderRealRewriteSvg', () => {
  it('输出合法 SVG 骨架、六项指标与图例，且确定性', async () => {
    const report = buildRewriteReport({ ...SOURCE, samples: await createMixedSamples() });
    const svg = renderRealRewriteSvg(report);
    expect(svg).toBe(renderRealRewriteSvg(report));
    expect(svg.startsWith('<svg ')).toBe(true);
    expect(svg.endsWith('</svg>\n')).toBe(true);
    expect(svg).toContain('AI 腔平均分');
    expect(svg).toContain('平均句长');
    expect(svg).toContain('短句占比');
    expect(svg).toContain('逗号密度');
    expect(svg).toContain('文风评分');
    expect(svg).toContain('lint 通过率');
    expect(svg).toContain('改写前');
    expect(svg).toContain('改写后');
    expect(svg).toContain('失败 1 条');
    expect(svg).toContain('采样参数：temperature 1');
    expect(svg).toContain(
      'max_tokens：chat 200 / post 200 / reply 200 / long-form 1600 / thought 150',
    );
    expect(svg).toContain('采样系统提示：你是一个乐于助人的 AI 助手。');
    expect(svg).toContain('自定义请求头 3 个');
    expect(svg).not.toContain('NaN');
    expect(svg).not.toContain('undefined');
  });

  it('XML 特殊字符被转义（语料路径 / note）', async () => {
    const report = buildRewriteReport({
      ...SOURCE,
      corpus: 'tests/fixtures/real/a&b<c>.jsonl',
      note: 'note with <tag> & "quotes"',
      samples: await createMixedSamples(),
    });
    const svg = renderRealRewriteSvg(report);
    expect(svg).toContain('a&amp;b&lt;c&gt;');
    expect(svg).toContain('&lt;tag&gt; &amp; &quot;quotes&quot;');
    expect(svg).not.toContain('<tag>');
  });

  it('无成功样本时不崩溃且展示空值', () => {
    const samples: RewriteSampleResult[] = [];
    const report = buildRewriteReport({ ...SOURCE, samples });
    const svg = renderRealRewriteSvg(report);
    expect(svg).toContain('全部样本改写成功');
    expect(svg).not.toContain('NaN');
  });
});
describe('renderReproduceCommand', () => {
  it('provider / 条数 / 输出路径 / 请求头全部取自 source，不硬编码', async () => {
    const report = buildRewriteReport({
      ...SOURCE,
      corpus: 'tests/fixtures/corpus/real/deepseek/custom-snapshot.jsonl',
      samplingParameters: {
        ...SAMPLING,
        requestedCount: 3,
        delayMs: 0,
        headers: ['x-opencode-session'],
      },
      samples: await createMixedSamples(),
    });
    expect(renderReproduceCommand(report)).toEqual([
      'pnpm sample:real --provider deepseek --count 3 --rewrite \\',
      '  --output tests/fixtures/corpus/real/deepseek/custom-snapshot.jsonl \\',
      '  --delay-ms 0 \\',
      '  --header "x-opencode-session: <值>"',
    ]);
  });

  it('requestedCount 为 0 时回退 sampleCount；路径含空格时加引号', async () => {
    const report = buildRewriteReport({
      ...SOURCE,
      corpus: 'tests/fixtures/real corpus/snapshot.jsonl',
      samplingParameters: { ...SAMPLING, requestedCount: 0, headers: [] },
      samples: await createMixedSamples(),
    });
    const lines = renderReproduceCommand(report);
    expect(lines[0]).toContain('--count 2');
    expect(lines[1]).toContain('"tests/fixtures/real corpus/snapshot.jsonl"');
    expect(lines).toHaveLength(3);
  });
});
describe('采样参数展示', () => {
  it('温度 / 按场景 max_tokens / 空值降级', () => {
    expect(formatSamplingTemperature(SAMPLING)).toBe('1');
    expect(formatSamplingTemperature({ ...SAMPLING, temperature: null })).toContain('未设置');
    expect(formatMaxTokensByScene(SAMPLING)).toBe(
      'chat 200 / post 200 / reply 200 / long-form 1600 / thought 150',
    );
    expect(formatMaxTokensByScene({ ...SAMPLING, maxTokensByScene: {} })).toBe('—');
  });

  it('shellQuote 只对含空白 / 特殊字符的参数加引号', () => {
    expect(shellQuote('tests/a.jsonl')).toBe('tests/a.jsonl');
    expect(shellQuote('tests/a b.jsonl')).toBe('"tests/a b.jsonl"');
    expect(shellQuote('a"b')).toBe('"a\\"b"');
  });
});
describe('renderRewriteSummaryLines', () => {
  it('控制台摘要包含成功 / 失败数、前后分数、lint 通过率与重写次数', async () => {
    const report = buildRewriteReport({ ...SOURCE, samples: await createMixedSamples() });
    const lines = renderRewriteSummaryLines(report);
    expect(lines).toHaveLength(5);
    expect(lines[0]).toContain('成功 1 / 失败 1');
    expect(lines[1]).toContain('AI 腔平均分');
    expect(lines[3]).toContain('lint 通过率');
    expect(lines[4]).toContain('重写次数');
  });
});
describe('formatPercent', () => {
  it('formatPercent 固定两位小数', () => {
    expect(formatPercent(0.8532)).toBe('85.32%');
    expect(formatPercent(0)).toBe('0.00%');
    expect(formatPercent(1)).toBe('100.00%');
  });
});
/** 可能是「运行环境路径」的常见前缀（防止报告写入绝对路径）。 */
function tmpdirPrefix(): string {
  return '/tmp/';
}
