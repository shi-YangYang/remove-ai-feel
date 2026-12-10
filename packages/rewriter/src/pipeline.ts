/**
 * 生成 / 改写管线（decision-004）。
 *
 * 流程：构建提示词 → 调用客户端 → 出站清洗 → 检测（AI 腔 + 场景 lint）→
 * 有 error 且未超过 `maxRetries`（默认 1）时带具体 issues 重写一次 → 返回完整元数据。
 *
 * 约束：
 * - 检测与评分完全由确定性代码（core）完成，不引入 LLM 评审；
 * - 最多重写一次，仍不达标返回最后一次结果，不抛文风错误；
 * - 网络 / 配置 / 超时错误正常向上抛出，由调用方决定如何处理；
 * - 清洗为空时回退模型原始输出（trim），并保留检测出的 issues。
 */

import {
  cleanOutbound,
  detectAiFlavor,
  lintSpeech,
  needsStyleRetry,
  structureMetrics,
} from '@remove-ai-feel/core';
import type { AiFlavorResult, LintIssue, ProviderId, StyleScene } from '@remove-ai-feel/core';
import {
  buildHumanizePrompt,
  buildRewritePrompt,
  resolveLintLimits,
} from '@remove-ai-feel/prompts';
import type { BuiltPrompt, HumanizePromptRequest, SceneLintLimits } from '@remove-ai-feel/prompts';
import type { GenerateOptions, GenerateResult, LlmUsage, RewriteTextOptions } from './types.ts';

/** 默认允许的重写次数：1 表示最多 2 次模型调用。 */
const DEFAULT_MAX_RETRIES = 1;

/** 规范化重写次数：非法值回退默认，负数归零，小数向下取整。 */
function normalizeMaxRetries(value: number | undefined): number {
  if (value === undefined) return DEFAULT_MAX_RETRIES;
  if (!Number.isFinite(value)) return DEFAULT_MAX_RETRIES;
  return Math.max(0, Math.floor(value));
}

/** 把生成选项映射为 prompts 包请求（不含 provider 无关的管线选项）。 */
function toPromptRequest(options: GenerateOptions): HumanizePromptRequest {
  return {
    provider: options.provider,
    scene: options.scene,
    language: options.language,
    topic: options.topic,
    persona: options.persona,
    audience: options.audience,
    extraInstructions: options.extraInstructions,
    constraints: options.constraints,
    sampleLines: options.sampleLines,
  };
}

/** 按场景 lint 硬上限检测文本，返回问题清单（lint:false 时为空）。 */
function inspectText(
  text: string,
  provider: ProviderId,
  scene: StyleScene,
  limits: SceneLintLimits,
  lint: boolean,
): LintIssue[] {
  if (!lint) return [];
  return lintSpeech(text, {
    maxChars: limits.maxChars,
    maxCommas: limits.maxCommas,
    maxQuestions: limits.maxQuestions,
    aiScoreLimit: limits.aiScoreLimit,
    scene,
    provider,
  });
}

/** 出站清洗：去掉 AI 装饰并保留语义；清洗结果为空时返回空串。 */
function cleanModelText(rawText: string, scene: StyleScene): string {
  return cleanOutbound(rawText, { keepLineBreaks: scene === 'long-form' });
}

/**
 * 管线主循环。
 *
 * @param options 生成 / 改写选项
 * @param initialText 改写场景的待改写原文；生成场景为 undefined
 */
async function runPipeline(
  options: GenerateOptions,
  initialText: string | undefined,
): Promise<GenerateResult> {
  const startedAt = Date.now();
  const { provider, scene } = options;
  const maxRetries = normalizeMaxRetries(options.maxRetries);
  const clean = options.clean ?? true;
  const lint = options.lint ?? true;
  const limits = resolveLintLimits(scene, options.constraints);
  const baseRequest = toPromptRequest(options);

  // 改写场景先对输入文本检测一次，作为第一轮改写提示的问题清单。
  let pendingIssues: LintIssue[] =
    initialText === undefined ? [] : inspectText(initialText, provider, scene, limits, lint);

  let attempt = 1;
  let prompt: BuiltPrompt =
    initialText === undefined
      ? buildHumanizePrompt(baseRequest)
      : buildRewritePrompt({
          ...baseRequest,
          failedText: initialText,
          issues: pendingIssues,
          attempt,
        });

  let rawText = '';
  let text = '';
  let cleaned = false;
  let issues: LintIssue[] = [];
  let aiFlavor: AiFlavorResult = detectAiFlavor('', { provider });
  let usage: LlmUsage | undefined;

  for (;;) {
    const response = await options.client.complete({
      provider,
      model: options.client.model,
      system: prompt.system,
      user: prompt.user,
      parameters: prompt.parameters,
      signal: options.signal,
    });
    rawText = response.content;
    usage = response.usage;

    // 出站清洗先于检测（decision-004）：清洗为空时回退原始输出，保留 issues。
    const cleanedText = clean ? cleanModelText(rawText, scene).trim() : rawText.trim();
    if (cleanedText !== '') {
      text = cleanedText;
      cleaned = clean;
    } else {
      text = rawText.trim();
      cleaned = false;
    }

    aiFlavor = detectAiFlavor(text, { provider });
    issues = inspectText(text, provider, scene, limits, lint);

    const canRetry = attempt - 1 < maxRetries;
    if (!canRetry || !needsStyleRetry(issues)) break;

    attempt += 1;
    prompt = buildRewritePrompt({ ...baseRequest, failedText: text, issues, attempt });
  }

  const result: GenerateResult = {
    text,
    rawText,
    provider,
    model: options.client.model,
    scene,
    language: prompt.language,
    packVersion: prompt.packVersion,
    attempts: attempt,
    styleRetries: attempt - 1,
    cleaned,
    issues,
    aiFlavor,
    metrics: structureMetrics([text]),
    prompt,
    latencyMs: Date.now() - startedAt,
  };
  if (usage !== undefined) result.usage = usage;
  return result;
}

/** 生成并做文风质检：首次用生成提示词，不达标时最多重写一次。 */
export function generateStyled(options: GenerateOptions): Promise<GenerateResult> {
  return runPipeline(options, undefined);
}

/** 改写已有文本：先检测原文问题，再带问题构建改写提示词，不达标时最多重写一次。 */
export function rewriteText(options: RewriteTextOptions): Promise<GenerateResult> {
  return runPipeline(options, options.text);
}
