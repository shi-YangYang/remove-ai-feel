import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'deepseek-v4-pro',
  family: 'deepseek',
  apiModel: 'deepseek-v4-pro',
  provider: 'ali',
  defaultLanguage: 'zh',
  promptVersion: '1.0.0',
  rules: [
    'Do not draft, quote, preview, or rewrite the passage inside your reasoning, and spend at most 100 tokens thinking. Write the complete edited text directly in the final response.',
    'Mechanical cleanup only: remove Markdown symbols (# headings, **, *, backticks, table rules and list markers) and replace every em dash (—) or en dash (–) with a comma, period, or hyphen. Keep every word, point and fact in order; change nothing else.',
  ],
  parameters: { temperature: 0.7, maxOutputTokens: 2048 },
});
