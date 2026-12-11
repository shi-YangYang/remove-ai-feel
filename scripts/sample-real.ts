/**
 * 真实模型采样入口脚本（spec-003 FR-2 / FR-3）。
 *
 * 一键流程：
 * 1. 解析参数（`--provider / --count / --output / --header / --rewrite / --dry-run /
 *    --delay-ms / --help`），`--dry-run` 只打印计划、不读密钥、不联网；
 * 2. 从标准环境变量解析提供方配置（密钥只在内存中使用，不打印、不写盘）；
 * 3. 通过 `@remove-ai-feel/rewriter` 的客户端按固定话题逐条采样，写与现有语料兼容的 JSONL；
 * 4. `--rewrite` 时对每条采样结果运行 `rewriteText`，输出 before / after 报告与 SVG。
 *
 * 退出码：0 成功；2 参数 / 环境配置 / 写盘错误；3 模型请求错误。
 *
 * 运行方式（真实运行需要密钥，由协调 Agent 执行）：
 *   node scripts/sample-real.ts --provider deepseek --count 30 --output <path>
 *   node scripts/sample-real.ts --provider deepseek --count 20 --rewrite
 * 根 `package.json` 的 `sample:real` 脚本由协调 Agent 添加后等价于 `pnpm sample:real`。
 *
 * 测试通过 `runSampleReal(args, io, deps)` 注入假 fetch / 假客户端与临时目录，不联网。
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ProviderId } from '@remove-ai-feel/core';
import {
  createClient,
  LlmRequestError,
  LlmTimeoutError,
  ProviderConfigError,
  rewriteText,
} from '@remove-ai-feel/rewriter';
import type {
  GenerateResult,
  HttpClientOptions,
  LlmClient,
  ResolvedProviderConfig,
  RewriteTextOptions,
} from '@remove-ai-feel/rewriter';
import {
  parseSampleRealArgs,
  renderUsage,
  resolveSamplingConfig,
  SampleRealError,
} from './sample-real-config.ts';
import type { SampleRealCliOptions } from './sample-real-config.ts';
import {
  createSecretRedactor,
  describeSamplingParameters,
  formatSamplingDate,
  formatSamplingNote,
  planSampling,
  renderDryRunText,
  runSampling,
  serializeCorpusRows,
} from './sample-real-lib.ts';
import { buildRewriteReport, evaluateRewrites } from './real-rewrite-eval.ts';
import {
  renderRealRewriteJson,
  renderRealRewriteMarkdown,
  renderRealRewriteSvg,
  renderRewriteSummaryLines,
} from './real-rewrite-report.ts';

// ---------------------------------------------------------------------------
// 常量与注入点
// ---------------------------------------------------------------------------

/** 默认报告产物路径（相对当前工作目录）。 */
export const DEFAULT_REWRITE_REPORT_PATHS = {
  json: 'samples/rewrite/real-rewrite.json',
  markdown: 'samples/rewrite/real-rewrite.md',
  svg: 'samples/rewrite/real-rewrite.svg',
} as const;

/** 报告产物路径集合。 */
export type RewriteReportPaths = { [K in keyof typeof DEFAULT_REWRITE_REPORT_PATHS]: string };

/** 脚本 I/O：默认真实标准流；测试注入内存收集器。 */
export interface SampleRealIo {
  /** 普通输出（stdout）。 */
  out(text: string): void;
  /** 错误 / 警告输出（stderr）。 */
  err(text: string): void;
}

/** 默认 I/O：写进程标准流。 */
export function createDefaultSampleRealIo(): SampleRealIo {
  return {
    out: (text) => {
      process.stdout.write(text);
    },
    err: (text) => {
      process.stderr.write(text);
    },
  };
}

/** 可注入依赖（测试用；生产默认值即真实行为，不联网以外均一致）。 */
export interface SampleRealDeps {
  /** 环境变量来源，默认 process.env。 */
  env?: NodeJS.ProcessEnv;
  /** 注入的 fetch（测试假 fetch；默认全局 fetch）。 */
  fetchImpl?: typeof fetch;
  /** 当前时间（写入采样 note 的日期；测试注入固定值保证确定性）。 */
  now?: () => Date;
  /** 请求间隔等待实现（测试注入记录器）。 */
  sleep?: (ms: number) => Promise<void>;
  /** 工作目录（解析相对路径；默认 process.cwd()）。 */
  cwd?: string;
  /** 客户端工厂（测试注入假客户端；默认 createClient）。 */
  clientFactory?: (provider: ProviderId, options: HttpClientOptions) => LlmClient;
  /** 重写执行器（测试注入假实现；默认 rewriteText）。 */
  rewriteRunner?: (options: RewriteTextOptions) => Promise<GenerateResult>;
  /** 报告产物路径（测试写临时目录；默认为仓库内约定路径）。 */
  reportPaths?: Partial<RewriteReportPaths>;
}

/** 单个函数可执行重写的签名（`rewriteText` 的窄化版本）。 */
type RewriteRunner = (options: RewriteTextOptions) => Promise<GenerateResult>;

// ---------------------------------------------------------------------------
// 工具
// ---------------------------------------------------------------------------

/** 把绝对路径转成展示路径：工作目录内用相对路径，目录外保留绝对路径。 */
function toDisplayPath(cwd: string, absolutePath: string): string {
  const relativePath = relative(cwd, absolutePath);
  if (relativePath === '') return '.';
  return relativePath.startsWith('..') ? absolutePath : relativePath;
}

/** 判断错误对应的退出码（2 参数 / 配置 / 写盘，3 模型请求）。 */
function exitCodeForError(error: unknown): number {
  if (error instanceof SampleRealError) return error.exitCode;
  if (error instanceof ProviderConfigError) return 2;
  if (error instanceof LlmRequestError || error instanceof LlmTimeoutError) return 3;
  return 2;
}

/** 输出中文错误并返回退出码；消息经密钥脱敏。 */
function reportError(
  error: unknown,
  io: SampleRealIo,
  redact: (message: string) => string,
): number {
  const message = error instanceof Error ? error.message : String(error);
  io.err(`错误：${redact(message)}\n`);
  return exitCodeForError(error);
}

/** 写文件（自动创建父目录）；失败抛退出码 2 的中文错误。 */
async function writeArtifact(path: string, content: string): Promise<void> {
  try {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content, 'utf8');
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new SampleRealError(2, `写入文件失败：${path}（${reason}）`);
  }
}

/** 合并报告产物路径（默认值 + 测试覆盖）。 */
function resolveReportPaths(
  cwd: string,
  overrides: Partial<RewriteReportPaths> | undefined,
): RewriteReportPaths {
  const merged = { ...DEFAULT_REWRITE_REPORT_PATHS, ...overrides };
  return {
    json: resolve(cwd, merged.json),
    markdown: resolve(cwd, merged.markdown),
    svg: resolve(cwd, merged.svg),
  };
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

/** dry-run / help 之外的主流程（配置已解析）。 */
async function runWithConfig(
  options: SampleRealCliOptions,
  config: ResolvedProviderConfig,
  io: SampleRealIo,
  deps: SampleRealDeps,
): Promise<number> {
  const cwd = deps.cwd ?? process.cwd();
  const redact = createSecretRedactor([config.apiKey]);
  const plans = planSampling(options.provider, options.count);
  const resolvedOutput = resolve(cwd, options.output);
  const displayOutput = toDisplayPath(cwd, resolvedOutput);

  // 自定义请求头：名称-值对转 Record；值只进请求头，不打印。
  const headers: Record<string, string> = {};
  for (const header of options.headers) headers[header.name] = header.value;

  const clientOptions: HttpClientOptions = {
    apiKey: config.apiKey,
    baseUrl: config.baseUrl,
    model: config.model,
    headers,
    env: deps.env ?? process.env,
  };
  if (deps.fetchImpl !== undefined) clientOptions.fetchImpl = deps.fetchImpl;
  const createHttpClient = deps.clientFactory ?? createClient;
  const client = createHttpClient(options.provider, clientOptions);
  const note = formatSamplingNote(
    client.model,
    formatSamplingDate((deps.now ?? ((): Date => new Date()))()),
  );

  try {
    io.out(
      `开始采样：${options.provider} / ${client.model}，共 ${plans.length} 条（间隔 ${options.delayMs}ms）\n`,
    );
    const rows = await runSampling({
      client,
      plans,
      note,
      delayMs: options.delayMs,
      sleep: deps.sleep,
      redact,
      onProgress: (line) => io.out(`${line}\n`),
    });
    await writeArtifact(resolvedOutput, serializeCorpusRows(rows));
    io.out(`采样完成：${rows.length} 条 → ${displayOutput}\n`);

    if (!options.rewrite) return 0;

    const rewriteRunner: RewriteRunner = deps.rewriteRunner ?? rewriteText;
    const samples = await evaluateRewrites({
      rows: rows.map((row) => ({ id: row.id, scene: row.scene, text: row.text })),
      provider: options.provider,
      redact,
      rewrite: (row) =>
        rewriteRunner({
          provider: options.provider,
          scene: row.scene,
          language: 'zh',
          text: row.text,
          client,
          maxRetries: 1,
        }),
      onProgress: (line) => io.out(`${line}\n`),
    });
    const report = buildRewriteReport({
      corpus: displayOutput,
      provider: options.provider,
      model: client.model,
      note,
      samples,
      // 记录本次真实运行的采样参数（条数 / 间隔 / 请求头名称；值不入报告）。
      samplingParameters: describeSamplingParameters(plans, {
        requestedCount: options.count,
        delayMs: options.delayMs,
        headers: options.headers.map((header) => header.name),
      }),
    });
    const reportPaths = resolveReportPaths(cwd, deps.reportPaths);
    await writeArtifact(reportPaths.json, renderRealRewriteJson(report));
    await writeArtifact(reportPaths.markdown, renderRealRewriteMarkdown(report));
    await writeArtifact(reportPaths.svg, renderRealRewriteSvg(report));

    for (const line of renderRewriteSummaryLines(report)) io.out(`${line}\n`);
    io.out(
      `报告：${toDisplayPath(cwd, reportPaths.json)}、${toDisplayPath(cwd, reportPaths.markdown)}、${toDisplayPath(cwd, reportPaths.svg)}\n`,
    );
    if (report.source.failedCount > 0) {
      io.err(`注意：${report.source.failedCount} 条样本重写失败，已保留原文并计入报告\n`);
    }
    return 0;
  } catch (error) {
    return reportError(error, io, redact);
  }
}

/**
 * 进程内执行采样脚本（不调用 `process.exit`，只返回退出码）。
 *
 * @param args 命令行参数（不含 node / 脚本路径）
 * @param io 注入的 I/O
 * @param deps 注入依赖（测试用；默认即真实行为）
 * @returns 退出码：0 成功；2 参数 / 配置 / 写盘错误；3 模型请求错误
 */
export async function runSampleReal(
  args: readonly string[],
  io: SampleRealIo,
  deps: SampleRealDeps = {},
): Promise<number> {
  const cwd = deps.cwd ?? process.cwd();
  let options: SampleRealCliOptions;
  try {
    options = parseSampleRealArgs(args);
  } catch (error) {
    return reportError(error, io, (message) => message);
  }

  if (options.help) {
    io.out(renderUsage());
    return 0;
  }

  const plans = planSampling(options.provider, options.count);
  const resolvedOutput = resolve(cwd, options.output);
  if (options.dryRun) {
    io.out(renderDryRunText(options, plans, toDisplayPath(cwd, resolvedOutput)));
    return 0;
  }

  let config: ResolvedProviderConfig;
  try {
    config = resolveSamplingConfig(options.provider, deps.env ?? process.env);
  } catch (error) {
    // 配置错误信息只含环境变量名，不含密钥值。
    return reportError(error, io, (message) => message);
  }
  return runWithConfig(options, config, io, deps);
}

/** 判断当前模块是否被 Node 直接执行（被测试 import 时不执行主流程）。 */
function isMainModule(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return import.meta.url === pathToFileURL(entry).href;
  } catch {
    return false;
  }
}

/** 进程入口：返回退出码并写入 `process.exitCode`（不调用 `process.exit`）。 */
async function main(): Promise<void> {
  const code = await runSampleReal(process.argv.slice(2), createDefaultSampleRealIo());
  process.exitCode = code;
}

if (isMainModule()) {
  void main();
}
