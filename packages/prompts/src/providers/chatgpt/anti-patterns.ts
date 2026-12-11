/**
 * ChatGPT 反模式清单（中英双语，内容按语言分别维护）。
 *
 * 英文清单按 ChatGPT 英文输出的原生 AI 腔整理（spec-007 FR-3），不再逐条翻译中文类别：
 * 覆盖 delve / tapestry / realm / leverage / seamless / robust / it's important to note /
 * in today's fast-paced world / let's dive in / game-changer / unlock / elevate / testament to /
 * not only... but also / as an AI / I hope this helps / in conclusion / furthermore 等，
 * 并与 core `rules-en.ts` 的规则示例对齐（对应关系见下方注释）。
 *
 * 中文清单保留原有的等价类别与中文 AI 腔症状，不随英文清单一起改写。
 */

import type { AntiPattern } from '../../shared/format.ts';
import type { PromptLanguage } from '../../types.ts';

/**
 * 英文反模式清单：英文 AI 文本的原生高频类别与表达。
 *
 * 与 core `rules-en.ts` 的对应关系（不新增 / 不修改 rule id 与 weight）：
 * - assistant-preamble → en-assistant-preamble
 * - closing-offer → en-closing-offer、en-assistant-tone
 * - cliche-vocabulary → en-delve-cliche、en-important-words
 * - hedging → en-hedging
 * - contrast-cliche → en-not-just-but、en-not-about-it
 * - summary-restatement → en-in-conclusion
 * - written-connectors → en-written-transition
 * - opening-hook → en-assistant-preamble（Let's dive in 等开场）
 * - ai-self-reference → en-as-an-ai
 * - hype-vocabulary → en-hype
 * - format-decoration → en-markdown、en-numbered-list、en-emoji、en-em-dash
 * - rule-of-three → en-rule-of-three
 * - moralizing → en-moralizing
 */
const CHATGPT_ANTI_PATTERNS_EN: readonly AntiPattern[] = [
  {
    id: 'assistant-preamble',
    label: 'Assistant preamble',
    description: 'opening with assistant framing instead of the answer',
    examples: [
      'Certainly!',
      "Sure, here's the breakdown",
      'Great question!',
      "I'd be happy to help",
    ],
  },
  {
    id: 'closing-offer',
    label: 'Closing offer',
    description: 'ending with an offer to keep helping instead of stopping',
    examples: [
      'I hope this helps',
      'Let me know if you have any questions',
      'Feel free to reach out',
      'Is there anything else I can help with?',
    ],
  },
  {
    id: 'cliche-vocabulary',
    label: 'Cliché vocabulary',
    description: 'overused "sophisticated" words that signal generated text',
    examples: [
      'delve',
      'tapestry',
      'realm',
      'leverage',
      'testament to',
      'seamless',
      'robust',
      'meticulous',
    ],
  },
  {
    id: 'contrast-cliche',
    label: 'Contrast construction',
    description: 'the "not X but Y" reveal and its variants',
    examples: ['not only... but also', "it's not just X, it's Y", "it's not about X, it's about Y"],
  },
  {
    id: 'rule-of-three',
    label: 'Rule-of-three',
    description: 'forced triads that pad the sentence instead of making a point',
    examples: ['fast, reliable, and scalable', 'building, shipping, and learning'],
  },
  {
    id: 'hedging',
    label: 'Hedging filler',
    description: 'softening every claim and padding with importance phrases',
    examples: [
      "it's important to note",
      "it's worth mentioning",
      'generally speaking',
      'it depends',
    ],
  },
  {
    id: 'summary-restatement',
    label: 'Summary and restatement',
    description: 'concluding summaries and repeating the prompt back',
    examples: ['In conclusion', 'Overall', 'To sum up', 'At the end of the day'],
  },
  {
    id: 'format-decoration',
    label: 'Format decoration',
    description: 'bold headings, bullets, em dashes and emoji nobody asked for',
    examples: ['**Key takeaways**', '- bullet lists', '—', '😊'],
  },
  {
    id: 'moralizing',
    label: 'Moralizing and uplift',
    description: 'telling the reader what to feel or ending on a motivational line',
    examples: ['Remember that life is a journey', 'what really matters is', 'embrace the journey'],
  },
  {
    id: 'opening-hook',
    label: 'Generic opening hook',
    description: 'a fake-context opener that could introduce any topic',
    examples: [
      "In today's fast-paced world",
      'In the ever-evolving landscape of',
      "Let's dive in",
      "Let's unpack this",
    ],
  },
  {
    id: 'ai-self-reference',
    label: 'AI self-reference',
    description: 'reminding the reader that it is a model or an assistant',
    examples: ['As an AI language model', "I'm just an AI", 'As your assistant'],
  },
  {
    id: 'hype-vocabulary',
    label: 'Hype vocabulary',
    description: 'marketing adjectives that inflate ordinary things',
    examples: [
      'game-changer',
      'unlock the potential',
      'elevate your workflow',
      'cutting-edge',
      'revolutionary',
    ],
  },
  {
    id: 'written-connectors',
    label: 'Essay connectors',
    description: 'written transitions that nobody uses in speech',
    examples: ['Furthermore', 'Moreover', 'Additionally', 'Therefore', 'Firstly'],
  },
];

/** 中文反模式清单（保持不变）：英文类别翻译，并补充中文 AI 腔症状。 */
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
