import { defineModel } from '../../shared.ts';

export default defineModel({
  id: 'minimax-m3',
  family: 'minimax',
  apiModel: 'minimax-m3',
  provider: 'opencode-go',
  defaultLanguage: 'zh',
  promptVersion: '1.0.0',
  rules: ['避免口号式收尾、泛泛评价和鸡汤。'],
  parameters: { temperature: 0.7, maxOutputTokens: 2048 },
});
