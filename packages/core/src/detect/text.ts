/**
 * 检测用的文本处理工具：引号豁免与可见长度。
 *
 * 引号豁免参考 agent-town `style.ts`（社区 baiguangda-style 的「引号内不计」经验）：
 * 扫描前把成对引号及其内容剥离，避免把台词引用误判为 AI 腔。
 */

/** 成对引号：先开符、后闭符；ASCII 直引号开闭相同。 */
const QUOTE_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['「', '」'],
  ['『', '』'],
  ['“', '”'],
  ['‘', '’'],
  ['"', '"'],
];

/**
 * 去掉成对引号及其内容（引号内不计入规则扫描）。
 * 未闭合的引号按普通字符保留，避免把整段文本误删。
 */
export function stripQuotedContent(text: string): string {
  let result = '';
  let index = 0;
  while (index < text.length) {
    const char = text[index]!;
    const pair = QUOTE_PAIRS.find(([open]) => open === char);
    if (pair === undefined) {
      result += char;
      index += 1;
      continue;
    }
    const closeIndex = text.indexOf(pair[1], index + 1);
    if (closeIndex < 0) {
      result += char;
      index += 1;
      continue;
    }
    index = closeIndex + 1;
  }
  return result;
}

/** 可见长度：去掉空白后的字符数（标点计入，与 dsh-humanizer 的长度归一化口径一致）。 */
export function visibleLength(text: string): number {
  return Array.from(text.replace(/\s/gu, '')).length;
}
