/**
 * CLI 命令分发与退出码映射。
 *
 * `runCli(argv, io)` 可在进程内测试：不依赖子进程、不调用 `process.exit`，
 * 只返回退出码；bin 入口（src/index.ts）负责写入 `process.exitCode`。
 */

import { LlmRequestError, LlmTimeoutError, ProviderConfigError } from '@remove-ai-feel/rewriter';
import { runBenchmark } from './commands/benchmark.ts';
import { runClean } from './commands/clean.ts';
import { runEval } from './commands/eval.ts';
import { runLint } from './commands/lint.ts';
import { runModels } from './commands/models.ts';
import { runPrompt } from './commands/prompt.ts';
import { runProviders } from './commands/providers.ts';
import { runRewrite } from './commands/rewrite.ts';
import { runScore } from './commands/score.ts';
import { CliError } from './errors.ts';
import { createDefaultIo, writeLine } from './io.ts';
import type { CliIo } from './io.ts';

/** CLI 版本（与 packages/cli/package.json 保持一致）。 */
export const CLI_VERSION = '0.1.0';

/** 全局帮助文本。 */
const GLOBAL_USAGE = `remove-ai-feel ${CLI_VERSION} — 让 DeepSeek 与 ChatGPT 说人话

用法：remove-ai-feel <命令> [选项]

命令：
  lint       检测文本 AI 味（离线；文件或 stdin）
  clean      清洗 AI 装饰：Markdown / emoji / 旁白 / 客服套话（离线）
  score      结构指标 + 文风评分 + 目标对照（离线）
  prompt     预览提供方提示词与采样参数（离线）
  providers  列出提示词包、默认模型、环境变量与场景参数（离线）
  models     列出多模型家族 / 型号提示词工程（离线）
  eval       在标注语料上评测检测准确率（离线）
  benchmark  按配置批量评测数据集，生成报告与 SVG 结果图（离线）
  rewrite    调用模型生成 / 改写，不达标最多重写一次（默认需密钥；--dry-run 不联网）

全局选项：
  -h, --help     显示帮助
  -V, --version  显示版本

示例：
  remove-ai-feel lint draft.txt --provider deepseek
  pbpaste | remove-ai-feel lint --provider chatgpt --json
  remove-ai-feel score draft.txt
  remove-ai-feel prompt --provider deepseek --scene chat --topic "回复朋友约饭"
  remove-ai-feel eval tests/fixtures/corpus/external/cred/deepseek-qa-benchmark.jsonl --provider deepseek
  remove-ai-feel benchmark --config eval/benchmark.config.json
  remove-ai-feel rewrite --provider deepseek --dry-run

各命令的详细选项见 remove-ai-feel <命令> --help。`;

/**
 * 把命令抛出的异常映射为退出码（Spec FR-9）。
 *
 * @param error 捕获到的异常
 * @param io 用于输出错误提示的 I/O
 * @returns 退出码：2 参数 / 配置错误；3 模型请求错误
 */
function handleCliError(error: unknown, io: CliIo): number {
  if (error instanceof CliError) {
    io.stderr(`${error.message}\n`);
    return error.exitCode;
  }
  if (error instanceof ProviderConfigError) {
    io.stderr(`${error.message}\n`);
    return 2;
  }
  if (error instanceof LlmTimeoutError) {
    io.stderr(`模型请求超时：${error.message}\n`);
    return 3;
  }
  if (error instanceof LlmRequestError) {
    io.stderr(`模型请求失败：${error.message}\n`);
    return 3;
  }
  const message = error instanceof Error ? error.message : String(error);
  io.stderr(`执行失败：${message}\n`);
  return 2;
}

/**
 * 执行 CLI（进程内可测试）。
 *
 * @param argv 参数数组（不含 node / 脚本路径）
 * @param io 可注入的 I/O，缺省使用进程标准流
 * @returns 退出码：0 成功 / 1 未达标 / 2 参数或配置错误 / 3 模型请求错误
 */
export async function runCli(argv: readonly string[], io: Partial<CliIo> = {}): Promise<number> {
  const fallback = createDefaultIo();
  const resolved: CliIo = {
    stdout: io.stdout ?? fallback.stdout,
    stderr: io.stderr ?? fallback.stderr,
    readStdin: io.readStdin ?? fallback.readStdin,
  };

  try {
    // `pnpm run raf -- <命令>` 会把分隔符 `--` 原样传给脚本：忽略 argv 开头的分隔符，
    // 保证 README / constitution 中记录的 `pnpm raf -- lint ...` 用法可用。
    const args = argv[0] === '--' ? argv.slice(1) : argv;
    const [command, ...rest] = args;
    if (command === undefined || command === '--help' || command === '-h' || command === 'help') {
      writeLine(resolved, GLOBAL_USAGE);
      return 0;
    }
    if (command === '--version' || command === '-V') {
      writeLine(resolved, `remove-ai-feel ${CLI_VERSION}`);
      return 0;
    }

    switch (command) {
      case 'lint':
        return await runLint(rest, resolved);
      case 'clean':
        return await runClean(rest, resolved);
      case 'score':
        return await runScore(rest, resolved);
      case 'prompt':
        return await runPrompt(rest, resolved);
      case 'providers':
        return await runProviders(rest, resolved);
      case 'models':
        return await runModels(rest, resolved);
      case 'eval':
        return await runEval(rest, resolved);
      case 'benchmark':
        return await runBenchmark(rest, resolved);
      case 'rewrite':
        return await runRewrite(rest, resolved);
      default:
        throw new CliError(2, `未知命令：${command}\n\n${GLOBAL_USAGE}`);
    }
  } catch (error) {
    return handleCliError(error, resolved);
  }
}
