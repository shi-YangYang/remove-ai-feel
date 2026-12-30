import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'deepseek-v4.1-flash-1214',
  family: 'deepseek',
  apiModel: 'deepseek-v4.1-flash-1214',
  provider: 'ali',
  defaultLanguage: 'zh',
  promptVersion: '1.0.0',
  rules: ['不改技术术语、数字和结论；避免客服腔。'],
  parameters: { temperature: 0.9, maxOutputTokens: 2048 },
});
