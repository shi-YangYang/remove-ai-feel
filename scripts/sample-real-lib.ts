/**
 * 真实模型采样脚本的共享逻辑（spec-003 FR-2）。
 *
 * 职责：
 * - 固定话题库（5 场景 × ≥4 中文话题）与采样计划（场景轮转、稳定 id、按场景 max_tokens）；
 * - 输出与现有语料兼容的 JSONL（`id / text / label / provider / language / scene / note`）；
 * - 通过注入的 `LlmClient` 逐条请求真实模型（失败 / 空输出最多重试 4 次，仍失败视为该条失败）；
 * - 密钥脱敏工具（防止端点回显密钥进入日志 / 报告）。
 *
 * 设计约束：
 * - 与 `@remove-ai-feel/rewriter` 客户端复用，不另写 HTTP 实现；
 * - 采样提示只含普通「乐于助人的 AI 助手」系统提示与话题，**不注入任何去 AI 味契约**，
 *   以采集模型默认风格；
 * - 错误一律转成带退出码的中文 `SampleRealError`；错误信息与通道不包含密钥；
 * - 只使用 Node 内建能力，无第三方运行时依赖。
 */

import type { ProviderId, StyleScene, TextLanguage } from '@remove-ai-feel/core';
import { STYLE_SCENES } from '@remove-ai-feel/core';
import type { ProviderParameters } from '@remove-ai-feel/prompts';
import type { LlmClient, LlmRequest } from '@remove-ai-feel/rewriter';
import type { RewriteSamplingParameters } from './real-rewrite-eval.ts';
import {
  getProviderEnvNames,
  SAMPLE_REAL_PROVIDERS,
  SampleRealError,
} from './sample-real-config.ts';
import type { SampleRealCliOptions } from './sample-real-config.ts';

// ---------------------------------------------------------------------------
// 常量
// ---------------------------------------------------------------------------

/** 采样语料的语言（本阶段只采中文话题）。 */
export const SAMPLE_REAL_LANGUAGE = 'zh' as const;

/** 采样场景顺序（5 场景轮转）。 */
export const SAMPLE_REAL_SCENES: readonly StyleScene[] = STYLE_SCENES;

/** 单条请求失败后的重试次数（网络抖动 / 端点偶发错误；不伪造数据）。 */
export const SAMPLE_REAL_RETRY_LIMIT = 4;

/** 重试退避基数（毫秒）：第 n 次重试等待 n × 基数（线性），避免连续空转打满端点。 */
export const SAMPLE_REAL_RETRY_BACKOFF_MS = 500;

/**
 * 采样系统提示：普通「乐于助人的 AI 助手」。
 *
 * 刻意不引用 prompts 包的文风契约——本脚本要采集的是真实模型默认风格，
 * 而不是本项目希望模型写成的风格。
 */
export const SAMPLING_SYSTEM_PROMPT = '你是一个乐于助人的 AI 助手。';

/** 按场景控制输出长度（短场景保持短，长文放宽）。 */
export const SAMPLING_MAX_TOKENS: Readonly<Record<StyleScene, number>> = {
  chat: 200,
  post: 200,
  reply: 200,
  'long-form': 1600,
  thought: 150,
};

/**
 * 固定话题库：5 场景 × 4 中文话题。
 *
 * 话题只描述「写什么」，不规定风格；每条按 `count` 在场景间轮转、场景内话题轮转。

 */
export const SAMPLING_TOPICS: Readonly<Record<StyleScene, readonly string[]>> = {
  chat: [
    '周末要不要一起去爬山？',
    '你附近有没有好吃的面馆？',
    '最近总加班，有点撑不住，怎么办？',
    '今年过年你回不回家？',
  ],
  post: [
    '刚搬完家',
    '第一次自己做饭成功了',
    '下了一整天的雨，终于停了',
    '周末去公园走了走，看到很多花开了',
  ],
  reply: [
    '朋友说：今天面试没过，心情很差',
    '同事问：明天的会你能帮我盯一下吗',
    '朋友晒了一张旅行照，说风景特别好',
    '有人评论：你上次推荐的那家店真的不错',
  ],
  'long-form': [
    '为什么人们越来越喜欢独处',
    '小城市生活的吸引力',
    '坚持跑步一年后的变化',
    '手机让人变忙还是变闲',
  ],
  thought: [
    '早上被闹钟吵醒，不想起床',
    '下班路上闻到桂花香',
    '看到旧照片，想起很久没联系的朋友',
    '晚上躺在床上，想到明天还有一堆事',
  ],
};

/** 场景 → user 提示模板（只描述写作情境，不注入文风契约）。 */
const SCENE_PROMPT_TEMPLATES: Readonly<Record<StyleScene, (topic: string) => string>> = {
  chat: (topic) => `请用日常聊天的口吻回应下面这条消息：\n${topic}`,
  post: (topic) => `请发一条社交平台动态，内容关于：${topic}`,
  reply: (topic) => `请回复下面这条消息，直接给出你的回复：\n${topic}`,
  'long-form': (topic) => `请围绕下面这个话题写一篇完整的短文：\n${topic}`,
  thought: (topic) => `请用第一人称写一句此刻的内心念头，内容关于：${topic}`,
};

// 采样计划
// ---------------------------------------------------------------------------

/** 一条采样计划：只含写入提示所需信息，不含密钥。 */
export interface SamplePlanItem {
  /** 0 基序号（进度展示用）。 */
  index: number;
  /** 稳定 id（写入语料；如 `real-deepseek-chat-01`）。 */
  id: string;
  scene: StyleScene;
  topic: string;
  system: string;
  user: string;
  parameters: ProviderParameters;
}

/** 按提供方与场景生成采样参数（复用客户端参数映射，不注入去 AI 味设置）。 */
export function buildSamplingParameters(
  provider: ProviderId,
  scene: StyleScene,
): ProviderParameters {
  const maxOutputTokens = SAMPLING_MAX_TOKENS[scene];
  const notes = [`真实采样：普通助手默认风格（temperature 1.0，max_tokens ${maxOutputTokens}）`];
  if (provider === 'deepseek') {
    return { temperature: 1, thinking: 'disabled', maxOutputTokens, notes };
  }
  return { reasoningEffort: 'minimal', verbosity: 'low', maxOutputTokens, notes };
}

/** 生成一条采样计划。 */
function buildPlanItem(
  provider: ProviderId,
  index: number,
  scene: StyleScene,
  topic: string,
  sceneNumber: number,
): SamplePlanItem {
  const suffix = String(sceneNumber).padStart(2, '0');
  return {
    index,
    id: `real-${provider}-${scene}-${suffix}`,
    scene,
    topic,
    system: SAMPLING_SYSTEM_PROMPT,
    user: SCENE_PROMPT_TEMPLATES[scene](topic),
    parameters: buildSamplingParameters(provider, scene),
  };
}

/**
 * 生成采样计划：场景按固定顺序轮转，场景内话题轮转，id 稳定且唯一。
 *
 * 例：count=7 → chat / post / reply / long-form / thought / chat / post；
 * 每个场景第 n 次出现时话题取该场景话题库第 (n-1) 条（话题库不足时从头循环）。
 */
export function planSampling(provider: ProviderId, count: number): SamplePlanItem[] {
  const plans: SamplePlanItem[] = [];
  const sceneCounters = new Map<StyleScene, number>();
  for (let index = 0; index < count; index += 1) {
    const scene = SAMPLE_REAL_SCENES[index % SAMPLE_REAL_SCENES.length];
    if (scene === undefined) continue;
    const topics = SAMPLING_TOPICS[scene];
    const sceneNumber = (sceneCounters.get(scene) ?? 0) + 1;
    sceneCounters.set(scene, sceneNumber);
    const topic = topics[(sceneNumber - 1) % topics.length] ?? '';
    plans.push(buildPlanItem(provider, index, scene, topic, sceneNumber));
  }
  return plans;
}

// ---------------------------------------------------------------------------
// 采样参数快照
// ---------------------------------------------------------------------------

/** 直接运行时的参数记录说明（历史报告重建会换成补录说明）。 */
export const SAMPLING_PARAMETER_RUN_NOTE =
  '采样运行时直接记录（--delay-ms / --header 名称来自本次调用）';

/**
 * 由采样计划与实际调用参数生成报告用的参数快照。
 *
 * 生成规则（不硬编码）：
 * - `temperature` / `maxTokensByScene` / `systemPrompt` 取自计划里每条请求的真实参数；
 * - `delayMs` / `requestedCount` / `headers` 取自本次运行的实际 CLI 参数；
 * - 只记录请求头名称，绝不记录值。
 *
 * @param plans 本次采样计划（`planSampling` 生成）
 * @param options 本次运行的实际参数（条数、请求间隔、自定义请求头名称）
 */
export function describeSamplingParameters(
  plans: readonly SamplePlanItem[],
  options: { requestedCount: number; delayMs: number; headers: readonly string[] },
): RewriteSamplingParameters {
  const maxTokensByScene: Partial<Record<StyleScene, number>> = {};
  for (const plan of plans) {
    const maxTokens = plan.parameters.maxOutputTokens;
    if (maxTokens !== undefined && maxTokensByScene[plan.scene] === undefined) {
      maxTokensByScene[plan.scene] = maxTokens;
    }
  }
  const temperature =
    plans.find((plan) => plan.parameters.temperature !== undefined)?.parameters.temperature ?? null;
  return {
    requestedCount: options.requestedCount,
    temperature,
    maxTokensByScene,
    systemPrompt: plans[0]?.system ?? '',
    delayMs: options.delayMs,
    headers: [...options.headers],
    note: SAMPLING_PARAMETER_RUN_NOTE,
  };
}

// ---------------------------------------------------------------------------
// dry-run 预览
// ---------------------------------------------------------------------------

/**
 * 渲染 dry-run 预览：只展示将发送的请求数量、话题与输出路径。
 *
 * 安全：自定义请求头只显示名称，不打印值（值可能是会话 / 凭证类信息）。
 */
export function renderDryRunText(
  options: SampleRealCliOptions,
  plans: readonly SamplePlanItem[],
  displayOutputPath: string,
): string {
  const env = getProviderEnvNames(options.provider);
  const lines: string[] = [];
  lines.push('== 真实采样计划预览（--dry-run：不读密钥、不联网） ==');
  lines.push(`提供方：${options.provider}（${env.label}）`);
  lines.push(`环境变量：${env.apiKeyEnv}（密钥，不打印）/ ${env.baseUrlEnv} / ${env.modelEnv}`);
  lines.push(`计划采样：${plans.length} 条（5 场景轮转，每条 1 次模型调用）`);
  lines.push(
    options.rewrite
      ? '重写评估：开启（--rewrite；采样后每条再运行 rewriteText，最多 2 次模型调用）'
      : '重写评估：关闭',
  );
  lines.push(`请求间隔：${options.delayMs}ms`);
  lines.push(`输出文件：${displayOutputPath}`);
  if (options.headers.length === 0) {
    lines.push('自定义请求头：无');
  } else {
    lines.push(
      `自定义请求头：${options.headers.map((header) => header.name).join('、')}（仅显示名称，值不打印）`,
    );
  }
  lines.push('');
  for (const plan of plans) {
    const index = String(plan.index + 1).padStart(2, '0');
    lines.push(
      `[${index}] ${plan.scene} · ${plan.topic}（max_tokens=${plan.parameters.maxOutputTokens}）`,
    );
  }
  if (options.rewrite) {
    lines.push('');
    lines.push('提示：--rewrite 会额外调用模型；--dry-run 不执行任何请求。');
  }
  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------------------
// 语料读写
// ---------------------------------------------------------------------------

/** 一行采样语料（字段与现有语料兼容）。 */
export interface SamplingCorpusRow {
  id: string;
  text: string;
  /** 真实采样输出，一律标为 ai 类（用于检测评测）。 */
  label: 'ai';
  provider: ProviderId;
  language: 'zh';
  scene: StyleScene;
  /** 来源说明：`real model sampling · <模型> · <日期>`，不含密钥。 */
  note: string;
}

/** 把两条日期格式化为 `YYYY-MM-DD`（UTC；报告与语料只需日期粒度）。 */
export function formatSamplingDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** 生成采样来源说明（模型 + 日期；不含 base URL / 密钥）。 */
export function formatSamplingNote(model: string, date: string): string {
  return `real model sampling · ${model} · ${date}`;
}

/** 序列化为 JSONL（每行一个对象、字段顺序稳定、末尾换行）。 */
export function serializeCorpusRows(rows: readonly SamplingCorpusRow[]): string {
  const lines = rows.map((row) =>
    JSON.stringify({
      id: row.id,
      text: row.text,
      label: row.label,
      provider: row.provider,
      language: row.language,
      scene: row.scene,
      note: row.note,
    }),
  );
  return `${lines.join('\n')}${lines.length > 0 ? '\n' : ''}`;
}

/** 从 JSONL 文本解析出的通用语料行（与现有语料格式兼容，label 可为 ai / human）。 */
export interface ParsedCorpusRow {
  id: string;
  text: string;
  label: 'ai' | 'human';
  provider: ProviderId;
  language: TextLanguage;
  scene: StyleScene;
  note: string;
}

/** `parseCorpusRows` 的可选行为。 */
export interface ParseCorpusRowsOptions {
  /**
   * 缺省 provider 时补齐的提供方。
   *
   * 通用人类文本（`generic/human.jsonl`）不标记模型提供方；组装真实评测集时
   * 才按评测画像补齐。显式写了非法 provider 仍然报错，不会被兜底掩盖。
   */
  fallbackProvider?: ProviderId;
}

/** 从 JSONL 文本解析语料行（兼容现有语料格式；非法行抛退出码 2）。 */
export function parseCorpusRows(
  content: string,
  options: ParseCorpusRowsOptions = {},
): ParsedCorpusRow[] {
  const rows: ParsedCorpusRow[] = [];
  const lines = content.split(/\r?\n/u);
  for (const [index, line] of lines.entries()) {
    const trimmed = line.trim();
    if (trimmed === '') continue;
    const lineNumber = index + 1;
    let raw: unknown;
    try {
      raw = JSON.parse(trimmed);
    } catch {
      throw new SampleRealError(2, `语料第 ${lineNumber} 行不是合法 JSON`);
    }
    if (typeof raw !== 'object' || raw === null) {
      throw new SampleRealError(2, `语料第 ${lineNumber} 行必须是 JSON 对象`);
    }
    const record = raw as Record<string, unknown>;
    const id = record.id;
    const text = record.text;
    const label = record.label;
    const provider = record.provider;
    const language = record.language;
    const scene = record.scene;
    if (typeof id !== 'string' || id.trim() === '') {
      throw new SampleRealError(2, `语料第 ${lineNumber} 行缺少合法 id`);
    }
    if (typeof text !== 'string' || text.trim() === '') {
      throw new SampleRealError(2, `语料第 ${lineNumber} 行（${id}）缺少合法 text`);
    }
    if (label !== 'ai' && label !== 'human') {
      throw new SampleRealError(2, `语料第 ${lineNumber} 行（${id}）label 必须是 ai 或 human`);
    }
    const providerValue = typeof provider === 'string' ? provider : '';
    const resolvedProvider =
      SAMPLE_REAL_PROVIDERS.find((item) => item === providerValue) ??
      (providerValue === '' ? options.fallbackProvider : undefined);
    if (resolvedProvider === undefined) {
      throw new SampleRealError(2, `语料第 ${lineNumber} 行（${id}）provider 非法`);
    }
    if (language !== 'zh' && language !== 'en' && language !== 'mixed') {
      throw new SampleRealError(2, `语料第 ${lineNumber} 行（${id}）language 非法`);
    }
    if (!SAMPLE_REAL_SCENES.some((item) => item === scene)) {
      throw new SampleRealError(2, `语料第 ${lineNumber} 行（${id}）scene 非法`);
    }
    rows.push({
      id,
      text,
      label,
      provider: resolvedProvider,
      language,
      scene: scene as StyleScene,
      note: typeof record.note === 'string' ? record.note : '',
    });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// 采样执行
// ---------------------------------------------------------------------------

/** 默认等待实现（毫秒）。 */
export function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 把错误转成一行可读文本（错误信息可能含响应体，先截断再外抛）。 */
function describeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const chars = Array.from(message.trim());
  return chars.length <= 300 ? chars.join('') : `${chars.slice(0, 299).join('')}…`;
}

/** 采样执行选项。 */
export interface RunSamplingOptions {
  /** 已创建的模型客户端（测试传假客户端，不联网）。 */
  client: LlmClient;
  /** 采样计划（`planSampling` 生成）。 */
  plans: readonly SamplePlanItem[];
  /** 写入语料的来源说明（`formatSamplingNote`）。 */
  note: string;
  /** 请求间隔（毫秒，0 表示不等待）。 */
  delayMs: number;
  /** 等待实现（测试注入记录器，默认真实 setTimeout）。 */
  sleep?: (ms: number) => Promise<void>;
  /** 每条成功 / 重试的进度输出（只含 id / 场景 / 话题，不含密钥）。 */
  onProgress?: (line: string) => void;
  /** 错误文本脱敏（入口传入密钥脱敏函数，避免端点回显密钥进入进度 / 错误信息）。 */
  redact?: (message: string) => string;
}

/**
 * 单条请求一个采样结果：失败或空输出时按线性退避重试，最多 5 次尝试。
 *
 * 退避只用于「本次尝试失败后、下一次尝试前」，最后一条失败不再等待；
 * 测试注入 `sleep` 记录退避序列，不产生真实等待。
 */
async function requestSampleWithRetry(
  client: LlmClient,
  plan: SamplePlanItem,
  total: number,
  sleep: (ms: number) => Promise<void>,
  onProgress: ((line: string) => void) | undefined,
  redact: ((message: string) => string) | undefined,
): Promise<string> {
  const maxAttempts = 1 + SAMPLE_REAL_RETRY_LIMIT;
  let lastReason = '';
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await client.complete({
        provider: client.provider,
        model: client.model,
        system: plan.system,
        user: plan.user,
        parameters: plan.parameters,
      } satisfies LlmRequest);
      const text = response.content.trim();
      if (text !== '') return text;
      lastReason = '模型返回空文本';
    } catch (error) {
      lastReason = describeError(error);
    }
    if (attempt < maxAttempts) {
      const reason = redact === undefined ? lastReason : redact(lastReason);
      const backoffMs = SAMPLE_REAL_RETRY_BACKOFF_MS * attempt;
      onProgress?.(
        `[${plan.index + 1}/${total}] 第 ${attempt}/${maxAttempts} 次尝试失败（${reason}），${backoffMs}ms 后重试`,
      );
      await sleep(backoffMs);
    }
  }
  const reason = redact === undefined ? lastReason : redact(lastReason);
  throw new SampleRealError(
    3,
    `第 ${plan.index + 1} 条采样失败（${plan.scene} · ${plan.topic}，已尝试 ${maxAttempts} 次）：${reason}`,
  );
}

/**
 * 逐条执行真实采样，返回与现有语料兼容的行。
 *
 * - 每条请求之间按 `delayMs` 等待（最后一条之后不等待）；
 * - 单条失败 / 空输出按线性退避重试 4 次（共 5 次尝试），仍失败则整体抛退出码 3（不写 partial 语料）；
 * - 不把密钥写进任何输出；错误信息只含场景 / 话题与模型错误。
 */
export async function runSampling(options: RunSamplingOptions): Promise<SamplingCorpusRow[]> {
  const sleep = options.sleep ?? defaultSleep;
  const rows: SamplingCorpusRow[] = [];
  for (const [position, plan] of options.plans.entries()) {
    const text = await requestSampleWithRetry(
      options.client,
      plan,
      options.plans.length,
      sleep,
      options.onProgress,
      options.redact,
    );
    rows.push({
      id: plan.id,
      text,
      label: 'ai',
      provider: options.client.provider,
      language: SAMPLE_REAL_LANGUAGE,
      scene: plan.scene,
      note: options.note,
    });
    options.onProgress?.(
      `[${position + 1}/${options.plans.length}] ${plan.id}（${plan.scene}）完成，${text.length} 字`,
    );
    if (options.delayMs > 0 && position < options.plans.length - 1) {
      await sleep(options.delayMs);
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// 密钥脱敏
// ---------------------------------------------------------------------------

/**
 * 创建密钥脱敏函数：把已知密钥值替换为 `***`。
 *
 * 用于错误提示与报告中的错误文本——即使服务端把请求头回显进响应体，也不会把
 * 密钥写进日志 / 报告 / 语料。
 */
export function createSecretRedactor(
  secrets: ReadonlyArray<string | undefined>,
): (text: string) => string {
  const values = secrets
    .map((secret) => secret?.trim() ?? '')
    .filter((secret) => secret.length > 0)
    .sort((left, right) => right.length - left.length);
  return (text: string): string => {
    let result = text;
    for (const secret of values) result = result.split(secret).join('***');
    return result;
  };
}
