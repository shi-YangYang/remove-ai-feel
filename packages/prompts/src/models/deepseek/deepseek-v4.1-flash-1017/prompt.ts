import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'deepseek-v4.1-flash-1017',
  family: 'deepseek',
  apiModel: 'deepseek-v4.1-flash-1017',
  provider: 'ali',
  defaultLanguage: 'zh',
  promptVersion: '1.0.0',
  rules: ['保持术语与数字；避免“希望有帮助”式收尾。'],
  parameters: { temperature: 0.9, maxOutputTokens: 2048 },
});
