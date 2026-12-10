/**
 * 英文 AI 腔规则表（19 条，新增，非中文规则的机械翻译）。
 *
 * 依据 ChatGPT 英文输出的高频失败模式整理（参考 dsh-humanizer、通用 humanizer 清单与
 * agent-town 的中文规则经验），覆盖：
 * - 助手语气：Certainly / Sure / I hope this helps / Let me know / As an AI；
 * - 陈词滥调：delve / tapestry / testament / leverage、crucial / pivotal / profound 等大词；
 * - 结构模板：not just X, but Y；it's not about X, it's about Y；In conclusion；
 * - 书面连接词、hedging、三段式排比、破折号、Markdown / emoji / 编号列表、复述问题、鸡汤说教、宣传词。
 *
 * 英文阈值来自通用人类写作经验（尚无本项目实测语料），`STYLE_PROFILES.chatgpt` 已标注待标定。
 */

import type { AiTellRule } from '../types.ts';

/** 英文 AI 腔规则。 */
export const EN_AI_TELL_RULES: readonly AiTellRule[] = [
  {
    id: 'en-assistant-preamble',
    name: '英文助手开场白',
    category: 'assistant-tone',
    language: 'en',
    weight: 10,
    pattern:
      /^\s*(?:certainly|sure|of course|absolutely|great question|good question|excellent question|happy to help|i(?:'d| would) be (?:happy|glad) to)\b/iu,
    example: 'Certainly! Here is a concise summary.',
  },
  {
    id: 'en-closing-offer',
    name: '英文助手收尾语',
    category: 'assistant-tone',
    language: 'en',
    weight: 9,
    pattern:
      /\b(?:i hope (?:this|that) helps?|hope (?:this|that) helps?|let me know if (?:you(?:'d| would)? (?:need|like|have)|there(?:'s| is) anything)[^.!?\n]{0,60}|feel free to (?:ask|reach out|contact me|let me know)[^.!?\n]{0,60}|is there anything else (?:i can (?:help|do)(?: you)?(?: with)?|you(?:'d| would) like))\b/iu,
    example: 'I hope this helps! Let me know if you have any questions.',
  },
  {
    id: 'en-as-an-ai',
    name: 'AI 自指（英文）',
    category: 'meta-ai',
    language: 'en',
    weight: 10,
    pattern:
      /\b(?:as an? (?:ai|a\.?i\.?|artificial intelligence|language model|assistant)|i(?:'m| am) (?:just )?an? (?:ai|language model)|as your (?:ai|assistant))\b/iu,
    example: 'As an AI language model, I cannot experience emotions.',
  },
  {
    id: 'en-delve-cliche',
    name: '陈词滥调动词（delve 等）',
    category: 'cliche',
    language: 'en',
    weight: 8,
    pattern:
      /\b(?:delve(?:s|d|ing)?|tapestry|testament to|realm of|leverage(?:s|d|ing)?|navigate the|embark(?:s|ed|ing)? on|foster(?:s|ed|ing)?|unlock the (?:power|potential) of)\b/iu,
    example: 'Let us delve into the realm of possibilities.',
  },
  {
    id: 'en-important-words',
    name: '大词/空泛形容词（英文）',
    category: 'cliche',
    language: 'en',
    weight: 7,
    pattern:
      /\b(?:crucial|pivotal|vital|essential|profound|intricate|multifaceted|unwavering|holistic|robust|seamless(?:ly)?|meticulous(?:ly)?)\b/iu,
    example: 'This is a crucial, multifaceted, and robust approach.',
  },
  {
    id: 'en-not-just-but',
    name: '否定平行（not just…but…）',
    category: 'negation',
    language: 'en',
    weight: 11,
    pattern: /\bnot (?:just|only)\b[^.!?\n]{1,80}?\bbut(?: also)?\b/iu,
    example: "It's not just a tool, but a philosophy.",
  },
  {
    id: 'en-not-about-it',
    name: '「不是…而是…」英文变体',
    category: 'negation',
    language: 'en',
    weight: 9,
    pattern: /\bit(?:'s| is) not (?:about|just) [^.!?\n]{1,60},?\s*it(?:'s| is) (?:about|that)\b/iu,
    example: "It's not about money, it's about purpose.",
  },
  {
    id: 'en-in-conclusion',
    name: '总结套话（In conclusion）',
    category: 'summary',
    language: 'en',
    weight: 9,
    pattern:
      /\b(?:in conclusion|in summary|to sum up|to summarize|all in all|at the end of the day|the bottom line is|ultimately|overall)\b/iu,
    example: 'In conclusion, consistent practice is the key.',
  },
  {
    id: 'en-written-transition',
    name: '书面连接词（英文）',
    category: 'written-connector',
    language: 'en',
    weight: 7,
    pattern:
      /\b(?:furthermore|moreover|additionally|in addition|therefore|thus|consequently|nevertheless|nonetheless|however|on the other hand|as a result|firstly|secondly|thirdly|lastly)\b/iu,
    example: 'Furthermore, this approach has several advantages.',
  },
  {
    id: 'en-hedging',
    name: '模糊限定（hedging）',
    category: 'hedging',
    language: 'en',
    weight: 6,
    pattern:
      /\b(?:it(?:'s| is) (?:important|worth|crucial) (?:to (?:note|mention|remember|consider|understand)|noting|mentioning)|one could argue|it should be noted|generally speaking|there are (?:several|many|various) (?:ways|factors|reasons|considerations)|may (?:vary|differ) depending)\b/iu,
    example: 'It is important to note that results may vary depending on context.',
  },
  {
    id: 'en-rule-of-three',
    name: '三段式排比（英文）',
    category: 'triad',
    language: 'en',
    weight: 5,
    pattern: /\b\w+ing, \w+ing, and \w+ing\b/iu,
    example: 'We focus on building, shipping, and learning.',
  },
  {
    id: 'en-em-dash',
    name: '破折号（英文）',
    category: 'dash',
    language: 'en',
    weight: 5,
    pattern: /—|–/u,
    example: 'This is the key — really.',
  },
  {
    id: 'en-markdown',
    name: 'Markdown 装饰（英文）',
    category: 'format',
    language: 'en',
    weight: 6,
    pattern: /^\s*#{1,6}\s|\*\*[^*\n]+\*\*|^\s*[-*+]\s+|`[^`\n]+`/m,
    example: '**Key point**: see `docs` and - bullet items',
  },
  {
    id: 'en-numbered-list',
    name: '编号列表（英文）',
    category: 'format',
    language: 'en',
    weight: 6,
    pattern: /^\s*\d{1,2}[.)]\s+/m,
    example: '1. First step 2. Second step',
  },
  {
    id: 'en-emoji',
    name: 'emoji 装饰（英文）',
    category: 'emoji',
    language: 'en',
    weight: 6,
    pattern: /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}\u{2B00}-\u{2BFF}]/u,
    example: 'Great work! 😄✨',
  },
  {
    id: 'en-restating-question',
    name: '复述问题',
    category: 'mirror',
    language: 'en',
    weight: 5,
    pattern:
      /\b(?:great question|good question|you(?:'re| are) asking(?: about)?|your question (?:about|regarding)|to answer your question|if i understand (?:correctly|your question))\b/iu,
    example: 'Great question! You are asking about pricing.',
  },
  {
    id: 'en-moralizing',
    name: '鸡汤说教（英文）',
    category: 'cliche',
    language: 'en',
    weight: 5,
    pattern:
      /\b(?:remember(?: that)?,? (?:life|it(?:'s| is))|the key is to|what matters most|at the heart of it|life is a (?:journey|gift)|embrace the journey)\b/iu,
    example: 'Remember that life is a journey, not a destination.',
  },
  {
    id: 'en-hype',
    name: '宣传/夸张词（英文）',
    category: 'hype',
    language: 'en',
    weight: 6,
    pattern:
      /\b(?:game[- ]chang(?:er|ing)|cutting[- ]edge|state[- ]of[- ]the[- ]art|world[- ]class|revolutionary|unparalleled|breathtaking|stunning|elevate your|unlock the potential)\b/iu,
    example: 'This game-changing, cutting-edge solution will unlock the potential of your team.',
  },
  {
    id: 'en-assistant-tone',
    name: '英文助手口吻',
    category: 'assistant-tone',
    language: 'en',
    weight: 8,
    pattern:
      /\b(?:i(?:'m| am) here to help|i understand (?:that )?you(?:'re| are) feeling|it sounds like you(?:'re| are)|i can sense|i hope you(?:'re| are) (?:doing )?(?:well|okay)|i(?:'d| would) be (?:happy|glad) to help)\b/iu,
    example: 'I understand that you are feeling frustrated. I am here to help.',
  },
];
