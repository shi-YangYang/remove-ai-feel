import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'deepseek-v4.1-flash-1017',
  family: 'deepseek',
  apiModel: 'deepseek-v4.1-flash-1017',
  provider: 'ali',
  defaultLanguage: 'zh',
  promptVersion: '1.0.0',
  rules: [
    'Do not draft, quote, preview, or rewrite the passage inside your reasoning. Write the complete edited text directly in the final response.',
    'Make a mechanical plain-text cleanup across the whole answer: remove every Markdown symbol (# headings, **, *, backticks, table rules, bullet and numbered-list markers) and replace every em dash (—) or en dash (–) with a comma, period, or hyphen. Keep every word, point, fact and list item in order; do not summarize, shorten, or change the ending.',
  ],
  parameters: { temperature: 0.9, maxOutputTokens: 2048 },
});
