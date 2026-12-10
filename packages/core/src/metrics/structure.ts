/**
 * 结构指标：句长 / 短句率 / 标点密度 / 问句率 / 语气词 / 重复开头 / 连接词单一 /
 * 破折号 / 列表与加粗占比。
 *
 * 单位随主导语言切换（plan.md 已确认）：
 * - 中文：句长按可见字、逗号 / 句号 / 问句 / 语气词分母为千汉字；
 * - 英文：句长按词、逗号 / 句号 / 问句分母为千词；
 * - mixed（中英混排）：无主导语言，按字符口径（与中文一致）统计；
 * - 破折号 / 列表 / 加粗按千字符或行占比统计，中英通用。
 */

import type { StructureMetrics, TextLanguage } from '../types.ts';
import { countHanChars, countLatinWords, detectLanguage } from '../detect/language.ts';
import { visibleLength } from '../detect/text.ts';
import { countMatches } from '../shared/regex.ts';
import {
  countWords,
  sentenceOpening,
  sentenceOpeningWords,
  sentenceVisibleLength,
  splitSentences,
} from './sentences.ts';

/** 中文短句阈值（字）。 */
const SHORT_SENTENCE_CHARS = 6;

/** 英文短句阈值（词）。 */
const SHORT_SENTENCE_WORDS = 5;

/** 语气词（口语人味信号，每千汉字）。 */
const PARTICLE_PATTERN = /[啊呀吧呢嘛哦噢喔啦咯呗嗯唉哎诶欸哈嘿呵咦哇呜嗷嘞哩呐]/gu;

/** 中文书面连接词（连接词单一比例用）。 */
const ZH_WRITTEN_CONNECTORS: readonly string[] = [
  '首先',
  '其次',
  '再次',
  '此外',
  '总之',
  '综上',
  '总而言之',
  '由此可见',
  '因此',
  '然而',
  '与此同时',
  '值得注意的是',
  '换句话说',
];

/** 英文书面连接词（连接词单一比例用）。 */
const EN_WRITTEN_CONNECTORS: readonly string[] = [
  'furthermore',
  'moreover',
  'additionally',
  'in addition',
  'therefore',
  'thus',
  'consequently',
  'nevertheless',
  'nonetheless',
  'however',
  'firstly',
  'secondly',
  'thirdly',
  'lastly',
  'in conclusion',
  'overall',
];

/** Markdown 列表行（含编号列表）。 */
const BULLET_LINE_PATTERN = /^\s*(?:[-*+•]\s+|\d{1,2}[.)]\s+)/u;

/** 加粗标记（`**x**` / `__x__`）。 */
const BOLD_PATTERN = /\*\*[^*\n]+\*\*|__[^_\n]+__/u;

/** 破折号（含 em dash 与 en dash）。 */
const EM_DASH_PATTERN = /——|—|–/gu;

/** 四舍五入到指定小数位。 */
function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** 转义正则特殊字符（连接词是常量字符串，这里仍防御性处理）。 */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/** 一组文本的结构指标（空语料返回全零，不抛错）。 */
export function structureMetrics(texts: readonly string[]): StructureMetrics {
  const language: TextLanguage = detectLanguage(texts.join('\n'));
  const englishUnits = language === 'en';

  let totalChars = 0;
  let hanChars = 0;
  let latinWords = 0;
  let commaCount = 0;
  let periodCount = 0;
  let particleCount = 0;
  let emDashCount = 0;
  let nonEmptyLines = 0;
  let bulletLines = 0;
  let boldLines = 0;
  let questionCount = 0;

  const sentenceLengths: number[] = [];
  const openings: string[] = [];

  for (const rawText of texts) {
    const value = rawText.trim();
    if (value === '') continue;
    totalChars += visibleLength(value);
    hanChars += countHanChars(value);
    latinWords += countLatinWords(value);
    commaCount += countMatches(value, /[，,]/u);
    periodCount += countMatches(value, /[。.]/u);
    emDashCount += countMatches(value, EM_DASH_PATTERN);
    if (!englishUnits) particleCount += countMatches(value, PARTICLE_PATTERN);

    for (const line of value.split('\n')) {
      const trimmedLine = line.trim();
      if (trimmedLine === '') continue;
      nonEmptyLines += 1;
      if (BULLET_LINE_PATTERN.test(trimmedLine)) bulletLines += 1;
      if (BOLD_PATTERN.test(trimmedLine)) boldLines += 1;
    }

    for (const sentence of splitSentences(value)) {
      const length = englishUnits ? countWords(sentence) : sentenceVisibleLength(sentence);
      if (length === 0) continue;
      sentenceLengths.push(length);
      const opening = englishUnits ? sentenceOpeningWords(sentence) : sentenceOpening(sentence);
      if (opening !== '') openings.push(opening);
      if (/[？?]\s*$/u.test(sentence)) questionCount += 1;
    }
  }

  const sentenceCount = sentenceLengths.length;
  const avg =
    sentenceCount === 0
      ? 0
      : sentenceLengths.reduce((sum, length) => sum + length, 0) / sentenceCount;
  const variance =
    sentenceCount === 0
      ? 0
      : sentenceLengths.reduce((sum, length) => sum + (length - avg) ** 2, 0) / sentenceCount;

  const openingCounts = new Map<string, number>();
  for (const opening of openings) {
    openingCounts.set(opening, (openingCounts.get(opening) ?? 0) + 1);
  }
  const repeatedOpenings = openings.filter(
    (opening) => (openingCounts.get(opening) ?? 0) >= 2,
  ).length;

  const connectors = englishUnits ? EN_WRITTEN_CONNECTORS : ZH_WRITTEN_CONNECTORS;
  let connectorTotal = 0;
  let maxConnector = 0;
  for (const connector of connectors) {
    const pattern = new RegExp(escapeRegExp(connector), englishUnits ? 'giu' : 'gu');
    let count = 0;
    for (const text of texts) count += countMatches(text, pattern);
    if (count === 0) continue;
    connectorTotal += count;
    maxConnector = Math.max(maxConnector, count);
  }

  const shortSentenceLimit = englishUnits ? SHORT_SENTENCE_WORDS : SHORT_SENTENCE_CHARS;
  const shortCount = sentenceLengths.filter((length) => length <= shortSentenceLimit).length;
  const denominator = englishUnits ? latinWords : hanChars;
  const perKilo = (count: number): number =>
    denominator === 0 ? 0 : roundTo((count / denominator) * 1000, 2);

  return {
    messages: texts.length,
    language,
    totalChars,
    hanChars,
    latinWords,
    sentenceCount,
    avgSentenceLength: roundTo(avg, 2),
    sentenceLengthStdDev: roundTo(Math.sqrt(variance), 2),
    shortSentenceRatio: sentenceCount === 0 ? 0 : roundTo(shortCount / sentenceCount, 4),
    commasPerKilo: perKilo(commaCount),
    periodsPerKilo: perKilo(periodCount),
    questionRatio: sentenceCount === 0 ? 0 : roundTo(questionCount / sentenceCount, 4),
    particlesPerKilo: englishUnits ? 0 : perKilo(particleCount),
    repeatOpeningRatio: openings.length === 0 ? 0 : roundTo(repeatedOpenings / openings.length, 4),
    connectorMonotony: connectorTotal === 0 ? 0 : roundTo(maxConnector / connectorTotal, 4),
    emDashPerKilo: totalChars === 0 ? 0 : roundTo((emDashCount / totalChars) * 1000, 2),
    bulletRatio: nonEmptyLines === 0 ? 0 : roundTo(bulletLines / nonEmptyLines, 4),
    boldRatio: nonEmptyLines === 0 ? 0 : roundTo(boldLines / nonEmptyLines, 4),
  };
}
