/**
 * remove-ai-feel 提示词包类型契约（冻结）。
 *
 * 本文件是 `@remove-ai-feel/prompts` 的公共类型来源，被 rewriter / cli 引用。
 * 修改公共类型属于跨包契约变更，必须先由协调 Agent 记录 Decision 并同步各包。
 */

import type { LintIssue, ProviderId, StyleScene } from '@remove-ai-feel/core';

/** 提示词语言：DeepSeek 包默认中文，ChatGPT 包默认英文，两者都支持双语。 */
export type PromptLanguage = 'zh' | 'en';

/** 调用方可覆盖的场景约束（缺省值见 SCENE_DEFAULTS）。 */
export interface PromptConstraints {
  /** 目标最大字数（中文按字、英文按词）。 */
  maxChars?: number;
  /** 目标最大句数。 */
  maxSentences?: number;
  /** 目标最少句数。 */
  minSentences?: number;
  /** 单句最多逗号数。 */
  maxCommas?: number;
  /** 最多问句数。 */
  maxQuestions?: number;
  /** 禁止 Markdown 装饰（默认 true，long-form 场景默认 false）。 */
  noMarkdown?: boolean;
  /** 允许提问（默认 true）。 */
  allowQuestions?: boolean;
}

/** 生成类提示词请求。 */
export interface HumanizePromptRequest {
  provider: ProviderId;
  scene: StyleScene;
  /** 提示词语言；缺省用提供方包的默认语言。 */
  language?: PromptLanguage;
  /** 话题 / 上下文 / 要生成什么。 */
  topic?: string;
  /** 说话人或写作者的声音卡描述（人设、语气、口头禅）。 */
  persona?: string;
  /** 受众。 */
  audience?: string;
  /** 额外要求（追加到场景规则之后）。 */
  extraInstructions?: string;
  /** 覆盖场景默认约束。 */
  constraints?: PromptConstraints;
  /** 人类样句（few-shot，学节奏不照抄），建议 1–3 条。 */
  sampleLines?: readonly string[];
}

/** 提示词包内部构建请求（已去掉 provider，语言已确定）。 */
export interface PackBuildRequest {
  scene: StyleScene;
  language: PromptLanguage;
  topic?: string;
  persona?: string;
  audience?: string;
  extraInstructions?: string;
  constraints?: PromptConstraints;
  sampleLines?: readonly string[];
}

/** 改写类提示词请求：在生成请求之上加入待改写文本与检测问题。 */
export interface RewritePromptRequest extends HumanizePromptRequest {
  /** 上一轮生成 / 待改写的失败文本。 */
  failedText: string;
  /** 上一轮检测出的问题（error 优先）。 */
  issues: readonly LintIssue[];
  /** 第几次尝试（1 起；重写时 ≥2）。 */
  attempt: number;
}

/** 提示词包内部改写请求。 */
export interface PackRewriteRequest extends PackBuildRequest {
  failedText: string;
  issues: readonly LintIssue[];
  attempt: number;
}

/** 采样 / 推理参数（按提供方与场景给出）；未赋值表示使用提供方默认。 */
export interface ProviderParameters {
  /** DeepSeek / 传统 Chat Completions 温度。 */
  temperature?: number;
  /** DeepSeek thinking 模式开关。 */
  thinking?: 'enabled' | 'disabled';
  /** ChatGPT 推理强度。 */
  reasoningEffort?: 'minimal' | 'low' | 'medium' | 'high';
  /** ChatGPT 输出啰嗦程度（支持时）。 */
  verbosity?: 'low' | 'medium' | 'high';
  /** 最大输出 token 数。 */
  maxOutputTokens?: number;
  /** 参数选择说明（供 CLI providers 命令与文档展示）。 */
  notes: readonly string[];
}

/** 构建完成的提示词。 */
export interface BuiltPrompt {
  provider: ProviderId;
  /** 提示词包版本（进入评测记录，便于对比不同版本效果）。 */
  packVersion: string;
  scene: StyleScene;
  language: PromptLanguage;
  system: string;
  user: string;
  parameters: ProviderParameters;
}

/** 提示词包元信息。 */
export interface PromptPackMeta {
  provider: ProviderId;
  /** 语义化版本：提示词内容变化时递增。 */
  version: string;
  label: string;
  defaultLanguage: PromptLanguage;
  /** 支持的语言。 */
  languages: readonly PromptLanguage[];
  /** 包的一句话说明。 */
  description: string;
}

/** 场景默认约束（提示词软目标；lint 的硬上限由调用方按场景放宽）。 */
export interface SceneDefaults {
  maxChars: number;
  maxSentences: number;
  minSentences?: number;
  maxCommas: number;
  maxQuestions?: number;
  noMarkdown: boolean;
}

/** 场景对应的 lint 硬上限（由场景默认值放宽得出，供 CLI / 重写管线复用）。 */
export interface SceneLintLimits {
  /** 单条文本最大可见字数。 */
  maxChars: number;
  /** 单条文本最大逗号数。 */
  maxCommas: number;
  /** 单条文本最大问句数；缺省不限制。 */
  maxQuestions?: number;
  /** AI 腔分数上限。 */
  aiScoreLimit: number;
}

/** 提供方提示词包。 */
export interface PromptPack {
  meta: PromptPackMeta;
  /** 场景采样参数。 */
  parametersFor(scene: StyleScene): ProviderParameters;
  /** 构建生成提示词。 */
  build(request: PackBuildRequest): { system: string; user: string };
  /** 构建带纠正问题的改写提示词。 */
  buildRewrite(request: PackRewriteRequest): { system: string; user: string };
}

/** 场景默认约束表（prompts 包导出具体值，此处只声明类型）。 */
export type SceneDefaultsTable = Readonly<Record<StyleScene, SceneDefaults>>;
