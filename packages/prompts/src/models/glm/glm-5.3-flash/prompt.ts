import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'glm-5.3-flash',
  family: 'glm',
  apiModel: 'glm-5.3-flash',
  provider: 'opencode-go',
  defaultLanguage: 'zh',
  promptVersion: '1.0.0',
  rules: [
    '只做机械编辑：保留全部事实、数字、专名、引号内容和结尾；不总结、不新增内容，绝不输出 Question: 行或用户问题原文。',
    '删掉所有 Markdown 和列表标记：**、*、#、>、反引号、emoji、行首 "-" 或 "*"。行首编号 "1." "2." 改成行内 "(1)" "(2)"（保留原编号、不换行也不新增）；原文本没有编号的项目符号不许编号，原文没有的数字一个都不许新增。任何一行都不能以 #、-、* 或数字开头。例如 "- **Topic** – detail" 改成 "Topic: detail"，不能写成 "(1) Topic: detail"。',
    '把每个 — 和 – 换成逗号、冒号、句号或 "to"（15–16 -> 15 to 16），数字原样保留；引号内文字连同标点逐字复制，标点不得移进或移出引号。',
    '只删套话本身："If you\'d like, I can..." 只删 "If you\'d like, I can"，后面的内容和括号中的缩写（如 P/B、EV/EBITDA）必须保留；Great question!、Certainly!、Here\'s why、In summary、In short、Overall、Ultimately 也只删套话本身。大词（essential、crucial、pivotal、vital、robust、seamless）换成普通词。把三个 "-ing, -ing, and -ing" 并列改成普通名词或拆成短句（如 "reading, writing, and speaking" 改成 "reading, writing, and speech"）。长度 90–110%；只输出最终正文。',
  ],
  parameters: { temperature: 0.7, maxOutputTokens: 2048 },
});
