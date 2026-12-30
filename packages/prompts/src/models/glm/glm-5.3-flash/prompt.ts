import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'glm-5.3-flash',
  family: 'glm',
  apiModel: 'glm-5.3-flash',
  provider: 'opencode-go',
  defaultLanguage: 'zh',
  promptVersion: '1.0.0',
  rules: ['回答更短，但保留全部事实；不删句子，只压缩表达。'],
  parameters: { temperature: 0.7, maxOutputTokens: 2048 },
});
