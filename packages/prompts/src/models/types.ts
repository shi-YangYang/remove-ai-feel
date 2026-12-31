/** 模型家族 / 版本工程的公共类型。 */
export type ModelFamily = 'glm' | 'deepseek' | 'qwen' | 'minimax' | 'chatgpt';

/** 本机 DSH 的两个 OpenAI-compatible 订阅入口。 */
export type ModelApiProvider = 'ali' | 'opencode-go' | 'codex';

export interface ModelParameters {
  temperature?: number;
  maxOutputTokens?: number;
  reasoningEffort?: 'low' | 'medium' | 'high';
}

/** 一个具体模型型号的提示词工程。 */
export interface ModelSpec {
  /** 型号目录名，例如 glm-5.4。 */
  id: string;
  family: ModelFamily;
  /** 实际发送给 API 的模型 id。 */
  apiModel: string;
  provider: ModelApiProvider;
  defaultLanguage: 'zh' | 'en';
  promptVersion: string;
  /** 该型号专属的编辑规则。 */
  rules: readonly string[];
  parameters: ModelParameters;
}

export interface ModelRewriteRequest {
  text: string;
  question?: string;
  language?: 'zh' | 'en';
}

export interface BuiltModelPrompt {
  model: string;
  family: ModelFamily;
  provider: ModelApiProvider;
  apiModel: string;
  version: string;
  system: string;
  user: string;
  parameters: ModelParameters;
}
