import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'gpt-6-luna',
  family: 'chatgpt',
  apiModel: 'gpt-6-luna',
  provider: 'opencode-go',
  defaultLanguage: 'en',
  promptVersion: '1.0.0',
  rules: ['Avoid assistant preambles, closing summaries and rule-of-three.'],
  parameters: { temperature: 0.7, maxOutputTokens: 2048 },
});
