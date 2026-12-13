/**
 * 生成 / 改写管线（decision-004）。
 *
 * 流程：构建提示词 → 调用客户端 → 出站清洗 → 检测（AI 腔 + 场景 lint）→
 * 默认只调用一次；显式 `maxRetries > 0` 时才因 lint / 空输出 / 原样返回重试 → 返回完整元数据。
 *
 * 约束：
 * - 检测与评分完全由确定性代码（core）完成，不引入 LLM 评审；
 * - 默认 maxRetries=0，不因 lint / 风格问题自动重写；显式 >0 时按次数重试，仍不达标返回最后一次结果；
 * - 网络 / 配置 / 超时错误正常向上抛出，由调用方决定如何处理；
 * - 清洗为空时回退模型原始输出（trim），并保留检测出的 issues；
 * - 改写场景模型输出为空时默认直接回退原文并保留 issues；显式 maxRetries>0 时先带
 *   empty_output 问题重试，仍为空则回退原文；
 * - 改写场景模型原样返回原文时默认直接回退原文；显式 maxRetries>0 时先带
 *   unchanged_output 问题与方法提示重试，仍原样则回退原文；
 * - 改写结果 AI 腔分数未低于输入时，默认回退原文并附加 no_improvement（可关闭）；
 * - 改写成功后若长度 < 原文 75%、bigram < 0.30 或事实集合缺失 / 新增，额外发起一次
 *   保真修复调用；修复后仍不达标则附加 low_fidelity / fact_loss / fact_gain；
 * - 改写场景若输入 AI 腔分数 ≤ 2 且 lint 无问题，跳过模型调用、原样返回（可关）。
 */

import {
  charBigramCosine,
  cleanOutbound,
  detectAiFlavor,
  lintSpeech,
  needsStyleRetry,
  structureMetrics,
  visibleLength,
} from '@remove-ai-feel/core';
import type { AiFlavorResult, LintIssue, ProviderId, StyleScene } from '@remove-ai-feel/core';
import {
  buildHumanizePrompt,
  buildRewritePrompt,
  getPromptPack,
  resolveLintLimits,
} from '@remove-ai-feel/prompts';
import type {
  BuiltPrompt,
  HumanizePromptRequest,
  PromptLanguage,
  SceneLintLimits,
} from '@remove-ai-feel/prompts';
import type {
  GenerateOptions,
  GenerateResult,
  LlmClient,
  LlmUsage,
  RewriteTextOptions,
} from './types.ts';
import { diffFacts, formatFactTokens } from './facts.ts';
import type { FactDiff } from './facts.ts';

/** 默认允许的重写次数：1 表示最多 2 次模型调用。 */
const DEFAULT_MAX_RETRIES = 0;

/**
 * 输入 AI 腔分数不高于该值且 lint 无问题时，改写直接返回原文、不调用模型。
 *
 * C-ReD DeepSeek Q&A 评测中 news/QA 的原文分数常在 0–2，盲目改写反而升到 3–13；
 * 跳过干净文本可以避免制造新的 AI 腔。
 */
const CLEAN_SKIP_AI_SCORE = 2;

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

/**
 * 按场景 lint 硬上限检测文本，返回问题清单（lint:false 时为空）。
 *
 * 显式传入提示词语言：maxChars 的单位（中文按字、英文按词）必须与 limits 同源，
 * 避免提示词是英文、模型输出中英混排时 lintSpeech 自动判成 mixed 又按字符计数。
 */
function inspectText(
  text: string,
  provider: ProviderId,
  scene: StyleScene,
  limits: SceneLintLimits,
  lint: boolean,
  language: PromptLanguage,
): LintIssue[] {
  if (!lint) return [];
  return lintSpeech(text, {
    maxChars: limits.maxChars,
    maxCommas: limits.maxCommas,
    maxQuestions: limits.maxQuestions,
    aiScoreLimit: limits.aiScoreLimit,
    scene,
    provider,
    language,
  });
}

/** 出站清洗：去掉 AI 装饰并保留语义；清洗结果为空时返回空串。 */
function cleanModelText(rawText: string, scene: StyleScene): string {
  return cleanOutbound(rawText, { keepLineBreaks: scene === 'long-form' });
}

/** 清洗模型输出：清洗为空时回退原始输出（trim），返回文本与是否经过清洗。 */
function normalizeModelText(
  rawText: string,
  scene: StyleScene,
  clean: boolean,
): { text: string; cleaned: boolean } {
  const cleanedText = clean ? cleanModelText(rawText, scene).trim() : rawText.trim();
  if (cleanedText !== '') return { text: cleanedText, cleaned: clean };
  return { text: rawText.trim(), cleaned: false };
}

/** 空输出判定：模型没有返回任何可用文本（空白也算空）。 */
function isBlankText(text: string): boolean {
  return text.trim() === '';
}

/**
 * 改写场景的空输出重写提示（合成 issue）。
 *
 * 真实模型偶发返回空串（C-ReD 长文本测试中 `<待改写文本>` 标签会被部分模型忽略）；
 * 提示词已改用非 XML 分隔符，这里再做一层兜底：把「上一轮为空」作为明确问题带入重写，
 * 仍为空时回退原文，保证调用方不会拿到空文本。
 */
const EMPTY_OUTPUT_ISSUE: LintIssue = {
  code: 'empty_output',
  severity: 'error',
  message: '上一轮输出为空：没有返回任何改写内容，必须完整输出改写后的原文',
};

/**
 * 改写场景的「原样返回」判定：模型原始输出或清洗后文本与输入完全一致（trim 后）。
 *
 * 同时比较 rawText 与清洗文本：清洗会去掉句末「。」等装饰，若模型直接回显原文，
 * 清洗后的文本可能与输入只差标点；只比较清洗文本会漏掉这类原样返回。
 */
function isUnchangedRewrite(text: string, rawText: string, originalText: string): boolean {
  const original = originalText.trim();
  if (original === '') return false;
  return text.trim() === original || rawText.trim() === original;
}

/**
 * 改写场景「原样返回」的重写提示（合成 issue）。
 *
 * 真实 C-ReD 复测中部分样本被原样返回（bigram=1.0），仅靠 lint 未必能识别；
 * 这里把「上一次原样返回」作为明确问题带入重试提示，并保留原文与问题清单。
 */
const UNCHANGED_OUTPUT_ISSUE: LintIssue = {
  code: 'unchanged_output',
  severity: 'error',
  message: '上一次你原样返回了原文；这次必须真正改写，不能原样返回',
};

/**
 * 原样返回重试的「从头重写」方法提示（中文 / 英文）。
 *
 * 真实 C-ReD 复测：只给 issue 文案时模型仍可能原样返回；明确要求「不参考原句句式、
 * 先提取信息点、用普通人口吻从头重写、开头必须不同」能显著提高改写成功率。
 * 另加 70% 长度下限：个别高分样本被过度压缩（AI 分 10→0 但长度只剩 34%），
 * 提示下限后同一批样本长度可恢复到 82% 左右。
 */
function unchangedRetryHint(language: PromptLanguage): string {
  return language === 'zh'
    ? '上一次你原样返回了原文。不要参考原句的句式；先提取全部信息点，再用一个普通人的口吻从头重写；开头必须与原文不同；改写后长度不得少于原文的 70%；保留所有细节与结尾。'
    : "Last time you returned the original text unchanged. Do not copy the original sentence patterns; first extract every information point, then rewrite from scratch in an ordinary person's voice; the opening must differ from the original; the rewrite must be at least 70% as long as the original; keep all details and the ending.";
}

/** 把方法提示追加到调用方 extraInstructions 之后（保留原有要求）。 */
function appendExtraInstruction(existing: string | undefined, hint: string): string {
  const base = existing?.trim() ?? '';
  return base === '' ? hint : `${base}\n${hint}`;
}

/** 保真后处理阈值：改写输出可见长度至少为原文的 75%。 */
const FIDELITY_REPAIR_MIN_LENGTH_RATIO = 0.75;

/** 保真后处理阈值：与原文 char-bigram 重合不得低于 0.30。 */
const FIDELITY_REPAIR_MIN_BIGRAM = 0.3;

/**
 * 保真修复只对足够长的原文启用（可见字符数）。
 *
 * 短文本的长度比与 bigram 指标不稳定，且短对话本来就允许压缩，容易误触发额外调用；
 * C-ReD 的过度压缩问题出现在长文本，60 字以上才做保真后处理。
 */
const FIDELITY_REPAIR_MIN_ORIGINAL_LENGTH = 60;

/**
 * 保真后处理判定：改写成功后输出明显短于原文，或与原文用词重合过低。
 *
 * 只在改写成功后检查一次（不参与首次提示），避免全局长度约束让模型变保守；
 * 阈值同时写进修复提示，由模型负责补齐被删细节。
 */
function needsFidelityRepair(text: string, originalText: string): boolean {
  const original = originalText.trim();
  const originalLength = visibleLength(original);
  if (originalLength < FIDELITY_REPAIR_MIN_ORIGINAL_LENGTH) return false;
  const lengthRatio = visibleLength(text) / originalLength;
  return (
    lengthRatio < FIDELITY_REPAIR_MIN_LENGTH_RATIO ||
    charBigramCosine(text, original) < FIDELITY_REPAIR_MIN_BIGRAM
  );
}

/** 保真修复后仍不达标时附加的 issue（返回结果用，不抛错）。 */
const LOW_FIDELITY_ISSUE: LintIssue = {
  code: 'low_fidelity',
  severity: 'error',
  message: `保真修复后仍丢失较多原文信息：长度低于原文 ${Math.round(FIDELITY_REPAIR_MIN_LENGTH_RATIO * 100)}% 或与原文字符重合低于 ${Math.round(FIDELITY_REPAIR_MIN_BIGRAM * 100)}%`,
};

/** 质量门：改写后 AI 腔分数没有下降时，回退原文并记录该 issue。 */
const NO_IMPROVEMENT_ISSUE: LintIssue = {
  code: 'no_improvement',
  severity: 'warn',
  message: '改写后 AI 腔分数没有下降，已回退原文',
};

/** 事实保真 issue 工厂（缺失 / 新增分别记录）。 */
function buildFactIssues(diff: FactDiff): LintIssue[] {
  const issues: LintIssue[] = [];
  if (diff.missing.length > 0) {
    issues.push({
      code: 'fact_loss',
      severity: 'error',
      message: `事实保真失败：缺少原文中的 ${formatFactTokens(diff.missing)}`,
    });
  }
  if (diff.added.length > 0) {
    issues.push({
      code: 'fact_gain',
      severity: 'error',
      message: `事实保真失败：新增了原文没有的 ${formatFactTokens(diff.added)}`,
    });
  }
  return issues;
}

/**
 * 保真修复提示：把原文与修复要求放进 extraInstructions。
 * 阈值由代码常量生成并写进提示（只用于修复，不进入首次改写提示）。
 */
function buildFidelityRepairInstructions(
  originalText: string,
  language: PromptLanguage,
  factDiff?: FactDiff,
): string {
  const original = originalText.trim();
  const lengthPercent = Math.round(FIDELITY_REPAIR_MIN_LENGTH_RATIO * 100);
  const bigramPercent = Math.round(FIDELITY_REPAIR_MIN_BIGRAM * 100);
  const missing = factDiff?.missing.length ? formatFactTokens(factDiff.missing) : '';
  const added = factDiff?.added.length ? formatFactTokens(factDiff.added) : '';
  const factBlockZh =
    missing === '' && added === ''
      ? ''
      : `\n【事实对照】\n${missing === '' ? '' : `缺少的事实：${missing}。`}${added === '' ? '' : `新增的事实：${added}。`}\n只补回缺少的事实、删除新增的事实，其他内容不要改。`;
  const factBlockEn =
    missing === '' && added === ''
      ? ''
      : `\n[Fact check]\n${missing === '' ? '' : `Missing facts: ${missing}. `}${added === '' ? '' : `Added facts: ${added}. `}\nRestore the missing facts and remove the added facts; change nothing else.`;
  return language === 'zh'
    ? `【原文（用于补齐被删信息，不要照抄句式）】\n${original}\n\n【保真修复要求】\n保留当前版本的口吻和句式；把原文被删掉的事实、细节、例子、数字、结尾补回来；不要新增事实；不要恢复 AI 腔；改写后长度至少为原文的 ${lengthPercent}%，与原文的字符重合度至少为 ${bigramPercent}%。${factBlockZh}`
    : `[Original text (use it to restore deleted information; do not copy its sentence patterns)]\n${original}\n\n[Fidelity repair requirements]\nKeep the current version's voice and sentence patterns; restore the facts, details, examples, numbers and ending that were dropped from the original; add no new facts; do not bring back the AI tone; the rewrite must be at least ${lengthPercent}% as long as the original and keep at least ${bigramPercent}% character-bigram overlap with it.${factBlockEn}`;
}

/**
 * 管线主循环。
 *
 * @param options 生成 / 改写选项
 * @param initialText 改写场景的待改写原文；生成场景为 undefined
 */
async function runPipeline(
  options: GenerateOptions & { qualityGate?: boolean },
  initialText: string | undefined,
  skipIfClean = false,
): Promise<GenerateResult> {
  const startedAt = Date.now();
  const { provider, scene } = options;
  const maxRetries = normalizeMaxRetries(options.maxRetries);
  const clean = options.clean ?? true;
  const lint = options.lint ?? true;
  const qualityGate = options.qualityGate !== false;
  const inputFlavor =
    initialText === undefined ? undefined : detectAiFlavor(initialText, { provider });
  // 先确定实际提示词语言（调用方覆盖或提供方默认），再用同一语言计算 lint 上限：
  // 英文按词、中文按字符；避免英文文本套用中文「字」上限被误判超长。
  const promptLanguage = options.language ?? getPromptPack(provider).meta.defaultLanguage;
  const baseRequest: HumanizePromptRequest = {
    ...toPromptRequest(options),
    language: promptLanguage,
  };
  const limits = resolveLintLimits(scene, options.constraints, promptLanguage);

  // 改写场景先对输入文本检测一次，作为第一轮改写提示的问题清单。
  let pendingIssues: LintIssue[] =
    initialText === undefined
      ? []
      : inspectText(initialText, provider, scene, limits, lint, promptLanguage);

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

  // 干净文本保护：低 AI 分且 lint 无问题时跳过模型调用，原样返回，避免改出新 AI 腔。
  if (initialText !== undefined && skipIfClean) {
    const initialFlavor = inputFlavor ?? detectAiFlavor(initialText, { provider });
    if (initialFlavor.score <= CLEAN_SKIP_AI_SCORE && pendingIssues.length === 0) {
      return {
        text: initialText,
        rawText: initialText,
        provider,
        model: options.client.model,
        scene,
        language: prompt.language,
        packVersion: prompt.packVersion,
        attempts: 0,
        styleRetries: 0,
        cleaned: false,
        qualityGateApplied: false,
        issues: pendingIssues,
        aiFlavor: initialFlavor,
        metrics: structureMetrics([initialText]),
        prompt,
        latencyMs: Date.now() - startedAt,
      };
    }
  }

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
    const normalized = normalizeModelText(rawText, scene, clean);
    text = normalized.text;
    cleaned = normalized.cleaned;

    aiFlavor = detectAiFlavor(text, { provider });
    issues = inspectText(text, provider, scene, limits, lint, promptLanguage);

    // 改写场景额外检查「输出可用性」：空文本 / 原样返回视为失败，重试一次或最终回退原文。
    const blankRewrite = initialText !== undefined && isBlankText(text);
    const unchangedRewrite =
      initialText !== undefined && !blankRewrite && isUnchangedRewrite(text, rawText, initialText);
    // 空输出 / 原样返回由代码兜底：默认允许一次恢复调用；风格问题只在显式 maxRetries>0 时重试。
    const canRetry = blankRewrite || unchangedRewrite ? attempt < 2 : attempt - 1 < maxRetries;
    if (!canRetry || (!needsStyleRetry(issues) && !blankRewrite && !unchangedRewrite)) break;

    attempt += 1;
    const retryIssues = blankRewrite
      ? [...issues, EMPTY_OUTPUT_ISSUE]
      : unchangedRewrite
        ? [...issues, UNCHANGED_OUTPUT_ISSUE]
        : issues;
    const retryText = blankRewrite || unchangedRewrite ? (initialText ?? text) : text;
    const retryExtraInstructions = unchangedRewrite
      ? appendExtraInstruction(baseRequest.extraInstructions, unchangedRetryHint(prompt.language))
      : baseRequest.extraInstructions;
    prompt = buildRewritePrompt({
      ...baseRequest,
      failedText: retryText,
      issues: retryIssues,
      extraInstructions: retryExtraInstructions,
      attempt,
    });
  }

  // 改写场景重试后仍为空或仍原样返回：回退原文并保留检测结果，避免把无效结果交给调用方。
  if (
    initialText !== undefined &&
    (isBlankText(text) || isUnchangedRewrite(text, rawText, initialText))
  ) {
    text = initialText.trim();
    cleaned = false;
    aiFlavor = detectAiFlavor(text, { provider });
    issues = inspectText(text, provider, scene, limits, lint, promptLanguage);
  }

  // 质量门：改写后 AI 腔分数没有下降时回退原文；不额外调用模型。默认开启，可显式关闭。
  let qualityGateApplied = false;
  const applyQualityGate = (): void => {
    if (initialText === undefined || !qualityGate || qualityGateApplied) return;
    if (inputFlavor === undefined || aiFlavor.score < inputFlavor.score) return;
    if (isBlankText(text) || isUnchangedRewrite(text, rawText, initialText)) return;
    text = initialText.trim();
    cleaned = false;
    aiFlavor = inputFlavor;
    issues = inspectText(text, provider, scene, limits, lint, promptLanguage);
    issues = [...issues, NO_IMPROVEMENT_ISSUE];
    qualityGateApplied = true;
  };
  applyQualityGate();

  // 保真后处理：改写成功后若明显丢信息或事实不一致，额外发起一次「保真修复」调用。
  const initialFactDiff =
    initialText === undefined ? { missing: [], added: [] } : diffFacts(initialText, text);
  const needsFactRepair = initialFactDiff.missing.length > 0 || initialFactDiff.added.length > 0;
  if (
    initialText !== undefined &&
    !qualityGateApplied &&
    !isBlankText(text) &&
    !isUnchangedRewrite(text, rawText, initialText) &&
    (needsFidelityRepair(text, initialText) || needsFactRepair)
  ) {
    const beforeRepair = { text, rawText, cleaned, issues, aiFlavor };

    attempt += 1;
    prompt = buildRewritePrompt({
      ...baseRequest,
      failedText: text,
      issues,
      extraInstructions: appendExtraInstruction(
        baseRequest.extraInstructions,
        buildFidelityRepairInstructions(initialText, prompt.language, initialFactDiff),
      ),
      attempt,
    });

    const repairResponse = await options.client.complete({
      provider,
      model: options.client.model,
      system: prompt.system,
      user: prompt.user,
      parameters: prompt.parameters,
      signal: options.signal,
    });
    rawText = repairResponse.content;
    usage = repairResponse.usage;

    const normalized = normalizeModelText(rawText, scene, clean);
    text = normalized.text;
    cleaned = normalized.cleaned;

    // 修复输出为空或退回原文时，保留修复前结果（空输出 / 原样返回保护优先）。
    if (isBlankText(text) || isUnchangedRewrite(text, rawText, initialText)) {
      text = beforeRepair.text;
      rawText = beforeRepair.rawText;
      cleaned = beforeRepair.cleaned;
      issues = beforeRepair.issues;
      aiFlavor = beforeRepair.aiFlavor;
    } else {
      aiFlavor = detectAiFlavor(text, { provider });
      issues = inspectText(text, provider, scene, limits, lint, promptLanguage);
    }

    const postRepairFactDiff = diffFacts(initialText, text);
    issues = [...issues, ...buildFactIssues(postRepairFactDiff)];

    if (
      needsFidelityRepair(text, initialText) &&
      !issues.some((issue) => issue.code === 'low_fidelity')
    ) {
      issues = [...issues, LOW_FIDELITY_ISSUE];
    }

    // 修复后再次检查质量门：修复结果仍未降分时回退原文。
    applyQualityGate();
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
    qualityGateApplied,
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
  return runPipeline(options, options.text, options.skipIfClean !== false);
}

/**
 * 带 fallback 的改写：先跑 primary，必要时用更强的 fallbackClient 从原文再改一次，选更优结果。
 *
 * 触发条件（primary attempts=0 时直接返回，不做 fallback）：
 * - primary 结果为空 / 与原文完全相同；
 * - primary 的 AI 腔分数 >= 输入文本的 AI 腔分数（没有变好）。
 *
 * 选择规则：AI 分更低者优先；分数相同选可见长度更接近原文者；fallback 为空、退回原文
 * 或抛错时保留 primary。fallback 调用强制 `skipIfClean:false`，确保真正执行改写。
 */
export async function rewriteTextWithFallback(
  options: RewriteTextOptions,
  fallbackClient: LlmClient,
): Promise<GenerateResult> {
  const primary = await rewriteText(options);
  if (primary.attempts === 0) return primary;

  const inputText = options.text.trim();
  const inputScore = detectAiFlavor(options.text, { provider: options.provider }).score;
  const primaryText = primary.text.trim();
  const shouldFallback =
    primaryText === '' || primaryText === inputText || primary.aiFlavor.score >= inputScore;
  if (!shouldFallback) return primary;

  let fallback: GenerateResult;
  try {
    fallback = await rewriteText({
      ...options,
      client: fallbackClient,
      skipIfClean: false,
    });
  } catch {
    // fallback 失败不覆盖 primary（网络 / 配置错误由调用方按 primary 结果处理）。
    return primary;
  }

  const fallbackText = fallback.text.trim();
  if (fallbackText === '' || fallbackText === inputText) return primary;

  if (fallback.aiFlavor.score < primary.aiFlavor.score) return fallback;
  if (fallback.aiFlavor.score > primary.aiFlavor.score) return primary;

  // 分数相同：选可见长度更接近原文的结果；距离相同保留 primary。
  const inputLength = visibleLength(inputText);
  const primaryDistance = Math.abs(visibleLength(primary.text) - inputLength);
  const fallbackDistance = Math.abs(visibleLength(fallback.text) - inputLength);
  return fallbackDistance < primaryDistance ? fallback : primary;
}
