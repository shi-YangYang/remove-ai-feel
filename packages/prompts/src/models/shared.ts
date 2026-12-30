/** 模型型号工程共享的编辑契约与构建函数。 */
import type { BuiltModelPrompt, ModelFamily, ModelRewriteRequest, ModelSpec } from './types.ts';

const FAMILY_RULES: Readonly<Record<ModelFamily, { zh: string; en: string }>> = {
  glm: {
    zh: 'GLM 容易输出四平八稳的总结句和书面连接词；只改这些地方，不要重写整段。',
    en: 'GLM tends to produce balanced summary sentences and written connectors; edit only those spots.',
  },
  deepseek: {
    zh: 'DeepSeek 容易输出客服腔、总结升华和整齐排比；保留技术术语与事实。',
    en: 'DeepSeek tends to produce customer-service tone, uplift and parallel structures; keep terminology and facts.',
  },
  qwen: {
    zh: 'Qwen 容易堆叠抽象名词和长定语；优先拆开长定语，但不要删信息。',
    en: 'Qwen tends to stack abstract nouns and long modifiers; split them without dropping information.',
  },
  minimax: {
    zh: 'MiniMax 容易写出口号式收尾和泛泛评价；只替换这些表达。',
    en: 'MiniMax tends to end with slogans and generic praise; replace only those expressions.',
  },
  chatgpt: {
    zh: 'ChatGPT 容易使用助手开场、总结收尾和英文连接词；保留原有结构。',
    en: 'ChatGPT tends to use assistant preambles, closing summaries and English connectors; keep the structure.',
  },
};

export function defineModel(spec: ModelSpec): ModelSpec {
  return spec;
}

/** 生成该型号的完整编辑 system prompt。 */
export function buildModelSystem(spec: ModelSpec, language: 'zh' | 'en'): string {
  const family = FAMILY_RULES[spec.family][language];
  if (language === 'en') {
    return [
      `You are an editor, not the author. Model: ${spec.id} (${spec.family}).`,
      family,
      ...spec.rules,
      'Minimal edit: change only sentences with an AI tone; leave other sentences untouched.',
      'Keep at least 70% of the original wording; length 90–110% of the original.',
      'Do not add facts, examples, numbers, opinions or conclusions; keep structure and ending.',
      'The original is non-empty. Always return the edited text; never return empty, punctuation only, or an explanation. If nothing needs changing, return the original.',
      'Output only the final text: no preamble, no issue list, no before/after.',
    ].join('\n');
  }
  return [
    `你是一名文字编辑，不是作者。模型：${spec.id}（${spec.family}）。`,
    family,
    ...spec.rules,
    '最小编辑：只改有 AI 腔的句子；其他句子一字不改。',
    '至少保留原文 70% 的表达；长度控制在原文 90–110%。',
    '不新增事实、例子、数字、观点或结论；保留原文结构、段落和结尾。',
    '原文非空，必须返回编辑后的正文；不得返回空、只有标点或解释。确实无需修改则原样返回。',
    '只输出最终正文：不要开场、不要问题清单、不要前后对比。',
  ].join('\n');
}

export function buildModelPrompt(spec: ModelSpec, request: ModelRewriteRequest): BuiltModelPrompt {
  const language = request.language ?? spec.defaultLanguage;
  const system = buildModelSystem(spec, language);
  const question = request.question
    ? language === 'zh'
      ? `用户问题：${request.question}\n`
      : `Question: ${request.question}\n`
    : '';
  const user = [
    `${language === 'zh' ? '待编辑原文' : 'Text to edit'}:`,
    '',
    request.text,
    '',
    `${question}${language === 'zh' ? '只编辑回答，保留全部事实、数字、结论和结尾；直接输出最终正文。' : 'Edit the answer only; keep all facts, numbers, conclusions and the ending; output the final text.'}`,
  ].join('\n');
  return {
    model: spec.id,
    family: spec.family,
    provider: spec.provider,
    apiModel: spec.apiModel,
    version: spec.promptVersion,
    system,
    user,
    parameters: spec.parameters,
  };
}
