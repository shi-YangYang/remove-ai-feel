import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'gpt-6.3-astra',
  family: 'chatgpt',
  apiModel: 'gpt-6.3-astra',
  provider: 'codex',
  defaultLanguage: 'en',
  promptVersion: '1.0.0',
  rules: [
    'Use Codex GPT-6.3 Astra low; edit only the supplied answers, never answer the questions again.',
    'Remove Markdown markers (**bold**, *italic*, # headings, bullets/numbered list prefixes, backticks), replace every em dash (—) and en dash (–) outside quotes with a comma, period or hyphen; keep numbers unchanged.',
    'Remove stock connectors and assistant boilerplate (however, therefore, moreover, in conclusion, it is important to note, hope this helps, let me know).',
    'Preserve every number, date, proper name, acronym, quoted span and conclusion; do not add facts, examples or opinions.',
  ],
  parameters: { temperature: 0.7, maxOutputTokens: 2048, reasoningEffort: 'low' },
});
