/**
 * benchmark 配置：读取 `eval/benchmark.config.json` 并做严格校验。
 *
 * 约定（spec-002 FR-1 / decision-005 / spec-003 FR-6）：
 * - 配置声明 title、datasets[]（id / name / corpus / provider / chart? / thresholds? / gate?）与 outputs；
 * - `gate` 缺省为 true；显式 false 表示 report-only：仍评测并写入报告，但不参与总体判定与退出码
 *   （用于外部数据集交叉验证）；
 * - 相对路径一律以**配置文件所在目录**为基准解析，绝对路径原样使用；
 * - 类型、必填项、未知字段、重复 id、阈值范围任一不合法都抛退出码 2 的中文 `CliError`，
 *   保证命令在写任何产物之前失败（不写 partial 产物）。
 */

import { dirname, isAbsolute, resolve } from 'node:path';
import { PROVIDER_IDS } from '@remove-ai-feel/core';
import type { ProviderId } from '@remove-ai-feel/core';
import { CliError } from '../errors.ts';
import { readTextFile } from '../io.ts';

/** 阈值默认值（spec-002 plan.md「接口约定」）。 */
export const DEFAULT_BENCHMARK_THRESHOLDS: Readonly<BenchmarkThresholds> = {
  minAccuracy: 0.85,
  minRecall: 0.8,
  maxFalsePositiveRate: 0.2,
};

/** 单个数据集的阈值（全部为 0–1 的比例）。 */
export interface BenchmarkThresholds {
  /** 准确率下限。 */
  minAccuracy: number;
  /** AI 类检出率（recall）下限。 */
  minRecall: number;
  /** human 类误报率（FPR）上限。 */
  maxFalsePositiveRate: number;
}

/** 单个评测数据集（路径字段已解析为绝对路径）。 */
export interface BenchmarkDatasetConfig {
  /** 数据集稳定 id（结果分组与报告引用）。 */
  id: string;
  /** 展示名称（浏览器 / 报告 / 图表标题使用）。 */
  name: string;
  /** JSONL 语料绝对路径。 */
  corpus: string;
  /** 样本未声明 provider 时使用的检测提供方。 */
  provider: ProviderId;
  /**
   * 是否作为质量门槛参与总体判定与退出码（配置缺省 true，加载后归一为 boolean）。
   * false 时为 report-only：结果只写 JSON / Markdown，供交叉验证与限制记录。
   */
  gate: boolean;
  /** SVG 结果图绝对路径；缺省不出图。 */
  chart?: string;
  /** 阈值覆盖；缺省使用 `DEFAULT_BENCHMARK_THRESHOLDS`。 */
  thresholds?: BenchmarkThresholds;
}

/** 报告产物路径（已解析为绝对路径）。 */
export interface BenchmarkOutputConfig {
  /** 机器可读 JSON 报告。 */
  json: string;
  /** Markdown 摘要报告。 */
  markdown: string;
}

/** 一份已校验的 benchmark 配置。 */
export interface BenchmarkConfig {
  /** 基准标题（图表与报告标题）。 */
  title: string;
  datasets: BenchmarkDatasetConfig[];
  outputs: BenchmarkOutputConfig;
  /** 配置文件所在目录（相对路径解析基准）。 */
  configDir: string;
  /** 配置文件绝对路径。 */
  configPath: string;
}

/** 各层配置允许的字段（用于未知字段校验）。 */
const ROOT_FIELDS = new Set(['title', 'datasets', 'outputs']);
const DATASET_FIELDS = new Set(['id', 'name', 'corpus', 'provider', 'gate', 'chart', 'thresholds']);
const THRESHOLD_FIELDS = new Set(['minAccuracy', 'minRecall', 'maxFalsePositiveRate']);
const OUTPUT_FIELDS = new Set(['json', 'markdown']);

/** 判断是否为普通对象（排除 null / 数组）。 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 校验对象未知字段；返回中文错误信息，合法时返回 undefined。 */
function findUnknownField(
  value: Record<string, unknown>,
  allowed: ReadonlySet<string>,
): string | undefined {
  return Object.keys(value).find((key) => !allowed.has(key));
}

/** 读取非空字符串字段；非法时抛退出码 2。 */
function requireNonEmptyString(value: unknown, path: string, context: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new CliError(2, `${context}：${path} 必须是非空字符串`);
  }
  return value;
}

/** 读取 0–1 之间的数字；非法时抛退出码 2。 */
function requireRatio(value: unknown, path: string, context: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new CliError(
      2,
      `${context}：${path} 必须是 0–1 之间的数字（收到 ${JSON.stringify(value)}）`,
    );
  }
  return value;
}

/** 解析并校验阈值对象（可缺省，缺省字段不补默认值，由评测阶段统一补齐）。 */
function parseThresholds(
  value: unknown,
  path: string,
  context: string,
): BenchmarkThresholds | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) {
    throw new CliError(2, `${context}：${path} 必须是对象`);
  }
  const unknown = findUnknownField(value, THRESHOLD_FIELDS);
  if (unknown !== undefined) {
    throw new CliError(2, `${context}：${path} 含未知字段 "${unknown}"`);
  }
  // 三个阈值都可缺省，缺省项在评测阶段回落到 DEFAULT_BENCHMARK_THRESHOLDS。
  const thresholds: BenchmarkThresholds = { ...DEFAULT_BENCHMARK_THRESHOLDS };
  if (value.minAccuracy !== undefined) {
    thresholds.minAccuracy = requireRatio(value.minAccuracy, `${path}.minAccuracy`, context);
  }
  if (value.minRecall !== undefined) {
    thresholds.minRecall = requireRatio(value.minRecall, `${path}.minRecall`, context);
  }
  if (value.maxFalsePositiveRate !== undefined) {
    thresholds.maxFalsePositiveRate = requireRatio(
      value.maxFalsePositiveRate,
      `${path}.maxFalsePositiveRate`,
      context,
    );
  }
  return thresholds;
}

/** 校验并解析 provider 字段。 */
function requireProvider(value: unknown, path: string, context: string): ProviderId {
  const matched = PROVIDER_IDS.find((provider) => provider === value);
  if (matched === undefined) {
    throw new CliError(
      2,
      `${context}：${path} 非法（${JSON.stringify(value)}），可选：${PROVIDER_IDS.join('、')}`,
    );
  }
  return matched;
}

/** 解析单个数据集配置项。 */
function parseDataset(
  value: unknown,
  index: number,
  context: string,
  resolvePath: (path: string) => string,
): BenchmarkDatasetConfig {
  const path = `datasets[${index}]`;
  if (!isRecord(value)) {
    throw new CliError(2, `${context}：${path} 必须是对象`);
  }
  const unknown = findUnknownField(value, DATASET_FIELDS);
  if (unknown !== undefined) {
    throw new CliError(2, `${context}：${path} 含未知字段 "${unknown}"`);
  }

  const dataset: BenchmarkDatasetConfig = {
    id: requireNonEmptyString(value.id, `${path}.id`, context),
    name: requireNonEmptyString(value.name, `${path}.name`, context),
    corpus: resolvePath(requireNonEmptyString(value.corpus, `${path}.corpus`, context)),
    provider: requireProvider(value.provider, `${path}.provider`, context),
    gate: true,
  };
  if (value.gate !== undefined) {
    if (typeof value.gate !== 'boolean') {
      throw new CliError(
        2,
        `${context}：${path}.gate 必须是布尔值（收到 ${JSON.stringify(value.gate)}）`,
      );
    }
    dataset.gate = value.gate;
  }
  if (value.chart !== undefined) {
    dataset.chart = resolvePath(requireNonEmptyString(value.chart, `${path}.chart`, context));
  }
  const thresholds = parseThresholds(value.thresholds, `${path}.thresholds`, context);
  if (thresholds !== undefined) dataset.thresholds = thresholds;
  return dataset;
}

/** 解析 outputs 配置项。 */
function parseOutputs(
  value: unknown,
  context: string,
  resolvePath: (path: string) => string,
): BenchmarkOutputConfig {
  if (!isRecord(value)) {
    throw new CliError(2, `${context}：outputs 必须是包含 json / markdown 的对象`);
  }
  const unknown = findUnknownField(value, OUTPUT_FIELDS);
  if (unknown !== undefined) {
    throw new CliError(2, `${context}：outputs 含未知字段 "${unknown}"`);
  }
  return {
    json: resolvePath(requireNonEmptyString(value.json, 'outputs.json', context)),
    markdown: resolvePath(requireNonEmptyString(value.markdown, 'outputs.markdown', context)),
  };
}

/**
 * 读取并校验 benchmark 配置。
 *
 * @param configPath 配置文件路径（相对路径按当前工作目录解析）
 * @returns 已校验配置（corpus / chart / outputs 均为绝对路径）
 * @throws {CliError} 退出码 2：文件不可读、非法 JSON、结构或字段非法
 */
export async function loadBenchmarkConfig(configPath: string): Promise<BenchmarkConfig> {
  const resolvedPath = resolve(configPath);
  const context = `配置 ${configPath}`;
  const content = await readTextFile(resolvedPath);

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new CliError(2, `${context}：不是合法 JSON`);
  }
  if (!isRecord(parsed)) {
    throw new CliError(2, `${context}：根节点必须是 JSON 对象`);
  }
  const unknown = findUnknownField(parsed, ROOT_FIELDS);
  if (unknown !== undefined) {
    throw new CliError(2, `${context}：含未知字段 "${unknown}"`);
  }

  const title = requireNonEmptyString(parsed.title, 'title', context);
  const configDir = dirname(resolvedPath);
  const resolvePath = (path: string): string =>
    isAbsolute(path) ? path : resolve(configDir, path);
  const outputs = parseOutputs(parsed.outputs, context, resolvePath);

  const datasetsValue = parsed.datasets;
  if (!Array.isArray(datasetsValue) || datasetsValue.length === 0) {
    throw new CliError(2, `${context}：datasets 必须是非空数组`);
  }
  const datasets: BenchmarkDatasetConfig[] = [];
  const ids = new Set<string>();
  for (const [index, item] of datasetsValue.entries()) {
    const dataset = parseDataset(item, index, context, resolvePath);
    if (ids.has(dataset.id)) {
      throw new CliError(2, `${context}：datasets 中 id 重复（${dataset.id}）`);
    }
    ids.add(dataset.id);
    datasets.push(dataset);
  }

  return { title, datasets, outputs, configDir, configPath: resolvedPath };
}

/** 合并数据集阈值与默认值。 */
export function resolveThresholds(
  thresholds: BenchmarkThresholds | undefined,
): BenchmarkThresholds {
  return { ...DEFAULT_BENCHMARK_THRESHOLDS, ...thresholds };
}
