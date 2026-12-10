/**
 * 真实输出重写效果评估与聚合（spec-003 FR-3）。
 *
 * 职责：
 * - 对每条采样文本测量改写前后的 AI 腔分数、结构指标、文风评分、lint 通过与重写元数据；
 * - 对采样结果运行本项目 `rewriteText`（由调用方注入，测试用假实现），
 *   失败样本保留原文、记录失败数与错误（错误文本经调用方脱敏），不伪造成功；
 * - 聚合 before / after 均值、lint 通过率、重写次数与失败数，构建报告数据。
 *
 * 报告渲染（JSON / Markdown / SVG）在 `real-rewrite-report.ts`；本模块不读环境变量、
 * 不联网、不写盘。
 */

import {
  detectAiFlavor,
  lintSpeech,
  needsStyleRetry,
  structureMetrics,
  styleScore,
} from '@remove-ai-feel/core';
import type { AiFlavorVerdict, ProviderId, StyleScene } from '@remove-ai-feel/core';
import { resolveLintLimits } from '@remove-ai-feel/prompts';

/** 报告 schema 版本（字段变化时递增；2 = source 增加 samplingParameters）。 */
export const REWRITE_REPORT_SCHEMA_VERSION = 2;

/** 失败样本错误文本的最大字符数（报告单元格保持可读）。 */
const MAX_ERROR_CHARS = 160;

// ---------------------------------------------------------------------------
// 单条文本指标
// ---------------------------------------------------------------------------

/** 单条文本的 AI 腔 / 结构 / 文风 / lint 指标（改写前后各算一次）。 */
export interface TextFlavorMetrics {
  /** AI 腔分数（0–100，越低越像人）。 */
  aiScore: number;
  /** AI 腔判定。 */
  verdict: AiFlavorVerdict;
  /** 平均句长（中文按可见汉字 / 句）。 */
  avgSentenceLength: number;
  /** 短句占比（中文 ≤6 字）。 */
  shortSentenceRatio: number;
  /** 逗号密度（每千汉字）。 */
  commasPerKilo: number;
  /** 文风评分（0–100，越高越像人）。 */
  styleScore: number;
  /** 场景 lint 是否通过（无 error 级问题）。 */
  lintPassed: boolean;
  /** error 级 lint 问题数量。 */
  lintErrorCount: number;
  /** error 级 lint 问题码（重写提示 / 报告用）。 */
  lintErrorCodes: string[];
}

/** 计算一条文本的全部评测指标（纯函数，不联网）。 */
export function measureText(
  text: string,
  provider: ProviderId,
  scene: StyleScene,
): TextFlavorMetrics {
  const flavor = detectAiFlavor(text, { provider });
  const metrics = structureMetrics([text]);
  const limits = resolveLintLimits(scene);
  const issues = lintSpeech(text, {
    maxChars: limits.maxChars,
    maxCommas: limits.maxCommas,
    maxQuestions: limits.maxQuestions,
    aiScoreLimit: limits.aiScoreLimit,
    scene,
    provider,
  });
  const errors = issues.filter((issue) => issue.severity === 'error');
  return {
    aiScore: flavor.score,
    verdict: flavor.verdict,
    avgSentenceLength: metrics.avgSentenceLength,
    shortSentenceRatio: metrics.shortSentenceRatio,
    commasPerKilo: metrics.commasPerKilo,
    styleScore: styleScore(metrics, { provider }),
    lintPassed: !needsStyleRetry(issues),
    lintErrorCount: errors.length,
    lintErrorCodes: errors.map((issue) => issue.code),
  };
}

// ---------------------------------------------------------------------------
// 评估
// ---------------------------------------------------------------------------

/** 评估输入行（采样语料的结构子集）。 */
export interface RewriteInputRow {
  id: string;
  scene: StyleScene;
  text: string;
}

/** `rewriteText` 返回值中评估需要的字段（完整 GenerateResult 可直接赋值）。 */
export interface RewriteOutputLike {
  text: string;
  packVersion: string;
  attempts: number;
  styleRetries: number;
  cleaned: boolean;
}

/** 注入的重写执行器（入口传 rewriteText；测试传假实现，不联网）。 */
export type RewriteRunner = (row: RewriteInputRow) => Promise<RewriteOutputLike>;

/** 单条样本的改写前后结果（失败样本 after 为 null、保留原文）。 */
export interface RewriteSampleResult {
  id: string;
  scene: StyleScene;
  before: TextFlavorMetrics;
  after: TextFlavorMetrics | null;
  /** 改写后文本是否与原文不同（失败样本为 false）。 */
  changed: boolean;
  /** 模型调用次数（失败样本为 0）。 */
  attempts: number;
  /** 重写次数（attempts - 1；失败样本为 0）。 */
  styleRetries: number;
  /** 改写后文本是否经过出站清洗。 */
  cleaned: boolean;
  /** 重写使用的提示词包版本（失败样本为空串）。 */
  packVersion: string;
  failed: boolean;
  /** 失败原因（已由调用方脱敏；成功样本省略）。 */
  error?: string;
}

/** 评估选项。 */
export interface EvaluateRewriteOptions {
  rows: readonly RewriteInputRow[];
  provider: ProviderId;
  rewrite: RewriteRunner;
  /** 错误文本脱敏（入口传入密钥脱敏函数；测试可断言不会被绕过）。 */
  redact?: (message: string) => string;
  /** 逐条进度输出（只含 id / 分数，不含密钥）。 */
  onProgress?: (line: string) => void;
}

/** 把错误信息压成一行并截断（报告单元格可读）。 */
function describeError(error: unknown, redact?: (message: string) => string): string {
  const raw = error instanceof Error ? error.message : String(error);
  const sanitized = redact === undefined ? raw : redact(raw);
  const oneLine = sanitized.replace(/\s+/gu, ' ').trim();
  const chars = Array.from(oneLine);
  return chars.length <= MAX_ERROR_CHARS
    ? chars.join('')
    : `${chars.slice(0, MAX_ERROR_CHARS - 1).join('')}…`;
}

/**
 * 逐条评估真实采样文本的改写效果。
 *
 * - 改写失败不中断整体评估：记录失败样本、保留原文、继续下一条；
 * - 改写后文本为空视为失败（不把空文本当成功）；
 * - 不伪造结果：失败样本的 after 恒为 null，聚合时不计入改写后均值。
 */
export async function evaluateRewrites(
  options: EvaluateRewriteOptions,
): Promise<RewriteSampleResult[]> {
  const results: RewriteSampleResult[] = [];
  for (const [position, row] of options.rows.entries()) {
    const before = measureText(row.text, options.provider, row.scene);
    const prefix = `[重写 ${position + 1}/${options.rows.length}] ${row.id}`;
    try {
      const output = await options.rewrite(row);
      const afterText = output.text.trim();
      if (afterText === '') {
        throw new Error('改写结果为空文本');
      }
      const after = measureText(afterText, options.provider, row.scene);
      results.push({
        id: row.id,
        scene: row.scene,
        before,
        after,
        changed: afterText !== row.text.trim(),
        attempts: output.attempts,
        styleRetries: output.styleRetries,
        cleaned: output.cleaned,
        packVersion: output.packVersion,
        failed: false,
      });
      options.onProgress?.(
        `${prefix} 完成：AI ${before.aiScore} → ${after.aiScore}，styleRetries=${output.styleRetries}`,
      );
    } catch (error) {
      const message = describeError(error, options.redact);
      results.push({
        id: row.id,
        scene: row.scene,
        before,
        after: null,
        changed: false,
        attempts: 0,
        styleRetries: 0,
        cleaned: false,
        packVersion: '',
        failed: true,
        error: message,
      });
      options.onProgress?.(`${prefix} 失败（已保留原文）：${message}`);
    }
  }
  return results;
}

// ---------------------------------------------------------------------------
// 聚合
// ---------------------------------------------------------------------------

/** AI 腔判定计数。 */
export type VerdictCounts = Record<AiFlavorVerdict, number>;

/** 一组样本的聚合指标。 */
export interface FlavorSummary {
  sampleCount: number;
  evaluatedCount: number;
  failedCount: number;
  /** 平均 AI 腔分数。 */
  avgAiScore: number;
  /** 判定分布。 */
  verdictCounts: VerdictCounts;
  /** 平均句长。 */
  avgSentenceLength: number;
  /** 平均短句占比（0–1）。 */
  avgShortSentenceRatio: number;
  /** 平均逗号密度（每千字）。 */
  avgCommasPerKilo: number;
  /** 平均文风评分。 */
  avgStyleScore: number;
  /** lint 通过率（0–1）。 */
  lintPassRate: number;
  /** lint 通过的样本数。 */
  lintPassedCount: number;
}

/** 改写后聚合：在 FlavorSummary 之上增加重写过程指标。 */
export interface RewriteAfterSummary extends FlavorSummary {
  /** 平均模型调用次数。 */
  avgAttempts: number;
  /** 平均重写次数。 */
  avgStyleRetries: number;
  /** 发生过重写（styleRetries > 0）的样本数。 */
  retriedCount: number;
  /** 改写后文本与原文不同的样本数。 */
  changedCount: number;
  /** 经过出站清洗的样本数。 */
  cleanedCount: number;
}

/** 改写前后变化（after - before；AI 分 / 句长 / 逗号密度的负值表示改善）。 */
export interface RewriteDelta {
  avgAiScore: number;
  avgSentenceLength: number;
  avgShortSentenceRatio: number;
  avgCommasPerKilo: number;
  avgStyleScore: number;
  lintPassRate: number;
}

/**
 * 真实采样的运行参数快照（报告溯源用）。
 *
 * 只记录复现所需的参数与请求头「名称」，不记录任何请求头值 / 密钥；
 * 重写环节的 provider / scene / maxRetries 由采样入口固定为同 provider / scene / 1。
 */
export interface RewriteSamplingParameters {
  /** 计划采样条数（CLI `--count`；与 `sampleCount` 区分：后者是实际写入语料的条数）。 */
  requestedCount: number;
  /** 采样温度（DeepSeek 为 1；ChatGPT 不设置 temperature 时为 null）。 */
  temperature: number | null;
  /** 按场景的 max_tokens（只列实际采样到的场景，键顺序与采样计划一致）。 */
  maxTokensByScene: Partial<Record<StyleScene, number>>;
  /** 采样系统提示（普通助手；刻意不注入去 AI 味契约）。 */
  systemPrompt: string;
  /** 请求间隔（毫秒，CLI `--delay-ms`）。 */
  delayMs: number;
  /** 自定义请求头名称（只存名称，不存值；无自定义头时为空数组）。 */
  headers: string[];
  /** 参数记录说明（直接运行时记录 / 历史报告重建时说明补录依据）。 */
  note: string;
}

/** 报告来源信息（记录真实模型、日期、采样参数与样本量；不含密钥）。 */
export interface RewriteReportSource {
  /** 语料展示路径（相对仓库根；不使用绝对路径）。 */
  corpus: string;
  provider: ProviderId;
  model: string;
  /** 采样来源说明（`real model sampling · <模型> · <日期>`）。 */
  note: string;
  /** 重写使用的提示词包版本。 */
  packVersion: string;
  sampleCount: number;
  evaluatedCount: number;
  failedCount: number;
  /** 真实采样运行参数（复现条件；不含密钥与请求头值）。 */
  samplingParameters: RewriteSamplingParameters;
}

/** 完整重写效果报告。 */
export interface RealRewriteReport {
  schemaVersion: number;
  source: RewriteReportSource;
  summary: {
    before: FlavorSummary;
    after: RewriteAfterSummary;
    delta: RewriteDelta;
  };
  samples: RewriteSampleResult[];
}

/** 保留 2 位小数的数值（聚合与展示口径，避免浮点长尾）。 */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** 保留 4 位小数的比率（0–1）。 */
function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/** 计算一组指标的均值（空集返回 0）。 */
function average(values: readonly number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** 聚合一组「改写前 / 改写后」指标。 */
function summarizeFlavor(
  metrics: readonly TextFlavorMetrics[],
  totalSampleCount: number,
): FlavorSummary {
  const passed = metrics.filter((item) => item.lintPassed).length;
  return {
    sampleCount: totalSampleCount,
    evaluatedCount: metrics.length,
    failedCount: totalSampleCount - metrics.length,
    avgAiScore: round2(average(metrics.map((item) => item.aiScore))),
    verdictCounts: {
      human: metrics.filter((item) => item.verdict === 'human').length,
      mild: metrics.filter((item) => item.verdict === 'mild').length,
      ai: metrics.filter((item) => item.verdict === 'ai').length,
    },
    avgSentenceLength: round2(average(metrics.map((item) => item.avgSentenceLength))),
    avgShortSentenceRatio: round4(average(metrics.map((item) => item.shortSentenceRatio))),
    avgCommasPerKilo: round2(average(metrics.map((item) => item.commasPerKilo))),
    avgStyleScore: round2(average(metrics.map((item) => item.styleScore))),
    lintPassRate: metrics.length === 0 ? 0 : round4(passed / metrics.length),
    lintPassedCount: passed,
  };
}

/** 聚合改写后指标（含重写过程指标）。 */
function summarizeAfter(
  results: readonly RewriteSampleResult[],
  totalSampleCount: number,
): RewriteAfterSummary {
  const successes = results.filter((result) => result.after !== null);
  const base = summarizeFlavor(
    successes.map((result) => result.after as TextFlavorMetrics),
    totalSampleCount,
  );
  const retried = successes.filter((result) => result.styleRetries > 0).length;
  return {
    ...base,
    avgAttempts: round2(average(successes.map((result) => result.attempts))),
    avgStyleRetries: round2(average(successes.map((result) => result.styleRetries))),
    retriedCount: retried,
    changedCount: successes.filter((result) => result.changed).length,
    cleanedCount: successes.filter((result) => result.cleaned).length,
  };
}

/** 计算改写前后变化；无成功样本时全部记 0（无法比较，不伪造改善）。 */
function computeDelta(before: FlavorSummary, after: RewriteAfterSummary): RewriteDelta {
  if (after.evaluatedCount === 0) {
    return {
      avgAiScore: 0,
      avgSentenceLength: 0,
      avgShortSentenceRatio: 0,
      avgCommasPerKilo: 0,
      avgStyleScore: 0,
      lintPassRate: 0,
    };
  }
  return {
    avgAiScore: round2(after.avgAiScore - before.avgAiScore),
    avgSentenceLength: round2(after.avgSentenceLength - before.avgSentenceLength),
    avgShortSentenceRatio: round4(after.avgShortSentenceRatio - before.avgShortSentenceRatio),
    avgCommasPerKilo: round2(after.avgCommasPerKilo - before.avgCommasPerKilo),
    avgStyleScore: round2(after.avgStyleScore - before.avgStyleScore),
    lintPassRate: round4(after.lintPassRate - before.lintPassRate),
  };
}

/** 构建报告的选项（入口在采样 + 评估后调用）。 */
export interface BuildRewriteReportOptions {
  corpus: string;
  provider: ProviderId;
  model: string;
  note: string;
  samples: readonly RewriteSampleResult[];
  /** 本次采样的真实运行参数（由采样入口从实际调用参数生成）。 */
  samplingParameters: RewriteSamplingParameters;
}

/**
 * 构建完整重写效果报告。
 *
 * 样本顺序与输入一致；`packVersion` 取第一条成功样本的值（失败样本没有）。
 */
export function buildRewriteReport(options: BuildRewriteReportOptions): RealRewriteReport {
  const samples = [...options.samples];
  const before = summarizeFlavor(
    samples.map((sample) => sample.before),
    samples.length,
  );
  const after = summarizeAfter(samples, samples.length);
  const packVersion = samples.find((sample) => !sample.failed)?.packVersion ?? '';
  return {
    schemaVersion: REWRITE_REPORT_SCHEMA_VERSION,
    source: {
      corpus: options.corpus,
      provider: options.provider,
      model: options.model,
      note: options.note,
      packVersion,
      sampleCount: samples.length,
      evaluatedCount: after.evaluatedCount,
      failedCount: after.failedCount,
      samplingParameters: options.samplingParameters,
    },
    summary: {
      before,
      after,
      delta: computeDelta(before, after),
    },
    samples,
  };
}
