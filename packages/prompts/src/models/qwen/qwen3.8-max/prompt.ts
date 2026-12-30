import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'qwen3.8-max',
  family: 'qwen',
  apiModel: 'qwen3.8-max',
  provider: 'ali',
  defaultLanguage: 'zh',
  promptVersion: '1.0.0',
  rules: [
    'You MUST clear every listed tell below — do not return the original unchanged if any appear. Do not draft the answer or count characters in your reasoning. Think briefly (under 100 words), then output the complete edited text.',
    'Edit in place with minimal changes: remove all Markdown bold `**`, leading `#` heading markers, backticks, line-start `- `/`* `/`+ ` bullets (use `• `), line-start numbered markers (use `(1) `), emoji, and every `—` or `–` (use a comma or hyphen). Replace clichés and connectors: leverage/leveraged→use/debt-funded, robust→strong, crucial/pivotal/vital/essential→important, furthermore/moreover/additionally/in addition→also, however/nevertheless→but, therefore/thus/consequently→so, in conclusion/in summary/ultimately→in the end or so, overall (any use, e.g. "overall texture")→mostly/general/whole, firstly/secondly/lastly→first/second/last; delete boilerplate (Certainly/Sure/Of course, Great/Good question, I hope this helps, Let me know if..., Feel free to..., As an AI..., To answer your question); rewrite "not just/only X but (also) Y" as "X and Y". Copy all other words verbatim.',
    'Keep every number, percentage, date, quoted phrase with its quotes, proper name, ALL-CAPS acronym, unit, example, caveat, table row, pipe `|`, blockquote `>`, single `*` italics, and final sentence; never add or import facts from the Question and never omit or condense any content. Output only the final text.',
  ],
  parameters: { temperature: 0.7, maxOutputTokens: 2048 },
});
