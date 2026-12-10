/**
 * CLI I/O 边界：标准流、文件读取、语料解析与输出格式化。
 *
 * 所有命令只通过 `CliIo` 读写；测试注入字符串收集器即可在进程内断言输出与退出码，
 * 不依赖子进程、不联网。
 */

import { readFile } from 'node:fs/promises';
import type { ProviderId, StyleScene, TextLanguage } from '@remove-ai-feel/core';
import { PROVIDER_IDS, STYLE_SCENES, TEXT_LANGUAGES } from '@remove-ai-feel/core';
import { CliError } from './errors.ts';

/** CLI I/O：默认走进程标准流；测试全部替换为内存收集器。 */
export interface CliIo {
  stdout(text: string): void;
  stderr(text: string): void;
  readStdin(): Promise<string>;
}

/** 默认 I/O：标准输出 / 标准错误 / 读取标准输入。 */
export function createDefaultIo(): CliIo {
  return {
    stdout: (text) => {
      process.stdout.write(text);
    },
    stderr: (text) => {
      process.stderr.write(text);
    },
    readStdin: readStdinText,
  };
}

/** 读取全部标准输入（UTF-8）。 */
export async function readStdinText(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer));
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** 输出一行文本。 */
export function writeLine(io: CliIo, text = ''): void {
  io.stdout(`${text}\n`);
}

/** 输出缩进 JSON（末尾换行）。 */
export function writeJson(io: CliIo, value: unknown): void {
  io.stdout(`${JSON.stringify(value, null, 2)}\n`);
}

/** 判断字符串是否非空（去除首尾空白后）。 */
export function isBlank(text: string): boolean {
  return text.trim() === '';
}

/** 读取文本文件，失败时抛退出码 2 的中文错误。 */
export async function readTextFile(path: string): Promise<string> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new CliError(2, `无法读取文件：${path}（${reason}）`);
  }
}

/** 输入来源：文件路径或 stdin。 */
export interface TextSource {
  /** 展示用来源名（文件路径或 `stdin`）。 */
  source: string;
  text: string;
}

/** 单个输入失败：来源与面向用户的中文错误（含路径与原因）。 */
export interface TextSourceError {
  /** 展示用来源名（文件路径或 `stdin`）。 */
  source: string;
  /** 中文错误信息，用于 stderr 与 `--json` 错误清单。 */
  message: string;
}

/** 命令输入读取结果：可继续处理的来源与逐文件失败清单。 */
export interface TextSourcesResult {
  sources: TextSource[];
  errors: TextSourceError[];
}

/**
 * 读取命令输入来源（stdin 或文件），并对多文件逐文件隔离失败。
 *
 * - 无位置参数：读取 stdin 作为唯一来源；
 * - 单个来源（stdin / 单个文件）：读取失败或输入为空时抛退出码 2 的 `CliError`，
 *   保持原有「单文件直接报错、不输出 partial 结果」行为；
 * - 多个文件：任一文件不可读 / 为空时记录到 `errors` 并继续读取其余文件，
 *   由调用命令向 stderr 报错、保留成功结果并按最严重值聚合退出码
 *   （Spec 边界条件「多文件输入：逐文件处理，任一失败不影响其他文件输出」）。
 */
export async function readTextSources(
  positionals: readonly string[],
  io: CliIo,
): Promise<TextSourcesResult> {
  const sources: TextSource[] = [];
  const errors: TextSourceError[] = [];
  // 只有多文件输入才隔离失败；stdin / 单文件保持整体失败语义。
  const isolateFailures = positionals.length > 1;

  if (positionals.length === 0) {
    sources.push({ source: 'stdin', text: await io.readStdin() });
  } else {
    for (const path of positionals) {
      try {
        sources.push({ source: path, text: await readTextFile(path) });
      } catch (error) {
        if (!(error instanceof CliError)) throw error;
        if (!isolateFailures) throw error;
        errors.push({ source: path, message: error.message });
      }
    }
  }

  // 空输入与读取失败同属逐文件输入错误：单来源直接抛错，多文件隔离后继续。
  const usable: TextSource[] = [];
  for (const source of sources) {
    if (!isBlank(source.text)) {
      usable.push(source);
      continue;
    }
    const message = `输入为空：${source.source}（请提供文本或文件）`;
    if (!isolateFailures) throw new CliError(2, message);
    errors.push({ source: source.source, message });
  }

  return { sources: usable, errors };
}

/** 语料样本标签。 */
export type CorpusLabel = 'ai' | 'human';

/** 一行标注语料（格式见 docs/evaluation.md）。 */
export interface CorpusSample {
  id: string;
  text: string;
  label: CorpusLabel;
  provider?: ProviderId;
  language?: TextLanguage;
  scene?: StyleScene;
  note?: string;
}

/** 成员判断（带类型收窄）。 */
function includes<T extends string>(values: readonly T[], value: string): value is T {
  return (values as readonly string[]).includes(value);
}

/** 校验可选字段的枚举值。 */
function validateEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  label: string,
  context: string,
): T | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !includes(allowed, value)) {
    throw new CliError(
      2,
      `${context}：${label} 非法（${JSON.stringify(value)}），可选：${allowed.join('、')}`,
    );
  }
  return value;
}

/**
 * 解析并校验 JSONL 标注语料。
 *
 * 任一行非法（JSON / 缺字段 / label / provider / language / scene 非法 / id 重复）
 * 都抛退出码 2，不 partial 输出。
 */
export function parseCorpus(content: string, corpusPath: string): CorpusSample[] {
  const lines = content.split(/\r?\n/u);
  const samples: CorpusSample[] = [];
  const ids = new Set<string>();

  for (const [index, rawLine] of lines.entries()) {
    const line = rawLine.trim();
    if (line === '') continue;
    const context = `语料 ${corpusPath} 第 ${index + 1} 行`;

    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      throw new CliError(2, `${context}：不是合法 JSON`);
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new CliError(2, `${context}：必须是 JSON 对象`);
    }
    const record = parsed as Record<string, unknown>;

    const id = record.id;
    if (typeof id !== 'string' || id.trim() === '') {
      throw new CliError(2, `${context}：id 必须是非空字符串`);
    }
    if (ids.has(id)) throw new CliError(2, `${context}：id 重复（${id}）`);
    ids.add(id);

    const text = record.text;
    if (typeof text !== 'string' || text.trim() === '') {
      throw new CliError(2, `${context}：text 必须是非空字符串`);
    }

    const label = record.label;
    if (label !== 'ai' && label !== 'human') {
      throw new CliError(2, `${context}：label 必须是 ai 或 human`);
    }

    const sample: CorpusSample = { id, text, label };
    const provider = validateEnum(record.provider, PROVIDER_IDS, 'provider', context);
    if (provider !== undefined) sample.provider = provider;
    const language = validateEnum(record.language, TEXT_LANGUAGES, 'language', context);
    if (language !== undefined) sample.language = language;
    const scene = validateEnum(record.scene, STYLE_SCENES, 'scene', context);
    if (scene !== undefined) sample.scene = scene;
    if (record.note !== undefined) {
      if (typeof record.note !== 'string') {
        throw new CliError(2, `${context}：note 必须是字符串`);
      }
      sample.note = record.note;
    }

    samples.push(sample);
  }

  if (samples.length === 0) {
    throw new CliError(2, `语料为空：${corpusPath}`);
  }
  return samples;
}
