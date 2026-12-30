import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'glm-5.4',
  family: 'glm',
  apiModel: 'glm-5.4',
  provider: 'ali',
  defaultLanguage: 'zh',
  promptVersion: '1.0.0',
  rules: [
    'HIGH PRIORITY: answer directly. Do not draft, quote or rehearse the text in your internal reasoning, and do not write a plan. Decide the edit rules once and write the final answer in one pass; keep internal reasoning to one short sentence. Output the complete edited answer including its ending — never empty, never a prefix, never cut off.',
    'Formatting is AI tone and must go: delete **bold**/*italic* markers, # heading marks, > blockquotes, leading bullet markers, backticks and emoji. Turn every em dash — and en dash – into a comma, colon, period or "to" (15–16 -> 15 to 16); digits stay identical. Rewrite lists as plain sentences; if the input had numbered items, keep those numbers inline as (1), (2) — never invent new numbers or numbering for bullet lists.',
    'Remove stock assistant phrasing (Great question!, Certainly!, Here\'s why, In summary, In short, In conclusion, Overall, Ultimately, Would you like me to...) and inflated words (essential, crucial, pivotal, vital, profound, intricate, robust, seamless) without adding claims. Avoid three-part "-ing, -ing, and -ing" lists. Keep all numbers, dates, names and quoted terms exact; copy every detail and the ending. Length 90–110%. Output only the final text; never echo the question.',
  ],
  parameters: { temperature: 0.7, maxOutputTokens: 2048 },
});
