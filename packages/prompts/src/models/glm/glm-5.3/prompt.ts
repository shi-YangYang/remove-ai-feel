import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'glm-5.3',
  family: 'glm',
  apiModel: 'glm-5.3',
  provider: 'ali',
  defaultLanguage: 'zh',
  promptVersion: '1.0.0',
  rules: ['避免“首先/其次/最后”式分点和总结段。'],
  parameters: { temperature: 0.7, maxOutputTokens: 2048 },
});
