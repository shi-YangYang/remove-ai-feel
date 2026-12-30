import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'gpt-5.6-luna',
  family: 'chatgpt',
  apiModel: 'gpt-5.6-luna',
  provider: 'opencode-go',
  defaultLanguage: 'en',
  promptVersion: '1.0.0',
  rules: ['Keep technical terms; avoid written connectors and generic praise.'],
  parameters: { temperature: 0.7, maxOutputTokens: 2048 },
});
