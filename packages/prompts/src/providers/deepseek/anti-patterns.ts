/**
 * DeepSeek 反模式清单（中英双语，内容按语言分别维护）。
 *
 * 中文清单针对 DeepSeek 中文输出的高发 AI 腔：小说 / 爽文腔、总结升华、客服腔、
 * 心理咨询腔、元关系评论、镜像复述、书面腔、格式装饰、公文 / 宣传腔。
 * 名称与 core 中文检测规则的类别对应，便于「提示词说过、检测也查得到」。
 *
 * 英文清单不再逐条翻译中文类别，而是按英文 AI 文本的高频表达重新整理（spec-007 FR-3）：
 * 覆盖 delve / tapestry / realm / leverage / seamless / robust / it's important to note /
 * in today's fast-paced world / let's dive in / game-changer / unlock / elevate / testament to /
 * not only... but also / as an AI / I hope this helps / in conclusion / furthermore 等，
 * 并与 core `rules-en.ts` 的规则示例对齐（对应关系见下方注释）。
 */

import type { AntiPattern } from '../../shared/format.ts';
import type { PromptLanguage } from '../../types.ts';

/** 中文反模式清单（保持不变）。 */
const DEEPSEEK_ANTI_PATTERNS_ZH: readonly AntiPattern[] = [
  {
    id: 'novel-drama',
    label: '小说 / 爽文腔',
    description: '旁白、动作描写、心理描写，把聊天写成剧本',
    examples: ['他感到', '心里一沉', '缓缓地说'],
  },
  {
    id: 'summary-elevation',
    label: '总结升华',
    description: '总结今天、点题、金句收尾、强行拔高',
    examples: ['总的来说', '这一切', '愿你被温柔以待'],
  },
  {
    id: 'service-tone',
    label: '客服腔',
    description: '永远温柔、随时待命、礼貌得像客服',
    examples: ['有什么可以帮您', '很高兴为您服务', '随时告诉我'],
  },
  {
    id: 'therapist-tone',
    label: '心理咨询腔',
    description: '替对方命名情绪、给建议式共情',
    examples: ['听起来你……', '我能感觉到你……', '我理解你的感受'],
  },
  {
    id: 'meta-relationship',
    label: '元关系评论',
    description: '评价你们之间的关系，或感慨聊天本身',
    examples: ['我们之间', '和你聊天让我……', '认识你真好'],
  },
  {
    id: 'mirroring',
    label: '镜像复述',
    description: '把对方的话换个说法重复一遍再回应',
    examples: ['你是说……对吧', '所以你的意思是……'],
  },
  {
    id: 'written-tone',
    label: '书面腔',
    description: '书面连接词、否定平行、三连排比、破折号',
    examples: ['首先/其次/此外', '不是…而是…', '——'],
  },
  {
    id: 'format-decoration',
    label: '格式装饰',
    description: 'Markdown、emoji、引号包裹、分点列举',
    examples: ['**加粗**', '😊', '1. 2. 3.'],
  },
  {
    id: 'official-hype',
    label: '公文 / 宣传腔',
    description: '报告腔词汇与口号式收尾',
    examples: ['赋能', '闭环', '至关重要', '里程碑'],
  },
];

/**
 * 英文反模式清单：英文 AI 文本的原生高频类别与表达。
 *
 * 与 core `rules-en.ts` 的对应关系（不新增 / 不修改 rule id 与 weight）：
 * - cliche-vocabulary → en-delve-cliche、en-important-words
 * - opening-hook → en-assistant-preamble（Let's dive in 等开场）
 * - hedging → en-hedging
 * - contrast-cliche → en-not-just-but、en-not-about-it
 * - summary-elevation → en-in-conclusion、en-moralizing
 * - service-tone → en-closing-offer、en-assistant-tone
 * - ai-self-reference → en-as-an-ai
 * - written-tone → en-written-transition
 * - official-hype → en-hype、en-important-words
 * - format-decoration → en-markdown、en-numbered-list、en-emoji、en-em-dash
 * - mirroring / therapist-tone / meta-relationship → en-restating-question、en-assistant-tone
 * - novel-drama 无完全对应的英文规则，作为结构型补充保留。
 */
const DEEPSEEK_ANTI_PATTERNS_EN: readonly AntiPattern[] = [
  {
    id: 'novel-drama',
    label: 'Novelized narration',
    description: 'scene-setting, action beats and inner monologue where a person would just speak',
    examples: [
      'a wave of relief washed over her',
      'his heart sank',
      'she said, barely above a whisper',
    ],
  },
  {
    id: 'summary-elevation',
    label: 'Summary and uplift',
    description: 'wrapping up, restating the point, or closing on an inspirational line',
    examples: ['At the end of the day', 'In conclusion', 'the real journey is just beginning'],
  },
  {
    id: 'service-tone',
    label: 'Customer-service voice',
    description: 'polite, always available, and eager to keep helping after the answer',
    examples: ['I hope this helps', 'Let me know if you have any questions', "I'm happy to help"],
  },
  {
    id: 'therapist-tone',
    label: 'Therapist voice',
    description: "naming the reader's feelings and offering sympathetic validation",
    examples: [
      "It sounds like you're feeling overwhelmed",
      'I hear how you feel',
      'I can sense the frustration in your words',
    ],
  },
  {
    id: 'meta-relationship',
    label: 'Meta-commentary on the conversation',
    description: 'commenting on the chat itself or on the bond with the reader',
    examples: [
      "I've enjoyed our conversation",
      'There is something special about our conversations',
      'I am glad we got to talk',
    ],
  },
  {
    id: 'mirroring',
    label: 'Restating the question',
    description: 'repeating the prompt back with synonyms before answering it',
    examples: [
      'Great question!',
      "So you're asking about pricing",
      'To answer your question',
      'If I understand correctly',
    ],
  },
  {
    id: 'written-tone',
    label: 'Essay connectors',
    description: 'written transitions that nobody uses in speech',
    examples: ['Furthermore', 'Moreover', 'Additionally', 'Firstly, secondly, lastly'],
  },
  {
    id: 'format-decoration',
    label: 'Format decoration',
    description: 'headings, bold, bullets, numbered lists, em dashes and emoji nobody asked for',
    examples: ['**Key takeaways**', '1. 2. 3.', '—', '😊'],
  },
  {
    id: 'official-hype',
    label: 'Corporate hype',
    description: 'report-speak and marketing adjectives that inflate ordinary things',
    examples: [
      'leverage',
      'seamless',
      'robust',
      'game-changer',
      'unlock the potential',
      'elevate your workflow',
      'cutting-edge',
    ],
  },
  {
    id: 'cliche-vocabulary',
    label: 'Cliché vocabulary',
    description: 'overused "sophisticated" words that mark a text as generated',
    examples: ['delve', 'tapestry', 'realm', 'testament to', 'navigate the', 'meticulous'],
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
    id: 'hedging',
    label: 'Hedging filler',
    description: 'softening every claim instead of saying something concrete',
    examples: [
      "It's important to note",
      "It's worth mentioning",
      'One could argue',
      'Generally speaking',
      'may vary depending on the context',
    ],
  },
  {
    id: 'contrast-cliche',
    label: 'Contrast construction',
    description: 'the "not X but Y" reveal, used as a fake insight',
    examples: [
      'not only... but also',
      "It's not just a tool, it's a philosophy",
      "It's not about money, it's about purpose",
    ],
  },
  {
    id: 'ai-self-reference',
    label: 'AI self-reference',
    description: 'reminding the reader that it is a model or an assistant',
    examples: ['As an AI language model', "I'm just an AI", 'As your assistant'],
  },
];

/** 按提示词语言返回 DeepSeek 反模式清单。 */
export function getDeepSeekAntiPatterns(language: PromptLanguage): readonly AntiPattern[] {
  return language === 'zh' ? DEEPSEEK_ANTI_PATTERNS_ZH : DEEPSEEK_ANTI_PATTERNS_EN;
}
