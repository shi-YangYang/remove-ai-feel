/** 模型家族 / 型号注册表：所有模型提示词工程都位于 models/<family>/<model>/。 */
import type { ModelSpec } from './types.ts';
import glm54 from './glm/glm-5.4/prompt.ts';
import glm53 from './glm/glm-5.3/prompt.ts';
import glm53flash from './glm/glm-5.3-flash/prompt.ts';
import ds1214 from './deepseek/deepseek-v4.1-flash-1214/prompt.ts';
import ds1017 from './deepseek/deepseek-v4.1-flash-1017/prompt.ts';
import dspro from './deepseek/deepseek-v4-pro/prompt.ts';
import qwen4 from './qwen/qwen4-max/prompt.ts';
import qwen38max from './qwen/qwen3.8-max/prompt.ts';
import qwen38flash from './qwen/qwen3.8-flash/prompt.ts';
import qwen37plus from './qwen/qwen3.7-plus/prompt.ts';
import minimax from './minimax/minimax-m3/prompt.ts';
import gpt6 from './chatgpt/gpt-6-luna/prompt.ts';
import gpt56 from './chatgpt/gpt-5.6-luna/prompt.ts';
import gpt63 from './chatgpt/gpt-6.3-astra/prompt.ts';

export const MODEL_SPECS: readonly ModelSpec[] = [
  glm54,
  glm53,
  glm53flash,
  ds1214,
  ds1017,
  dspro,
  qwen4,
  qwen38max,
  qwen38flash,
  qwen37plus,
  minimax,
  gpt6,
  gpt56,
  gpt63,
];

export function getModelSpec(id: string): ModelSpec {
  const spec = MODEL_SPECS.find((item) => item.id === id);
  if (!spec) throw new Error(`未知模型型号：${id}`);
  return spec;
}

export function listModelSpecs(): readonly ModelSpec[] {
  return MODEL_SPECS;
}

export function listModelFamilies(): readonly string[] {
  return [...new Set(MODEL_SPECS.map((spec) => spec.family))];
}
