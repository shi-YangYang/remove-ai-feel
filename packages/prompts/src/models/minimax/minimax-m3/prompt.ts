import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'minimax-m3',
  family: 'minimax',
  apiModel: 'minimax-m3',
  provider: 'opencode-go',
  defaultLanguage: 'zh',
  promptVersion: '1.6.0',
  rules: [
    '只输出编辑后的正文。不要写推理、计划、注释、词数统计或自检；忽略 Question 段，只编辑“待编辑原文”之后、“用户问题”之前的文字，在原文结尾处立刻停止，不要复述或回答用户问题。',
    '只做机械替换，不要分析：删掉 ** 加粗、# 标题、行首列表符号和 emoji（把列表并进普通句子）；把 — 和 – 换成逗号或句号，数字之间的 – 换成 to（400–800 → 400 to 800）；把 Overall、In conclusion、However、Therefore、Moreover、Furthermore、crucial、vital、robust、seamless 换成日常词。通常必须做可见修改，不能原样返回；唯一的例外见下一条。',
    '示例：Overall, **this is crucial** — it is robust. → This is important, and it is strong.',
    '唯一的例外：如果待编辑原文超过 5000 个字符，或明显是笔记、草稿、思考过程，不要分析也不要编辑，直接原样返回原文。',
    'Output only the edited text. Never write reasoning, plans, notes, word counts or self-checks. Ignore the Question section: edit only the text under "Text to edit:" and stop at its original ending; never repeat or answer the question.',
    'Mechanically apply only these replacements, without analysis: delete ** bold, # headings, leading bullet markers and emoji (fold lists into plain sentences); replace — and – with a comma or period, and use "to" for numeric ranges (400–800 → 400 to 800); replace Overall, In conclusion, However, Therefore, Moreover, Furthermore, crucial, vital, robust, seamless with plain everyday words. Normally always make visible edits, never return the text unchanged; the only exception follows.',
    'Example: Overall, **this is crucial** — it is robust. → This is important, and it is strong.',
    'The only exception: if the text to edit is longer than 5000 characters or is clearly notes, a rough draft or thinking-out-loud text, do not analyze or edit it: return it unchanged.',
    'Keep every number, percentage, date, quoted term, proper name and uppercase abbreviation exactly as written; keep all facts, examples, conclusions and the ending; keep the edited length between 90% and 110% of the original.',
  ],
  parameters: { temperature: 0.7, maxOutputTokens: 2048 },
});
