/** `models` 命令：列出多模型家族 / 型号工程与真实 API 入口（离线）。 */
import { listModelSpecs } from '@remove-ai-feel/prompts';
import { parseCommandOptions } from '../args.ts';
import { writeJson, writeLine } from '../io.ts';
import type { CliIo } from '../io.ts';

const USAGE = `用法：remove-ai-feel models [选项]

列出 models/<family>/<version>/ 下的模型提示词工程、API 模型 id 与订阅入口（离线）。

选项：
      --json    输出 JSON
  -h, --help    显示帮助`;

export async function runModels(args: readonly string[], io: CliIo): Promise<number> {
  const { values } = parseCommandOptions(
    args,
    { json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
    USAGE,
  );
  if (values.help === true) {
    writeLine(io, USAGE);
    return 0;
  }
  const models = listModelSpecs().map((spec) => ({
    id: spec.id,
    family: spec.family,
    provider: spec.provider,
    apiModel: spec.apiModel,
    defaultLanguage: spec.defaultLanguage,
    promptVersion: spec.promptVersion,
  }));
  if (values.json === true) {
    writeJson(io, { models });
    return 0;
  }
  writeLine(io, 'remove-ai-feel · 模型版本工程');
  for (const model of models) {
    writeLine(
      io,
      `${model.family}/${model.id}  provider=${model.provider}  apiModel=${model.apiModel}  lang=${model.defaultLanguage}  v${model.promptVersion}`,
    );
  }
  return 0;
}
