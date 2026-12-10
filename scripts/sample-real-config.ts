/**
 * 真实模型采样脚本的参数解析与提供方配置（spec-003 FR-2）。
 *
 * 职责：
 * - 解析 / 校验命令行参数（provider / count / output / header / rewrite / dry-run / delay-ms）；
 * - 从标准环境变量解析提供方配置（密钥只在内存中使用，不打印、不写盘）；
 * - 提供帮助文本与带退出码的中文错误类型。
 *
 * 话题库、采样计划、JSONL 读写与模型请求在 `sample-real-lib.ts`。
 */

import type { ProviderId } from '@remove-ai-feel/core';
import { PROVIDER_IDS } from '@remove-ai-feel/core';
import { resolveProviderConfig } from '@remove-ai-feel/rewriter';
import type { ResolvedProviderConfig } from '@remove-ai-feel/rewriter';

// ---------------------------------------------------------------------------
// 常量
// ---------------------------------------------------------------------------

/** 默认提供方：DeepSeek（本环境可经 OpenCode Go 兼容端点采样）。 */
export const SAMPLE_REAL_DEFAULT_PROVIDER: ProviderId = 'deepseek';

/** 默认采样条数（真实运行成本受控）。 */
export const SAMPLE_REAL_DEFAULT_COUNT = 20;

/** 采样条数下限。 */
export const SAMPLE_REAL_MIN_COUNT = 1;

/** 采样条数上限（成本与仓库体积控制）。 */
export const SAMPLE_REAL_MAX_COUNT = 100;

/** 默认请求间隔（毫秒），避免连续打满端点。 */
export const SAMPLE_REAL_DEFAULT_DELAY_MS = 200;

/** 请求间隔上限（防止误传超大值把脚本挂住）。 */
export const SAMPLE_REAL_MAX_DELAY_MS = 60_000;

/** 默认输出路径（与 benchmark / 报告约定一致；DeepSeek 专属目录，spec-004）。 */
export const SAMPLE_REAL_DEFAULT_OUTPUT =
  'tests/fixtures/corpus/real/deepseek/deepseek-sampled.jsonl';

/** 支持的提供方。 */
export const SAMPLE_REAL_PROVIDERS: readonly ProviderId[] = PROVIDER_IDS;

// ---------------------------------------------------------------------------
// 错误类型
// ---------------------------------------------------------------------------

/**
 * 采样脚本错误：携带进程退出码与中文提示。
 *
 * - 2：参数 / 环境配置 / 写盘错误（不发起请求）；
 * - 3：模型请求错误（HTTP 非 2xx / 超时 / 网络 / 空输出）。
 */
export class SampleRealError extends Error {
  /** 进程退出码（2 或 3）。 */
  readonly exitCode: number;

  constructor(exitCode: number, message: string) {
    super(message);
    this.name = 'SampleRealError';
    this.exitCode = exitCode;
  }
}

// ---------------------------------------------------------------------------
// 参数解析
// ---------------------------------------------------------------------------

/** 一个已解析的自定义请求头（值只进请求，不进日志）。 */
export interface ParsedHeader {
  name: string;
  value: string;
}

/** 采样脚本选项（已校验）。 */
export interface SampleRealCliOptions {
  provider: ProviderId;
  count: number;
  /** 输出路径（用户原始输入，相对路径以当前工作目录解析）。 */
  output: string;
  headers: ParsedHeader[];
  rewrite: boolean;
  dryRun: boolean;
  delayMs: number;
  help: boolean;
}

/** HTTP 头名称允许的字符（RFC 7230 token）。 */
const HEADER_NAME_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/u;

/** 把字面量字符串转成 ProviderId（失败返回 undefined）。 */
function matchProvider(value: string): ProviderId | undefined {
  return SAMPLE_REAL_PROVIDERS.find((provider) => provider === value);
}

/**
 * 校验自定义请求头名称（RFC 7230 token）。
 *
 * 供 `--header` 解析与只记录「名称」的场景（如重建历史报告的采样参数）复用；
 * 非法时抛退出码 2 的中文错误，不涉及请求头值。
 */
export function assertHeaderName(name: string): void {
  if (name.trim() === '') {
    throw new SampleRealError(2, '--header 格式错误：名称不能为空（值不打印）');
  }
  if (!HEADER_NAME_PATTERN.test(name)) {
    throw new SampleRealError(2, `--header 名称非法：${name}（值不打印）`);
  }
}

/**
 * 解析 `--header "名称: 值"`。
 *
 * 值按第一个冒号切分（允许值里再含冒号，如 URL）；名称必须是合法 HTTP token，
 * 值不能为空、不能含换行（防请求头注入）。错误信息不打印值本身，避免误贴密钥。
 */
export function parseHeaderOption(raw: string): ParsedHeader {
  const separator = raw.indexOf(':');
  if (separator < 0) {
    throw new SampleRealError(2, '--header 格式错误：需要 "名称: 值" 形式（值不打印）');
  }
  const name = raw.slice(0, separator).trim();
  const value = raw.slice(separator + 1).trim();
  assertHeaderName(name);
  if (value === '') {
    throw new SampleRealError(2, `--header 值不能为空：${name}`);
  }
  if (/[\r\n]/u.test(value)) {
    throw new SampleRealError(2, `--header 值不能包含换行：${name}`);
  }
  return { name, value };
}

/** 解析正整数（十进制）；非法抛退出码 2。 */
function parseIntegerArg(raw: string, optionName: string): number {
  const value = Number(raw);
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    throw new SampleRealError(2, `${optionName} 必须是整数，收到：${raw}`);
  }
  return value;
}

/**
 * 解析并校验采样参数。
 *
 * @param args 命令行参数（不含 `node scripts/sample-real.ts`）
 * @throws {SampleRealError} 退出码 2：未知参数 / 非法取值
 */
export function parseSampleRealArgs(args: readonly string[]): SampleRealCliOptions {
  let providerValue: string | undefined;
  let countValue: string | undefined;
  let outputValue: string | undefined;
  let delayValue: string | undefined;
  const headerValues: string[] = [];
  let rewrite = false;
  let dryRun = false;
  let help = false;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? '';
    const readValue = (optionName: string): string => {
      const next = args[index + 1];
      if (next === undefined) {
        throw new SampleRealError(2, `${optionName} 需要一个值\n\n${renderUsage()}`);
      }
      index += 1;
      return next;
    };
    switch (arg) {
      case '--provider':
      case '-p':
        providerValue = readValue(arg);
        break;
      case '--count':
        countValue = readValue(arg);
        break;
      case '--output':
        outputValue = readValue(arg);
        break;
      case '--header':
        headerValues.push(readValue(arg));
        break;
      case '--delay-ms':
        delayValue = readValue(arg);
        break;
      case '--rewrite':
        rewrite = true;
        break;
      case '--dry-run':
        dryRun = true;
        break;
      case '--help':
      case '-h':
        help = true;
        break;
      default:
        throw new SampleRealError(2, `未知参数：${arg}\n\n${renderUsage()}`);
    }
  }

  const provider =
    providerValue === undefined ? SAMPLE_REAL_DEFAULT_PROVIDER : matchProvider(providerValue);
  if (provider === undefined) {
    throw new SampleRealError(
      2,
      `未知 provider：${providerValue ?? ''}（可选：${SAMPLE_REAL_PROVIDERS.join('、')}）`,
    );
  }

  const count =
    countValue === undefined ? SAMPLE_REAL_DEFAULT_COUNT : parseIntegerArg(countValue, '--count');
  if (count < SAMPLE_REAL_MIN_COUNT || count > SAMPLE_REAL_MAX_COUNT) {
    throw new SampleRealError(
      2,
      `--count 必须在 ${SAMPLE_REAL_MIN_COUNT}–${SAMPLE_REAL_MAX_COUNT} 之间，收到：${count}`,
    );
  }

  const delayMs =
    delayValue === undefined
      ? SAMPLE_REAL_DEFAULT_DELAY_MS
      : parseIntegerArg(delayValue, '--delay-ms');
  if (delayMs < 0 || delayMs > SAMPLE_REAL_MAX_DELAY_MS) {
    throw new SampleRealError(
      2,
      `--delay-ms 必须在 0–${SAMPLE_REAL_MAX_DELAY_MS} 之间，收到：${delayMs}`,
    );
  }

  return {
    provider,
    count,
    output: outputValue ?? SAMPLE_REAL_DEFAULT_OUTPUT,
    headers: headerValues.map((raw) => parseHeaderOption(raw)),
    rewrite,
    dryRun,
    delayMs,
    help,
  };
}

/** 采样脚本帮助文本。 */
export function renderUsage(): string {
  return `用法：node scripts/sample-real.ts [选项]

真实模型采样：按固定话题库逐条调用 DeepSeek / ChatGPT，输出可评测的 JSONL 标注语料。
密钥只从环境变量读取（不写入仓库 / 日志 / 语料 / 报告）；--dry-run 只预览、不联网、
不需要密钥。

选项：
  -p, --provider <deepseek|chatgpt>  提供方（默认 deepseek）
      --count <1-100>                采样条数（默认 ${SAMPLE_REAL_DEFAULT_COUNT}）
      --output <path>                输出 JSONL 路径（默认 ${SAMPLE_REAL_DEFAULT_OUTPUT}）
      --header "名称: 值"            自定义请求头（可重复；如 OpenCode Go / DSH 归属头）
      --rewrite                      采样后逐条运行 rewriteText，输出改写前后报告与 SVG
      --dry-run                      只打印采样计划，不读密钥、不联网
      --delay-ms <毫秒>              请求间隔（默认 ${SAMPLE_REAL_DEFAULT_DELAY_MS}）
  -h, --help                         显示帮助

环境变量：
  deepseek：DEEPSEEK_API_KEY / DEEPSEEK_BASE_URL / DEEPSEEK_MODEL
  chatgpt ：OPENAI_API_KEY / OPENAI_BASE_URL / OPENAI_MODEL
  缺少 API key 时退出码 2；模型请求失败退出码 3。

示例：
  node scripts/sample-real.ts --dry-run --count 5
  DEEPSEEK_API_KEY=*** node scripts/sample-real.ts --count 30 \\
    --output tests/fixtures/corpus/real/deepseek/deepseek-sampled.jsonl \\
    --header "x-opencode-session: <uuid>"
  node scripts/sample-real.ts --count 20 --rewrite`;
}

// ---------------------------------------------------------------------------

// 环境配置
// ---------------------------------------------------------------------------

/** 提供方环境变量名（帮助文本 / dry-run 用，不读取密钥值）。 */
export interface ProviderEnvNames {
  apiKeyEnv: string;
  baseUrlEnv: string;
  modelEnv: string;
  label: string;
}

/** 读取提供方的环境变量名（不读取密钥值本身）。 */
export function getProviderEnvNames(provider: ProviderId): ProviderEnvNames {
  const config = resolveProviderConfig(provider, {});
  return {
    apiKeyEnv: config.apiKeyEnv,
    baseUrlEnv: config.baseUrlEnv,
    modelEnv: config.modelEnv,
    label: config.label,
  };
}

/**
 * 解析并校验采样所需的提供方配置。
 *
 * 只从 `env`（默认 process.env）读取；缺少 API key 时抛退出码 2 的中文错误，
 * 错误信息只含环境变量名，不含密钥值。base URL / 模型名有默认值，因此总是非空；
 * 仍做防御性校验，避免空配置发出无意义请求。
 */
export function resolveSamplingConfig(
  provider: ProviderId,
  env: NodeJS.ProcessEnv = process.env,
): ResolvedProviderConfig {
  const config = resolveProviderConfig(provider, env);
  if (config.apiKey === undefined || config.apiKey === '') {
    throw new SampleRealError(
      2,
      `缺少 ${config.label} API 密钥：请设置环境变量 ${config.apiKeyEnv}` +
        '（不要把密钥写入仓库、日志或语料）',
    );
  }
  if (config.baseUrl.trim() === '') {
    throw new SampleRealError(
      2,
      `提供方 ${provider} 的 base URL 为空：请检查 ${config.baseUrlEnv}`,
    );
  }
  if (config.model.trim() === '') {
    throw new SampleRealError(2, `提供方 ${provider} 的模型名为空：请检查 ${config.modelEnv}`);
  }
  return config;
}
