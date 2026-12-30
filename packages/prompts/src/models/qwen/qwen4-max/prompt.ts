import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'qwen4-max',
  family: 'qwen',
  apiModel: 'qwen4-max',
  provider: 'ali',
  defaultLanguage: 'zh',
  promptVersion: '1.0.0',
  rules: ['拆开长定语和抽象名词堆叠，但不删信息。'],
  parameters: { temperature: 0.7, maxOutputTokens: 2048 },
});
