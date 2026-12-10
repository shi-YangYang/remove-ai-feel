/**
 * `@remove-ai-feel/core` 公共入口。
 *
 * 只导出 plan.md「公共接口契约」中的公共类型与函数 / 常量；内部实现文件（规则分组、
 * 正则工具等）不被其他包直接引用。
 */

// 冻结的公共类型契约。
export * from './types.ts';

// 常量。
export { PROVIDER_IDS, STYLE_SCENES, TEXT_LANGUAGES } from './constants.ts';

// AI 腔检测。
export { ZH_AI_TELL_RULES } from './detect/rules-zh.ts';
export { EN_AI_TELL_RULES } from './detect/rules-en.ts';
export { AI_TELL_RULES } from './detect/rules.ts';
export { detectLanguage } from './detect/language.ts';
export { stripQuotedContent, visibleLength } from './detect/text.ts';
export { detectAiFlavor } from './detect/detect.ts';

// 出站清洗。
export { cleanOutbound } from './clean/clean.ts';

// 结构指标 / 相似度 / 评分与目标对照。
export { splitSentences } from './metrics/sentences.ts';
export { structureMetrics } from './metrics/structure.ts';
export { charBigramCosine, averagePairwiseSimilarity } from './metrics/similarity.ts';
export { STYLE_PROFILES, getStyleProfile } from './profiles.ts';
export { styleScore, evaluateStyleTargets } from './metrics/score.ts';

// lint。
export { lintSpeech, needsStyleRetry, lintConversation } from './lint/lint.ts';
