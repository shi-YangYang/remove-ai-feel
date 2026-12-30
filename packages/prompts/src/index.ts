/**
 * `@remove-ai-feel/prompts` 公共入口。
 *
 * 只导出冻结契约（types）与 plan.md 约定的公共 API：
 * 场景默认值 / 约束解析 / lint 上限、提示词包注册表、生成与改写提示词构建。
 */

export * from './types.ts';

export {
  SCENE_DEFAULTS,
  SCENE_DEFAULTS_EN,
  resolveConstraints,
  resolveLintLimits,
} from './shared/scenes.ts';

export {
  PROMPT_PACKS,
  getPromptPack,
  listPromptPacks,
  buildHumanizePrompt,
  buildRewritePrompt,
} from './registry.ts';

export * from './models/types.ts';
export { MODEL_SPECS, getModelSpec, listModelSpecs, listModelFamilies } from './models/registry.ts';
export { buildModelPrompt, buildModelSystem } from './models/shared.ts';
