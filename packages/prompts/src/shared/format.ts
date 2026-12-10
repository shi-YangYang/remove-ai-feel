/**
 * 提示词文本拼装工具（跨提供方共享）。
 *
 * 两个提供方的提示词包共用这些「怎么把片段拼成提示词」的函数，
 * 但契约内容、反模式清单与场景写法规则各自维护，避免变成一份万能提示词。
 */

import type { LintIssue } from '@remove-ai-feel/core';
import type { PromptConstraints, PromptLanguage } from '../types.ts';

/** 拼装提示词片段：跳过空片段，用空行分隔。 */
export function joinSections(parts: readonly (string | false | null | undefined)[]): string {
  return parts
    .filter((part): part is string => typeof part === 'string' && part.trim() !== '')
    .join('\n\n');
}

/** 渲染编号列表（1. 2. 3. …）。 */
export function renderNumbered(items: readonly string[]): string {
  return items.map((item, index) => `${index + 1}. ${item}`).join('\n');
}

/** 渲染短横线列表。 */
export function renderBulletList(items: readonly string[]): string {
  return items.map((item) => `- ${item}`).join('\n');
}

/** 语言指令：提示词语言即目标输出语言。 */
export function renderLanguageDirective(language: PromptLanguage): string {
  return language === 'zh' ? '用简体中文写出下面这段文字。' : 'Write the text below in English.';
}

/** 约束摘要使用的数值集合（resolveConstraints 的结果可直接传入）。 */
export type ConstraintNumbers = Required<
  Pick<PromptConstraints, 'maxChars' | 'maxSentences' | 'maxCommas' | 'noMarkdown'>
> &
  Pick<PromptConstraints, 'minSentences' | 'maxQuestions' | 'allowQuestions'>;

/** 问句约束描述；无约束时返回 undefined。 */
function questionRule(
  constraints: ConstraintNumbers,
  language: PromptLanguage,
): string | undefined {
  if (constraints.allowQuestions === false || constraints.maxQuestions === 0) {
    return language === 'zh' ? '不要提问' : 'ask no questions';
  }
  if (constraints.maxQuestions !== undefined) {
    return language === 'zh'
      ? `最多 ${constraints.maxQuestions} 句问句`
      : `at most ${constraints.maxQuestions} ${
          constraints.maxQuestions === 1 ? 'question' : 'questions'
        }`;
  }
  return undefined;
}

/**
 * 渲染场景数值约束摘要。
 * 中文提示词按「字」计目标长度，英文提示词按「词」计。
 */
export function renderConstraintSummary(
  constraints: ConstraintNumbers,
  language: PromptLanguage,
): string {
  const question = questionRule(constraints, language);

  if (language === 'zh') {
    const parts = [
      `不超过 ${constraints.maxChars} 字`,
      `最多 ${constraints.maxSentences} 句`,
      `每句最多 ${constraints.maxCommas} 个逗号`,
    ];
    if (constraints.minSentences !== undefined) {
      parts.push(`至少 ${constraints.minSentences} 句`);
    }
    if (question !== undefined) parts.push(question);
    const formatRule = constraints.noMarkdown
      ? '不用 Markdown / emoji / 分点 / 加粗'
      : '允许分段和句末句号，但不用标题、分点、加粗';
    return `目标：${parts.join('、')}；${formatRule}`;
  }

  const parts = [
    `no more than ${constraints.maxChars} words`,
    `no more than ${constraints.maxSentences} sentences`,
    `at most ${constraints.maxCommas} commas per sentence`,
  ];
  if (constraints.minSentences !== undefined) {
    parts.push(`at least ${constraints.minSentences} sentences`);
  }
  if (question !== undefined) parts.push(question);
  const formatRule = constraints.noMarkdown
    ? 'no Markdown, emoji, bullet lists or bold'
    : 'paragraph breaks and periods allowed, but no headings, bullet lists or bold';
  return `Target: ${parts.join(', ')}; ${formatRule}`;
}

/**
 * 渲染 few-shot 人类样句：只给节奏参照，明确要求不照抄内容。
 * 最多取 3 条，空行自动跳过。
 */
export function renderSampleLines(
  lines: readonly string[] | undefined,
  language: PromptLanguage,
): string {
  const samples = (lines ?? [])
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .slice(0, 3);
  if (samples.length === 0) return '';

  const header =
    language === 'zh'
      ? '【人类样句（只学节奏和断句，不照抄内容）】'
      : '[Human samples (copy the rhythm and line breaks, not the words)]';
  const body = samples
    .map((line, index) =>
      language === 'zh' ? `${index + 1}. 「${line}」` : `${index + 1}. "${line}"`,
    )
    .join('\n');
  return `${header}\n${body}`;
}

/** 重写问题清单的最大条数（避免长清单稀释注意力）。 */
export const MAX_REWRITE_ISSUES = 8;

function severityRank(issue: LintIssue): number {
  return issue.severity === 'error' ? 0 : 1;
}

/**
 * 渲染「第 n 轮未通过：…」问题清单（最多 8 条，error 优先，保持原顺序）。
 * `attempt` 是即将进行的尝试次数（2 起表示第一次重写），清单里的轮次 = attempt - 1。
 */
export function renderIssuesBlock(
  issues: readonly LintIssue[],
  language: PromptLanguage,
  attempt: number,
): string {
  const round = Math.max(1, attempt - 1);
  const header = language === 'zh' ? '【上一轮未通过的问题】' : '[Issues flagged last round]';

  const ordered = issues
    .map((issue, index) => ({ issue, index }))
    .sort((a, b) => severityRank(a.issue) - severityRank(b.issue) || a.index - b.index)
    .slice(0, MAX_REWRITE_ISSUES)
    .map((entry) => entry.issue);

  if (ordered.length === 0) {
    const fallback =
      language === 'zh'
        ? '- 上一轮没有返回具体问题，但仍要按契约自查并重写。'
        : '- No specific issues were returned last round; still rewrite against the contract.';
    return `${header}\n${fallback}`;
  }

  const lines = ordered.map((issue) =>
    language === 'zh'
      ? `- 第 ${round} 轮未通过：${issue.message}（${issue.code}）`
      : `- Round ${round} check failed: ${issue.message} [${issue.code}]`,
  );
  return [header, ...lines].join('\n');
}

/** 一条反模式（提供方各自维护内容，共享渲染）。 */
export interface AntiPattern {
  /** 稳定 id，与 core 检测规则 / 文档对应。 */
  id: string;
  /** 短标签（写入提示词）。 */
  label: string;
  /** 一句话说明这类 AI 腔长什么样。 */
  description: string;
  /** 典型词 / 句式，帮助模型识别。 */
  examples: readonly string[];
}

/** 渲染反模式清单。 */
export function renderAntiPatterns(
  patterns: readonly AntiPattern[],
  language: PromptLanguage,
): string {
  const header =
    language === 'zh'
      ? '【反模式清单（出现就会被代码判为 AI 腔）】'
      : '[Anti-patterns (the checker flags these)]';
  const lines = patterns.map((pattern) => {
    const examples =
      pattern.examples.length === 0
        ? ''
        : language === 'zh'
          ? `，例如「${pattern.examples.join('」「')}」`
          : `, e.g. "${pattern.examples.join('", "')}"`;
    const separator = language === 'zh' ? '：' : ': ';
    return `- ${pattern.label}${separator}${pattern.description}${examples}`;
  });
  return [header, ...lines].join('\n');
}

/** 渲染话题 / 上下文小节；缺省返回空片段。 */
export function renderTopicBlock(topic: string | undefined, language: PromptLanguage): string {
  const value = topic?.trim() ?? '';
  if (value === '') return '';
  return language === 'zh' ? `【要写什么】\n${value}` : `[What to write]\n${value}`;
}

/** 渲染人设 / 声音小节；缺省返回空片段。 */
export function renderPersonaBlock(persona: string | undefined, language: PromptLanguage): string {
  const value = persona?.trim() ?? '';
  if (value === '') return '';
  return language === 'zh' ? `【说话的人设 / 声音】\n${value}` : `[Persona and voice]\n${value}`;
}

/** 渲染受众小节；缺省返回空片段。 */
export function renderAudienceBlock(
  audience: string | undefined,
  language: PromptLanguage,
): string {
  const value = audience?.trim() ?? '';
  if (value === '') return '';
  return language === 'zh' ? `【说给谁听】\n${value}` : `[Audience]\n${value}`;
}

/** 渲染额外要求小节；缺省返回空片段。 */
export function renderExtraInstructionsBlock(
  extraInstructions: string | undefined,
  language: PromptLanguage,
): string {
  const value = extraInstructions?.trim() ?? '';
  if (value === '') return '';
  return language === 'zh' ? `【额外要求】\n${value}` : `[Extra requirements]\n${value}`;
}
