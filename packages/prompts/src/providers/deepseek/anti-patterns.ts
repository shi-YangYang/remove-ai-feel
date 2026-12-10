/**
 * DeepSeek 反模式清单（中英双语）。
 *
 * 针对 DeepSeek 中文输出的高发 AI 腔：小说 / 爽文腔、总结升华、客服腔、心理咨询腔、
 * 元关系评论、镜像复述、书面腔、格式装饰、公文 / 宣传腔。
 * 名称与 core 中文检测规则的类别对应，便于「提示词说过、检测也查得到」。
 */

import type { AntiPattern } from '../../shared/format.ts';
import type { PromptLanguage } from '../../types.ts';

/** 中文反模式清单。 */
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

/** 英文反模式清单：中文类别的等价英文表述。 */
const DEEPSEEK_ANTI_PATTERNS_EN: readonly AntiPattern[] = [
  {
    id: 'novel-drama',
    label: 'Novel / web-fiction voice',
    description: 'narration, action beats and inner monologue instead of speech',
    examples: ['he felt', 'his heart sank', 'said slowly'],
  },
  {
    id: 'summary-elevation',
    label: 'Summary and uplift',
    description: 'wrapping up, making a point, closing on an aphorism',
    examples: ['all in all', 'at the end of the day', 'may you be treated gently'],
  },
  {
    id: 'service-tone',
    label: 'Customer-service tone',
    description: 'always polite, always available, like a help desk',
    examples: ['how can I help you', "I'm happy to help", 'let me know anytime'],
  },
  {
    id: 'therapist-tone',
    label: 'Therapist voice',
    description: "naming the other person's feelings and giving sympathetic advice",
    examples: ['it sounds like you', 'I can feel that you', 'I understand how you feel'],
  },
  {
    id: 'meta-relationship',
    label: 'Meta-relationship commentary',
    description: 'commenting on the relationship or on the conversation itself',
    examples: ['between us', 'talking to you makes me', "I'm glad we know each other"],
  },
  {
    id: 'mirroring',
    label: 'Mirroring',
    description: "repeating the other person's words back with synonyms",
    examples: ['so what you mean is', 'you are saying that'],
  },
  {
    id: 'written-tone',
    label: 'Written-connector prose',
    description: 'written connectors, negation parallels, rule-of-three, em dashes',
    examples: ['firstly / secondly / moreover', "it's not X but Y", '—'],
  },
  {
    id: 'format-decoration',
    label: 'Format decoration',
    description: 'Markdown, emoji, quote wrapping, bullet lists',
    examples: ['**bold**', '😊', '1. 2. 3.'],
  },
  {
    id: 'official-hype',
    label: 'Corporate / propaganda jargon',
    description: 'report-speak vocabulary and slogan endings',
    examples: ['empower', 'closed loop', 'mission-critical'],
  },
];

/** 按提示词语言返回 DeepSeek 反模式清单。 */
export function getDeepSeekAntiPatterns(language: PromptLanguage): readonly AntiPattern[] {
  return language === 'zh' ? DEEPSEEK_ANTI_PATTERNS_ZH : DEEPSEEK_ANTI_PATTERNS_EN;
}
