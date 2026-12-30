import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'qwen3.8-max',
  family: 'qwen',
  apiModel: 'qwen3.8-max',
  provider: 'ali',
  defaultLanguage: 'zh',
  promptVersion: '1.0.0',
  rules: ['避免“具有重要意义/助力/赋能”等空泛评价。'],
  parameters: { temperature: 0.7, maxOutputTokens: 2048 },
});
