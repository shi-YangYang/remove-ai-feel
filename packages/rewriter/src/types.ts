/**
 * `@remove-ai-feel/rewriter` 公共类型契约。
 *
 * 客户端只负责「一次 HTTP 调用」与参数映射；管线负责「构建提示词 → 调用 → 清洗 →
 * 检测 → 最多一次重写」的编排。类型保持窄而稳定，供 CLI / 上层应用直接消费。
 *
 * 依赖方向：rewriter → prompts → core；本文件不读取环境变量、不包含任何密钥。
 */

import type {
  AiFlavorResult,
  LintIssue,
  ProviderId,
  StructureMetrics,
  StyleScene,
} from '@remove-ai-feel/core';
import type {
  BuiltPrompt,
  PromptConstraints,
  PromptLanguage,
  ProviderParameters,
} from '@remove-ai-feel/prompts';

// ---------------------------------------------------------------------------
// HTTP 客户端
// ---------------------------------------------------------------------------

/** 模型返回的 token 用量（各提供方字段缺失时省略）。 */
export interface LlmUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

/** 一次补全请求（由管线构建，客户端只做映射与发送）。 */
export interface LlmRequest {
  /** 提供方（决定参数映射策略）。 */
  provider: ProviderId;
  /** 模型名（客户端自身 model 优先，由管线透传）。 */
  model: string;
  /** system 提示词。 */
  system: string;
  /** user 提示词。 */
  user: string;
  /** 提供方提示词包给出的采样 / 推理参数。 */
  parameters: ProviderParameters;
  /** 外部取消信号（与超时信号合并）。 */
  signal?: AbortSignal;
}

/** 一次补全结果。 */
export interface LlmResponse {
  /** 模型输出文本；模型返回空文本时为空串（不抛错，由管线回退 / 重写）。 */
  content: string;
  usage?: LlmUsage;
}

/** 可替换的模型客户端：管线只依赖这个接口，测试注入假实现即可离线运行。 */
export interface LlmClient {
  readonly provider: ProviderId;
  readonly model: string;
  complete(request: LlmRequest): Promise<LlmResponse>;
}

/** 客户端工厂选项。未显式传入的字段从环境变量解析（见 resolveProviderConfig）。 */
export interface HttpClientOptions {
  /** 显式 API key（测试 / 上层注入）；缺省读环境变量，缺失时创建客户端抛配置错误。 */
  apiKey?: string;
  /** 显式 base URL，覆盖环境变量与默认值。 */
  baseUrl?: string;
  /** 显式模型名，覆盖环境变量与默认值。 */
  model?: string;
  /** 注入的 fetch（测试用假 fetch，生产用全局 fetch）。 */
  fetchImpl?: typeof fetch;
  /**
   * 自定义请求头（spec-003 FR-1）：默认先设置 `Content-Type` / `Authorization`，
   * 再按名称大小写不敏感地合并自定义头；同名时自定义值覆盖默认值（可覆盖 User-Agent、
   * Authorization 等）。用于 OpenCode Go / DSH 等需要归属头的兼容端点。
   *
   * 安全：这里只放非密钥归属头；API 密钥仍走 `apiKey`，不要放进 headers。
   */
  headers?: Record<string, string>;
  /** 单次请求超时（毫秒），默认 30000。 */
  timeoutMs?: number;
  /** 环境变量来源，默认 process.env（测试可传入空对象验证默认值）。 */
  env?: NodeJS.ProcessEnv;
}

/** 解析后的提供方配置（密钥可缺省，由客户端创建时决定是否报错）。 */
export interface ResolvedProviderConfig {
  provider: ProviderId;
  /** 展示名（CLI providers 命令用）。 */
  label: string;
  /** 环境变量中的 API key；空串 / 空白视为缺失，归一化为 undefined。 */
  apiKey: string | undefined;
  /** 生效的 base URL（不含末尾斜杠）。 */
  baseUrl: string;
  /** 生效的模型名。 */
  model: string;
  /** API key 环境变量名（错误提示用，不含密钥值）。 */
  apiKeyEnv: string;
  /** base URL 环境变量名。 */
  baseUrlEnv: string;
  /** 模型名环境变量名。 */
  modelEnv: string;
  /** 默认 base URL（未配置环境变量时）。 */
  defaultBaseUrl: string;
  /** 默认模型名（未配置环境变量时）。 */
  defaultModel: string;
}

// ---------------------------------------------------------------------------
// 管线
// ---------------------------------------------------------------------------

/** 生成类请求：构建提示词并调用模型，生成后清洗 / 检测 / 最多重写一次。 */
export interface GenerateOptions {
  provider: ProviderId;
  scene: StyleScene;
  /** 提示词语言；缺省用提供方包默认语言（DeepSeek zh、ChatGPT en）。 */
  language?: PromptLanguage;
  /** 话题 / 上下文 / 要生成什么。 */
  topic?: string;
  /** 说话人 / 写作者的声音卡描述。 */
  persona?: string;
  /** 受众。 */
  audience?: string;
  /** 额外要求（追加到场景规则之后）。 */
  extraInstructions?: string;
  /** 覆盖场景默认约束。 */
  constraints?: PromptConstraints;
  /** 人类样句（few-shot，学节奏不照抄）。 */
  sampleLines?: readonly string[];
  /** 模型客户端（由调用方创建；管线不读环境变量）。 */
  client: LlmClient;
  /** 允许的风格重试次数，默认 0（不自动重试）；显式 >0 才重试。 */
  maxRetries?: number;
  /** 是否执行出站清洗，默认 true。 */
  clean?: boolean;
  /** 是否执行 lint 检测（决定是否重写），默认 true。 */
  lint?: boolean;
  /** 外部取消信号。 */
  signal?: AbortSignal;
}

/** 改写类请求：先对输入文本检测出问题，再带问题构建改写提示词。 */
export interface RewriteTextOptions extends GenerateOptions {
  /** 待改写文本（必填）。 */
  text: string;
  /**
   * 输入 AI 腔分数 ≤ 2 且 lint 无问题时跳过模型调用、原样返回（默认 true）。
   *
   * 用于避免把本来就干净的文本改出新 AI 腔；显式传 false 时强制改写。
   */
  skipIfClean?: boolean;
  /**
   * 质量门：改写后 AI 腔分数 >= 输入分数时回退原文并记录 no_improvement（默认 true）。
   * 显式传 false 时保留改写结果；质量门本身不发起额外模型调用。
   */
  qualityGate?: boolean;
}

/** 管线结果：文本 + 完整可观测元数据（decision-004）。 */
export interface GenerateResult {
  /** 最终文本：清洗后的非空文本；清洗为空时回退模型原始输出（trim）。 */
  text: string;
  /** 最后一次模型原始输出（未清洗）。 */
  rawText: string;
  provider: ProviderId;
  model: string;
  scene: StyleScene;
  /** 提示词语言（最后一次提示词使用的语言）。 */
  language: PromptLanguage;
  /** 提示词包版本（进入评测记录）。 */
  packVersion: string;
  /** 模型调用次数（1 起）。 */
  attempts: number;
  /** 重写次数（等于 attempts - 1）。 */
  styleRetries: number;
  /** 返回文本是否经过出站清洗（clean:false 或清洗为空回退时为 false）。 */
  cleaned: boolean;
  /** 质量门是否生效并回退了原文（仅改写场景）。 */
  qualityGateApplied?: boolean;
  /** 最后一次检测出的问题（lint:false 时为空数组）。 */
  issues: readonly LintIssue[];
  /** 最后一次 AI 腔检测结果。 */
  aiFlavor: AiFlavorResult;
  /** 最终文本的结构指标。 */
  metrics: StructureMetrics;
  /** 最后一次使用的提示词（含 packVersion，便于审计）。 */
  prompt: BuiltPrompt;
  /** 最后一次调用的 token 用量（提供方未返回时省略）。 */
  usage?: LlmUsage;
  /** 管线总耗时（毫秒，含所有调用与重写）。 */
  latencyMs: number;
}
