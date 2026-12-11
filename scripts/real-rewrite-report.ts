/**
 * 真实输出重写效果报告渲染（spec-003 FR-3）。
 *
 * 生成确定性 JSON / Markdown / SVG：同一输入两次渲染字节一致，无时间戳、随机数
 * 或运行环境绝对路径；SVG 手写、零依赖、所有文本 XML 转义。
 *
 * 数据来源见 `real-rewrite-eval.ts`（评估与聚合）；本模块只做渲染，不联网、不写盘。
 */

import type {
  RealRewriteReport,
  RewriteSampleResult,
  RewriteSamplingParameters,
  VerdictCounts,
} from './real-rewrite-eval.ts';

/** 渲染 JSON / Markdown 时的建议行宽（与 Prettier printWidth 一致，保证产物可格式检查）。 */
export const REWRITE_REPORT_PRINT_WIDTH = 100;

// ---------------------------------------------------------------------------
// 确定性 JSON 渲染
// ---------------------------------------------------------------------------

/** 判断是否为 JSON 基本值（可安全放在单行）。 */
function isPrimitive(value: unknown): boolean {
  return value === null || typeof value !== 'object';
}

/** 单行渲染 JSON 值（若整个值能在一行内表达；对象大括号内加空格，与 Prettier 一致）。 */
function inlineJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => inlineJson(item)).join(', ')}]`;
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return '{}';
    return `{ ${entries
      .map(([key, item]) => `${JSON.stringify(key)}: ${inlineJson(item)}`)
      .join(', ')} }`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * 按 Prettier 的 JSON 排版习惯渲染值：能放下就单行，放不下则逐项换行。
 *
 * 目的：生成的报告产物同时是合法 JSON 且通过 `pnpm format:check`（reports/ 未被忽略），
 * 不依赖 Prettier 运行时。规则与 Prettier 一致：空数组 / 空对象为 `[]` / `{}`；
 * 非空单行形式为 `[a, b]` / `{ "k": v }`；超出 100 列时逐项换行、2 空格缩进。
 *
 * @param value 待渲染值
 * @param depth 当前缩进层级
 * @param columnOffset 当前行已经占用的列数（用于判断整行是否放得下）
 */
export function renderPrettierJsonValue(value: unknown, depth = 0, columnOffset = 0): string {
  const inline = inlineJson(value);
  const available = REWRITE_REPORT_PRINT_WIDTH - columnOffset;
  if (inline.length <= available || isPrimitive(value)) return inline;

  const indent = '  '.repeat(depth + 1);
  const closingIndent = '  '.repeat(depth);
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    const items = value.map((item) => {
      const childOffset = (depth + 1) * 2;
      return `${indent}${renderPrettierJsonValue(item, depth + 1, childOffset)}`;
    });
    return `[\n${items.join(',\n')}\n${closingIndent}]`;
  }

  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) return '{}';
  const lines = entries.map(([key, item]) => {
    const keyText = `${JSON.stringify(key)}: `;
    const childOffset = (depth + 1) * 2 + keyText.length;
    return `${indent}${keyText}${renderPrettierJsonValue(item, depth + 1, childOffset)}`;
  });
  return `{\n${lines.join(',\n')}\n${closingIndent}}`;
}

/** 生成确定性 JSON 报告文本（末尾换行；不含时间戳 / 绝对路径）。 */
export function renderRealRewriteJson(report: RealRewriteReport): string {
  return `${renderPrettierJsonValue(report)}\n`;
}

// ---------------------------------------------------------------------------
// 展示格式
// ---------------------------------------------------------------------------

/** 百分比展示（0.5321 → 53.21%）。 */
export function formatPercent(rate: number): string {
  return `${(rate * 100).toFixed(2)}%`;
}

/** 带符号变化展示（0.53 → +0.53；-12.4 → -12.40）。 */
function formatDelta(value: number, digits = 2): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(digits)}`;
}

/** 判定分布展示（human 3 · mild 8 · ai 9）。 */
function formatVerdicts(counts: VerdictCounts): string {
  return `human ${counts.human} · mild ${counts.mild} · ai ${counts.ai}`;
}

/** 改写前后数值展示（before → after）。 */
function formatBeforeAfter(before: string, after: string | null): string {
  return after === null ? `${before} → —` : `${before} → ${after}`;
}

/** 采样温度展示（ChatGPT 未设置 temperature 时说明原因，而不是写 0）。 */
export function formatSamplingTemperature(parameters: RewriteSamplingParameters): string {
  return parameters.temperature === null
    ? '—（该提供方未设置 temperature）'
    : String(parameters.temperature);
}

/** 按场景 max_tokens 展示（`chat 200 / post 200 / …`，顺序与采样计划一致）。 */
export function formatMaxTokensByScene(parameters: RewriteSamplingParameters): string {
  const entries = Object.entries(parameters.maxTokensByScene).filter(
    (entry): entry is [string, number] => entry[1] !== undefined,
  );
  if (entries.length === 0) return '—';
  return entries.map(([scene, tokens]) => `${scene} ${tokens}`).join(' / ');
}

/** 截断过长文本（SVG 脚注单行展示用，超出加省略号）。 */
function truncateText(text: string, maxChars: number): string {
  const chars = Array.from(text.trim());
  return chars.length <= maxChars ? chars.join('') : `${chars.slice(0, maxChars - 1).join('')}…`;
}

/** 需要时给 shell 参数加引号（路径含空白 / 引号 / 变量符号时）。 */
export function shellQuote(value: string): string {
  if (!/[\s"'\\$`]/u.test(value)) return value;
  return `"${value.replace(/["\\$`]/gu, (char) => `\\${char}`)}"`;
}

/**
 * 生成「复现」命令（R-2）。
 *
 * provider / 条数 / 输出路径全部取自报告 `source`（`--count` 用 requestedCount，
 * 缺省回退 sampleCount），不在渲染器里硬编码；`--header` 只保留名称，值以 `<值>`
 * 占位（真实值由运行环境提供，不入库）。该命令会重新采样并覆盖 `source.corpus`，
 * 调用方需同时展示覆盖提醒。
 */
export function renderReproduceCommand(report: RealRewriteReport): string[] {
  const { source } = report;
  const { samplingParameters } = source;
  const count =
    samplingParameters.requestedCount > 0 ? samplingParameters.requestedCount : source.sampleCount;
  const segments = [
    `pnpm sample:real --provider ${source.provider} --count ${count} --rewrite`,
    `--output ${shellQuote(source.corpus)}`,
    `--delay-ms ${samplingParameters.delayMs}`,
    ...samplingParameters.headers.map((name) => `--header "${name}: <值>"`),
  ];
  return segments.map((segment, index) => {
    const continuation = index === segments.length - 1 ? '' : ' \\';
    return `${index === 0 ? '' : '  '}${segment}${continuation}`;
  });
}

/** 控制台摘要行（入口在写完报告后输出；不含密钥）。 */
export function renderRewriteSummaryLines(report: RealRewriteReport): string[] {
  const { source, summary } = report;
  return [
    `重写评估：成功 ${source.evaluatedCount} / 失败 ${source.failedCount}（共 ${source.sampleCount} 条）`,
    `AI 腔平均分：${summary.before.avgAiScore.toFixed(2)} → ${summary.after.avgAiScore.toFixed(2)}（${formatDelta(summary.delta.avgAiScore)}）`,
    `文风评分：${summary.before.avgStyleScore.toFixed(2)} → ${summary.after.avgStyleScore.toFixed(2)}（${formatDelta(summary.delta.avgStyleScore)}）`,
    `lint 通过率：${formatPercent(summary.before.lintPassRate)} → ${formatPercent(summary.after.lintPassRate)}（${formatDelta(summary.delta.lintPassRate * 100)}%）`,
    `重写次数：平均 ${summary.after.avgStyleRetries.toFixed(2)} 次，${summary.after.retriedCount} 条样本触发重写`,
  ];
}

// ---------------------------------------------------------------------------
// Markdown 渲染
// ---------------------------------------------------------------------------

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

/** 转义 Markdown 表格单元格（竖线、换行与行首尾空白）。 */
function sanitizeCell(text: string): string {
  return text.replace(/\r?\n/gu, ' ').replace(/\|/gu, '\\|').trim();
}

/** 渲染 Markdown 表格（列宽按显示宽度对齐，与 Prettier 一致）。 */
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

/** 汇总表行：指标 / 改写前 / 改写后 / 变化。 */
function summaryTableRows(report: RealRewriteReport): string[][] {
  const { before, after, delta } = report.summary;
  return [
    [
      'AI 腔平均分（越低越好）',
      before.avgAiScore.toFixed(2),
      after.avgAiScore.toFixed(2),
      formatDelta(delta.avgAiScore),
    ],
    [
      '判定分布（human / mild / ai）',
      formatVerdicts(before.verdictCounts),
      formatVerdicts(after.verdictCounts),
      '—',
    ],
    [
      '平均句长（字/句）',
      before.avgSentenceLength.toFixed(2),
      after.avgSentenceLength.toFixed(2),
      formatDelta(delta.avgSentenceLength),
    ],
    [
      '短句占比',
      formatPercent(before.avgShortSentenceRatio),
      formatPercent(after.avgShortSentenceRatio),
      `${formatDelta(delta.avgShortSentenceRatio * 100)}%`,
    ],
    [
      '逗号密度（每千字）',
      before.avgCommasPerKilo.toFixed(2),
      after.avgCommasPerKilo.toFixed(2),
      formatDelta(delta.avgCommasPerKilo),
    ],
    [
      '文风评分（0–100，越高越好）',
      before.avgStyleScore.toFixed(2),
      after.avgStyleScore.toFixed(2),
      formatDelta(delta.avgStyleScore),
    ],
    [
      'lint 通过率',
      formatPercent(before.lintPassRate),
      formatPercent(after.lintPassRate),
      `${formatDelta(delta.lintPassRate * 100)}%`,
    ],
    ['平均模型调用次数（改写后）', '—', after.avgAttempts.toFixed(2), '—'],
    ['平均重写次数（改写后）', '—', after.avgStyleRetries.toFixed(2), '—'],
    ['发生过重写的样本（改写后）', '—', String(after.retriedCount), '—'],
    ['文本被改写的样本', '—', String(after.changedCount), '—'],
    ['经过出站清洗的样本', '—', String(after.cleanedCount), '—'],
  ];
}

/** 单条样本的明细行。 */
function sampleDetailRow(sample: RewriteSampleResult): string[] {
  const before = sample.before;
  const after = sample.after;
  return [
    sample.id,
    sample.scene,
    formatBeforeAfter(String(before.aiScore), after === null ? null : String(after.aiScore)),
    formatBeforeAfter(
      before.styleScore.toFixed(2),
      after === null ? null : after.styleScore.toFixed(2),
    ),
    formatBeforeAfter(
      before.lintPassed ? '是' : '否',
      after === null ? null : after.lintPassed ? '是' : '否',
    ),
    sample.failed ? '—' : String(sample.attempts),
    sample.failed
      ? `失败：${sample.error ?? '未知错误'}`
      : sample.changed
        ? '成功（已改写）'
        : '成功（未改动）',
  ];
}

/**
 * 生成确定性 Markdown 报告（末尾换行）。
 *
 * 内容：来源（模型 / 日期 / 样本量 / 提示词包版本）、汇总表、样本明细、失败样本、复现命令。
 * 不写时间戳或运行环境绝对路径；表格按显示宽度对齐，保证通过 `pnpm format:check`。
 */
export function renderRealRewriteMarkdown(report: RealRewriteReport): string {
  const { source, summary } = report;
  const lines: string[] = [];
  lines.push('# 真实模型输出重写效果 — 去 AI 味前后对比');
  lines.push('');
  lines.push(
    '> 由 `pnpm sample:real --rewrite` 生成；同一输入两次运行产物字节一致（无时间戳 / 随机数）。',
  );
  lines.push('> 真实语料是采样时刻的快照，重新采样结果可能不同。');
  lines.push('');
  lines.push('## 来源');
  lines.push('');
  lines.push(`- 语料：\`${sanitizeCell(source.corpus)}\``);
  lines.push(`- 提供方 / 模型：${source.provider} / ${sanitizeCell(source.model)}`);
  lines.push(`- 采样标注：${sanitizeCell(source.note)}`);
  lines.push(`- 提示词包版本：${source.packVersion === '' ? '—' : source.packVersion}`);
  lines.push(
    `- 样本：${source.sampleCount} 条（成功评估 ${source.evaluatedCount} / 失败 ${source.failedCount}）`,
  );
  const samplingParameters = source.samplingParameters;
  lines.push('- 采样定位：普通助手默认风格（不注入文风契约，采集模型默认输出）');
  lines.push(
    `- 采样参数：temperature ${formatSamplingTemperature(samplingParameters)}；max_tokens ${formatMaxTokensByScene(samplingParameters)}；请求间隔 ${samplingParameters.delayMs}ms；计划 ${samplingParameters.requestedCount} 条`,
  );
  lines.push(`- 采样系统提示：${sanitizeCell(samplingParameters.systemPrompt)}`);
  lines.push(
    samplingParameters.headers.length === 0
      ? '- 自定义请求头：无'
      : `- 自定义请求头（仅名称）：${samplingParameters.headers.join('、')}（值不入库）`,
  );
  lines.push(`- 参数记录：${sanitizeCell(samplingParameters.note)}`);
  lines.push('');
  lines.push('## 汇总');
  lines.push('');
  lines.push(...renderTable(['指标', '改写前', '改写后', '变化'], summaryTableRows(report)));
  lines.push('');
  lines.push('## 样本明细');
  lines.push('');
  lines.push(
    ...renderTable(
      [
        '样本',
        '场景',
        'AI 分（前 → 后）',
        '文风分（前 → 后）',
        'lint 通过（前 → 后）',
        '调用次数',
        '结果',
      ],
      report.samples.map((sample) => sampleDetailRow(sample)),
    ),
  );
  lines.push('');

  if (source.failedCount > 0) {
    lines.push('## 失败样本');
    lines.push('');
    for (const sample of report.samples.filter((item) => item.failed)) {
      lines.push(`- \`${sample.id}\`（${sample.scene}）：${sample.error ?? '未知错误'}`);
    }
    lines.push('');
    lines.push('- 失败样本保留原文，不计入改写后均值；失败数如实记录，不伪造成功。');
    lines.push('');
  }

  lines.push('## 复现');
  lines.push('');
  lines.push('```bash');
  lines.push(...renderReproduceCommand(report));
  lines.push('```');
  lines.push('');
  lines.push(
    '- 该命令按报告记录的真实采样参数重新采样，并覆盖上面的语料；模型输出不保证与快照一致，需要保留快照时先备份或用 `--output` 指向临时路径。',
  );
  lines.push(
    '- 请求头只记录名称；`--header` 的值由运行环境提供（OpenCode Go / DSH 归属头的说明见 `docs/providers.md`）。',
  );
  lines.push(
    '- 产物：`samples/rewrite/real-rewrite.json`、`samples/rewrite/real-rewrite.md`、`samples/rewrite/real-rewrite.svg`（本地生成，不提交仓库）。',
  );
  lines.push(
    '- 退出码：0 成功（重写部分失败也返回 0，失败数记入报告）；2 参数 / 配置 / 写盘错误；3 采样请求错误。',
  );
  lines.push(
    '- AI 腔分数越低越像人，文风评分与 lint 通过率越高越像人；判定口径见 `docs/evaluation.md`。',
  );
  lines.push('');
  const afterLine =
    summary.after.evaluatedCount === 0
      ? '改写后无成功样本，聚合值按 0 记录，不构成效果结论。'
      : `改写后样本 ${summary.after.evaluatedCount} 条；AI 腔平均分 ${summary.before.avgAiScore.toFixed(2)} → ${summary.after.avgAiScore.toFixed(2)}。`;
  lines.push(`> ${afterLine}`);
  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------------------
// SVG 结果图
// ---------------------------------------------------------------------------

/** 结果图主题色（与 README Banner / benchmark 图一致的深色 + 青绿强调色）。 */
const SVG_THEME = {
  background: '#0b1220',
  panel: '#0f1729',
  border: '#1e293b',
  track: '#16213a',
  text: '#e2e8f0',
  muted: '#94a3b8',
  faint: '#64748b',
  before: '#f87171',
  after: '#22d3ee',
  green: '#34d399',
  red: '#f87171',
  amber: '#fbbf24',
} as const;

/** 字体栈（避免依赖环境字体差异）。 */
const SVG_FONT_FAMILY = "'SF Pro Display', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif";

/** XML 预定义实体。 */
const XML_ENTITIES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

/** 转义 XML 文本 / 属性值（& < > " '）。 */
export function escapeXml(text: string): string {
  return text.replace(/[&<>"']/gu, (char) => XML_ENTITIES[char] ?? char);
}

/** 生成一行 SVG 文本。 */
function svgText(
  x: number,
  y: number,
  content: string,
  options: {
    size?: number;
    weight?: number;
    fill?: string;
    anchor?: 'start' | 'middle' | 'end';
  } = {},
): string {
  const attrs = [
    `x="${x.toFixed(1)}"`,
    `y="${y.toFixed(1)}"`,
    `font-size="${options.size ?? 13}"`,
    `fill="${options.fill ?? SVG_THEME.text}"`,
    `font-family="${SVG_FONT_FAMILY}"`,
  ];
  if (options.weight !== undefined) attrs.push(`font-weight="${options.weight}"`);
  if (options.anchor !== undefined) attrs.push(`text-anchor="${options.anchor}"`);
  return `<text ${attrs.join(' ')}>${escapeXml(content)}</text>`;
}

/** 生成一个矩形。 */
function svgRect(
  x: number,
  y: number,
  width: number,
  height: number,
  fill: string,
  options: { rx?: number } = {},
): string {
  const rx = options.rx === undefined ? '' : ` rx="${options.rx}"`;
  return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(0, width).toFixed(1)}" height="${height.toFixed(1)}"${rx} fill="${fill}"/>`;
}

/** 向上取整到指定步长（图表量程用，避免出现 0 宽度条）。 */
function ceilToStep(value: number, step: number, minimum: number): number {
  return Math.max(minimum, Math.ceil(value / step) * step);
}

/** 一行条形图数据。 */
interface SvgMetricRow {
  label: string;
  beforeText: string;
  afterText: string;
  /** 0–1：改写前条形占轨道比例。 */
  beforeRatio: number;
  /** 0–1：改写后条形占轨道比例。 */
  afterRatio: number;
  /** 变化展示（带单位）。 */
  deltaText: string;
}

/** 构建 SVG 的 6 行指标数据（各行按自身量程缩放）。 */
function buildSvgMetricRows(report: RealRewriteReport): SvgMetricRow[] {
  const { before, after, delta } = report.summary;
  const afterAvailable = after.evaluatedCount > 0;
  const sentenceMax = ceilToStep(
    Math.max(before.avgSentenceLength, after.avgSentenceLength),
    5,
    10,
  );
  const commaMax = ceilToStep(Math.max(before.avgCommasPerKilo, after.avgCommasPerKilo), 20, 20);
  const ratio = (value: number, max: number): number =>
    max <= 0 ? 0 : Math.min(1, Math.max(0, value / max));
  const afterValue = (value: number, format: (input: number) => string): string =>
    afterAvailable ? format(value) : '—';
  return [
    {
      label: 'AI 腔平均分（越低越好）',
      beforeText: before.avgAiScore.toFixed(2),
      afterText: afterValue(after.avgAiScore, (value) => value.toFixed(2)),
      beforeRatio: ratio(before.avgAiScore, 100),
      afterRatio: ratio(after.avgAiScore, 100),
      deltaText: `${formatDelta(delta.avgAiScore)} 分`,
    },
    {
      label: `平均句长（字/句，量程 ${sentenceMax}）`,
      beforeText: before.avgSentenceLength.toFixed(2),
      afterText: afterValue(after.avgSentenceLength, (value) => value.toFixed(2)),
      beforeRatio: ratio(before.avgSentenceLength, sentenceMax),
      afterRatio: ratio(after.avgSentenceLength, sentenceMax),
      deltaText: `${formatDelta(delta.avgSentenceLength)} 字`,
    },
    {
      label: '短句占比（越高越像人）',
      beforeText: formatPercent(before.avgShortSentenceRatio),
      afterText: afterValue(after.avgShortSentenceRatio, (value) => formatPercent(value)),
      beforeRatio: ratio(before.avgShortSentenceRatio, 1),
      afterRatio: ratio(after.avgShortSentenceRatio, 1),
      deltaText: `${formatDelta(delta.avgShortSentenceRatio * 100)}%`,
    },
    {
      label: `逗号密度（每千字，量程 ${commaMax}）`,
      beforeText: before.avgCommasPerKilo.toFixed(2),
      afterText: afterValue(after.avgCommasPerKilo, (value) => value.toFixed(2)),
      beforeRatio: ratio(before.avgCommasPerKilo, commaMax),
      afterRatio: ratio(after.avgCommasPerKilo, commaMax),
      deltaText: formatDelta(delta.avgCommasPerKilo),
    },
    {
      label: '文风评分（越高越像人）',
      beforeText: before.avgStyleScore.toFixed(2),
      afterText: afterValue(after.avgStyleScore, (value) => value.toFixed(2)),
      beforeRatio: ratio(before.avgStyleScore, 100),
      afterRatio: ratio(after.avgStyleScore, 100),
      deltaText: `${formatDelta(delta.avgStyleScore)} 分`,
    },
    {
      label: 'lint 通过率（越高越像人）',
      beforeText: formatPercent(before.lintPassRate),
      afterText: afterValue(after.lintPassRate, (value) => formatPercent(value)),
      beforeRatio: ratio(before.lintPassRate, 1),
      afterRatio: ratio(after.lintPassRate, 1),
      deltaText: `${formatDelta(delta.lintPassRate * 100)}%`,
    },
  ];
}

/**
 * 生成确定性 SVG 结果图（手写、零依赖）。
 *
 * 版式：深色背景 + 标题区（模型 / 样本量 / 判定分布）+ 6 行「改写前 / 改写后」条形对比
 * + 失败说明 + 生成命令脚注。所有文本 XML 转义；数值用固定小数位格式化；
 * 不使用时间戳、随机数或运行环境绝对路径，同一输入两次生成字节一致。
 */
export function renderRealRewriteSvg(report: RealRewriteReport): string {
  const { source, summary } = report;
  const width = 1040;
  const height = 720;
  const lines: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="真实模型输出改写前后对比">`,
    svgRect(0, 0, width, height, SVG_THEME.background),
    svgText(40, 48, '真实模型输出 · 去 AI 味重写前后对比', { size: 26, weight: 700 }),
    svgText(40, 78, `${source.provider} / ${source.model}`, { size: 14, fill: SVG_THEME.muted }),
    svgText(
      40,
      100,
      `样本 ${source.sampleCount} 条（成功评估 ${source.evaluatedCount} / 失败 ${source.failedCount}） · 改写前判定 ${formatVerdicts(summary.before.verdictCounts)} · 改写后判定 ${formatVerdicts(summary.after.verdictCounts)}`,
      { size: 12, fill: SVG_THEME.faint },
    ),
  ];

  const panelX = 40;
  const panelY = 124;
  const panelWidth = 960;
  const panelHeight = 440;
  lines.push(
    `<rect x="${panelX}" y="${panelY}" width="${panelWidth}" height="${panelHeight}" rx="14" fill="${SVG_THEME.panel}" stroke="${SVG_THEME.border}" stroke-width="1.5"/>`,
  );
  lines.push(
    svgText(panelX + 20, panelY + 32, '改写前后指标对比（各行按自身量程缩放，越靠右数值越大）', {
      size: 15,
      weight: 600,
    }),
  );

  // 图例：改写前（红）/ 改写后（青）。
  lines.push(svgRect(panelX + 760, panelY + 21, 14, 10, SVG_THEME.before, { rx: 2 }));
  lines.push(svgText(panelX + 780, panelY + 31, '改写前', { size: 12, fill: SVG_THEME.muted }));
  lines.push(svgRect(panelX + 840, panelY + 21, 14, 10, SVG_THEME.after, { rx: 2 }));
  lines.push(svgText(panelX + 860, panelY + 31, '改写后', { size: 12, fill: SVG_THEME.muted }));

  const barX = panelX + 260;
  const trackWidth = 500;
  const rows = buildSvgMetricRows(report);
  rows.forEach((row, index) => {
    const baseline = panelY + 88 + index * 54;
    lines.push(svgText(panelX + 20, baseline, row.label, { size: 13 }));
    // 两条轨道与条形（改写前在上，改写后在下）。
    lines.push(svgRect(barX, baseline - 19, trackWidth, 8, SVG_THEME.track, { rx: 3 }));
    lines.push(
      svgRect(barX, baseline - 19, trackWidth * row.beforeRatio, 8, SVG_THEME.before, { rx: 3 }),
    );
    lines.push(svgRect(barX, baseline - 7, trackWidth, 8, SVG_THEME.track, { rx: 3 }));
    lines.push(
      svgRect(barX, baseline - 7, trackWidth * row.afterRatio, 8, SVG_THEME.after, { rx: 3 }),
    );
    // 数值与变化：改写前 / 改写后两行，变化右对齐。
    lines.push(
      svgText(barX + trackWidth + 16, baseline - 12, `前 ${row.beforeText}`, {
        size: 12,
        fill: SVG_THEME.before,
      }),
    );
    lines.push(
      svgText(barX + trackWidth + 16, baseline + 2, `后 ${row.afterText}`, {
        size: 12,
        fill: SVG_THEME.after,
      }),
    );
    lines.push(
      svgText(panelX + panelWidth - 20, baseline - 4, row.deltaText, {
        size: 12,
        fill: SVG_THEME.muted,
        anchor: 'end',
      }),
    );
  });

  const failedNote =
    source.failedCount > 0
      ? `失败 ${source.failedCount} 条：保留原文，未计入「改写后」均值`
      : '全部样本改写成功';
  lines.push(
    svgText(panelX + 20, panelY + panelHeight - 18, failedNote, {
      size: 12,
      fill: source.failedCount > 0 ? SVG_THEME.red : SVG_THEME.green,
    }),
  );

  // 采样参数脚注（R-1：报告记录模型、日期与可复现的采样条件；请求头只列名称）。
  const samplingParameters = source.samplingParameters;
  const headerSummary =
    samplingParameters.headers.length === 0
      ? '无自定义请求头'
      : `自定义请求头 ${samplingParameters.headers.length} 个`;
  lines.push(
    svgText(
      40,
      height - 118,
      `采样参数：temperature ${formatSamplingTemperature(samplingParameters)} · 请求间隔 ${samplingParameters.delayMs}ms · 计划 ${samplingParameters.requestedCount} 条 · ${headerSummary}`,
      { size: 12, fill: SVG_THEME.muted },
    ),
  );
  lines.push(
    svgText(40, height - 94, `max_tokens：${formatMaxTokensByScene(samplingParameters)}`, {
      size: 12,
      fill: SVG_THEME.faint,
    }),
  );
  lines.push(
    svgText(
      40,
      height - 70,
      `采样系统提示：${truncateText(samplingParameters.systemPrompt, 60)}（不注入文风契约）`,
      { size: 12, fill: SVG_THEME.faint },
    ),
  );

  lines.push(
    svgText(40, height - 44, 'Generated by pnpm sample:real --rewrite · remove-ai-feel', {
      size: 12,
      fill: SVG_THEME.faint,
    }),
  );
  lines.push(
    svgText(width - 40, height - 44, `语料：${source.corpus}`, {
      size: 12,
      fill: SVG_THEME.faint,
      anchor: 'end',
    }),
  );
  lines.push(
    svgText(40, height - 22, `采样标注：${source.note}`, {
      size: 12,
      fill: SVG_THEME.faint,
    }),
  );
  lines.push('</svg>');
  return `${lines.join('\n')}\n`;
}
