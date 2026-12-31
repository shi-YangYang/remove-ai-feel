import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'deepseek-v4.1-flash-1214',
  family: 'deepseek',
  apiModel: 'deepseek-v4.1-flash-1214',
  provider: 'ali',
  defaultLanguage: 'zh',
  promptVersion: '1.1.0',
  rules: [
    'Do not draft, quote, preview, or rewrite the passage inside your reasoning. Write the complete edited text directly in the final response.',
    'Make a mechanical plain-text cleanup: remove Markdown symbols (# headings, **, *, backticks, table rules and list markers) and replace every em dash (—) or en dash (–) with a comma, period, or hyphen. Keep every word, point and fact in order; do not summarize, shorten, or change the ending.',
    'Do not think step by step and do not output any reasoning or draft; return only the complete edited passage. Never stop before the original ending.',
  ],
  parameters: { temperature: 0.9, maxOutputTokens: 4096 },
});
