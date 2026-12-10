#!/usr/bin/env node
/**
 * `@remove-ai-feel/cli` 包入口。
 *
 * - 作为代码导入时只导出 `runCli` / `CliIo`（供上层应用进程内调用）；
 * - 作为 bin 直接执行（`node packages/cli/src/index.ts ...`）时运行 CLI 并设置退出码。
 */

import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runCli } from './cli.ts';
import type { CliIo } from './io.ts';

export { runCli, CLI_VERSION } from './cli.ts';
export type { CliIo } from './io.ts';

/** 判断当前模块是否是进程入口（直接 `node index.ts` 执行）。 */
function isEntryPoint(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  void runCli(process.argv.slice(2))
    .then((exitCode) => {
      process.exitCode = exitCode;
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      process.stderr.write(`执行失败：${message}\n`);
      process.exitCode = 2;
    });
}
