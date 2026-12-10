/**
 * 示例：预览 DeepSeek / ChatGPT 的提示词包与参数（不需要 API 密钥、不联网）。
 *
 * 运行：node examples/prompt-preview.ts
 */

import { buildHumanizePrompt, listPromptPacks } from '@remove-ai-feel/prompts';

const packs = listPromptPacks();
console.log('提示词包：');
for (const pack of packs) {
  console.log(
    `- ${pack.provider} (${pack.label}) v${pack.version}，默认语言 ${pack.defaultLanguage}，支持 ${pack.languages.join(' / ')}`,
  );
}

for (const provider of ['deepseek', 'chatgpt'] as const) {
  const prompt = buildHumanizePrompt({
    provider,
    scene: 'chat',
    language: provider === 'deepseek' ? 'zh' : 'en',
    topic: provider === 'deepseek' ? '回复朋友约饭' : 'reply to a friend about dinner',
    persona:
      provider === 'deepseek' ? '说话短、有点懒，不解释' : 'short, a bit lazy, no explanations',
    sampleLines:
      provider === 'deepseek'
        ? ['行 那明天下午', '我看看啊']
        : ['yeah, tomorrow afternoon', 'let me see'],
  });

  console.log(`\n=== ${provider} / ${prompt.scene} / ${prompt.language} ===`);
  console.log(`packVersion：${prompt.packVersion}`);
  console.log(`parameters：${JSON.stringify(prompt.parameters)}`);
  console.log(`system（前 400 字）：\n${prompt.system.slice(0, 400)}…`);
  console.log(`user：\n${prompt.user}`);
}
