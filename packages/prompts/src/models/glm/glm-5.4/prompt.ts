import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'glm-5.4',
  family: 'glm',
  apiModel: 'glm-5.4',
  provider: 'ali',
  defaultLanguage: 'zh',
  promptVersion: '1.0.0',
  rules: ['避免四字口号、公文腔和连续排比。'],
  parameters: { temperature: 0.7, maxOutputTokens: 2048 },
});
