/**
 * 句子切分与句长 / 开头统计工具。
 *
 * 兼容中英句末标点（。！？!?… 与英文 `.` + 空白）与换行；句长单位由调用方决定：
 * - 中文：可见字符数（去空白与标点符号）；
 * - 英文：词数（连续字母 / 数字算一个词）。
 */

/** 拉丁词匹配：连续字母 / 数字算一个词（允许内部撇号，如 don't）。 */
const WORD_PATTERN = /[A-Za-z0-9]+(?:['’][A-Za-z0-9]+)*/gu;

/**
 * 切分句子。
 *
 * - 中文 / 英文句末标点后切分（英文 `.` 需后跟空白，避免切开小数与缩写）；
 * - 换行也作为切分点；
 * - 保留句末标点（便于判断问句），过滤空白句。
 */
export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[。！？!?…])|(?<=\.)\s+|\n/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence !== '');
}

/** 句子的可见字数：去空白与标点 / 符号后的字符数（中文句长口径）。 */
export function sentenceVisibleLength(sentence: string): number {
  return Array.from(sentence.replace(/[\s\p{P}\p{S}]/gu, '')).length;
}

/** 句子开头两个可见字符（重复开头检测，中文口径）。 */
export function sentenceOpening(sentence: string): string {
  const visible = Array.from(sentence.replace(/[\s\p{P}\p{S}]/gu, ''));
  return visible.slice(0, 2).join('');
}

/** 统计文本中的拉丁词数（英文句长 / 指标分母口径）。 */
export function countWords(text: string): number {
  return (text.match(WORD_PATTERN) ?? []).length;
}

/** 英文句子开头两个词（小写，重复开头检测）。 */
export function sentenceOpeningWords(sentence: string): string {
  const words = sentence.match(WORD_PATTERN) ?? [];
  return words.slice(0, 2).join(' ').toLowerCase();
}
