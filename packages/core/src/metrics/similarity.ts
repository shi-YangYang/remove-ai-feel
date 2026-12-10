/**
 * 文本相似度：字符二元组（char-bigram）余弦相似度与多组文本两两平均相似度。
 *
 * 用于度量不同角色 / 不同说话人的文风是否雷同：相似度越高，越像同一副「AI 腔」在说话。
 * 迁移自 agent-town `style.ts`，算法保持一致。
 */

/** 四舍五入到指定小数位。 */
function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** 规范化文本：去空白与标点 / 符号，只留汉字、字母、数字。 */
function normalizeForBigram(text: string): string {
  return Array.from(text.replace(/[\s\p{P}\p{S}]/gu, '')).join('');
}

/** 统计字符二元组频次。 */
function bigramCounts(text: string): Map<string, number> {
  const chars = Array.from(normalizeForBigram(text));
  const counts = new Map<string, number>();
  for (let index = 0; index + 1 < chars.length; index += 1) {
    const bigram = `${chars[index]}${chars[index + 1]}`;
    counts.set(bigram, (counts.get(bigram) ?? 0) + 1);
  }
  return counts;
}

/** 两段文本的 char-bigram 余弦相似度（0–1；任一方无二元组时为 0）。 */
export function charBigramCosine(a: string, b: string): number {
  const left = bigramCounts(a);
  const right = bigramCounts(b);
  if (left.size === 0 || right.size === 0) return 0;

  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (const count of left.values()) leftNorm += count * count;
  for (const count of right.values()) rightNorm += count * count;
  for (const [bigram, count] of left) {
    const other = right.get(bigram);
    if (other !== undefined) dot += count * other;
  }
  const denominator = Math.sqrt(leftNorm) * Math.sqrt(rightNorm);
  return denominator === 0 ? 0 : dot / denominator;
}

/**
 * 多组文本的两两平均相似度：每组文本先拼成一段，再对所有组对求平均。
 * 少于 2 组时返回 0（只有一个角色 / 无对比文本时无法度量）。
 */
export function averagePairwiseSimilarity(groups: readonly (readonly string[])[]): number {
  if (groups.length < 2) return 0;
  const joined = groups.map((texts) => texts.join('\n'));
  let total = 0;
  let pairs = 0;
  for (let i = 0; i < joined.length; i += 1) {
    for (let j = i + 1; j < joined.length; j += 1) {
      total += charBigramCosine(joined[i] ?? '', joined[j] ?? '');
      pairs += 1;
    }
  }
  return pairs === 0 ? 0 : roundTo(total / pairs, 4);
}
