#!/usr/bin/env node
/**
 * HC3 中文子集下载与格式转换脚本（spec-003 FR-5）。
 *
 * 用途：
 * - 从 HuggingFace 镜像（默认 https://hf-mirror.com）下载 HC3 中文版
 *   （`Hello-SimpleAI/HC3-Chinese`）的若干子集 JSONL；
 * - 每个子集按 `--limit` 取前 N 行，每行取第 1 条人类回答与第 1 条 ChatGPT 回答，
 *   转换为本项目标注语料格式（与 `packages/cli/src/io.ts` 的 `CorpusSample` 兼容）；
 * - 同时生成 CC BY-SA 4.0 归属 / 来源 / 修改说明文件（`HC3-NOTICE.md`）。
 *
 * 为什么用 HC3-Chinese 而不是 Hello-SimpleAI/HC3：
 * - `Hello-SimpleAI/HC3` 仓库下的 medicine / open_qa 等文件是**英文**子集；
 *   中文子集位于独立的 `Hello-SimpleAI/HC3-Chinese` 仓库（baike / finance / law /
 *   medicine / nlpcc_dbqa / open_qa / psychology）。本脚本默认使用中文仓库，
 *   以保证输出语料 `language: "zh"` 名实相符。
 *
 * 用法（Node >= 24 原生 TypeScript，无需构建）：
 *   node scripts/fetch-hc3.ts [--output <path>] [--notice <path>] [--mirror <url>]
 *     [--dataset <id>] [--categories medicine,open_qa] [--limit 30] [--help]
 *
 * 退出码：0 成功；2 参数 / 下载 / 转换 / 写盘错误。
 * 失败时不会写出不完整的输出文件（下载与转换全部完成后才写盘）。
 *
 * 网络约束：只访问 `--mirror` 指向的 HuggingFace 镜像；不访问 huggingface.co 直连。
 * 许可证：HC3 整体为 CC BY-SA 4.0；按数据集声明，源数据许可更严格时以其为准
 * （例如 medicine 子集源自 CC BY-NC 4.0 的 Chinese Medical Dialogue）。
 */

import { realpathSync } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

/** 默认 HuggingFace 镜像（本环境 huggingface.co 直连不可达，镜像可用）。 */
export const DEFAULT_MIRROR = 'https://hf-mirror.com';

/** 默认数据集：HC3 中文版仓库（英文版 Hello-SimpleAI/HC3 不含中文子集）。 */
export const DEFAULT_DATASET = 'Hello-SimpleAI/HC3-Chinese';

/** 默认子集：medicine 与 open_qa（spec-003 指定的中文子集）。 */
export const DEFAULT_CATEGORIES = ['medicine', 'open_qa'] as const;

/** 每个子集默认处理的行数（一行 = 一对 human / ChatGPT 回答，即 2 条样本）。 */
export const DEFAULT_LIMIT = 30;

/** `--limit` 允许的最小值。 */
export const MIN_LIMIT = 1;

/** `--limit` 允许的最大值。 */
export const MAX_LIMIT = 200;

/** 有效回答的最短字符数（不足则跳过并计数）。 */
export const MIN_TEXT_LENGTH = 10;

/** 输出 JSONL 体积上限（500KB，仓库体积受控）。 */
export const MAX_SAMPLE_BYTES = 500 * 1024;

/** 单次 HTTP 请求超时（60 秒）。 */
export const REQUEST_TIMEOUT_MS = 60_000;

/** 单个子集下载的最大尝试次数（429 / 5xx / 网络错误时重试）。 */
export const MAX_ATTEMPTS = 3;

/** 重试间隔（毫秒）。 */
export const RETRY_DELAY_MS = 1_500;

/** 默认可重试状态码：限流与服务端临时错误。 */
const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);

/** 默认输出路径：外部 ChatGPT 语料独立目录（spec-004 提供方隔离）。 */
export const DEFAULT_OUTPUT_PATH = 'tests/fixtures/corpus/external/chatgpt/hc3-zh-sample.jsonl';

/** 归属文件名（默认与输出 JSONL 同目录）。 */
export const DEFAULT_NOTICE_FILENAME = 'HC3-NOTICE.md';

/** HC3 数据集整体许可证。 */
export const DATASET_LICENSE = 'CC BY-SA 4.0';

/** HC3 中文版数据集主页（原始站点，记录来源用；实际下载走镜像）。 */
export const DATASET_URL = 'https://huggingface.co/datasets/Hello-SimpleAI/HC3-Chinese';

/** HC3 论文地址。 */
export const DATASET_PAPER_URL = 'https://arxiv.org/abs/2301.07597';

/** CC BY-SA 4.0 许可证全文地址。 */
export const LICENSE_URL = 'https://creativecommons.org/licenses/by-sa/4.0/';

/** HC3 中文本仓库内各子集的源数据与许可信息（来自 HC3 官方 README 的 dataset copyright 表）。 */
export interface Hc3CategoryInfo {
  /** 源数据集名称。 */
  source: string;
  /** 源数据集许可证（官方 README 记录）。 */
  sourceLicense: string;
  /** 本样本适用的许可证：源许可更严格时取更严格者。 */
  applicableLicense: string;
}

/** 已核对的 HC3 中文子集清单；`--categories` 只允许这些取值，避免下载 404。 */
export const HC3_CATEGORY_INFO: Readonly<Record<string, Hc3CategoryInfo>> = {
  baike: {
    source: 'Baidu Baike（百度百科）',
    sourceLicense: '未标注（官方 README 记为 None）',
    applicableLicense: DATASET_LICENSE,
  },
  finance: {
    source: 'FinanceZhidao（金融知道）',
    sourceLicense: 'CC BY 4.0',
    applicableLicense: DATASET_LICENSE,
  },
  law: {
    source: 'LegalQA',
    sourceLicense: '未标注（官方 README 记为 Unknown）',
    applicableLicense: DATASET_LICENSE,
  },
  medicine: {
    source: 'Chinese Medical Dialogue（中文医疗对话）',
    sourceLicense: 'CC BY-NC 4.0（比 CC BY-SA 更严格）',
    applicableLicense: 'CC BY-NC 4.0',
  },
  nlpcc_dbqa: {
    source: 'NLPCC-DBQA',
    sourceLicense: '未标注（官方 README 记为 Unknown）',
    applicableLicense: DATASET_LICENSE,
  },
  open_qa: {
    source: 'WebTextQA & BaikeQA',
    sourceLicense: 'MIT',
    applicableLicense: DATASET_LICENSE,
  },
  psychology: {
    source: 'Baidu AI Studio 心理问答',
    sourceLicense: 'CC0',
    applicableLicense: DATASET_LICENSE,
  },
};

/** 一行本项目标注语料（字段与 `packages/cli/src/io.ts` 的 `CorpusSample` 兼容）。 */
export interface CorpusSample {
  id: string;
  text: string;
  label: 'ai' | 'human';
  provider: 'chatgpt';
  language: 'zh';
  scene: 'reply';
  note: string;
}

/** 脚本级错误：统一映射退出码 2，消息为面向用户的中文说明。 */
export class Hc3Error extends Error {
  readonly exitCode = 2;

  constructor(message: string) {
    super(message);
    this.name = 'Hc3Error';
  }
}

/** 解析后的命令行参数。 */
export interface ParsedHc3Args {
  help: boolean;
  mirror: string;
  dataset: string;
  categories: string[];
  limit: number;
  outputPath: string;
  noticePath: string;
}

/** 脚本主依赖（测试可注入假实现，全部不联网、不写真实仓库文件）。 */
export interface FetchHc3Deps {
  fetchImpl?: typeof fetch;
  stdout?: (text: string) => void;
  stderr?: (text: string) => void;
  now?: () => Date;
  sleep?: (milliseconds: number) => Promise<void>;
}

/** 下载参数。 */
export interface FetchCategoryParams {
  category: string;
  url: string;
  fetchImpl: typeof fetch;
  sleep: (milliseconds: number) => Promise<void>;
}

/** 单个子集的一次转换结果统计。 */
export interface ConvertStats {
  category: string;
  /** 实际读取（非空）行数，最多为 `limit`。 */
  sourceLines: number;
  /** 输出 human 样本数。 */
  human: number;
  /** 输出 ai 样本数。 */
  ai: number;
  /** 跳过：回答为空或缺失。 */
  skippedEmpty: number;
  /** 跳过：回答过短（< 10 字）。 */
  skippedShort: number;
  /** 跳过：文本重复。 */
  skippedDuplicate: number;
}

/** 转换选项。 */
export interface ConvertOptions {
  category: string;
  limit: number;
  /** 跨子集共享的文本去重集合（由调用方持有以跨类别去重）。 */
  seenTexts?: Set<string>;
}

/** 单个子集的转换结果。 */
export interface ConvertResult {
  samples: CorpusSample[];
  stats: ConvertStats;
}

/** 归属文件构建参数。 */
export interface BuildNoticeOptions {
  dataset: string;
  mirror: string;
  categories: readonly string[];
  limit: number;
  stats: readonly ConvertStats[];
  sampleCount: number;
  sampleBytes: number;
  outputPath: string;
  noticePath: string;
  generatedAt: Date;
}

/** 命令帮助文本。 */
export function helpText(): string {
  return [
    '用法：node scripts/fetch-hc3.ts [选项]',
    '',
    '从 HuggingFace 镜像下载 HC3 中文子集（Hello-SimpleAI/HC3-Chinese），',
    '按 --limit 抽取样本并转换为本项目 JSONL 语料，同时生成 CC BY-SA 4.0 归属文件。',
    '',
    '选项：',
    `  --output <路径>      输出 JSONL 路径（默认 ${DEFAULT_OUTPUT_PATH}）`,
    `  --notice <路径>      归属文件路径（默认与 --output 同目录的 ${DEFAULT_NOTICE_FILENAME}）`,
    `  --mirror <地址>      HuggingFace 镜像（默认 ${DEFAULT_MIRROR}）`,
    `  --dataset <id>       数据集 id（默认 ${DEFAULT_DATASET}）`,
    `  --categories <列表>  逗号分隔的子集（默认 ${DEFAULT_CATEGORIES.join(',')}；` +
      `可选 ${Object.keys(HC3_CATEGORY_INFO).join('、')}）`,
    `  --limit <数量>       每个子集处理的行数，${MIN_LIMIT}..${MAX_LIMIT}（默认 ${DEFAULT_LIMIT}）`,
    '  --help, -h           显示本帮助并退出',
    '',
    '退出码：0 成功；2 参数 / 下载 / 转换 / 写盘错误（失败时不写 partial 文件）。',
    '许可证：HC3 整体 CC BY-SA 4.0；medicine 子集源数据为 CC BY-NC 4.0（更严格者优先）。',
    '网络：只访问 --mirror 指向的镜像，不访问 huggingface.co 直连。',
  ].join('\n');
}

/** 解析 `--categories`：逗号分隔、去重、校验已知子集。 */
export function parseCategoryList(raw: string): string[] {
  const requested = raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
  if (requested.length === 0) {
    throw new Hc3Error('参数 --categories 至少需要一个子集名（逗号分隔）');
  }
  const categories: string[] = [];
  for (const category of requested) {
    if (categories.includes(category)) continue;
    const info = HC3_CATEGORY_INFO[category];
    if (info === undefined) {
      throw new Hc3Error(
        `参数 --categories 含未知子集：${category}（可选：${Object.keys(HC3_CATEGORY_INFO).join('、')}）`,
      );
    }
    categories.push(category);
  }
  return categories;
}

/** 解析 `--limit`：必须是 1..200 的整数。 */
export function parseLimit(raw: string): number {
  const value = Number(raw);
  if (!Number.isInteger(value)) {
    throw new Hc3Error(`参数 --limit 必须是整数（收到：${raw}）`);
  }
  if (value < MIN_LIMIT || value > MAX_LIMIT) {
    throw new Hc3Error(`参数 --limit 超出范围：${value}（允许 ${MIN_LIMIT}..${MAX_LIMIT}）`);
  }
  return value;
}

/** 读取一个必填字符串选项。 */
function readStringOption(value: string | undefined, flag: string): string | undefined {
  if (value === undefined) return undefined;
  if (value.trim() === '') {
    throw new Hc3Error(`参数 ${flag} 需要一个非空字符串`);
  }
  return value.trim();
}

/** 校验镜像地址（只允许 http / https）。 */
function validateMirror(raw: string): string {
  if (!/^https?:\/\/\S+$/u.test(raw)) {
    throw new Hc3Error(`参数 --mirror 必须是 http(s) 地址（收到：${raw}）`);
  }
  return raw.replace(/\/+$/u, '');
}

/** 校验数据集 id（应为 `owner/name` 形式）。 */
function validateDataset(raw: string): string {
  if (!/^[\w.-]+\/[\w.-]+$/u.test(raw)) {
    throw new Hc3Error(
      `参数 --dataset 必须是 HuggingFace 数据集 id（形如 owner/name，收到：${raw}）`,
    );
  }
  return raw;
}

/**
 * 解析并校验命令行参数；失败抛 `Hc3Error`（退出码 2）。
 *
 * `--help` 优先返回，不再校验其余参数。
 */
export function parseHc3Args(argv: readonly string[]): ParsedHc3Args {
  let parsed: {
    values: {
      help?: boolean;
      output?: string;
      notice?: string;
      mirror?: string;
      dataset?: string;
      categories?: string;
      limit?: string;
    };
  };
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: false,
      strict: true,
      options: {
        help: { type: 'boolean', short: 'h' },
        output: { type: 'string' },
        notice: { type: 'string' },
        mirror: { type: 'string' },
        dataset: { type: 'string' },
        categories: { type: 'string' },
        limit: { type: 'string' },
      },
    });
  } catch (error) {
    throw new Hc3Error(`参数解析失败：${describeError(error)}`);
  }

  const { values } = parsed;
  if (values.help === true) {
    return {
      help: true,
      mirror: DEFAULT_MIRROR,
      dataset: DEFAULT_DATASET,
      categories: [...DEFAULT_CATEGORIES],
      limit: DEFAULT_LIMIT,
      outputPath: DEFAULT_OUTPUT_PATH,
      noticePath: join(dirname(DEFAULT_OUTPUT_PATH), DEFAULT_NOTICE_FILENAME),
    };
  }

  const outputPath = readStringOption(values.output, '--output') ?? DEFAULT_OUTPUT_PATH;
  const noticePath =
    readStringOption(values.notice, '--notice') ??
    join(dirname(outputPath), DEFAULT_NOTICE_FILENAME);
  if (outputPath === noticePath) {
    throw new Hc3Error('参数 --output 与 --notice 不能是同一个文件');
  }
  const mirror = validateMirror(readStringOption(values.mirror, '--mirror') ?? DEFAULT_MIRROR);
  const dataset = validateDataset(readStringOption(values.dataset, '--dataset') ?? DEFAULT_DATASET);
  const categories =
    values.categories === undefined
      ? [...DEFAULT_CATEGORIES]
      : parseCategoryList(readStringOption(values.categories, '--categories') ?? '');
  const limit = values.limit === undefined ? DEFAULT_LIMIT : parseLimit(values.limit);

  return { help: false, mirror, dataset, categories, limit, outputPath, noticePath };
}

/** 拼接 HC3 子集文件的镜像下载地址。 */
export function buildHc3FileUrl(mirror: string, dataset: string, category: string): string {
  const base = mirror.replace(/\/+$/u, '');
  return `${base}/datasets/${dataset}/resolve/main/${category}.jsonl`;
}

/** 把任意错误转成可读字符串（不包含响应体，避免泄露无关内容）。 */
function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

/** 把网络错误转成中文描述（超时单独标注）。 */
function describeNetworkError(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      return `请求超时（> ${REQUEST_TIMEOUT_MS} ms）`;
    }
    return `网络错误：${error.message}`;
  }
  return `网络错误：${String(error)}`;
}

/** 面向用户的中文错误信息。 */
function downloadError(category: string, detail: string, url: string): Hc3Error {
  return new Hc3Error(`下载 HC3 子集失败：${category}（${detail}；URL：${url}）`);
}

/**
 * 下载单个子集内容；429 / 5xx / 网络错误会重试（最多 `MAX_ATTEMPTS` 次）。
 *
 * 返回原始 JSONL 文本；失败抛 `Hc3Error`（中文错误，含子集名与 URL）。
 */
export async function fetchHc3CategoryContent(params: FetchCategoryParams): Promise<string> {
  const { category, url, fetchImpl, sleep } = params;
  let lastDetail = '';
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetchImpl(url, {
        // 显式声明接受任意内容，避免镜像把缺少 Accept 的请求跳转到 huggingface.co。
        headers: { accept: '*/*', 'user-agent': 'remove-ai-feel-fetch-hc3/1.0' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (response.ok) {
        return await response.text();
      }
      lastDetail = `HTTP ${response.status}`;
      if (!RETRYABLE_STATUS_CODES.has(response.status) || attempt === MAX_ATTEMPTS) {
        throw downloadError(category, lastDetail, url);
      }
    } catch (error) {
      if (error instanceof Hc3Error) throw error;
      lastDetail = describeNetworkError(error);
      if (attempt === MAX_ATTEMPTS) throw downloadError(category, lastDetail, url);
    }
    await sleep(RETRY_DELAY_MS);
  }
  // 循环最多执行 MAX_ATTEMPTS 次且最后一次必然 return 或 throw，此行为防御性兜底。
  throw downloadError(category, lastDetail === '' ? '未知错误' : lastDetail, url);
}

/** 校验 HC3 回答字段：必须是数组（格式变化时立即失败，不产生残缺语料）。 */
function readAnswerArray(value: unknown, context: string, field: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new Hc3Error(`${context}：缺少或非法的 ${field}（应为字符串数组）`);
  }
  return value;
}

/** 取数组第一条回答；为空返回 undefined，类型非法抛错。 */
function readFirstAnswer(answers: unknown[], context: string, field: string): string | undefined {
  const first = answers[0];
  if (first === undefined) return undefined;
  if (typeof first !== 'string') {
    throw new Hc3Error(`${context}：${field}[0] 不是字符串`);
  }
  return first;
}

/** 按 Unicode 码点计算长度（中文场景下与字符数一致，避免代理对失真）。 */
function countTextLength(text: string): number {
  return Array.from(text).length;
}

/**
 * 把 HC3 中文子集 JSONL 内容转换为本项目语料样本（纯函数，便于测试）。
 *
 * 行格式：`{"question": string, "human_answers": string[], "chatgpt_answers": string[]}`。
 * 每行取第 1 条 human 回答与第 1 条 ChatGPT 回答；空 / 过短（< 10 字）/ 重复文本跳过并计数；
 * 回答正文不改写、不清洗（仅在长度判断时使用 trim 后的副本）。
 *
 * @param content 子集 JSONL 全文
 * @param options 子集名、处理行数上限、跨子集去重集合
 * @throws Hc3Error JSON 非法、字段格式变化、未知子集
 */
export function convertHc3Content(content: string, options: ConvertOptions): ConvertResult {
  const { category, limit } = options;
  const info = HC3_CATEGORY_INFO[category];
  if (info === undefined) {
    throw new Hc3Error(`未知 HC3 子集：${category}`);
  }
  if (!Number.isInteger(limit) || limit < MIN_LIMIT || limit > MAX_LIMIT) {
    throw new Hc3Error(`转换行数上限非法：${limit}（允许 ${MIN_LIMIT}..${MAX_LIMIT}）`);
  }

  const seenTexts = options.seenTexts ?? new Set<string>();
  const samples: CorpusSample[] = [];
  const stats: ConvertStats = {
    category,
    sourceLines: 0,
    human: 0,
    ai: 0,
    skippedEmpty: 0,
    skippedShort: 0,
    skippedDuplicate: 0,
  };

  const pushAnswer = (
    label: 'human' | 'ai',
    text: string | undefined,
    lineNumber: number,
  ): void => {
    if (text === undefined) {
      stats.skippedEmpty += 1;
      return;
    }
    const trimmed = text.trim();
    if (trimmed === '') {
      stats.skippedEmpty += 1;
      return;
    }
    if (countTextLength(trimmed) < MIN_TEXT_LENGTH) {
      stats.skippedShort += 1;
      return;
    }
    if (seenTexts.has(text)) {
      stats.skippedDuplicate += 1;
      return;
    }
    seenTexts.add(text);
    if (label === 'human') {
      stats.human += 1;
    } else {
      stats.ai += 1;
    }
    const sequence = label === 'human' ? stats.human : stats.ai;
    samples.push({
      id: `hc3-zh-${category}-${label}-${String(sequence).padStart(3, '0')}`,
      text,
      label,
      provider: 'chatgpt',
      language: 'zh',
      scene: 'reply',
      note: `HC3-Chinese/${category}/line-${lineNumber} · ${info.applicableLicense}`,
    });
  };

  const lines = content.split(/\r?\n/u);
  for (const [index, rawLine] of lines.entries()) {
    if (stats.sourceLines >= limit) break;
    const line = rawLine.trim();
    if (line === '') continue;
    stats.sourceLines += 1;
    const lineNumber = index + 1;
    const context = `HC3 子集 ${category} 第 ${lineNumber} 行`;

    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      throw new Hc3Error(`${context}：不是合法 JSON`);
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Hc3Error(`${context}：必须是 JSON 对象`);
    }
    const record = parsed as Record<string, unknown>;
    const humanAnswers = readAnswerArray(record.human_answers, context, 'human_answers');
    const chatgptAnswers = readAnswerArray(record.chatgpt_answers, context, 'chatgpt_answers');
    pushAnswer('human', readFirstAnswer(humanAnswers, context, 'human_answers'), lineNumber);
    pushAnswer('ai', readFirstAnswer(chatgptAnswers, context, 'chatgpt_answers'), lineNumber);
  }

  return { samples, stats };
}

/** 字节数格式化（用于输出摘要与归属文件）。 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

/** 日期格式化为 `YYYY-MM-DD`（UTC，便于复现与测试注入）。 */
export function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * 生成 HC3 归属 / 来源 / 修改说明文件内容（纯函数）。
 *
 * 必须保留：数据集来源、CC BY-SA 4.0 归属、逐子集更严格许可证说明、修改说明、
 * 生成命令与日期、样本统计、使用范围与免责声明。
 */
export function buildHc3Notice(options: BuildNoticeOptions): string {
  const { dataset, mirror, categories, limit, stats, sampleCount, sampleBytes } = options;
  const generatedDate = formatDate(options.generatedAt);
  const categoryLines = categories
    .map((category) => {
      const info = HC3_CATEGORY_INFO[category];
      if (info === undefined) {
        return `  - ${category}：源数据未核实 → 本样本适用 ${DATASET_LICENSE}`;
      }
      return (
        `  - ${category}：源数据 ${info.source}；源许可 ${info.sourceLicense}` +
        ` → 本样本适用 ${info.applicableLicense}`
      );
    })
    .join('\n');
  const statsLines = stats
    .map(
      (row) =>
        `- ${row.category}：读取 ${String(row.sourceLines)} 行 → 输出 human ${String(row.human)} 条、` +
        `ai ${String(row.ai)} 条；跳过 空 ${String(row.skippedEmpty)} / ` +
        `过短 ${String(row.skippedShort)} / 重复 ${String(row.skippedDuplicate)}`,
    )
    .join('\n');
  const hasMedicine = categories.includes('medicine');
  const licenseDetail = hasMedicine
    ? [
        '',
        '> 其中 **medicine** 子集派生自 CC BY-NC 4.0 的 Chinese Medical Dialogue 数据，',
        '> 按 HC3「更严格源许可优先」的声明，本文件中的 medicine 样本按 **CC BY-NC 4.0** 使用；',
        '> 其余子集（源数据 MIT / CC0 / CC BY 等）按 **CC BY-SA 4.0** 提供。',
      ].join('\n')
    : '';

  return [
    '# HC3 中文样本归属与使用说明（HC3-NOTICE）',
    '',
    `本目录中的 \`${basename(options.outputPath)}\` 来自公开数据集 **HC3（Human ChatGPT Comparison Corpus）中文版** 的抽样衍生作品。`,
    '',
    '## 版权与许可',
    '',
    `- 原始数据集：\`${dataset}\`（作者：Biyang Guo 等，2023）`,
    `- 数据集主页：<${DATASET_URL}>`,
    `- 论文：How Close is ChatGPT to Human Experts? Comparison Corpus, Evaluation, and Detection（<${DATASET_PAPER_URL}>）`,
    `- 数据集整体许可：**${DATASET_LICENSE}**（Creative Commons Attribution-ShareAlike 4.0 International，<${LICENSE_URL}>）`,
    '- HC3 数据集声明：若所用源数据集的许可证比 CC BY-SA 更严格，则以更严格的许可证为准。',
    '',
    '- 各子集源数据与适用许可：',
    categoryLines,
    licenseDetail,
    '',
    '## 来源与获取方式',
    '',
    `- 下载镜像：\`${mirror}\`（HuggingFace 镜像；本环境无法直连 huggingface.co）`,
    `- 下载文件：\`${dataset}\` 的 ${categories.map((category) => `\`${category}.jsonl\``).join('、')}`,
    '- 转换脚本：`scripts/fetch-hc3.ts`',
    `- 生成命令：\`node scripts/fetch-hc3.ts --dataset ${dataset} --categories ${categories.join(',')} --limit ${limit} --output ${options.outputPath} --notice ${options.noticePath} --mirror ${mirror}\``,
    `- 生成日期：${generatedDate}`,
    '',
    '## 修改说明（衍生作品）',
    '',
    `1. **仅抽样**：每个子集读取前 ${limit} 行，每行取第 1 条 human 回答与第 1 条 ChatGPT 回答，不下载全量数据；`,
    '2. **格式转换**：由 HC3 原始 JSONL（`question` / `human_answers` / `chatgpt_answers`）转换为本项目语料格式（`id` / `text` / `label` / `provider` / `language` / `scene` / `note`）；',
    `3. **内容未改写**：回答正文未做改写、清洗或截断；仅跳过空、过短（< ${MIN_TEXT_LENGTH} 字）与重复文本；`,
    '4. **体积受控**：样本数量与文件体积受控（输出上限 500KB），作为交叉验证用的小样本使用；',
    '5. **未纳入全量**：HC3 的 `all.jsonl` 等大文件（LFS）未被下载或包含。',
    '',
    '## 样本统计',
    '',
    statsLines,
    '',
    `合计输出 **${sampleCount}** 条样本，JSONL 体积 ${formatBytes(sampleBytes)}。`,
    '',
    '## 使用范围与免责声明',
    '',
    '- 本样本仅用于 remove-ai-feel 项目的检测器交叉验证与评测，可整体或部分按上述许可证再分发，须保留本归属文件。',
    '- 本样本是原始数据集的抽样衍生作品，不代表原数据集的完整性或原始分布；原作版权归原作者所有。',
    '- 本项目不对样本的适用性、准确性或完整性提供任何担保；使用前请遵守上述许可证条款。',
    '',
  ].join('\n');
}

/** 把错误转成中文写盘错误。 */
function writeError(error: unknown): Hc3Error {
  return new Hc3Error(`写入输出文件失败：${describeError(error)}`);
}

/**
 * 原子写出 JSONL 与归属文件：先写同目录临时文件，全部成功后再重命名。
 *
 * 下载 / 解析 / 体积校验均在调用前完成；写盘失败时清理临时文件，不留下 partial 结果。
 */
async function writeOutputsAtomically(
  outputPath: string,
  noticePath: string,
  jsonl: string,
  notice: string,
): Promise<void> {
  const outputDir = dirname(outputPath);
  const noticeDir = dirname(noticePath);
  const suffix = `${String(process.pid)}-${String(Date.now())}`;
  const outputTempPath = join(outputDir, `.${basename(outputPath)}.tmp-${suffix}`);
  const noticeTempPath = join(noticeDir, `.${basename(noticePath)}.tmp-${suffix}`);
  try {
    await mkdir(outputDir, { recursive: true });
    await mkdir(noticeDir, { recursive: true });
    await writeFile(outputTempPath, jsonl, 'utf8');
    await writeFile(noticeTempPath, notice, 'utf8');
    await rename(outputTempPath, outputPath);
    await rename(noticeTempPath, noticePath);
  } catch (error) {
    await rm(outputTempPath, { force: true }).catch(() => undefined);
    await rm(noticeTempPath, { force: true }).catch(() => undefined);
    throw writeError(error);
  }
}

/**
 * 脚本主流程（可注入依赖，供测试在进程内调用；不联网的测试注入假 fetch）。
 *
 * @returns 退出码：0 成功；2 参数 / 下载 / 转换 / 写盘错误
 */
export async function main(
  argv: readonly string[] = process.argv.slice(2),
  deps: FetchHc3Deps = {},
): Promise<number> {
  const stdout = deps.stdout ?? ((text: string): void => void process.stdout.write(text));
  const stderr = deps.stderr ?? ((text: string): void => void process.stderr.write(text));
  try {
    const options = parseHc3Args(argv);
    if (options.help) {
      stdout(`${helpText()}\n`);
      return 0;
    }

    const fetchImpl = deps.fetchImpl ?? fetch;
    const sleep =
      deps.sleep ??
      ((milliseconds: number): Promise<void> =>
        new Promise((resolve) => {
          setTimeout(resolve, milliseconds);
        }));

    // 先完成全部下载与转换，再写盘：任一环节失败都不产生 partial 输出。
    const contents: Array<{ category: string; content: string }> = [];
    for (const category of options.categories) {
      const url = buildHc3FileUrl(options.mirror, options.dataset, category);
      const content = await fetchHc3CategoryContent({ category, url, fetchImpl, sleep });
      contents.push({ category, content });
    }

    const seenTexts = new Set<string>();
    const samples: CorpusSample[] = [];
    const stats: ConvertStats[] = [];
    for (const { category, content } of contents) {
      const result = convertHc3Content(content, { category, limit: options.limit, seenTexts });
      samples.push(...result.samples);
      stats.push(result.stats);
    }
    if (samples.length === 0) {
      throw new Hc3Error(
        '未抽取到任何有效样本（请检查 --categories / --limit，或源数据格式是否变化）',
      );
    }

    const jsonl = `${samples.map((sample) => JSON.stringify(sample)).join('\n')}\n`;
    const sampleBytes = Buffer.byteLength(jsonl, 'utf8');
    if (sampleBytes > MAX_SAMPLE_BYTES) {
      throw new Hc3Error(
        `输出样本体积 ${formatBytes(sampleBytes)} 超过上限 ${formatBytes(MAX_SAMPLE_BYTES)}，` +
          '请减小 --limit 或 --categories',
      );
    }

    const generatedAt = (deps.now ?? ((): Date => new Date()))();
    const notice = buildHc3Notice({
      dataset: options.dataset,
      mirror: options.mirror,
      categories: options.categories,
      limit: options.limit,
      stats,
      sampleCount: samples.length,
      sampleBytes,
      outputPath: options.outputPath,
      noticePath: options.noticePath,
      generatedAt,
    });
    await writeOutputsAtomically(options.outputPath, options.noticePath, jsonl, notice);

    const summary = [`已从 ${options.mirror} 下载 HC3 中文子集并转换：`];
    for (const row of stats) {
      summary.push(
        `  ${row.category}：读取 ${String(row.sourceLines)} 行 → human ${String(row.human)} 条 + ` +
          `ai ${String(row.ai)} 条（跳过 空 ${String(row.skippedEmpty)} / 过短 ` +
          `${String(row.skippedShort)} / 重复 ${String(row.skippedDuplicate)}）`,
      );
    }
    summary.push(
      `输出：${options.outputPath}（${String(samples.length)} 条，${formatBytes(sampleBytes)}）`,
    );
    summary.push(`归属：${options.noticePath}`);
    summary.push('许可：数据集整体 CC BY-SA 4.0；medicine 子集源数据为 CC BY-NC 4.0。');
    stdout(`${summary.join('\n')}\n`);
    return 0;
  } catch (error) {
    const message =
      error instanceof Hc3Error ? error.message : `未预期的错误：${describeError(error)}`;
    stderr(`错误：${message}\n`);
    return 2;
  }
}

/** 判断当前模块是否是进程入口（直接 `node scripts/fetch-hc3.ts` 执行）。 */
function isEntryPoint(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  void main()
    .then((exitCode) => {
      process.exitCode = exitCode;
    })
    .catch((error: unknown) => {
      process.stderr.write(`错误：${describeError(error)}\n`);
      process.exitCode = 2;
    });
}
