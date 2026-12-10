/**
 * 参数解析与校验工具（node:util parseArgs，零依赖）。
 *
 * 只有统一的参数校验入口：未知参数 / 非法枚举 / 非法数值都转成退出码 2 的中文错误，
 * 避免每个命令重复写 try/catch 与提示文案。
 */

import { parseArgs } from 'node:util';
import type { ProviderId, StyleScene } from '@remove-ai-feel/core';
import { PROVIDER_IDS, STYLE_SCENES } from '@remove-ai-feel/core';
import type { PromptLanguage } from '@remove-ai-feel/prompts';
import { CliError } from './errors.ts';

/** 单个选项定义（与 `node:util` parseArgs 的最小交集）。 */
export interface OptionSpec {
  type: 'string' | 'boolean';
  short?: string;
}

/** 选项定义表。 */
export type OptionSpecs = Record<string, OptionSpec>;

/** 按选项定义推导出的解析结果类型。 */
export type ParsedValues<S extends OptionSpecs> = {
  [K in keyof S]: S[K]['type'] extends 'string' ? string | undefined : boolean | undefined;
};

/** 解析结果。 */
export interface ParsedCommandArgs<S extends OptionSpecs> {
  values: ParsedValues<S>;
  positionals: string[];
}

/**
 * 解析命令参数；`parseArgs` 抛出的未知选项 / 缺少取值等错误统一转成退出码 2。
 *
 * @param args 命令参数（不含命令名）
 * @param options 选项定义
 * @param usage 该命令的用法说明（错误时追加提示）
 */
export function parseCommandOptions<S extends OptionSpecs>(
  args: readonly string[],
  options: S,
  usage: string,
): ParsedCommandArgs<S> {
  try {
    const parsed = parseArgs({
      args: [...args],
      options,
      allowPositionals: true,
      strict: true,
    });
    return {
      values: parsed.values as unknown as ParsedValues<S>,
      positionals: parsed.positionals,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new CliError(2, `参数错误：${reason}\n\n${usage}`);
  }
}

/** 校验 provider 选项，缺省 deepseek。 */
export function resolveProvider(
  value: string | undefined,
  fallback: ProviderId = 'deepseek',
): ProviderId {
  if (value === undefined) return fallback;
  const matched = PROVIDER_IDS.find((provider) => provider === value);
  if (matched === undefined) {
    throw new CliError(2, `未知 provider：${value}（可选：${PROVIDER_IDS.join('、')}）`);
  }
  return matched;
}

/** 校验 scene 选项，缺省 chat。 */
export function resolveScene(value: string | undefined, fallback: StyleScene = 'chat'): StyleScene {
  if (value === undefined) return fallback;
  const matched = STYLE_SCENES.find((scene) => scene === value);
  if (matched === undefined) {
    throw new CliError(2, `未知 scene：${value}（可选：${STYLE_SCENES.join('、')}）`);
  }
  return matched;
}

/** 校验提示词语言选项（zh / en）；未传返回 undefined（由提示词包决定默认语言）。 */
export function resolvePromptLanguage(value: string | undefined): PromptLanguage | undefined {
  if (value === undefined) return undefined;
  if (value === 'zh' || value === 'en') return value;
  throw new CliError(2, `未知 language：${value}（可选：zh、en）`);
}

/** 解析浮点选项并校验范围；未传返回 undefined。 */
export function parseNumberOption(
  value: string | undefined,
  optionName: string,
  options: { min?: number; max?: number } = {},
): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new CliError(2, `${optionName} 必须是数字，收到：${value}`);
  }
  if (options.min !== undefined && parsed < options.min) {
    throw new CliError(2, `${optionName} 不能小于 ${options.min}，收到：${value}`);
  }
  if (options.max !== undefined && parsed > options.max) {
    throw new CliError(2, `${optionName} 不能大于 ${options.max}，收到：${value}`);
  }
  return parsed;
}

/** 解析非负整数选项；未传返回 undefined。 */
export function parseIntegerOption(
  value: string | undefined,
  optionName: string,
  options: { min?: number; max?: number } = {},
): number | undefined {
  const parsed = parseNumberOption(value, optionName, options);
  if (parsed === undefined) return undefined;
  if (!Number.isInteger(parsed)) {
    throw new CliError(2, `${optionName} 必须是整数，收到：${value}`);
  }
  return parsed;
}

/** 校验位置参数数量上限；超出抛退出码 2。 */
export function assertMaxPositionals(
  positionals: readonly string[],
  max: number,
  commandName: string,
): void {
  if (positionals.length > max) {
    const hint = max === 1 ? '最多接受一个文件参数' : `最多接受 ${max} 个参数`;
    throw new CliError(2, `${commandName} ${hint}，收到 ${positionals.length} 个`);
  }
}
