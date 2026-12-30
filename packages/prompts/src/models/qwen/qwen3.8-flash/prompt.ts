import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'qwen3.8-flash',
  family: 'qwen',
  apiModel: 'qwen3.8-flash',
  provider: 'ali',
  defaultLanguage: 'zh',
  promptVersion: '1.0.0',
  rules: ['保持短句节奏，不整段重写。'],
  parameters: { temperature: 0.7, maxOutputTokens: 2048 },
});
