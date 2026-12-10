/**
 * `score` 命令：结构指标 + 文风评分 + 目标对照（离线）。
 *
 * 对每个文件 / stdin 计算 `structureMetrics`、`styleScore` 与 `evaluateStyleTargets`；
 * 任一目标未通过时退出码 1。角色相似度缺省为 0（无对比文本时按 0 计）。
 */

import { evaluateStyleTargets, structureMetrics, styleScore } from '@remove-ai-feel/core';
import { parseCommandOptions, parseNumberOption, resolveProvider } from '../args.ts';
import { readTextSources, writeJson, writeLine } from '../io.ts';
import type { CliIo } from '../io.ts';

/** 命令用法。 */
const USAGE = `用法：remove-ai-feel score [文件...] [选项]

输出结构指标（句长 / 短句率 / 逗号 / 问句 / 破折号 / 列表）、文风评分与逐项目标对照。
无文件参数时读取 stdin；文件不可读或为空时向 stderr 报错并继续处理其余文件。

选项：
  -p, --provider <deepseek|chatgpt>  对照画像（默认 deepseek）
      --role-similarity <0-1>         角色 / 说话人两两相似度（默认 0）
      --json                          输出 JSON
  -h, --help                          显示帮助

退出码：0 目标全过；1 有目标未过；2 参数 / 文件 / 输入错误。`;

/**
 * 执行 score 命令。
 *
 * @param args 命令参数（不含命令名）
 * @param io 注入的 I/O
 * @returns 退出码
 */
export async function runScore(args: readonly string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseCommandOptions(
    args,
    {
      provider: { type: 'string', short: 'p' },
      'role-similarity': { type: 'string' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
    USAGE,
  );
  if (values.help === true) {
    writeLine(io, USAGE);
    return 0;
  }

  const provider = resolveProvider(values.provider);
  const roleSimilarity =
    parseNumberOption(values['role-similarity'], '--role-similarity', { min: 0, max: 1 }) ?? 0;
  const { sources, errors } = await readTextSources(positionals, io);
  for (const error of errors) io.stderr(`${error.message}\n`);

  const results = sources.map((source) => {
    const metrics = structureMetrics([source.text]);
    const score = styleScore(metrics, { provider, roleSimilarity });
    const targets = evaluateStyleTargets(metrics, roleSimilarity, provider);
    return { source: source.source, metrics, styleScore: score, targets };
  });
  // 退出码取最严重值：输入失败（2）> 目标未过（1）> 目标全过（0）。
  const passed =
    errors.length === 0 && results.length > 0 && results.every((result) => result.targets.passed);
  const exitCode = passed ? 0 : errors.length > 0 ? 2 : 1;

  if (values.json === true) {
    writeJson(io, { provider, roleSimilarity, passed, results, errors });
    return exitCode;
  }

  for (const [index, result] of results.entries()) {
    if (index > 0) writeLine(io);
    const { metrics } = result;
    writeLine(
      io,
      `[score] source=${result.source} 语言=${metrics.language} 文风分=${result.styleScore}/100 目标：${
        result.targets.passed ? 'PASS' : 'FAIL'
      }`,
    );
    writeLine(
      io,
      `  句数 ${metrics.sentenceCount} · 平均句长 ${metrics.avgSentenceLength} · 短句占比 ${metrics.shortSentenceRatio} · 逗号/千字词 ${metrics.commasPerKilo} · 问句率 ${metrics.questionRatio} · 破折号/千字词 ${metrics.emDashPerKilo} · 列表占比 ${metrics.bulletRatio} · 加粗占比 ${metrics.boldRatio}`,
    );
    for (const check of result.targets.checks) {
      const direction = check.direction === 'max' ? '≤' : '≥';
      writeLine(
        io,
        `  ${check.passed ? 'PASS' : 'FAIL'} ${check.label}：${check.value}（目标 ${direction} ${check.target}）`,
      );
    }
  }
  return exitCode;
}
