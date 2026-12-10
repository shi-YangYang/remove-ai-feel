/**
 * benchmark 产物：JSON 报告、Markdown 摘要与 SVG 结果图的内容生成 / 写盘。
 *
 * 确定性约定（spec-002 FR-4 / 边界条件）：
 * - 不写时间戳、随机数或运行环境绝对路径，同一输入两次运行字节一致；
 * - 生成内容刻意保持 Prettier 可校验的格式（JSON 短数字数组单行、Markdown 表格按列宽对齐），
 *   避免 `pnpm format:check` 因运行产物而失败；
 * - 写盘错误（目录不可创建 / 文件不可写）转成退出码 2 的中文 `CliError`（spec-002 边界条件）。
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { CliError } from '../errors.ts';
import { renderBenchmarkChart } from './chart.ts';
import type { BenchmarkConfig } from './config.ts';
import { describeThresholdFailures, formatPercent } from './metrics.ts';
import type { BenchmarkDatasetResult } from './metrics.ts';

/** 待写出的 benchmark 报告（JSON / Markdown / 图表共用）。 */
export interface BenchmarkReport {
  /** 基准标题（来自配置 title）。 */
  title: string;
  /** 是否全部 **gate** 数据集达标（report-only 数据集不参与）。 */
  passed: boolean;
  /** 按配置顺序排列的数据集结果。 */
  datasets: BenchmarkDatasetResult[];
}

/** 实际写出的产物绝对路径。 */
export interface BenchmarkArtifactPaths {
  json: string;
  markdown: string;
  charts: string[];
}

/**
 * 汇总标题与各数据集结果。
 *
 * 总体 `passed` 只由 `gate: true` 的数据集决定；`gate: false`（report-only）的数据集
 * 仍评测并写入报告，但不影响总体判定与命令退出码（spec-003 FR-6）。
 */
export function buildBenchmarkReport(
  title: string,
  datasets: readonly BenchmarkDatasetResult[],
): BenchmarkReport {
  return {
    title,
    passed: datasets.filter((dataset) => dataset.gate).every((dataset) => dataset.passed),
    datasets: [...datasets],
  };
}

/**
 * 把 JSON 中的「纯数字数组」压成单行。
 *
 * `JSON.stringify(value, null, 2)` 会把 10 个数字的数组展开成 10 行，而 Prettier 会把能在
 * 100 列内放下的数组收成一行；这里做同样处理，保证产物同时是合法 JSON 且通过格式检查。
 */
function collapseNumericArrays(json: string): string {
  const lines = json.split('\n');
  const output: string[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (line.endsWith('[')) {
      const items: string[] = [];
      let cursor = index + 1;
      let closingLine: string | undefined;
      while (cursor < lines.length) {
        const content = (lines[cursor] ?? '').trim();
        if (content === ']' || content === '],') {
          closingLine = content;
          break;
        }
        const item = content.replace(/,$/u, '');
        if (!/^-?\d+(?:\.\d+)?$/u.test(item)) break;
        items.push(item);
        cursor += 1;
      }
      if (closingLine !== undefined && items.length > 0) {
        const collapsed = `${line}${items.join(', ')}${closingLine}`;
        if (collapsed.length <= 100) {
          output.push(collapsed);
          index = cursor;
          continue;
        }
      }
    }
    output.push(line);
  }
  return output.join('\n');
}

/**
 * 生成确定性 JSON 报告文本（末尾换行）。
 *
 * 报告只含标题、达标状态与各数据集指标，不写配置 / 语料绝对路径，跨机器可复现。
 */
export function renderBenchmarkJson(report: BenchmarkReport): string {
  return `${collapseNumericArrays(JSON.stringify(report, null, 2))}\n`;
}

/** 判断码点是否按双宽显示（CJK / 全角字符，Markdown 表格对齐用）。 */
function isWideCodePoint(codePoint: number): boolean {
  return (
    (codePoint >= 0x1100 && codePoint <= 0x115f) ||
    (codePoint >= 0x2e80 && codePoint <= 0xa4cf) ||
    (codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
    (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
    (codePoint >= 0xfe30 && codePoint <= 0xfe4f) ||
    (codePoint >= 0xff00 && codePoint <= 0xff60) ||
    (codePoint >= 0xffe0 && codePoint <= 0xffe6)
  );
}

/** 文本显示宽度（CJK 计 2，其余计 1），与 Prettier 的表格对齐口径一致。 */
function displayWidth(text: string): number {
  let width = 0;
  for (const char of text) {
    width += isWideCodePoint(char.codePointAt(0) ?? 0) ? 2 : 1;
  }
  return width;
}

/** 转义 Markdown 表格单元格（竖线与换行）。 */
function sanitizeCell(text: string): string {
  return text.replace(/\r?\n/gu, ' ').replace(/\|/gu, '\\|');
}

/**
 * 渲染 Prettier 对齐口径的 Markdown 表格。
 *
 * 列宽取「表头与所有单元格显示宽度的最大值，且至少 3」；单元格左侧对齐、右侧补空格。
 */
function renderTable(headers: readonly string[], rows: ReadonlyArray<readonly string[]>): string[] {
  const headerCells = headers.map(sanitizeCell);
  const rowCells = rows.map((row) => row.map(sanitizeCell));
  const widths = headerCells.map((header, columnIndex) => {
    let width = Math.max(3, displayWidth(header));
    for (const row of rowCells) {
      width = Math.max(width, displayWidth(row[columnIndex] ?? ''));
    }
    return width;
  });
  const pad = (text: string, columnIndex: number): string => {
    return text + ' '.repeat(Math.max(0, (widths[columnIndex] ?? 0) - displayWidth(text)));
  };
  const lines = [`| ${headerCells.map(pad).join(' | ')} |`];
  lines.push(`| ${widths.map((width) => '-'.repeat(width)).join(' | ')} |`);
  for (const row of rowCells) {
    lines.push(`| ${row.map(pad).join(' | ')} |`);
  }
  return lines;
}

/** 指标行的展示值（百分比）。 */
function thresholdText(value: number, comparison: 'min' | 'max' | undefined): string {
  if (comparison === undefined) return '—';
  return `${comparison === 'min' ? '≥' : '≤'} ${formatPercent(value)}`;
}

/** 达标 / 未达标文字。 */
function passText(passed: boolean): string {
  return passed ? '达标' : '未达标';
}

/** 生成单个数据集的「指标」表格行。 */
function datasetMetricRows(result: BenchmarkDatasetResult): string[][] {
  const checks = [
    {
      label: '准确率',
      value: result.accuracy,
      threshold: result.thresholds.minAccuracy,
      comparison: 'min' as const,
      passed: result.accuracy >= result.thresholds.minAccuracy,
    },
    {
      label: '精确率',
      value: result.precision,
      threshold: undefined,
      comparison: undefined,
      passed: undefined,
    },
    {
      label: 'AI 检出率（recall）',
      value: result.recall,
      threshold: result.thresholds.minRecall,
      comparison: 'min' as const,
      passed: result.recall >= result.thresholds.minRecall,
    },
    {
      label: 'human 误报率（FPR）',
      value: result.falsePositiveRate,
      threshold: result.thresholds.maxFalsePositiveRate,
      comparison: 'max' as const,
      passed: result.falsePositiveRate <= result.thresholds.maxFalsePositiveRate,
    },
    {
      label: 'F1',
      value: result.f1,
      threshold: undefined,
      comparison: undefined,
      passed: undefined,
    },
  ];
  return checks.map((check) => [
    check.label,
    formatPercent(check.value),
    check.threshold === undefined ? '—' : thresholdText(check.threshold, check.comparison),
    check.passed === undefined ? '—' : passText(check.passed),
  ]);
}

/** 生成按场景 / 语言分组的表格行。 */
function groupRows(
  groups: Record<
    string,
    { total: number; accuracy: number; recall: number; falsePositiveRate: number }
  >,
): string[][] {
  return Object.entries(groups).map(([key, group]) => [
    key,
    String(group.total),
    formatPercent(group.accuracy),
    formatPercent(group.recall),
    formatPercent(group.falsePositiveRate),
  ]);
}

/**
 * 生成确定性 Markdown 摘要报告（末尾换行）。
 *
 * 内容：摘要表 + 数据集说明 + 指标 + 混淆矩阵 + 场景 / 语言分组 + 阈值判定 + 复现命令。
 */
export function renderBenchmarkMarkdown(report: BenchmarkReport): string {
  const lines: string[] = [];
  const gateResults = report.datasets.filter((result) => result.gate);
  const reportOnlyResults = report.datasets.filter((result) => result.reportOnly);
  const gatePassedCount = gateResults.filter((result) => result.passed).length;
  lines.push(`# ${report.title}`);
  lines.push('');
  lines.push(
    '> 由 `pnpm benchmark` 基于配置中的标注语料生成；同一输入两次运行产物字节一致，不含时间戳与随机数。',
  );
  lines.push('');
  if (gateResults.length === 0) {
    lines.push('**阈值结果：没有 gate 数据集（总体判定视为通过）；report-only 数据集仅报告。**');
  } else if (report.passed) {
    lines.push(
      `**阈值结果：${gateResults.length} 个 gate 数据集全部达标（${gatePassedCount}/${gateResults.length}）${
        reportOnlyResults.length > 0
          ? `；${reportOnlyResults.length} 个 report-only 数据集仅报告，不参与总体判定与退出码`
          : ''
      }。**`,
    );
  } else {
    lines.push(
      `**阈值结果：gate 数据集存在未达标项（${gatePassedCount}/${gateResults.length} 达标），详见下方判定；report-only 数据集不影响总体结果。**`,
    );
  }
  lines.push('');
  lines.push('## 摘要');
  lines.push('');
  lines.push(
    ...renderTable(
      ['数据集', '用途', '样本', '准确率', '精确率', 'AI 检出率', 'human 误报率', 'F1', '结果'],
      report.datasets.map((result) => [
        result.name,
        result.gate ? 'gate' : 'report-only',
        String(result.total),
        formatPercent(result.accuracy),
        formatPercent(result.precision),
        formatPercent(result.recall),
        formatPercent(result.falsePositiveRate),
        formatPercent(result.f1),
        result.passed ? 'PASS' : 'FAIL',
      ]),
    ),
  );
  lines.push('');

  for (const [index, result] of report.datasets.entries()) {
    lines.push(`## 数据集 ${index + 1}：${result.name}`);
    lines.push('');
    lines.push(`- id：\`${result.id}\``);
    lines.push(`- provider：${result.provider}`);
    lines.push(
      result.gate
        ? '- 用途：gate（参与总体判定与退出码）'
        : '- 用途：report-only（仅报告 / 交叉验证，不参与总体判定与退出码）',
    );
    lines.push(`- 样本：${result.total} 条（ai ${result.ai} / human ${result.human}）`);
    lines.push(
      `- 平均分：AI ${result.avgAiScore.toFixed(2)} / human ${result.avgHumanScore.toFixed(2)}`,
    );
    lines.push('');
    lines.push('### 指标');
    lines.push('');
    lines.push(...renderTable(['指标', '数值', '门槛', '结果'], datasetMetricRows(result)));
    lines.push('');
    lines.push('### 混淆矩阵');
    lines.push('');
    lines.push(
      ...renderTable(
        ['标注 \\ 判定', 'human', 'mild', 'ai'],
        [
          [
            'ai',
            ...(['human', 'mild', 'ai'] as const).map((verdict) =>
              String(result.confusion.ai[verdict]),
            ),
          ],
          [
            'human',
            ...(['human', 'mild', 'ai'] as const).map((verdict) =>
              String(result.confusion.human[verdict]),
            ),
          ],
        ],
      ),
    );
    lines.push('');
    lines.push('### 按场景分组');
    lines.push('');
    lines.push(
      ...renderTable(
        ['场景', '样本', '准确率', 'AI 检出率', 'human 误报率'],
        groupRows(result.byScene),
      ),
    );
    lines.push('');
    lines.push('### 按语言分组');
    lines.push('');
    lines.push(
      ...renderTable(
        ['语言', '样本', '准确率', 'AI 检出率', 'human 误报率'],
        groupRows(result.byLanguage),
      ),
    );
    lines.push('');
    lines.push('### 阈值判定');
    lines.push('');
    const failures = describeThresholdFailures(result);
    if (failures.length === 0) {
      lines.push('- PASS：准确率、AI 检出率与 human 误报率全部满足门槛。');
      if (result.total < 60) {
        lines.push(
          `- 提示：当前样本 ${result.total} 条，规模较小时指标波动大，结论仅代表该标注集。`,
        );
      }
    } else {
      lines.push('- FAIL：');
      for (const failure of failures) lines.push(`  - ${failure}`);
    }
    if (result.reportOnly) {
      lines.push('- report-only：仅用于交叉验证 / 限制记录，不参与总体判定与退出码。');
    }
    lines.push('');
  }

  lines.push('## 复现');
  lines.push('');
  lines.push('```bash');
  lines.push('pnpm benchmark');
  lines.push('```');
  lines.push('');
  lines.push('- 命令读取配置中的 datasets 与 outputs；相对路径以配置文件所在目录解析。');
  lines.push('- 产物路径由配置的 `outputs` 与各数据集 `chart` 字段决定。');
  lines.push(
    '- 只有 `gate` 数据集（缺省 true）的阈值结果进入总体判定与退出码；`gate: false` 的 report-only 数据集只写报告，不影响退出码。',
  );
  lines.push(
    '- gate 阈值用于回归保护（防止指标退化），不等同于质量目标；指标口径与数据集定位见 `docs/evaluation.md`。未达标时命令退出码为 1（产物仍写出）。',
  );
  return `${lines.join('\n')}\n`;
}

/** 把内容写入文件（自动创建父目录），失败转退出码 2 的中文错误。 */
async function writeArtifact(path: string, content: string): Promise<void> {
  try {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content, 'utf8');
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new CliError(2, `无法写入产物：${path}（${reason}）`);
  }
}

/**
 * 写出全部 benchmark 产物（JSON、Markdown，以及配置了 chart 的数据集 SVG）。
 *
 * 调用前必须已完成配置加载与语料解析：本函数之外的错误不会产生 partial 产物。
 *
 * @param config 已校验配置
 * @param report 已构建报告
 * @returns 实际写出的产物路径
 * @throws {CliError} 退出码 2：目录 / 文件不可写
 */
export async function writeBenchmarkArtifacts(
  config: BenchmarkConfig,
  report: BenchmarkReport,
): Promise<BenchmarkArtifactPaths> {
  await writeArtifact(config.outputs.json, renderBenchmarkJson(report));
  await writeArtifact(config.outputs.markdown, renderBenchmarkMarkdown(report));

  const charts: string[] = [];
  for (const dataset of config.datasets) {
    if (dataset.chart === undefined) continue;
    const result = report.datasets.find((item) => item.id === dataset.id);
    if (result === undefined) continue;
    await writeArtifact(
      dataset.chart,
      renderBenchmarkChart(result, { title: config.title, command: 'pnpm benchmark' }),
    );
    charts.push(dataset.chart);
  }

  return { json: config.outputs.json, markdown: config.outputs.markdown, charts };
}
