/**
 * 真实评测集组装脚本（spec-003 FR-4 / R-3；spec-004 FR-3 改为提供方隔离）。
 *
 * 职责：把真实 DeepSeek 采样（label `ai`）与**通用人类文本**（label `human`，
 * `tests/fixtures/corpus/generic/human.jsonl`）组装成 benchmark 使用的真实评测集，
 * 输出确定性 JSONL：
 *
 * - AI 半：按采样文件顺序取前 `--ai-limit` 条 `label: ai` 样本，字段原样保留；
 *   `--ai-limit` 缺省等于 `--human-limit`（默认 30），保持既有 30 + 30 平衡行为；
 * - human 半：按通用人类文本文件顺序取前 `--human-limit` 条 `label: human` 样本，
 *   `provider` 改为 AI 半的提供方（评测画像），`note` 保留 `generic human` 来源说明；
 * - id 唯一：AI 用采样 id，human 用 `generic-human-<序号>`（3 位补零）；
 * - 不使用 HC3 / 任何 ChatGPT 语料，避免提供方数据混用（decision-007）；
 * - 同一输入两次运行字节一致；失败时中文报错、退出码 2，不写 partial 文件。
 *
 * 用法：
 *   node scripts/build-real-benchmark.ts
 *   node scripts/build-real-benchmark.ts --sampled <path> --human <path> \
 *     --human-limit 30 --ai-limit 100 --output <path>
 *
 * 只使用 Node 内建能力；测试通过 `runBuildRealBenchmark(args, io, deps)` 注入
 * 临时目录与内存 I/O，不联网。
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ProviderId, StyleScene, TextLanguage } from '@remove-ai-feel/core';
import { parseCorpusRows } from './sample-real-lib.ts';

// ---------------------------------------------------------------------------
// 常量
// ---------------------------------------------------------------------------

/** 默认真实采样语料（30 条 DeepSeek AI 输出，按提供方隔离）。 */
export const DEFAULT_SAMPLED_PATH = 'tests/fixtures/corpus/real/deepseek/deepseek-sampled.jsonl';

/** 默认通用人类文本（30 条人工撰写文本，不含任何模型生成内容）。 */
export const DEFAULT_HUMAN_PATH = 'tests/fixtures/corpus/generic/human.jsonl';

/** 默认 human 抽样条数（30 human）。 */
export const DEFAULT_HUMAN_LIMIT = 30;

/** 默认 AI 抽样条数：与 human 对齐，保持 30 + 30 平衡（显式 --ai-limit 可覆盖）。 */
export const DEFAULT_AI_LIMIT = DEFAULT_HUMAN_LIMIT;

/** 默认输出路径（benchmark `deepseek-real` 数据集读取）。 */
export const DEFAULT_OUTPUT_PATH =
  'tests/fixtures/corpus/real/deepseek/deepseek-real-vs-generic-human.jsonl';

/** human 样本 id 前缀（通用人类文本，保留来源语义）。 */
export const HUMAN_ID_PREFIX = 'generic-human';

/** human 样本 note 后缀（说明按哪个画像评测；不改变 generic 来源标注）。 */
const HUMAN_NOTE_SUFFIX = 'evaluated with';

// ---------------------------------------------------------------------------
// 错误类型
// ---------------------------------------------------------------------------

/**
 * 组装脚本错误：退出码固定为 2（参数 / 读取 / 校验 / 写盘错误）。
 *
 * 所有消息为中文，不包含任何密钥（脚本本身不接触密钥）。
 */
export class RealBenchmarkBuildError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RealBenchmarkBuildError';
  }
}

// ---------------------------------------------------------------------------
// 参数解析
// ---------------------------------------------------------------------------

/** 已校验的组装参数（路径为用户输入，相对路径以工作目录解析）。 */
export interface BuildRealBenchmarkOptions {
  sampled: string;
  human: string;
  /** AI 半抽取条数；未显式传 --ai-limit 时等于 humanLimit。 */
  aiLimit: number;
  humanLimit: number;
  output: string;
  help: boolean;
}

/** 解析正整数；非法抛退出码 2。 */
function parsePositiveInteger(raw: string, optionName: string): number {
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new RealBenchmarkBuildError(`${optionName} 必须是正整数，收到：${raw}`);
  }
  return value;
}

/**
 * 解析并校验命令行参数。
 *
 * @param args 命令行参数（不含 `node scripts/build-real-benchmark.ts`）
 * @throws {RealBenchmarkBuildError} 未知参数 / 缺值 / 非法取值
 */
export function parseBuildRealBenchmarkArgs(args: readonly string[]): BuildRealBenchmarkOptions {
  let sampled = DEFAULT_SAMPLED_PATH;
  let human = DEFAULT_HUMAN_PATH;
  let humanLimit = DEFAULT_HUMAN_LIMIT;
  let aiLimit: number | undefined;
  let output = DEFAULT_OUTPUT_PATH;
  let help = false;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? '';
    const readValue = (optionName: string): string => {
      const next = args[index + 1];
      if (next === undefined) {
        throw new RealBenchmarkBuildError(`${optionName} 需要一个值\n\n${renderUsage()}`);
      }
      index += 1;
      return next;
    };
    switch (arg) {
      case '--sampled':
        sampled = readValue(arg);
        break;
      case '--human':
        human = readValue(arg);
        break;
      case '--human-limit':
        humanLimit = parsePositiveInteger(readValue(arg), arg);
        break;
      case '--ai-limit':
        aiLimit = parsePositiveInteger(readValue(arg), arg);
        break;
      case '--output':
        output = readValue(arg);
        break;
      case '--help':
      case '-h':
        help = true;
        break;
      default:
        throw new RealBenchmarkBuildError(`未知参数：${arg}\n\n${renderUsage()}`);
    }
  }

  // --ai-limit 缺省等于 --human-limit：默认保持 30 + 30，大样本显式传 100。
  return { sampled, human, aiLimit: aiLimit ?? humanLimit, humanLimit, output, help };
}

/** 脚本帮助文本。 */
export function renderUsage(): string {
  return `用法：node scripts/build-real-benchmark.ts [选项]

组装真实评测集：真实 DeepSeek 采样（ai）+ 通用人类文本（human，无模型生成内容）。
输出 JSONL 字段 id / text / label / provider / language / scene / note，确定性、可重复生成；
benchmark 的 deepseek-real（默认）与 deepseek-real-large（大样本）分别读取对应输出文件；
HC3 / ChatGPT 语料不参与本数据集。

选项：
      --sampled <path>       真实采样语料（默认 ${DEFAULT_SAMPLED_PATH}）
      --human <path>         通用人类文本（默认 ${DEFAULT_HUMAN_PATH}）
      --human-limit <n>      human 抽取条数（默认 ${DEFAULT_HUMAN_LIMIT}）
      --ai-limit <n>         AI 抽取条数（默认等于 --human-limit；大样本用 100）
      --output <path>        输出路径（默认 ${DEFAULT_OUTPUT_PATH}）
  -h, --help                 显示帮助

规则：
  - AI 半取采样文件前 --ai-limit 条 label=ai 样本，字段原样保留（含采样 note）；
  - human 半取通用人类文本前 --human-limit 条 label=human 样本，provider 改为采样提供方
    （评测画像），note 保留 generic human 来源说明；
  - 默认 30 AI + 30 human（--ai-limit 等于 --human-limit）；大样本模式加 --ai-limit 100，
    并分别用 --sampled / --output 指向大样本文件与大样本评测集（human 仍为 30）。
  - human id 为 ${HUMAN_ID_PREFIX}-001…；id 重复 / 样本不足 → 退出码 2，不写 partial 文件。
`;
}

// ---------------------------------------------------------------------------
// 组装
// ---------------------------------------------------------------------------

/** 输出行（字段顺序与仓库现有真实评测集一致）。 */
export interface RealBenchmarkRow {
  id: string;
  text: string;
  label: 'ai' | 'human';
  provider: ProviderId;
  language: TextLanguage;
  scene: StyleScene;
  note: string;
}

/** 解析后的语料行（复用采样脚本的 JSONL 解析与字段校验）。 */
type ParsedRow = ReturnType<typeof parseCorpusRows>[number];

/** 按 label 过滤并检查条数。 */
function selectRows(
  rows: readonly ParsedRow[],
  label: 'ai' | 'human',
  limit: number,
  sourcePath: string,
  sourceLabel: string,
  limitOption: string,
): ParsedRow[] {
  const matched = rows.filter((row) => row.label === label);
  if (matched.length < limit) {
    throw new RealBenchmarkBuildError(
      `${sourceLabel}不足：${sourcePath} 只有 ${matched.length} 条 label=${label} 样本，需要 ${limit} 条` +
        `（可用 ${limitOption} 调小条数）`,
    );
  }
  return matched.slice(0, limit);
}

/** 组装 AI + human 行；id 重复时抛错（不静默覆盖）。 */
export function assembleRealBenchmarkRows(
  sampledRows: readonly ParsedRow[],
  humanRows: readonly ParsedRow[],
  aiLimit: number,
  humanLimit: number,
  sampledPath = DEFAULT_SAMPLED_PATH,
  humanPath = DEFAULT_HUMAN_PATH,
): RealBenchmarkRow[] {
  const aiRows = selectRows(
    sampledRows,
    'ai',
    aiLimit,
    sampledPath,
    '真实采样 AI 样本',
    '--ai-limit',
  );
  const humanSourceRows = selectRows(
    humanRows,
    'human',
    humanLimit,
    humanPath,
    '通用人类样本',
    '--human-limit',
  );
  const provider = aiRows[0]?.provider;
  if (provider === undefined) {
    throw new RealBenchmarkBuildError(`真实采样语料为空：${sampledPath}`);
  }
  const mismatched = aiRows.find((row) => row.provider !== provider);
  if (mismatched !== undefined) {
    throw new RealBenchmarkBuildError(
      `真实采样语料包含多个提供方（${provider} / ${mismatched.provider}）：${sampledPath}`,
    );
  }

  const rows: RealBenchmarkRow[] = aiRows.map((row) => ({
    id: row.id,
    text: row.text,
    label: 'ai',
    provider: row.provider,
    language: row.language,
    scene: row.scene,
    note: row.note,
  }));
  humanSourceRows.forEach((row, index) => {
    const sequence = String(index + 1).padStart(3, '0');
    rows.push({
      id: `${HUMAN_ID_PREFIX}-${sequence}`,
      text: row.text,
      label: 'human',
      provider,
      language: row.language,
      scene: row.scene,
      // 保留 generic human 来源标注（含原标注说明），并说明按哪个画像评测。
      note: `${row.note} · ${HUMAN_NOTE_SUFFIX} ${provider} profile`,
    });
  });

  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.id)) {
      throw new RealBenchmarkBuildError(`组装结果 id 重复：${row.id}（请检查采样 id）`);
    }
    seen.add(row.id);
  }
  return rows;
}

/** 序列化为 JSONL（字段顺序固定、每行一个对象、末尾换行）。 */
export function serializeRealBenchmarkRows(rows: readonly RealBenchmarkRow[]): string {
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
  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

/** 脚本 I/O：默认真实标准流；测试注入内存收集器。 */
export interface BuildRealBenchmarkIo {
  out(text: string): void;
  err(text: string): void;
}

/** 默认真实标准流 I/O。 */
export function createDefaultBuildIo(): BuildRealBenchmarkIo {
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
export interface BuildRealBenchmarkDeps {
  /** 工作目录（解析相对路径；默认 process.cwd()）。 */
  cwd?: string;
}

/** 把绝对路径转成展示路径：工作目录内用相对路径，目录外保留绝对路径。 */
function toDisplayPath(cwd: string, absolutePath: string): string {
  const relativePath = relative(cwd, absolutePath);
  if (relativePath === '') return '.';
  return relativePath.startsWith('..') ? absolutePath : relativePath;
}

/** 读取并解析 JSONL 语料；失败转中文错误（退出码 2）。 */
async function readCorpus(
  absolutePath: string,
  fallbackProvider?: ProviderId,
): Promise<ParsedRow[]> {
  let content: string;
  try {
    content = await readFile(absolutePath, 'utf8');
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new RealBenchmarkBuildError(`读取语料失败：${absolutePath}（${reason}）`);
  }
  return parseCorpusRows(content, fallbackProvider === undefined ? {} : { fallbackProvider });
}

/** 写文件（自动创建父目录）；失败抛退出码 2 的中文错误。 */
async function writeArtifact(path: string, content: string): Promise<void> {
  try {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content, 'utf8');
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new RealBenchmarkBuildError(`写入文件失败：${path}（${reason}）`);
  }
}

/**
 * 进程内执行组装脚本（不调用 `process.exit`，只返回退出码）。
 *
 * @param args 命令行参数（不含 node / 脚本路径）
 * @param io 注入的 I/O
 * @param deps 注入依赖（测试用；默认即真实行为）
 * @returns 退出码：0 成功；2 参数 / 读取 / 校验 / 写盘错误
 */
export async function runBuildRealBenchmark(
  args: readonly string[],
  io: BuildRealBenchmarkIo,
  deps: BuildRealBenchmarkDeps = {},
): Promise<number> {
  const cwd = deps.cwd ?? process.cwd();
  let options: BuildRealBenchmarkOptions;
  try {
    options = parseBuildRealBenchmarkArgs(args);
    if (options.help) {
      io.out(renderUsage());
      return 0;
    }

    const sampledPath = resolve(cwd, options.sampled);
    const humanPath = resolve(cwd, options.human);
    const outputPath = resolve(cwd, options.output);
    const sampledRows = await readCorpus(sampledPath);
    // 通用人类文本不写 provider：先取采样提供方，再按评测画像补齐（显式非法仍报错）。
    const sampledProvider = sampledRows.find((row) => row.label === 'ai')?.provider;
    const humanRows = await readCorpus(humanPath, sampledProvider ?? 'deepseek');
    const rows = assembleRealBenchmarkRows(
      sampledRows,
      humanRows,
      options.aiLimit,
      options.humanLimit,
      toDisplayPath(cwd, sampledPath),
      toDisplayPath(cwd, humanPath),
    );
    await writeArtifact(outputPath, serializeRealBenchmarkRows(rows));

    const aiCount = rows.filter((row) => row.label === 'ai').length;
    const humanCount = rows.length - aiCount;
    io.out(
      `组装完成：${rows.length} 条（${aiCount} ai + ${humanCount} human）→ ${toDisplayPath(cwd, outputPath)}\n`,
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
  const code = await runBuildRealBenchmark(process.argv.slice(2), createDefaultBuildIo());
  process.exitCode = code;
}

if (isMainModule()) {
  void main();
}
