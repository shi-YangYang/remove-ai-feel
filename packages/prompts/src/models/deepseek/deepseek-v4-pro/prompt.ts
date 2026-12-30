import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'deepseek-v4-pro',
  family: 'deepseek',
  apiModel: 'deepseek-v4-pro',
  provider: 'ali',
  defaultLanguage: 'zh',
  promptVersion: '1.0.0',
  rules: ['更严格保留技术细节和因果；不要扩写。'],
  parameters: { temperature: 0.7, maxOutputTokens: 2048 },
});
