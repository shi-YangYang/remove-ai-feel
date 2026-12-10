/**
 * 文本语言判定：按汉字数与拉丁词数占比判断主导语言。
 *
 * 规则（与 plan.md 一致）：
 * - 汉字数 ≥ 拉丁词数 × 2 → zh；
 * - 拉丁词数 ≥ 汉字数 × 2 → en；
 * - 否则为 mixed（中英混排，两套规则同时生效）。
 *
 * 判定前剥离成对引号内容（引号内不计），与规则扫描口径保持一致。
 */

import type { TextLanguage } from '../types.ts';
import { stripQuotedContent } from './text.ts';

/** 匹配汉字（CJK 统一表意文字基本区）。 */
const HAN_PATTERN = /[\u4e00-\u9fff]/gu;

/** 匹配拉丁词：连续字母 / 数字算一个词（允许内部撇号，如 don't）。 */
const LATIN_WORD_PATTERN = /[A-Za-z0-9]+(?:['’][A-Za-z0-9]+)*/gu;

/** 统计汉字数量。 */
export function countHanChars(text: string): number {
  return (text.match(HAN_PATTERN) ?? []).length;
}

/** 统计拉丁词数量（数字串也算一个词）。 */
export function countLatinWords(text: string): number {
  return (text.match(LATIN_WORD_PATTERN) ?? []).length;
}

/** 判定文本主语言（引号内内容不参与统计）。 */
export function detectLanguage(text: string): TextLanguage {
  const stripped = stripQuotedContent(text);
  const hanChars = countHanChars(stripped);
  const latinWords = countLatinWords(stripped);
  if (hanChars >= latinWords * 2) return 'zh';
  if (latinWords >= hanChars * 2) return 'en';
  return 'mixed';
}
