/**
 * `lint` 命令：检测文本 AI 味（离线，零 token）。
 *
 * 输入：文件参数或 stdin；输出：分数 / 判定 / 命中规则 / 场景 lint 问题。
 * 退出码：0 未发现问题；1 存在 AI 味（mild / ai）或 lint error；2 参数 / 文件 / 输入错误。
 */

import { detectAiFlavor, lintSpeech } from '@remove-ai-feel/core';
import { resolveLintLimits } from '@remove-ai-feel/prompts';
import { parseCommandOptions, resolveProvider, resolveScene } from '../args.ts';
import { readTextSources, writeJson, writeLine } from '../io.ts';
import type { CliIo } from '../io.ts';

/** 命令用法。 */
const USAGE = `用法：remove-ai-feel lint [文件...] [选项]

逐条检测文本的 AI 腔：无文件参数时读取 stdin，有文件时逐文件处理；
文件不可读或为空时向 stderr 报错并继续处理其余文件。

选项：
  -p, --provider <deepseek|chatgpt>  检测阈值（默认 deepseek）
  -s, --scene <chat|post|reply|long-form|thought>  场景 lint 上限（默认 chat）
      --json                          输出 JSON
  -h, --help                          显示帮助

退出码：0 未发现问题；1 存在 AI 味或 lint error；2 参数 / 文件 / 输入错误。`;

/** 单条检测结果。 */
interface LintResult {
  source: string;
  text?: string;
  score: number;
  verdict: string;
  language: string;
  hits: Array<{
    ruleId: string;
    name: string;
    category: string;
    weight: number;
    matches: number;
  }>;
  issues: Array<{ code: string; severity: 'error' | 'warn'; message: string }>;
}

/**
 * 执行 lint 命令。
 *
 * @param args 命令参数（不含命令名）
 * @param io 注入的 I/O
 * @returns 退出码
 */
export async function runLint(args: readonly string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseCommandOptions(
    args,
    {
      provider: { type: 'string', short: 'p' },
      scene: { type: 'string', short: 's' },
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
  const scene = resolveScene(values.scene);
  const limits = resolveLintLimits(scene);
  const { sources, errors } = await readTextSources(positionals, io);
  for (const error of errors) io.stderr(`${error.message}\n`);

  const results: LintResult[] = sources.map((source) => {
    const flavor = detectAiFlavor(source.text, { provider });
    const issues = lintSpeech(source.text, {
      maxChars: limits.maxChars,
      maxCommas: limits.maxCommas,
      maxQuestions: limits.maxQuestions,
      aiScoreLimit: limits.aiScoreLimit,
      scene,
      provider,
    });
    const result: LintResult = {
      source: source.source,
      score: flavor.score,
      verdict: flavor.verdict,
      language: flavor.language,
      hits: flavor.hits.map((hit) => ({
        ruleId: hit.ruleId,
        name: hit.name,
        category: hit.category,
        weight: hit.weight,
        matches: hit.matches,
      })),
      issues: issues.map((issue) => ({ ...issue })),
    };
    if (source.source === 'stdin') result.text = source.text.trim();
    return result;
  });

  const failed = results.some(
    (result) =>
      result.verdict !== 'human' || result.issues.some((issue) => issue.severity === 'error'),
  );
  // 退出码取最严重值：输入失败（2）> 检测不达标（1）> 通过（0）。
  const exitCode = errors.length > 0 ? 2 : failed ? 1 : 0;
  const summary = {
    sources: results.length,
    human: results.filter((result) => result.verdict === 'human').length,
    mild: results.filter((result) => result.verdict === 'mild').length,
    ai: results.filter((result) => result.verdict === 'ai').length,
    errorIssues: results.reduce(
      (total, result) => total + result.issues.filter((issue) => issue.severity === 'error').length,
      0,
    ),
    passed: !failed && errors.length === 0,
  };

  if (values.json === true) {
    writeJson(io, {
      provider,
      scene,
      ok: !failed && errors.length === 0,
      results,
      summary,
      errors,
    });
    return exitCode;
  }

  if (results.length > 0) {
    for (const result of results) {
      const hitNames = result.hits.map((hit) => hit.name).join('、');
      writeLine(
        io,
        `[${result.verdict}] score=${result.score} source=${result.source} 语言=${result.language} 命中：${
          hitNames === '' ? '无' : hitNames
        }`,
      );
      for (const issue of result.issues) {
        writeLine(io, `  问题[${issue.severity}] ${issue.code}：${issue.message}`);
      }
    }
    const summaryLine = `小结：共 ${summary.sources} 条，human ${summary.human}、mild ${summary.mild}、ai ${summary.ai}；error 问题 ${summary.errorIssues} 条`;
    writeLine(
      io,
      errors.length === 0
        ? `${summaryLine}。`
        : `${summaryLine}；失败 ${errors.length} 个输入（见 stderr）。`,
    );
  }
  return exitCode;
}
