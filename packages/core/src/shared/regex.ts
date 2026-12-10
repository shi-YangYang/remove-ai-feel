/**
 * 内部正则工具（不对外导出）：规则扫描、命中计数与示例提取。
 *
 * 规则表里的 `pattern` 是不带 `g` 的正则（可复用、无 `lastIndex` 副作用）；
 * 扫描时在这里构造全局副本，避免反复修改共享正则状态。
 */

/** 返回正则的全局版本（保留原有 flags，不修改传入的正则对象）。 */
export function toGlobalPattern(pattern: RegExp): RegExp {
  return new RegExp(
    pattern.source,
    pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`,
  );
}

/** 统计文本中正则的命中次数。 */
export function countMatches(text: string, pattern: RegExp): number {
  return (text.match(toGlobalPattern(pattern)) ?? []).length;
}

/** 提取匹配片段作为命中示例（最多 `limit` 条，超长截断到 `maxLength`）。 */
export function matchExamples(text: string, pattern: RegExp, limit = 2, maxLength = 24): string[] {
  const matches = text.match(toGlobalPattern(pattern)) ?? [];
  return matches
    .slice(0, limit)
    .map((match) => (match.length > maxLength ? `${match.slice(0, maxLength)}…` : match));
}
