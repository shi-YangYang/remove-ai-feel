/**
 * ChatGPT 反模式清单（英文优先，中英双语）。
 *
 * 面向 ChatGPT 英文输出的高发 AI 腔：助手开场 / 收尾、套话词、对比句式、三连排比、
 * 模糊限定、总结重述、格式装饰、说教 / 鸡汤。
 * 与 DeepSeek 的中文结构型反模式刻意区分：这里以英文词表与句式为主。
 */

import type { AntiPattern } from '../../shared/format.ts';
import type { PromptLanguage } from '../../types.ts';

/** 英文反模式清单。 */
const CHATGPT_ANTI_PATTERNS_EN: readonly AntiPattern[] = [
  {
    id: 'assistant-preamble',
    label: 'Assistant preamble',
    description: 'opening the answer with assistant framing instead of content',
    examples: ['Certainly!', "Sure, here's", 'Great question!', "I'd be happy to"],
  },
  {
    id: 'closing-offer',
    label: 'Closing offer',
    description: 'ending with an offer to help more instead of stopping',
    examples: [
      'I hope this helps',
      'Let me know if you have any questions',
      'Feel free to reach out',
    ],
  },
  {
    id: 'cliche-vocabulary',
    label: 'Cliché vocabulary',
    description: 'overused "sophisticated" words that signal generated text',
    examples: ['delve', 'tapestry', 'testament', 'realm', 'leverage', 'navigate'],
  },
  {
    id: 'contrast-cliche',
    label: 'Contrast cliché',
    description: 'the "not X, but Y" reveal and its variants',
    examples: ["it's not just X, it's Y", 'not only... but also', "it's about X, not Y"],
  },
  {
    id: 'rule-of-three',
    label: 'Rule-of-three',
    description: 'forced triads and three-part parallel lists',
    examples: ['fast, reliable, and scalable', 'X, Y, and Z'],
  },
  {
    id: 'hedging',
    label: 'Hedging',
    description: 'softening every claim and refusing to commit',
    examples: ['it is important to note', 'to some extent', 'generally speaking', 'it depends'],
  },
  {
    id: 'summary-restatement',
    label: 'Summary and restatement',
    description: 'concluding summaries and restating the prompt back',
    examples: ['In conclusion', 'Overall', 'To summarize', 'As I mentioned above'],
  },
  {
    id: 'format-decoration',
    label: 'Format decoration',
    description: 'bold headings, bullet lists, em dashes and emoji nobody asked for',
    examples: ['**Key takeaways**', '- bullet lists', '— em dashes', '😊'],
  },
  {
    id: 'moralizing',
    label: 'Moralizing and hype',
    description: 'telling the reader what to feel or ending on a motivational note',
    examples: ['Remember,', 'At the end of the day', 'what really matters is'],
  },
];

/** 中文反模式清单：英文类别翻译，并补充中文 AI 腔症状。 */
const CHATGPT_ANTI_PATTERNS_ZH: readonly AntiPattern[] = [
  {
    id: 'assistant-preamble',
    label: '助手开场',
    description: '用助手口吻开场，而不是直接进入内容',
    examples: ['当然！', '好的，以下是', '好问题！', '我很乐意'],
  },
  {
    id: 'closing-offer',
    label: '收尾服务语',
    description: '结尾继续提供服务，而不是自然收住',
    examples: ['希望有帮助', '有需要随时告诉我', '有问题可以继续问我'],
  },
  {
    id: 'cliche-vocabulary',
    label: '英文套话词',
    description: '过度使用「显得高级」的英文词，一眼像生成文本',
    examples: ['delve', 'tapestry', 'testament', 'realm', 'leverage', 'navigate'],
  },
  {
    id: 'contrast-cliche',
    label: '对比句式',
    description: '先否定再揭晓的「不是 X，而是 Y」式表达',
    examples: ['不是……而是……', '不仅……而且……', "it's not just X, it's Y"],
  },
  {
    id: 'rule-of-three',
    label: '三连排比',
    description: '强行凑三项的排比与并列清单',
    examples: ['快、准、稳', '第一、第二、第三'],
  },
  {
    id: 'hedging',
    label: '模糊限定',
    description: '每句话都留退路、不肯给出明确判断',
    examples: ['值得注意的是', '在某种程度上', '一般来说', '这取决于'],
  },
  {
    id: 'summary-restatement',
    label: '总结与重述',
    description: '结尾总结、把问题复述一遍再回答',
    examples: ['总的来说', '综上所述', '让我们总结一下'],
  },
  {
    id: 'format-decoration',
    label: '格式装饰',
    description: '没人要求的加粗标题、分点列表、破折号和 emoji',
    examples: ['**要点**', '1. 2. 3.', '——', '😊'],
  },
  {
    id: 'moralizing',
    label: '说教 / 鸡汤',
    description: '替读者总结意义，或来一段励志收尾',
    examples: ['记住，', '说到底', '最重要的是'],
  },
];

/** 按提示词语言返回 ChatGPT 反模式清单。 */
export function getChatGPTAntiPatterns(language: PromptLanguage): readonly AntiPattern[] {
  return language === 'en' ? CHATGPT_ANTI_PATTERNS_EN : CHATGPT_ANTI_PATTERNS_ZH;
}
