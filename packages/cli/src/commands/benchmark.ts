/**
 * `benchmark` 命令：配置驱动的批量评测（离线、零 token）。
 *
 * 流程（spec-002 plan.md「数据流」）：
 *   读取并校验配置 → 逐个读取 / 解析语料 → 逐数据集评测 → 写 JSON / Markdown / SVG 产物
 *   → 控制台摘要与退出码。
 *
 * 退出码：0 全部 gate 数据集达标；1 存在 gate 数据集未达标（产物仍写出）；
 * 2 配置 / 语料 / 写出错误（配置或语料错误发生在写产物之前，不产生 partial 产物）。
 * `gate: false` 的 report-only 数据集只写报告，不参与总体判定与退出码（spec-003 FR-6）。
 */

import { relative } from 'node:path';
import { parseCommandOptions } from '../args.ts';
import {
  buildBenchmarkReport,
  describeThresholdFailures,
  evaluateBenchmark,
  formatPercent,
  loadBenchmarkConfig,
  writeBenchmarkArtifacts,
} from '../benchmark/index.ts';
import type {
  BenchmarkDatasetInput,
  BenchmarkDatasetResult,
  BenchmarkReport,
} from '../benchmark/index.ts';
import { CliError } from '../errors.ts';
import { parseCorpus, readTextFile, writeJson, writeLine } from '../io.ts';
import type { CliIo } from '../io.ts';

/** 默认配置文件（相对当前工作目录；位于仓库根时即 `eval/benchmark.config.json`）。 */
const DEFAULT_CONFIG_PATH = 'eval/benchmark.config.json';

/** 命令用法。 */
const USAGE = `用法：remove-ai-feel benchmark [选项]

读取 benchmark 配置，对配置中的数据集逐条运行 AI 腔检测，输出指标报告与 SVG 结果图。

选项：
      --config <path>  配置文件路径（默认 ${DEFAULT_CONFIG_PATH}）
      --json           输出 JSON 报告到 stdout（不输出人读摘要）
  -h, --help           显示帮助

配置字段：title、datasets[]（id / name / corpus / provider / gate? / chart? / thresholds?）、
outputs（json / markdown）。相对路径以配置文件所在目录解析；阈值缺省为
minAccuracy 0.85 / minRecall 0.8 / maxFalsePositiveRate 0.2。

gate 缺省为 true；datasets[].gate = false 的数据集为 report-only：仍评测并写入 JSON /
Markdown（如配置 chart 则出图），但不参与总体判定与退出码（用于外部数据交叉验证）。

退出码：0 全部 gate 数据集达标；1 存在 gate 数据集未达标（产物仍写出）；2 配置 / 语料 / 写出错误。`;

/** 展示用路径：仓库内相对当前工作目录，其余保持绝对路径。 */
function displayPath(path: string): string {
  const relativePath = relative(process.cwd(), path);
  return relativePath === '' ? path : relativePath;
}

/** 混淆矩阵一行文本。 */
function renderConfusionRow(
  label: string,
  counts: BenchmarkDatasetResult['confusion']['ai'],
): string {
  return `${label} → human ${counts.human}, mild ${counts.mild}, ai ${counts.ai}`;
}

/** 单个数据集的文本摘要行。 */
function datasetSummaryLines(result: BenchmarkDatasetResult): string[] {
  const lines: string[] = [];
  const failures = describeThresholdFailures(result);
  const usage = result.gate ? 'gate' : 'report-only';
  lines.push(`数据集 ${result.id}：${result.name} [${usage}]`);
  lines.push(
    `  提供方：${result.provider}；样本 ${result.total} 条（ai ${result.ai} / human ${result.human}）`,
  );
  lines.push(
    `  准确率 ${formatPercent(result.accuracy)}（门槛 ≥ ${formatPercent(result.thresholds.minAccuracy)}）；精确率 ${formatPercent(result.precision)}；F1 ${formatPercent(result.f1)}`,
  );
  lines.push(
    `  AI 检出率 ${formatPercent(result.recall)}（门槛 ≥ ${formatPercent(result.thresholds.minRecall)}）；human 误报率 ${formatPercent(result.falsePositiveRate)}（门槛 ≤ ${formatPercent(result.thresholds.maxFalsePositiveRate)}）`,
  );
  lines.push(
    `  平均分：AI ${result.avgAiScore.toFixed(2)} / human ${result.avgHumanScore.toFixed(2)}`,
  );
  lines.push(
    `  混淆矩阵：${renderConfusionRow('ai', result.confusion.ai)}；${renderConfusionRow('human', result.confusion.human)}`,
  );
  const thresholdStatus = failures.length === 0 ? 'PASS' : `FAIL（${failures.join('；')}）`;
  lines.push(
    `  阈值：${thresholdStatus}${result.reportOnly ? '（report-only，不影响退出码）' : ''}`,
  );
  return lines;
}

/** 产物路径列表文本。 */
function artifactListText(artifacts: Awaited<ReturnType<typeof writeBenchmarkArtifacts>>): string {
  const paths = [artifacts.json, artifacts.markdown, ...artifacts.charts].map(displayPath);
  return paths.join('、');
}

/**
 * 执行 benchmark 命令。
 *
 * @param args 命令参数（不含命令名）
 * @param io 注入的 I/O
 * @returns 退出码：0 全部达标；1 存在未达标；2 配置 / 语料 / 写出错误
 */
export async function runBenchmark(args: readonly string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseCommandOptions(
    args,
    {
      config: { type: 'string' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
    USAGE,
  );
  if (values.help === true) {
    writeLine(io, USAGE);
    return 0;
  }
  if (positionals.length > 0) {
    throw new CliError(
      2,
      `benchmark 不接受位置参数（收到 ${positionals.length} 个），请使用 --config <path>\n\n${USAGE}`,
    );
  }

  // 配置与全部语料读取 / 校验先于任何写盘：任一失败即整体 exit 2，不写 partial 产物。
  const config = await loadBenchmarkConfig(values.config ?? DEFAULT_CONFIG_PATH);
  const inputs: BenchmarkDatasetInput[] = [];
  for (const dataset of config.datasets) {
    const content = await readTextFile(dataset.corpus);
    const samples = parseCorpus(content, dataset.corpus);
    inputs.push({ dataset, samples });
  }

  const results = evaluateBenchmark(inputs);
  const report: BenchmarkReport = buildBenchmarkReport(config.title, results);
  const artifacts = await writeBenchmarkArtifacts(config, report);

  if (values.json === true) {
    writeJson(io, report);
    return report.passed ? 0 : 1;
  }

  writeLine(io, config.title);
  writeLine(io);
  for (const result of results) {
    for (const line of datasetSummaryLines(result)) writeLine(io, line);
    writeLine(io);
  }
  const gateResults = results.filter((result) => result.gate);
  const reportOnlyResults = results.filter((result) => result.reportOnly);
  const gatePassedCount = gateResults.filter((result) => result.passed).length;
  const reportOnlyFailedCount = reportOnlyResults.filter((result) => !result.passed).length;
  let summary: string;
  if (gateResults.length === 0) {
    summary = `没有 gate 数据集（总体判定视为通过）；${reportOnlyResults.length} 个 report-only 数据集仅报告。`;
  } else if (report.passed) {
    summary = `gate 数据集全部达标（${gatePassedCount}/${gateResults.length}），退出码 0`;
    if (reportOnlyResults.length > 0) {
      summary += `；report-only 数据集 ${reportOnlyResults.length} 个仅报告（未达标 ${reportOnlyFailedCount} 个，不影响退出码）`;
    }
    summary += '。';
  } else {
    summary = `gate 数据集未全部达标（${gatePassedCount}/${gateResults.length} 达标，退出码 1）；report-only 数据集 ${reportOnlyResults.length} 个仅报告（未达标 ${reportOnlyFailedCount} 个，不影响退出码）。`;
  }
  writeLine(io, summary);
  writeLine(io, `产物：${artifactListText(artifacts)}`);
  return report.passed ? 0 : 1;
}
