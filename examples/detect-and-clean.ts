/**
 * 示例：离线检测 + 清洗（不需要 API 密钥、不联网）。
 *
 * 运行：node examples/detect-and-clean.ts
 */

import {
  cleanOutbound,
  detectAiFlavor,
  evaluateStyleTargets,
  lintSpeech,
  structureMetrics,
} from '@remove-ai-feel/core';

const samples = [
  '嗯 行 那就这么定',
  '首先，我们需要明确目标；其次，拆解步骤；最后，总结经验。',
  '总的来说，这是一段充满温度的对话，希望对你有所帮助。',
  '不是因为你不够努力，而是因为方法不对。',
];

for (const text of samples) {
  const flavor = detectAiFlavor(text, { provider: 'deepseek' });
  const issues = lintSpeech(text, { maxChars: 120, provider: 'deepseek' });
  console.log(`\n原文：${text}`);
  console.log(`判定：${flavor.verdict}（${flavor.score} 分）`);
  if (flavor.hits.length > 0) {
    console.log(`命中：${flavor.hits.map((hit) => hit.name).join('、')}`);
  }
  if (issues.length > 0) {
    console.log(`lint：${issues.map((issue) => `${issue.code}(${issue.severity})`).join('、')}`);
  }
  const cleaned = cleanOutbound(text);
  if (cleaned !== text) {
    console.log(`清洗：${cleaned}`);
  }
}

const metrics = structureMetrics(samples);
const targets = evaluateStyleTargets(metrics, 0);
console.log('\n结构指标：', {
  avgSentenceLength: metrics.avgSentenceLength,
  shortSentenceRatio: metrics.shortSentenceRatio,
  commasPerKilo: metrics.commasPerKilo,
  questionRatio: metrics.questionRatio,
});
console.log(
  '目标对照：',
  targets.checks.map((check) => `${check.label}=${check.passed ? 'PASS' : 'FAIL'}`).join('，'),
);
