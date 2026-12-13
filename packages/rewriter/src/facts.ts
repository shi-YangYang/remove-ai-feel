/**
 * 确定性事实提取与对比（decision-013）。
 *
 * 只做规则可解释的「硬事实」：
 * - 数字（含千分位 / 小数）；
 * - 百分比；
 * - 日期（YYYY-MM-DD、YYYY/MM/DD、YYYY年M月D日、M月D日）；
 * - 引号 / 书名号内的专名（「」『』“”‘’《》与 ASCII 双引号）；
 * - 大写缩写（AI、NASA、GPT-6.3 等）。
 *
 * 不判断语义等价，只做集合缺失 / 新增提示；用于触发一次保真修复并记录
 * fact_loss / fact_gain，不替代人工判断。
 */

/** 事实类别。 */
export type FactCategory = 'number' | 'percent' | 'date' | 'quoted' | 'abbreviation';

/** 单条事实。 */
export interface FactToken {
  category: FactCategory;
  value: string;
}

/** 原文与改写文本的事实差异。 */
export interface FactDiff {
  /** 原文有、改写后缺失的事实。 */
  missing: readonly FactToken[];
  /** 改写后新增、原文没有的事实。 */
  added: readonly FactToken[];
}

/** 全角数字 / 百分号转半角，避免同一事实因字符宽度不同而误判。 */
function normalizeWidth(text: string): string {
  return text
    .replace(/[０-９]/gu, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
    .replace(/％/gu, '%')
    .replace(/，/gu, ',');
}

/** 数字归一化：千分位逗号去掉，其余保持原样。 */
function normalizeNumber(raw: string): string {
  return /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/u.test(raw) ? raw.replace(/,/gu, '') : raw;
}

/** 日期归一化为 YYYY-MM-DD 或 M-D。 */
function normalizeDate(year: string | undefined, month: string, day: string): string {
  const mm = month.padStart(2, '0');
  const dd = day.padStart(2, '0');
  return year === undefined ? `${Number(mm)}-${Number(dd)}` : `${year}-${mm}-${dd}`;
}

/** 从文本提取事实并去重、排序。 */
export function extractFacts(text: string): FactToken[] {
  const value = normalizeWidth(text);
  const tokens = new Map<string, FactToken>();
  let masked = value;

  const add = (category: FactCategory, raw: string): void => {
    const trimmed = raw.trim();
    if (trimmed === '') return;
    const token: FactToken = { category, value: trimmed };
    tokens.set(`${category}\u0000${trimmed}`, token);
  };

  // 日期：先提取，避免同一天被拆成多个数字（数字仍会保留，属于不同类别）。
  const datePatterns: ReadonlyArray<RegExp> = [
    /\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/gu,
    /(\d{4})年(\d{1,2})月(\d{1,2})日/gu,
    /(\d{1,2})月(\d{1,2})日/gu,
  ];
  for (const pattern of datePatterns) {
    for (const match of masked.matchAll(pattern)) {
      if (match[1] !== undefined && match[3] !== undefined) {
        add('date', normalizeDate(match[1], match[2]!, match[3]));
      } else {
        add('date', normalizeDate(undefined, match[1]!, match[2]!));
      }
      masked = masked.replace(match[0], ' '.repeat(match[0].length));
    }
  }

  // 百分比。
  for (const match of value.matchAll(/(\d+(?:\.\d+)?)\s*%/gu)) {
    add('percent', `${match[1]}%`);
    masked = masked.replace(match[0], ' '.repeat(match[0].length));
  }

  // 数字（含千分位 / 小数）；日期 / 百分比已从 masked 中剔除，避免重复计数。
  for (const match of masked.matchAll(/\d+(?:[.,]\d+)*/gu)) {
    add('number', normalizeNumber(match[0]));
  }

  // 引号 / 书名号内的专名。
  const quotedPatterns: ReadonlyArray<RegExp> = [
    /[「『“‘《]([^」』”’》]+)[」』”’》]/gu,
    /"([^"\n]+)"/gu,
  ];
  for (const pattern of quotedPatterns) {
    for (const match of value.matchAll(pattern)) {
      add('quoted', match[1]!);
    }
  }

  // 大写缩写（至少两个字符；支持 GPT-6.3 这类连字符 / 点号）。
  for (const match of value.matchAll(/\b[A-Z][A-Z0-9]+(?:[.-][A-Z0-9]+)*\b/gu)) {
    add('abbreviation', match[0].toUpperCase());
  }

  return [...tokens.values()].sort(
    (left, right) =>
      left.category.localeCompare(right.category) || left.value.localeCompare(right.value),
  );
}

/** 对比原文与改写文本的事实集合。 */
export function diffFacts(originalText: string, rewrittenText: string): FactDiff {
  const original = extractFacts(originalText);
  const rewritten = extractFacts(rewrittenText);
  const originalKeys = new Set(original.map((token) => `${token.category}\u0000${token.value}`));
  const rewrittenKeys = new Set(rewritten.map((token) => `${token.category}\u0000${token.value}`));
  return {
    missing: original.filter(
      (token) => !rewrittenKeys.has(`${token.category}\u0000${token.value}`),
    ),
    added: rewritten.filter((token) => !originalKeys.has(`${token.category}\u0000${token.value}`)),
  };
}

/** 把事实列表格式化为可读字符串（最多 8 条，避免提示过长）。 */
export function formatFactTokens(tokens: readonly FactToken[]): string {
  return tokens
    .slice(0, 8)
    .map((token) => token.value)
    .join('、');
}
