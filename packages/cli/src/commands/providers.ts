/**
 * `providers` 命令：列出提示词包、默认模型、环境变量与各场景参数（离线）。
 *
 * 不读取密钥值：只展示环境变量名与默认值，密钥缺失不影响本命令。
 */

import { PROVIDER_IDS, STYLE_SCENES } from '@remove-ai-feel/core';
import { getPromptPack } from '@remove-ai-feel/prompts';
import { resolveProviderConfig } from '@remove-ai-feel/rewriter';
import { parseCommandOptions } from '../args.ts';
import { writeJson, writeLine } from '../io.ts';
import type { CliIo } from '../io.ts';

/** 命令用法。 */
const USAGE = `用法：remove-ai-feel providers [选项]

列出 DeepSeek / ChatGPT 提示词包元信息、默认模型、环境变量与各场景采样参数（离线）。

选项：
      --json    输出 JSON
  -h, --help    显示帮助

退出码：0 成功；2 参数错误。`;

/** 单个场景参数的一行文本。 */
function renderSceneParameterText(scene: string, parameters: Record<string, unknown>): string {
  const parts: string[] = [];
  if (typeof parameters.temperature === 'number')
    parts.push(`temperature=${parameters.temperature}`);
  if (typeof parameters.thinking === 'string') parts.push(`thinking=${parameters.thinking}`);
  if (typeof parameters.reasoningEffort === 'string') {
    parts.push(`reasoning_effort=${parameters.reasoningEffort}`);
  }
  if (typeof parameters.verbosity === 'string') parts.push(`verbosity=${parameters.verbosity}`);
  if (typeof parameters.maxOutputTokens === 'number') {
    parts.push(`max_tokens=${parameters.maxOutputTokens}`);
  }
  return `  ${scene}  ${parts.join(' ')}`;
}

/**
 * 执行 providers 命令。
 *
 * @param args 命令参数（不含命令名）
 * @param io 注入的 I/O
 * @returns 退出码
 */
export async function runProviders(args: readonly string[], io: CliIo): Promise<number> {
  const { values } = parseCommandOptions(
    args,
    {
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
    USAGE,
  );
  if (values.help === true) {
    writeLine(io, USAGE);
    return 0;
  }

  const providers = PROVIDER_IDS.map((provider) => {
    const pack = getPromptPack(provider);
    // 用空环境变量解析，只展示默认值与变量名，避免把本机配置（尤其是密钥）带进输出。
    const config = resolveProviderConfig(provider, {});
    return {
      provider,
      label: pack.meta.label,
      version: pack.meta.version,
      defaultLanguage: pack.meta.defaultLanguage,
      languages: pack.meta.languages,
      description: pack.meta.description,
      apiKeyEnv: config.apiKeyEnv,
      baseUrlEnv: config.baseUrlEnv,
      modelEnv: config.modelEnv,
      defaultBaseUrl: config.defaultBaseUrl,
      defaultModel: config.defaultModel,
      parameters: STYLE_SCENES.map((scene) => ({
        scene,
        ...pack.parametersFor(scene),
      })),
    };
  });

  if (values.json === true) {
    writeJson(io, { providers });
    return 0;
  }

  writeLine(io, 'remove-ai-feel · 提示词包与提供方信息');
  for (const item of providers) {
    writeLine(io);
    writeLine(io, `## ${item.label}（${item.provider}）`);
    writeLine(
      io,
      `版本：${item.version} · 默认语言：${item.defaultLanguage} · 支持：${item.languages.join('、')}`,
    );
    writeLine(io, `说明：${item.description}`);
    writeLine(io, `默认模型：${item.defaultModel}（${item.modelEnv}）`);
    writeLine(io, `默认 base URL：${item.defaultBaseUrl}（${item.baseUrlEnv}）`);
    writeLine(io, `API 密钥：${item.apiKeyEnv}（缺失时 rewrite 报配置错误，退出码 2）`);
    writeLine(io, '场景参数：');
    for (const parameters of item.parameters) {
      writeLine(io, renderSceneParameterText(parameters.scene, parameters));
    }
    for (const note of item.parameters[0]?.notes ?? []) writeLine(io, `  说明：${note}`);
  }
  return 0;
}
