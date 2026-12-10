/**
 * `prompt` 命令：预览提供方提示词与采样参数（离线，不需要密钥）。
 *
 * 文本模式按 system / user / parameters 三段展示；`--json` 输出完整 BuiltPrompt。
 */

import { STYLE_SCENES } from '@remove-ai-feel/core';
import { buildHumanizePrompt, getPromptPack } from '@remove-ai-feel/prompts';
import {
  parseCommandOptions,
  resolvePromptLanguage,
  resolveProvider,
  resolveScene,
} from '../args.ts';
import { writeJson, writeLine } from '../io.ts';
import type { CliIo } from '../io.ts';

/** 命令用法。 */
const USAGE = `用法：remove-ai-feel prompt [选项]

预览某提供方在指定场景下使用的完整提示词与采样参数（不联网、不需要密钥）。

选项：
  -p, --provider <deepseek|chatgpt>  提供方（默认 deepseek）
  -s, --scene <chat|post|reply|long-form|thought>  场景（默认 chat）
  -l, --language <zh|en>             提示词语言（缺省用提供方包默认语言）
      --topic <文本>                 话题 / 要生成什么
      --persona <文本>               说话人 / 写作者人设
      --audience <文本>              受众
      --extra <文本>                 额外要求
      --json                         输出 JSON
  -h, --help                         显示帮助

退出码：0 成功；2 参数错误。`;

/** 渲染采样参数（文本模式）。 */
function renderParametersText(parameters: {
  temperature?: number;
  thinking?: string;
  reasoningEffort?: string;
  verbosity?: string;
  maxOutputTokens?: number;
  notes: readonly string[];
}): string[] {
  const lines: string[] = [];
  if (parameters.temperature !== undefined) lines.push(`temperature: ${parameters.temperature}`);
  if (parameters.thinking !== undefined) lines.push(`thinking: ${parameters.thinking}`);
  if (parameters.reasoningEffort !== undefined) {
    lines.push(`reasoningEffort: ${parameters.reasoningEffort}`);
  }
  if (parameters.verbosity !== undefined) lines.push(`verbosity: ${parameters.verbosity}`);
  if (parameters.maxOutputTokens !== undefined) {
    lines.push(`maxOutputTokens: ${parameters.maxOutputTokens}`);
  }
  for (const note of parameters.notes) lines.push(`说明：${note}`);
  return lines;
}

/**
 * 执行 prompt 命令。
 *
 * @param args 命令参数（不含命令名）
 * @param io 注入的 I/O
 * @returns 退出码
 */
export async function runPrompt(args: readonly string[], io: CliIo): Promise<number> {
  const { values } = parseCommandOptions(
    args,
    {
      provider: { type: 'string', short: 'p' },
      scene: { type: 'string', short: 's' },
      language: { type: 'string', short: 'l' },
      topic: { type: 'string' },
      persona: { type: 'string' },
      audience: { type: 'string' },
      extra: { type: 'string' },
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
  const language = resolvePromptLanguage(values.language);
  const prompt = buildHumanizePrompt({
    provider,
    scene,
    language,
    topic: values.topic,
    persona: values.persona,
    audience: values.audience,
    extraInstructions: values.extra,
  });

  if (values.json === true) {
    writeJson(io, prompt);
    return 0;
  }

  const pack = getPromptPack(provider);
  writeLine(
    io,
    `# ${pack.meta.label} · 场景 ${prompt.scene} · 语言 ${prompt.language} · 版本 ${prompt.packVersion}`,
  );
  writeLine(io, `提供方：${provider}（支持场景：${STYLE_SCENES.join('、')}）`);
  writeLine(io);
  writeLine(io, '----- system -----');
  writeLine(io, prompt.system);
  writeLine(io);
  writeLine(io, '----- user -----');
  writeLine(io, prompt.user);
  writeLine(io);
  writeLine(io, '----- parameters -----');
  for (const line of renderParametersText(prompt.parameters)) writeLine(io, line);
  return 0;
}
