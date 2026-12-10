/**
 * 规则表合并与按语言筛选。
 *
 * 中文规则与英文规则各自维护，`AI_TELL_RULES` 只是合并视图（顺序：中文在前、英文在后）。
 * 检测时按主导语言取规则：zh 只用中文规则、en 只用英文规则、mixed 两套都用。
 */

import type { AiTellRule, RuleLanguage, TextLanguage } from '../types.ts';
import { EN_AI_TELL_RULES } from './rules-en.ts';
import { ZH_AI_TELL_RULES } from './rules-zh.ts';

/** 全部规则（中文在前、英文在后，测试与评测按此顺序）。 */
export const AI_TELL_RULES: readonly AiTellRule[] = [...ZH_AI_TELL_RULES, ...EN_AI_TELL_RULES];

/** 按 id 索引全部规则（内部使用）。 */
const RULE_BY_ID: ReadonlyMap<string, AiTellRule> = new Map(
  AI_TELL_RULES.map((rule) => [rule.id, rule]),
);

/** 按 id 取规则；不存在时返回 undefined。 */
export function getAiTellRule(ruleId: string): AiTellRule | undefined {
  return RULE_BY_ID.get(ruleId);
}

/** 按语言分组后的规则视图（避免每次检测都过滤数组）。 */
const RULES_BY_LANGUAGE: Readonly<Record<RuleLanguage, readonly AiTellRule[]>> = {
  zh: ZH_AI_TELL_RULES,
  en: EN_AI_TELL_RULES,
};

/**
 * 取给定主导语言应参与扫描的规则。
 * mixed 表示无法判定主导语言，两套规则都参与，尽量减少漏报。
 */
export function rulesForLanguage(language: TextLanguage): readonly AiTellRule[] {
  if (language === 'mixed') return AI_TELL_RULES;
  return RULES_BY_LANGUAGE[language];
}

/** 规则是否适用于给定主导语言（供 lint 的场景规则组复用）。 */
export function ruleAppliesToLanguage(rule: AiTellRule, language: TextLanguage): boolean {
  return language === 'mixed' || rule.language === language;
}
