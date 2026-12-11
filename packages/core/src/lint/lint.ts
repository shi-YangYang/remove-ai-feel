/**
 * 文本 lint：生成后检测，不达标触发一次重写（由 rewriter 管线 / CLI 消费）。
 *
 * - `lintSpeech`：单条文本检查超长、逗号过多、问句超限、AI 腔分数、场景规则组
 *   （客服腔 / 书面连接词 / 元评论 / 旁白 / 总结升华 / 否定平行 / 导览 / 格式装饰）、重复开头；
 * - `needsStyleRetry`：存在 error 级问题才需要重写（warn 仅记录）；
 * - `lintConversation`：逐句 lint + 批次结构检查（平均句长、重复开头、连接词单一、短句缺失等）。
 *
 * thought / long-form 场景适当放宽默认阈值：long-form 允许更多逗号、AI 腔上限更高；
 * thought 是碎念、逗号更随意，AI 腔上限略高。
 */

import type {
  ConversationLintOptions,
  ConversationLintResult,
  LintIssue,
  SpeechLintOptions,
  StyleScene,
  TextLanguage,
} from '../types.ts';
import { detectAiFlavor } from '../detect/detect.ts';
import { countLatinWords, detectLanguage } from '../detect/language.ts';
import { getAiTellRule, ruleAppliesToLanguage } from '../detect/rules.ts';
import { stripQuotedContent, visibleLength } from '../detect/text.ts';
import { splitSentences, sentenceOpening } from '../metrics/sentences.ts';
import { structureMetrics } from '../metrics/structure.ts';
import { countMatches } from '../shared/regex.ts';

/** 场景规则组：任一规则命中即报 error（规则 id 跨中文 / 英文）。 */
const SCENE_RULE_GROUPS: Readonly<Record<string, readonly string[]>> = {
  customer_service: [
    'service-tone',
    'en-assistant-preamble',
    'en-closing-offer',
    'en-assistant-tone',
  ],
  written_connector: ['written-connector', 'en-written-transition'],
  meta_commentary: ['meta-relationship', 'meta-ai', 'en-as-an-ai'],
  narrative: ['stage-direction', 'emotion-narration'],
  summary: ['summary-tone', 'elevation', 'en-in-conclusion'],
  negation_parallel: ['negation-parallel', 'en-not-just-but', 'en-not-about-it'],
  guide: ['guide-tone'],
  format_decor: ['markdown-decor', 'emoji', 'en-markdown', 'en-emoji', 'en-em-dash'],
};

/** 场景规则组的中文标签（写入 issue message，可直接拼进重写提示）。 */
const RULE_GROUP_LABELS: Readonly<Record<string, string>> = {
  customer_service: '客服腔 / 英文助手腔',
  written_connector: '书面连接词',
  meta_commentary: '元评论 / 关系评论',
  narrative: '旁白或动作描写',
  summary: '总结 / 升华腔',
  negation_parallel: '「不是…而是…」式否定平行',
  guide: '导览腔',
  format_decor: 'Markdown / emoji 装饰',
};

/** 判断某条规则在给定主导语言下是否命中（引号内内容已剥离）。 */
function ruleHitsForLanguage(text: string, ruleId: string, language: TextLanguage): boolean {
  const rule = getAiTellRule(ruleId);
  if (rule === undefined || !ruleAppliesToLanguage(rule, language)) return false;
  return countMatches(text, rule.pattern) > 0;
}

/** 统计句子列表中以问号结尾的句子数。 */
function countQuestions(sentences: readonly string[]): number {
  return sentences.filter((sentence) => /[？?]\s*$/u.test(sentence)).length;
}

/**
 * 单条文本 lint。
 *
 * 返回 issues 数组：error 触发一次重写，warn 仅记录。空文本返回 `empty` error。
 */
export function lintSpeech(text: string, options: SpeechLintOptions): LintIssue[] {
  const value = text.trim();
  if (value === '') {
    return [{ code: 'empty', severity: 'error', message: '内容为空' }];
  }

  const issues: LintIssue[] = [];
  const scene: StyleScene = options.scene ?? 'chat';
  const language: TextLanguage = options.language ?? detectLanguage(value);
  const isLongForm = scene === 'long-form';
  const isThought = scene === 'thought';

  const length = language === 'en' ? countLatinWords(value) : visibleLength(value);
  const lengthUnit = language === 'en' ? 'words' : '字';
  if (length > options.maxChars) {
    issues.push({
      code: 'too_long',
      severity: 'error',
      message: `太长（${length} ${lengthUnit}，上限 ${options.maxChars} ${lengthUnit}）`,
    });
  }

  // long-form 允许长句与更多逗号，thought 是碎念、逗号更随意：默认放宽；显式传入的选项优先。
  const defaultMaxCommas = isLongForm ? 6 : isThought ? 3 : 2;
  const maxCommas = options.maxCommas ?? defaultMaxCommas;
  const commas = countMatches(value, /[，,]/u);
  if (commas > maxCommas) {
    issues.push({
      code: 'too_many_commas',
      severity: 'error',
      message: `逗号太多（${commas} 个，上限 ${maxCommas} 个）`,
    });
  }

  const flavor = detectAiFlavor(value, { provider: options.provider, language });
  const defaultAiScoreLimit = isLongForm ? 75 : isThought ? 65 : 60;
  const aiScoreLimit = options.aiScoreLimit ?? defaultAiScoreLimit;
  if (flavor.score >= aiScoreLimit) {
    const top = flavor.hits
      .slice(0, 3)
      .map((hit) => hit.name)
      .join('、');
    issues.push({
      code: 'ai_flavor',
      severity: 'error',
      message: `AI 腔偏重（${flavor.score} 分${top === '' ? '' : `：${top}`}）`,
    });
  }

  const stripped = stripQuotedContent(value);
  for (const [code, ruleIds] of Object.entries(SCENE_RULE_GROUPS)) {
    const hit = ruleIds.some((ruleId) => ruleHitsForLanguage(stripped, ruleId, language));
    if (!hit) continue;
    issues.push({
      code,
      severity: 'error',
      message: `出现${RULE_GROUP_LABELS[code] ?? code}`,
    });
  }

  const sentences = splitSentences(stripped);

  // 单条文本内的重复开头：≥3 句且同一开头出现 ≥3 次。
  if (sentences.length >= 3) {
    const openingCounts = new Map<string, number>();
    for (const sentence of sentences) {
      const opening = sentenceOpening(sentence);
      if (opening === '') continue;
      openingCounts.set(opening, (openingCounts.get(opening) ?? 0) + 1);
    }
    for (const [opening, count] of openingCounts) {
      if (count >= 3) {
        issues.push({
          code: 'repeated_opening',
          severity: 'error',
          message: `多句用同一个开头（「${opening}」出现 ${count} 次）`,
        });
        break;
      }
    }
  }

  if (options.maxQuestions !== undefined) {
    const questionCount = countQuestions(sentences);
    if (questionCount > options.maxQuestions) {
      issues.push({
        code: 'too_many_questions',
        severity: 'error',
        message: `问句太多（${questionCount} 个，上限 ${options.maxQuestions} 个）`,
      });
    }
  }

  return issues;
}

/** 是否存在 error 级问题（warn 不触发重写）。 */
export function needsStyleRetry(issues: readonly LintIssue[]): boolean {
  return issues.some((issue) => issue.severity === 'error');
}

/**
 * 整段对话 / 多条文本 lint：逐句 lint + 批次结构检查。
 *
 * 批次检查的默认阈值随主导语言切换（英文按词：平均 22、短句 5 词），
 * 显式传入的选项优先。
 */
export function lintConversation(
  texts: readonly string[],
  options: ConversationLintOptions = {},
): ConversationLintResult {
  const language: TextLanguage = options.language ?? detectLanguage(texts.join('\n'));
  const isEnglish = language === 'en';
  const maxLineChars = options.maxLineChars ?? 60;
  const maxLineCommas = options.maxLineCommas ?? 2;
  const maxAvg = options.maxAvgChars ?? (isEnglish ? 22 : 18);
  const shortLineChars = options.shortLineChars ?? (isEnglish ? 5 : 8);
  const aiScoreLimit = options.aiScoreLimit ?? 70;

  const lineIssues = texts.map((text) =>
    lintSpeech(text, {
      maxChars: maxLineChars,
      maxCommas: maxLineCommas,
      aiScoreLimit,
      scene: 'chat',
      provider: options.provider,
      language,
    }),
  );

  const issues: LintIssue[] = [];
  for (const [index, list] of lineIssues.entries()) {
    for (const issue of list) {
      issues.push({ ...issue, message: `第 ${index + 1} 句：${issue.message}` });
    }
  }

  const metrics = structureMetrics(texts);
  const lengthUnit = isEnglish ? '词' : '字';

  if (texts.length > 0 && metrics.avgSentenceLength > maxAvg) {
    issues.push({
      code: 'batch_avg_too_long',
      severity: 'error',
      message: `整段平均句长 ${metrics.avgSentenceLength} ${lengthUnit}，超过 ${maxAvg} ${lengthUnit}`,
    });
  }
  if (
    texts.length >= 4 &&
    !texts.some((text) => lineLengthInUnits(text, isEnglish) <= shortLineChars)
  ) {
    issues.push({
      code: 'batch_no_short_line',
      severity: 'warn',
      message: `整段没有一句 ≤${shortLineChars} ${lengthUnit}`,
    });
  }
  // 过度碎片化只提示不重写：由提示词的正向约束拉回，避免为调结构增加重写成本。
  if (
    metrics.sentenceCount >= 3 &&
    metrics.avgSentenceLength > 0 &&
    metrics.avgSentenceLength < (isEnglish ? 8 : 9)
  ) {
    issues.push({
      code: 'batch_avg_too_short',
      severity: 'warn',
      message: `整段平均句长 ${metrics.avgSentenceLength} ${lengthUnit}，句子过于碎片化`,
    });
  }
  if (metrics.sentenceCount >= 4 && metrics.shortSentenceRatio > 0.45) {
    issues.push({
      code: 'batch_too_choppy',
      severity: 'warn',
      message: `短句占比 ${Math.round(metrics.shortSentenceRatio * 100)}%，碎片过多`,
    });
  }
  if (metrics.repeatOpeningRatio >= 0.5 && metrics.sentenceCount >= 4) {
    issues.push({
      code: 'batch_repeated_opening',
      severity: 'error',
      message: `多句用同一个开头（重复开头比例 ${Math.round(metrics.repeatOpeningRatio * 100)}%）`,
    });
  }
  if (metrics.connectorMonotony >= 0.75 && metrics.sentenceCount >= 4) {
    issues.push({
      code: 'batch_connector_monotony',
      severity: 'warn',
      message: '连接词使用过于单一',
    });
  }

  return { issues, lineIssues, metrics };
}

/** 单行长度：中文按可见字数，英文按词数。 */
function lineLengthInUnits(text: string, englishUnits: boolean): number {
  return englishUnits ? countLatinWords(text) : visibleLength(text);
}
