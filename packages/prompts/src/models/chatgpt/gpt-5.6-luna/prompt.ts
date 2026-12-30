import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'gpt-5.6-luna',
  family: 'chatgpt',
  apiModel: 'gpt-5.6-luna',
  provider: 'opencode-go',
  defaultLanguage: 'en',
  promptVersion: '1.12.0',
  rules: [
    'Treat Markdown and punctuation decoration as AI tone and fix all of it: remove **bold** and *italic* markers, # heading markers, bullet/numbered-list markers, backticks and emoji; keep > blockquote markers, existing quotation marks and ordinary punctuation as they are, and never add quotation marks that are not in the original. If any **bold**, # heading, bullet or numbered line appears, do not return the input unchanged or change only one word.',
    'Never leave — or – in the output: replace — with a comma, colon, period or parentheses; rewrite every – range with "to" (8–15 -> 8 to 15, 400–800 -> 400 to 800) and other – as a comma or colon. The numbers stay identical; only the dash changes. Before finishing, re-scan the whole answer and fix any leftover —, –, **, *, `, # or list marker.',
    'Remove every stock English connector and phrase: however, moreover, additionally, furthermore, therefore, thus, consequently, nevertheless, nonetheless, in addition, on the other hand, as a result, firstly, secondly, thirdly, lastly, overall, ultimately, in summary, in conclusion, to sum up, all in all, at the end of the day, the bottom line is, it is important to note, generally speaking, there are several ways, may vary depending. Reword or drop them and never introduce any of them; do not add claims and keep within 90–110% of the original length.',
    'Write plain paragraphs in the original order: join bare list fragments with commas or "and". If a numbered list is flattened, keep its numbers inline as (1), (2), never drop them: "1. First point" becomes "(1) First point". Keep technical terms and avoid generic praise, assistant preambles and closing summaries.',
    'Do not add parentheses or new punctuation; copy every quoted span verbatim (never move a comma or period inside a closing quote) and never wrap bold, blockquoted or plain text in quotation marks. Where a dash touches a closing quote, just delete the dash: “the best option”—now -> “the best option” now. Keep #1 labels, every number (only dashes change), name and technical term exact.',
    'Never echo the question or add Question:/Answer: labels; output only the edited answer.',
    'Keep 90–110% of the original length and every detail, example and conclusion; never summarize or truncate; do not introduce new markdown, dashes, stock connectors, hype words or rule-of-three -ing lists.',
    'Final check before returning: scan the whole answer and fix any leftover **, *, #, `, — or –, line-start bullet/numbering, or listed connector. An answer identical to the input is wrong when any of these were present.',
  ],
  parameters: { temperature: 0.7, maxOutputTokens: 2048 },
});
