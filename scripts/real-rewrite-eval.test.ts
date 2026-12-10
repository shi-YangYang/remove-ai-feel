/**
 * 真实输出重写效果评估与聚合测试（`scripts/real-rewrite-eval.ts`）。
 *
 * 全部离线：用假的 rewrite 执行器 / 固定文本，不调用真实模型。
 */

import { describe, expect, it } from 'vitest';
import type { ProviderId, StyleScene } from '@remove-ai-feel/core';
import {
  buildRewriteReport,
  evaluateRewrites,
  measureText,
  REWRITE_REPORT_SCHEMA_VERSION,
} from './real-rewrite-eval.ts';
import type {
  RewriteInputRow,
  RewriteOutputLike,
  RewriteSampleResult,
  RewriteSamplingParameters,
} from './real-rewrite-eval.ts';

/** 典型 AI 腔文本。 */
const AI_TEXT =
  '总的来说，这不是一段普通的对话，而是充满温度的交流。首先我们需要理解，其次需要感受。';

/** 典型人类文本（改写目标）。 */
const HUMAN_TEXT = '行 那明天下午吧 我看看时间再回你';

/** 固定采样参数（模拟真实运行记录）。 */
const SAMPLING: RewriteSamplingParameters = {
  requestedCount: 2,
  temperature: 1,
  maxTokensByScene: { chat: 200 },
  systemPrompt: '你是一个乐于助人的 AI 助手。',
  delayMs: 0,
  headers: [],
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
describe('measureText', () => {
  it('AI 腔文本 lint 不通过、分数高于人类文本', () => {
    const ai = measureText(AI_TEXT, 'deepseek', 'chat');
    const human = measureText(HUMAN_TEXT, 'deepseek', 'chat');
    expect(ai.lintPassed).toBe(false);
    expect(ai.lintErrorCount).toBeGreaterThan(0);
    expect(ai.lintErrorCodes.length).toBe(ai.lintErrorCount);
    expect(ai.aiScore).toBeGreaterThan(human.aiScore);
    expect(human.lintPassed).toBe(true);
    expect(human.lintErrorCount).toBe(0);
    expect(ai.avgSentenceLength).toBeGreaterThan(0);
    expect(ai.shortSentenceRatio).toBeGreaterThanOrEqual(0);
    expect(ai.commasPerKilo).toBeGreaterThan(0);
    expect(ai.styleScore).toBeGreaterThanOrEqual(0);
    expect(ai.styleScore).toBeLessThanOrEqual(100);
    expect(ai.verdict).not.toBe('human');
    expect(human.verdict).toBe('human');
  });
});
describe('evaluateRewrites', () => {
  it('成功样本记录 before / after 指标与重写元数据，并输出进度', async () => {
    const progress: string[] = [];
    const results = await evaluateRewrites({
      rows: [row('real-deepseek-chat-01', AI_TEXT)],
      provider: 'deepseek',
      rewrite: async () => SUCCESS_OUTPUT,
      onProgress: (line) => progress.push(line),
    });
    expect(results).toHaveLength(1);
    const result = results[0];
    expect(result?.id).toBe('real-deepseek-chat-01');
    expect(result?.scene).toBe('chat');
    expect(result?.failed).toBe(false);
    expect(result?.after).not.toBeNull();
    expect(result?.changed).toBe(true);
    expect(result?.attempts).toBe(2);
    expect(result?.styleRetries).toBe(1);
    expect(result?.cleaned).toBe(true);
    expect(result?.packVersion).toBe('0.1.0');
    expect(result?.error).toBeUndefined();
    expect(result?.after?.lintPassed).toBe(true);
    expect(progress).toHaveLength(1);
    expect(progress[0]).toContain('AI');
  });

  it('改写失败 / 空输出记录失败样本并继续评估后续样本（不中断、不抛错）', async () => {
    const results = await evaluateRewrites({
      rows: [
        row('real-deepseek-chat-01', AI_TEXT),
        row('real-deepseek-chat-02', AI_TEXT),
        row('real-deepseek-chat-03', AI_TEXT),
      ],
      provider: 'deepseek',
      rewrite: async (input) => {
        if (input.id.endsWith('01')) throw new Error('HTTP 500 服务不可用');
        if (input.id.endsWith('02')) return { ...SUCCESS_OUTPUT, text: '   ' };
        return SUCCESS_OUTPUT;
      },
    });
    expect(results).toHaveLength(3);
    expect(results[0]?.failed).toBe(true);
    expect(results[0]?.after).toBeNull();
    expect(results[0]?.error).toContain('HTTP 500');
    expect(results[1]?.failed).toBe(true);
    expect(results[1]?.error).toContain('改写结果为空文本');
    expect(results[2]?.failed).toBe(false);
  });

  it('失败样本错误文本经过调用方脱敏（密钥不出现在结果中）', async () => {
    const results = await evaluateRewrites({
      rows: [row('real-deepseek-chat-01', AI_TEXT)],
      provider: 'deepseek',
      rewrite: async () => {
        throw new Error('服务端回显 sk-secret-value 并失败');
      },
      redact: (message) => message.split('sk-secret-value').join('***'),
    });
    expect(results[0]?.failed).toBe(true);
    expect(results[0]?.error).toContain('***');
    expect(results[0]?.error).not.toContain('sk-secret-value');
  });
});
describe('buildRewriteReport', () => {
  it('聚合 before / after 均值、lint 通过率、重写次数与失败数', async () => {
    const samples = await createMixedSamples();
    const report = buildRewriteReport({ ...SOURCE, samples });
    expect(report.schemaVersion).toBe(REWRITE_REPORT_SCHEMA_VERSION);
    expect(report.source).toMatchObject({
      corpus: SOURCE.corpus,
      provider: 'deepseek',
      model: 'deepseek-v4.1-flash',
      note: SOURCE.note,
      packVersion: '0.1.0',
      sampleCount: 2,
      evaluatedCount: 1,
      failedCount: 1,
      samplingParameters: SAMPLING,
    });
    expect(report.source.samplingParameters.temperature).toBe(1);
    expect(report.source.samplingParameters.maxTokensByScene).toEqual({ chat: 200 });
    expect(report.summary.before.sampleCount).toBe(2);
    expect(report.summary.before.evaluatedCount).toBe(2);
    expect(report.summary.before.failedCount).toBe(0);
    expect(report.summary.after.evaluatedCount).toBe(1);
    expect(report.summary.after.failedCount).toBe(1);
    expect(report.summary.after.lintPassRate).toBe(1);
    expect(report.summary.after.retriedCount).toBe(1);
    expect(report.summary.after.changedCount).toBe(1);
    expect(report.summary.after.avgStyleRetries).toBe(1);
    expect(report.summary.after.avgAttempts).toBe(2);
    // 失败样本不计入改写后均值：after 的 AI 分应等于人类文本的实测分。
    expect(report.summary.after.avgAiScore).toBe(
      measureText(HUMAN_TEXT, 'deepseek', 'chat').aiScore,
    );
    // delta = after - before；AI 分应下降（负值），lint 通过率应上升（正值）。
    expect(report.summary.delta.avgAiScore).toBeLessThan(0);
    expect(report.summary.delta.lintPassRate).toBeGreaterThan(0);
    expect(report.samples).toHaveLength(2);
  });

  it('全部改写失败时 after 均值为 0、delta 为 0（不伪造改善）', async () => {
    const samples = await evaluateRewrites({
      rows: [row('real-deepseek-chat-01', AI_TEXT)],
      provider: 'deepseek',
      rewrite: async () => {
        throw new Error('网络错误');
      },
    });
    const report = buildRewriteReport({ ...SOURCE, samples });
    expect(report.source.evaluatedCount).toBe(0);
    expect(report.source.failedCount).toBe(1);
    expect(report.summary.after.avgAiScore).toBe(0);
    expect(report.summary.after.lintPassRate).toBe(0);
    expect(report.summary.delta).toEqual({
      avgAiScore: 0,
      avgSentenceLength: 0,
      avgShortSentenceRatio: 0,
      avgCommasPerKilo: 0,
      avgStyleScore: 0,
      lintPassRate: 0,
    });
  });

  it('空样本报告不崩溃且计数全为 0', () => {
    const report = buildRewriteReport({ ...SOURCE, samples: [] });
    expect(report.source.sampleCount).toBe(0);
    expect(report.source.packVersion).toBe('');
    expect(report.summary.before.verdictCounts).toEqual({ human: 0, mild: 0, ai: 0 });
    expect(report.summary.after.avgAttempts).toBe(0);
  });
});
