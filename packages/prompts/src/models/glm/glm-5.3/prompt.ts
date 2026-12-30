import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'glm-5.3',
  family: 'glm',
  apiModel: 'glm-5.3',
  provider: 'ali',
  defaultLanguage: 'zh',
  promptVersion: '1.0.0',
  rules: [
    '直接输出编辑后的完整全文。这是机械的文字替换，不是问答或分析：不要在内部推理中复述原文、总结段落、逐句分析、列提纲或打草稿，内部推理最多 20 个字（例如只默念“逐句替换格式和套话”）；然后立刻边读原文边输出改写结果，一口气写到原文的最后一句。不得返回空文本、只返回开头或写到一半中断，原文再长也必须完整输出。',
    '逐句机械修改，未涉及的句子一字不改。删掉 **、*、#、>、行首 -/*、反引号和 emoji；把每个引号外的 — 和 – 换成逗号、冒号、句号或 "to"（15–16 -> 15 to 16；1960s–70s -> 1960s to 70s，不要把 70s 扩写成 1970s），数字原样保留；行首 "1." 仅在原编号存在时改为行内 "(1)"，项目符号不得新增编号；引号内文字（包括其中的 *、**、—、– 和标点）连同标点逐字复制，不把标点移进或移出引号，也不在结束引号前添加句号或逗号；全大写的词（AND、NOT）原样保留。',
    '只删除确实出现的套话（Great question!, Certainly!, Here\'s why, In summary, In short, Overall, Ultimately, Would you like me to..., Let me know if..., I hope this helps, To answer your question, You\'re asking about...）和大词（essential, crucial, pivotal, vital, robust, seamless），把书面连接词换成平实说法（However -> But, therefore/thus -> so, furthermore/moreover/additionally/in addition -> also 或删除, nevertheless/nonetheless -> still, on the other hand -> instead, as a result -> so, firstly/secondly -> first/second）；同句中的事实、名称、数字、缩写必须保留；拆掉已有的三个 "-ing, -ing, and -ing" 并列（去掉最后一个逗号或换掉一项）；把 "not just X, but Y" / "not only X, but also Y" 改成 "X and Y"。保留全部数字、日期、专名、引号内容、事实、例子和结尾；长度为原文 90–110%；不要复述问题，只输出最终正文。',
  ],
  parameters: { temperature: 0.7, maxOutputTokens: 2048 },
});
