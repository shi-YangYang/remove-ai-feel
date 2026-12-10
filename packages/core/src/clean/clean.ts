/**
 * 出站清洗：去掉生成结果里的「AI 装饰」，保留语义与事实。
 *
 * 迁移自 agent-town `style.ts` 的 `cleanOutbound`，并新增英文助手开场白 / 收尾语清理。
 * 默认全部开启，可按选项关闭；只处理整行或首尾成对的动作旁白，不删除句内正常括号内容。
 * 清洗后为空时返回空串（纯函数），由调用方决定回退原文（管线会回退到清洗前文本）。
 */

import type { CleanOptions } from '../types.ts';

/** emoji / 装饰符号（含变体选择符与零宽连接符）。 */
const EMOJI_PATTERN = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}\u{2B00}-\u{2BFF}]/gu;

/** 中文客服套话：命中即删除该短语（不是整句删除，尽量保留句内其他信息）。 */
const ZH_SERVICE_PHRASES: readonly RegExp[] = [
  /有什么(可以|能)帮(到)?(您|你)(的)?(吗)?/gu,
  /很高兴(为您|为你)(服务|解答)/gu,
  /希望(对|能帮)(你|您)(有所)?(帮助|有用)/gu,
  /随时(告诉|联系|找)我/gu,
  /还有(什么|别的)(需要|问题)(吗)?/gu,
  /请随时(联系|告诉)我/gu,
  /乐意(为|帮)(您|你)/gu,
  /希望(以上|这些|这条)[^。！？\n]{0,8}(有帮助|对你有用|能帮到)/gu,
  /如果(你|您)(还)?有(其他|别的|任何)问题[，,]\s*[^。！？\n]{0,16}我/gu,
];

/** 英文客服套话：与「助手收尾语」区分，这里只处理客服式表达。 */
const EN_SERVICE_PHRASES: readonly RegExp[] = [
  /\bhow (?:can|may) i (?:help|assist)(?: you)?(?: today)?[?？]?/giu,
  /\bi(?:'m| am) (?:happy|glad) to (?:help|assist)(?: you)?[.!]?/giu,
  /\bplease (?:do not|don't) hesitate to (?:reach out|contact us|ask)[^.!?\n]{0,40}[.!]?/giu,
  /\b(?:thanks|thank you) for (?:your )?(?:patience|understanding)[.!]?/giu,
];

/** 英文助手开场白（作用于整段开头）。 */
const EN_ASSISTANT_OPENERS: readonly RegExp[] = [
  /^\s*(?:certainly|sure|of course|absolutely|great question|good question|excellent question)[！!.,，:：]+\s*/iu,
  /^\s*i(?:'d| would) be (?:happy|glad) to help(?: you)?(?: with (?:that|this))?[.!:：\s]*/iu,
  /^\s*(?:here(?:'s| is| are)|below (?:is|are)) (?:a|an|the|my|your|how)\b[^:\n]{0,80}[:：]?\s*/iu,
  /^\s*(?:great|good) question[.!?]?\s*/iu,
];

/** 英文助手收尾语（只匹配整段结尾，可多轮删除）。 */
const EN_ASSISTANT_CLOSERS: readonly RegExp[] = [
  /[\s，,]*(?:i hope (?:this|that) helps?|hope (?:this|that) helps?)[.!?…]*\s*$/iu,
  /[\s，,]*(?:let me know if[^.!?\n]{0,80})[.!?…]*\s*$/iu,
  /[\s，,]*(?:if you (?:have|'ve got) any (?:questions|concerns|doubts),?\s*)?(?:feel free to (?:ask|reach out|contact me|let me know)[^.!?\n]{0,60})[.!?…]*\s*$/iu,
  /[\s，,]*(?:is there anything else (?:i can (?:help|do)(?: you)?(?: with)?|you(?:'d| would) like)[^.!?\n]{0,40})[?？]?\s*$/iu,
  /[\s，,]*(?:happy to help(?: further)?|glad to help)[.!?…]*\s*$/iu,
  /[\s，,]*(?:i(?:'m| am) here (?:to help|if you need anything))[.!?…]*\s*$/iu,
];

/** 思考 / 元信息残留（行内可删除的片段）。 */
const INLINE_THINKING_PATTERNS: readonly RegExp[] = [
  /作为(一个|一名)?(AI|人工智能|语言模型|助手)[^。！？\n]*[。！？]?/gu,
  /(好的|当然|没问题)[，,]\s*(以下|下面是|我来)[^：:\n]{0,20}[：:]\s*/gu,
  /^\s*[（(【\[]?(?:让我|我想|我需要|我们先)(?:想一想|想想|思考一下|思考)[^）)】\]\n]*[）)】\]]?\s*$/gmu,
];

/** 整行旁白前缀：整行丢弃（内容本身是旁白）。 */
const NARRATION_LINE_PREFIX = /^\s*(?:旁白|动作|动作描写|心理描写|舞台提示)[：:]/u;

/** 思考类前缀：只去前缀，保留内容（内容可能是有用的想法）。 */
const THOUGHT_LINE_PREFIX = /^\s*(?:思考|分析|内心|想法|备注|说明)[：:]\s*/u;

/** 整行动作旁白 / 括注。 */
const WHOLE_LINE_NARRATION =
  /^\s*[（(【\[][^）)】\]\n]{0,80}[）)】\]]\s*$|^\s*\*[^*\n]{1,60}\*\s*$/u;

/** 边缘括注里的动作线索（只删动作旁白，不删正常句内括号内容）。 */
const ACTION_CUE =
  /笑|叹|停顿|顿|沉默|看|望|点头|摇头|皱眉|挠|摸|拍|转身|坐下|站起|起身|走|递|拿|喝|吃|喘|咳|哼|愣|轻声|小声|大声|温柔|无奈|认真|想了想|耸|摊手|抱|低头|抬头/;

/** 解析清洗选项：除 keepLineBreaks 外默认全部开启。 */
function resolveCleanOptions(options: CleanOptions): Required<CleanOptions> {
  return {
    markdown: options.markdown ?? true,
    emoji: options.emoji ?? true,
    stageDirections: options.stageDirections ?? true,
    serviceClichés: options.serviceClichés ?? true,
    assistantPreamble: options.assistantPreamble ?? true,
    wrappingQuotes: options.wrappingQuotes ?? true,
    trailingPeriod: options.trailingPeriod ?? true,
    keepLineBreaks: options.keepLineBreaks ?? false,
  };
}

/** 去 Markdown 装饰（保留内部文本）。 */
function stripMarkdown(value: string): string {
  let result = value;
  // 代码块围栏：保留块内文本。
  result = result.replace(/```(?:[A-Za-z0-9_-]+)?\s*([\s\S]*?)```/gu, '$1');
  // 图片与链接。
  result = result.replace(/!\[[^\]]*\]\([^)]*\)/gu, '');
  result = result.replace(/\[([^\]]+)\]\([^)]*\)/gu, '$1');
  // 粗体、删除线、行内代码。
  result = result.replace(/(\*\*|__)(.+?)\1/gu, '$2');
  result = result.replace(/~~(.+?)~~/gu, '$1');
  result = result.replace(/`([^`]*)`/gu, '$1');
  // 斜体（避免误伤相邻星号）。
  result = result.replace(/(?<!\*)\*([^*\n]{1,80})\*(?!\*)/gu, '$1');
  result = result.replace(/(?<!_)_([^_\n]{1,80})_(?!_)/gu, '$1');
  // 标题、列表、引用。
  result = result.replace(/^#{1,6}\s+/gmu, '');
  result = result.replace(/^\s*[-*+•]\s+/gmu, '');
  result = result.replace(/^\s*>\s?/gmu, '');
  return result;
}

/** 去掉句首 / 句尾的成对动作括注（≤24 字且内容像动作）。 */
function stripEdgeActionParens(text: string): string {
  let value = text;
  for (let round = 0; round < 2; round += 1) {
    const leading = /^[（(【\[]([^（）()【】\[\]]{1,24})[）)】\]]\s*/u.exec(value);
    if (leading !== null && ACTION_CUE.test(leading[1] ?? '')) {
      value = value.slice(leading[0].length);
      continue;
    }
    const trailing = /\s*[（(【\[]([^（）()【】\[\]]{1,24})[）)】\]]$/u.exec(value);
    if (trailing !== null && ACTION_CUE.test(trailing[1] ?? '')) {
      value = value.slice(0, value.length - trailing[0].length);
      continue;
    }
    break;
  }
  return value;
}

/** 去掉包裹整段文本的中英文引号（最多两轮，处理多层包裹）。 */
function stripWrappingQuotes(text: string): string {
  let value = text.trim();
  for (let round = 0; round < 2; round += 1) {
    const first = value[0];
    const last = value[value.length - 1];
    if (
      value.length >= 2 &&
      first !== undefined &&
      last !== undefined &&
      /["'“”「」『』《》]/.test(first) &&
      /["'“”「」『』《》]/.test(last)
    ) {
      value = value.slice(1, -1).trim();
    } else {
      break;
    }
  }
  return value;
}

/** 清理删除短语后残留的标点（连续逗号、首尾逗号、逗号接句末标点）。 */
function tidyPunctuation(text: string): string {
  return text
    .replace(/[，,、]{2,}/gu, '，')
    .replace(/[，,、]\s*([。！？!?…；;])/gu, '$1')
    .replace(/^[，,、；;\s]+/u, '')
    .replace(/[，,、；;]+$/u, '')
    .trim();
}

/** 多轮删除英文助手收尾语（收尾语可能连续出现）。 */
function stripAssistantClosers(value: string): string {
  let current = value;
  for (let round = 0; round < 3; round += 1) {
    let changed = false;
    for (const pattern of EN_ASSISTANT_CLOSERS) {
      const next = current.replace(pattern, '');
      if (next !== current) {
        current = next;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return current;
}

/**
 * 出站清洗（所有生成结果统一经过）：
 * - 去 Markdown / emoji / 包裹引号 / 整行动作旁白 / 句末「。」/ 中英文客服套话 / 思考残留；
 * - 新增英文助手开场白与收尾语清理；
 * - 只处理整行或首尾成对动作旁白，不删除句内正常括号内容；
 * - 清洗后为空时返回空串（调用方决定回退原文，保证消息非空）。
 */
export function cleanOutbound(text: string, options: CleanOptions = {}): string {
  const resolved = resolveCleanOptions(options);
  const original = text.trim();
  if (original === '') return '';
  let value = original;

  if (resolved.markdown) value = stripMarkdown(value);
  if (resolved.emoji) value = value.replace(EMOJI_PATTERN, '');

  // 按行处理：丢弃思考残留行与整行动作旁白行。
  const keptLines: string[] = [];
  for (const rawLine of value.split('\n')) {
    let line = rawLine.trim();
    if (line === '') continue;
    if (resolved.stageDirections) {
      if (NARRATION_LINE_PREFIX.test(line)) continue;
      line = line.replace(THOUGHT_LINE_PREFIX, '');
      for (const pattern of INLINE_THINKING_PATTERNS) line = line.replace(pattern, '');
      line = line.trim();
      if (line === '') continue;
      if (WHOLE_LINE_NARRATION.test(line)) continue;
    }
    keptLines.push(line);
  }
  value = resolved.keepLineBreaks ? keptLines.join('\n') : keptLines.join(' ');

  if (resolved.serviceClichés) {
    for (const pattern of ZH_SERVICE_PHRASES) value = value.replace(pattern, '');
    for (const pattern of EN_SERVICE_PHRASES) value = value.replace(pattern, '');
  }

  if (resolved.assistantPreamble) {
    for (const pattern of EN_ASSISTANT_OPENERS) value = value.replace(pattern, '');
    value = stripAssistantClosers(value);
  }

  if (resolved.stageDirections) value = stripEdgeActionParens(value);

  // 压缩空白（保留换行时逐行压缩；默认单行压平）。
  if (resolved.keepLineBreaks) {
    value = value
      .split('\n')
      .map((line) => line.replace(/[ \t]+/gu, ' ').trim())
      .filter((line) => line !== '')
      .join('\n');
  } else {
    value = value.replace(/\s+/gu, ' ').trim();
  }

  if (resolved.wrappingQuotes) value = stripWrappingQuotes(value);
  if (resolved.trailingPeriod) value = value.replace(/[。]+$/u, '').trim();
  if (resolved.wrappingQuotes) value = stripWrappingQuotes(value);

  value = tidyPunctuation(value);
  return value;
}
