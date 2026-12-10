/**
 * `clean` 命令：出站清洗（离线）。
 *
 * 去掉 Markdown / emoji / 旁白 / 客服套话 / 助手开场收尾 / 句末句号；
 * 单文件或 stdin 直接输出清洗文本，多文件带来源标题。
 */

import { cleanOutbound } from '@remove-ai-feel/core';
import { parseCommandOptions } from '../args.ts';
import { readTextSources, writeJson, writeLine } from '../io.ts';
import type { CliIo } from '../io.ts';

/** 命令用法。 */
const USAGE = `用法：remove-ai-feel clean [文件...] [选项]

清洗文本中的 AI 装饰（Markdown、emoji、旁白、客服套话、助手开场 / 收尾、句末句号）。
无文件参数时读取 stdin；文件不可读或为空时向 stderr 报错并继续处理其余文件。

选项：
      --keep-line-breaks  保留原有换行（默认压成单行）
      --json              输出 JSON
  -h, --help              显示帮助

退出码：0 成功；2 参数 / 文件 / 输入错误。`;

/**
 * 执行 clean 命令。
 *
 * @param args 命令参数（不含命令名）
 * @param io 注入的 I/O
 * @returns 退出码
 */
export async function runClean(args: readonly string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseCommandOptions(
    args,
    {
      'keep-line-breaks': { type: 'boolean' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
    USAGE,
  );
  if (values.help === true) {
    writeLine(io, USAGE);
    return 0;
  }

  const keepLineBreaks = values['keep-line-breaks'] === true;
  const { sources, errors } = await readTextSources(positionals, io);
  for (const error of errors) io.stderr(`${error.message}\n`);

  const results = sources.map((source) => ({
    source: source.source,
    originalLength: Array.from(source.text.trim()).length,
    text: cleanOutbound(source.text, { keepLineBreaks }),
  }));
  // 退出码取最严重值：输入失败（2）> 成功（0）。
  const exitCode = errors.length > 0 ? 2 : 0;

  if (values.json === true) {
    writeJson(io, {
      results: results.map((result) => ({
        source: result.source,
        originalLength: result.originalLength,
        cleanedLength: Array.from(result.text).length,
        text: result.text,
      })),
      errors,
    });
    return exitCode;
  }

  if (results.length === 0) return exitCode;
  if (results.length === 1 && errors.length === 0) {
    writeLine(io, results[0]?.text ?? '');
    return exitCode;
  }
  for (const [index, result] of results.entries()) {
    if (index > 0) writeLine(io);
    writeLine(io, `> ${result.source}`);
    writeLine(io, result.text);
  }
  return exitCode;
}
