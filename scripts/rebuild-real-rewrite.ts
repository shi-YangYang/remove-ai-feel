/**
 * 历史真实重写报告重建工具（spec-003 R-1 / R-2）。
 *
 * 背景：`reports/real-rewrite.json` 由真实采样 + `--rewrite` 生成，包含 20 条样本的
 * 改写前后指标；但早期报告没有记录采样参数。本工具**不重新调用模型**，只读取已存
 * 报告的 `source / summary / samples`，按采样计划补录 `samplingParameters`，再用同一
 * 渲染器重建 JSON / Markdown / SVG，因此汇总数字与样本明细保持字节级不变。
 *
 * 用法（参数与真实运行时一致）：
 *   node scripts/rebuild-real-rewrite.ts --delay-ms 200 \
 *     --header-name x-opencode-session --header-name x-deepseek-harness-session-id \
 *     --header-name User-Agent
 *
 * 只使用 Node 内建能力；不联网、不接触密钥；同一输入两次重建字节一致。
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PROVIDER_IDS } from '@remove-ai-feel/core';
import type { ProviderId } from '@remove-ai-feel/core';
import { assertHeaderName, SAMPLE_REAL_DEFAULT_DELAY_MS } from './sample-real-config.ts';
import { describeSamplingParameters, planSampling } from './sample-real-lib.ts';
import { REWRITE_REPORT_SCHEMA_VERSION, type RealRewriteReport } from './real-rewrite-eval.ts';
import {
  renderRealRewriteJson,
  renderRealRewriteMarkdown,
  renderRealRewriteSvg,
} from './real-rewrite-report.ts';
import { DEFAULT_REWRITE_REPORT_PATHS, type RewriteReportPaths } from './sample-real.ts';

/** 默认待重建报告路径（相对工作目录）。 */
export const DEFAULT_REPORT_PATH = 'reports/real-rewrite.json';

/** 重建时的参数记录说明（说明未重新调用模型，参数来源可追溯）。 */
export const REBUILD_SAMPLING_NOTE =
  '历史报告重建（未重新调用模型）：按采样计划常量与重建命令补录 --delay-ms / --header 名称';

// ---------------------------------------------------------------------------
// 错误类型
// ---------------------------------------------------------------------------

/** 重建工具错误：退出码固定为 2（参数 / 读取 / 校验 / 写盘错误）。 */
export class RebuildRealRewriteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RebuildRealRewriteError';
  }
}

// ---------------------------------------------------------------------------
// 参数解析
// ---------------------------------------------------------------------------

/** 已校验的重建选项。 */
export interface RebuildRealRewriteOptions {
  /** 待重建报告路径（用户输入，相对路径以工作目录解析）。 */
  report: string;
  /** 采样请求间隔（毫秒；与真实运行一致）。 */
  delayMs: number;
  /** 自定义请求头名称（只记录名称，不含值）。 */
  headers: string[];
  help: boolean;
}

/** 解析非负整数（毫秒）；非法抛退出码 2。 */
function parseDelay(raw: string): number {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new RebuildRealRewriteError(`--delay-ms 必须是非负整数，收到：${raw}`);
  }
  return value;
}

/**
 * 解析并校验命令行参数。
 *
 * @throws {RebuildRealRewriteError} 未知参数 / 缺值 / 非法取值 / 非法请求头名称
 */
export function parseRebuildArgs(args: readonly string[]): RebuildRealRewriteOptions {
  let report = DEFAULT_REPORT_PATH;
  let delayMs = SAMPLE_REAL_DEFAULT_DELAY_MS;
  const headers: string[] = [];
  let help = false;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? '';
    const readValue = (optionName: string): string => {
      const next = args[index + 1];
      if (next === undefined) {
        throw new RebuildRealRewriteError(`${optionName} 需要一个值\n\n${renderUsage()}`);
      }
      index += 1;
      return next;
    };
    switch (arg) {
      case '--report':
        report = readValue(arg);
        break;
      case '--delay-ms':
        delayMs = parseDelay(readValue(arg));
        break;
      case '--header-name':
        headers.push(readValue(arg));
        break;
      case '--help':
      case '-h':
        help = true;
        break;
      default:
        throw new RebuildRealRewriteError(`未知参数：${arg}\n\n${renderUsage()}`);
    }
  }

  for (const name of headers) {
    try {
      assertHeaderName(name);
    } catch (error) {
      throw new RebuildRealRewriteError(error instanceof Error ? error.message : String(error));
    }
  }
  return { report, delayMs, headers, help };
}

/** 工具帮助文本。 */
export function renderUsage(): string {
  return `用法：node scripts/rebuild-real-rewrite.ts [选项]

用已存报告重建 reports/real-rewrite.json / .md 与 SVG（不重新调用模型），
并补录真实采样参数（temperature / 按场景 max_tokens / 系统提示 / 请求间隔 / 请求头名称）。
汇总数字与样本明细来自原报告，重建不会改变指标。

选项：
      --report <path>        待重建报告（默认 ${DEFAULT_REPORT_PATH}）
      --delay-ms <毫秒>      采样请求间隔（默认 ${SAMPLE_REAL_DEFAULT_DELAY_MS}）
      --header-name <名称>   采样时使用的自定义请求头名称（可重复；只记录名称）
  -h, --help                 显示帮助

输出：${DEFAULT_REWRITE_REPORT_PATHS.json}、${DEFAULT_REWRITE_REPORT_PATHS.markdown}、
      ${DEFAULT_REWRITE_REPORT_PATHS.svg}（确定性；失败退出码 2，不写 partial 文件）。
`;
}

// ---------------------------------------------------------------------------
// 校验与重建
// ---------------------------------------------------------------------------

/** 判断是否为普通对象。 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 读取非负整数并校验（缺字段报错）。 */
function requireCount(record: Record<string, unknown>, key: string, path: string): number {
  const value = record[key];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new RebuildRealRewriteError(`${path} 的 ${key} 必须是非负整数`);
  }
  return value;
}

/**
 * 校验已存报告的最小结构（只校验重建需要的字段，避免把损坏报告写成正式产物）。
 */
export function validateStoredReport(raw: unknown, path: string): RealRewriteReport {
  if (!isRecord(raw)) {
    throw new RebuildRealRewriteError(`${path} 必须是 JSON 对象`);
  }
  const source = raw.source;
  if (!isRecord(source)) {
    throw new RebuildRealRewriteError(`${path} 缺少 source 对象`);
  }
  if (typeof source.corpus !== 'string' || source.corpus.trim() === '') {
    throw new RebuildRealRewriteError(`${path} 的 source.corpus 必须是非空字符串`);
  }
  const provider = PROVIDER_IDS.find((item) => item === source.provider);
  if (provider === undefined) {
    throw new RebuildRealRewriteError(`${path} 的 source.provider 非法`);
  }
  if (typeof source.model !== 'string' || typeof source.note !== 'string') {
    throw new RebuildRealRewriteError(`${path} 的 source.model / source.note 必须是字符串`);
  }
  const sampleCount = requireCount(source, 'sampleCount', `${path} 的 source`);
  requireCount(source, 'evaluatedCount', `${path} 的 source`);
  requireCount(source, 'failedCount', `${path} 的 source`);
  if (!isRecord(raw.summary) || !Array.isArray(raw.samples)) {
    throw new RebuildRealRewriteError(`${path} 缺少 summary / samples`);
  }
  if (raw.samples.length !== sampleCount) {
    throw new RebuildRealRewriteError(
      `${path} 的 samples 条数（${raw.samples.length}）与 source.sampleCount（${sampleCount}）不一致`,
    );
  }
  return raw as unknown as RealRewriteReport;
}

/**
 * 用已存样本重建报告对象：保留 summary / samples，补录 samplingParameters。
 *
 * `requestedCount` 取原报告的 `sampleCount`（历史报告没有单独记录计划条数，
 * 其采样命令恰好按该条数运行）；temperature / max_tokens / 系统提示由采样计划的
 * 确定性常量还原；请求间隔与请求头名称来自重建命令（与真实运行时一致）。
 */
export function rebuildReport(
  report: RealRewriteReport,
  options: { delayMs: number; headers: readonly string[] },
): RealRewriteReport {
  const requestedCount = report.source.sampleCount;
  const provider: ProviderId = report.source.provider;
  const plans = planSampling(provider, requestedCount);
  const samplingParameters = {
    ...describeSamplingParameters(plans, {
      requestedCount,
      delayMs: options.delayMs,
      headers: options.headers,
    }),
    note: REBUILD_SAMPLING_NOTE,
  };
  return {
    schemaVersion: REWRITE_REPORT_SCHEMA_VERSION,
    source: { ...report.source, samplingParameters },
    summary: report.summary,
    samples: report.samples,
  };
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

/** 工具 I/O：默认真实标准流；测试注入内存收集器。 */
export interface RebuildRealRewriteIo {
  out(text: string): void;
  err(text: string): void;
}

/** 默认真实标准流 I/O。 */
export function createDefaultRebuildIo(): RebuildRealRewriteIo {
  return {
    out: (text) => {
      process.stdout.write(text);
    },
    err: (text) => {
      process.stderr.write(text);
    },
  };
}

/** 可注入依赖（测试用；默认即真实行为）。 */
export interface RebuildRealRewriteDeps {
  /** 工作目录（解析相对路径；默认 process.cwd()）。 */
  cwd?: string;
  /** 输出产物路径（测试写临时目录；默认为仓库内约定路径）。 */
  reportPaths?: Partial<RewriteReportPaths>;
}

/** 把绝对路径转成展示路径：工作目录内用相对路径，目录外保留绝对路径。 */
function toDisplayPath(cwd: string, absolutePath: string): string {
  const relativePath = relative(cwd, absolutePath);
  if (relativePath === '') return '.';
  return relativePath.startsWith('..') ? absolutePath : relativePath;
}

/** 写文件（自动创建父目录）；失败抛退出码 2 的中文错误。 */
async function writeArtifact(path: string, content: string): Promise<void> {
  try {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content, 'utf8');
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new RebuildRealRewriteError(`写入文件失败：${path}（${reason}）`);
  }
}

/**
 * 进程内执行重建（不调用 `process.exit`，只返回退出码）。
 *
 * @returns 退出码：0 成功；2 参数 / 读取 / 校验 / 写盘错误
 */
export async function runRebuildRealRewrite(
  args: readonly string[],
  io: RebuildRealRewriteIo,
  deps: RebuildRealRewriteDeps = {},
): Promise<number> {
  const cwd = deps.cwd ?? process.cwd();
  try {
    const options = parseRebuildArgs(args);
    if (options.help) {
      io.out(renderUsage());
      return 0;
    }

    const reportPath = resolve(cwd, options.report);
    let content: string;
    try {
      content = await readFile(reportPath, 'utf8');
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new RebuildRealRewriteError(`读取报告失败：${reportPath}（${reason}）`);
    }
    let raw: unknown;
    try {
      raw = JSON.parse(content);
    } catch {
      throw new RebuildRealRewriteError(`${reportPath} 不是合法 JSON`);
    }
    const stored = validateStoredReport(raw, toDisplayPath(cwd, reportPath));
    const report = rebuildReport(stored, {
      delayMs: options.delayMs,
      headers: options.headers,
    });

    const merged = { ...DEFAULT_REWRITE_REPORT_PATHS, ...deps.reportPaths };
    const paths: RewriteReportPaths = {
      json: resolve(cwd, merged.json),
      markdown: resolve(cwd, merged.markdown),
      svg: resolve(cwd, merged.svg),
    };
    await writeArtifact(paths.json, renderRealRewriteJson(report));
    await writeArtifact(paths.markdown, renderRealRewriteMarkdown(report));
    await writeArtifact(paths.svg, renderRealRewriteSvg(report));

    io.out(
      `报告重建完成：${report.source.sampleCount} 条样本（成功 ${report.source.evaluatedCount} / 失败 ${report.source.failedCount}），未重新调用模型\n`,
    );
    io.out(
      `产物：${toDisplayPath(cwd, paths.json)}、${toDisplayPath(cwd, paths.markdown)}、${toDisplayPath(cwd, paths.svg)}\n`,
    );
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    io.err(`错误：${message}\n`);
    return 2;
  }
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
  const code = await runRebuildRealRewrite(process.argv.slice(2), createDefaultRebuildIo());
  process.exitCode = code;
}

if (isMainModule()) {
  void main();
}
