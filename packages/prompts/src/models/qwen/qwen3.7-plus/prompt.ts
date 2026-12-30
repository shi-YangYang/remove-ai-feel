import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'qwen3.7-plus',
  family: 'qwen',
  apiModel: 'qwen3.7-plus',
  provider: 'ali',
  defaultLanguage: 'zh',
  promptVersion: '1.0.0',
  rules: ['保留问答中的数字、专名和结论。'],
  parameters: { temperature: 0.7, maxOutputTokens: 2048 },
});
