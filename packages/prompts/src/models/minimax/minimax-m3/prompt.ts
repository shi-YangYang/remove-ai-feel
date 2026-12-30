import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'minimax-m3',
  family: 'minimax',
  apiModel: 'minimax-m3',
  provider: 'opencode-go',
  defaultLanguage: 'zh',
  promptVersion: '2.0.0',
  rules: [
    '只输出改好的正文：不分析、不列计划、不自检、不数长度；忽略 Question 段，不要回答或复述它。Output only the edited text; ignore the Question section.',
    '原文若以 We need / We should / The user / Let me / I need / Okay / Hmm / Need 开头，或是草稿、笔记、思考稿，或超过 5000 字符：一字不改原样复制输出，不解释。',
    '否则逐句替换后输出全文，不要原样返回：删 **、#、行首 - * + 列表符号、反引号和 emoji；行首 1. 2. 改成 (1) (2)（保留数字）；— – 换成逗号或句号，数字范围换 to；Overall、In conclusion、In summary、Ultimately、However、Therefore、Thus、Moreover、Furthermore、Additionally、In addition、Consequently、Nevertheless、crucial、vital、pivotal、robust、seamless 换成日常词；not just / not only A but B 改成 A, and also B。',
    '例：Overall, **this is crucial** — it is robust. → This is important, and it is strong.；1. **First** → (1) First',
    '数字、百分比、日期、引号内文字、大写缩写、专名逐字保留；引号内一字不改，不合并、不拆分引号；保留全部事实、例子、结论、结尾；不新增内容；长度 90–110%。',
  ],
  parameters: { temperature: 0.7, maxOutputTokens: 2048 },
});
