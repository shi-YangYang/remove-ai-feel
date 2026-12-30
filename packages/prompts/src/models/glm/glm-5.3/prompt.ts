import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'glm-5.3',
  family: 'glm',
  apiModel: 'glm-5.3',
  provider: 'ali',
  defaultLanguage: 'zh',
  promptVersion: '1.0.0',
  rules: [
    '直接输出编辑后的完整全文。不要思考、分析、规划或打草稿，内部推理只允许一句话；不得返回空文本、只返回开头或写到一半中断。',
    '逐句机械修改，未涉及的句子一字不改。删掉 **、*、#、>、行首 -/*、反引号和 emoji；把每个 — 和 – 换成逗号、冒号、句号或 "to"（15–16 -> 15 to 16），数字原样保留；行首 "1." 仅在原编号存在时改为 "(1)"，项目符号不得新增编号；引号内文字连同标点逐字复制，不把标点移进或移出引号。',
    '只删除确实出现的套话（Great question!, Certainly!, Here\'s why, In summary, In short, Overall, Ultimately, Would you like me to...）和大词（essential, crucial, pivotal, vital, robust, seamless），同句中的事实、名称、数字、缩写必须保留；拆掉已有的三个 "-ing, -ing, and -ing" 并列。保留全部数字、日期、专名、引号内容、事实、例子和结尾；长度为原文 90–110%；不要复述问题，只输出最终正文。',
  ],
  parameters: { temperature: 0.7, maxOutputTokens: 2048 },
});
