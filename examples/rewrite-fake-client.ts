/**
 * 示例：用假客户端演示「生成 → 清洗 → 检测 → 最多一次重写」管线（不联网、不需要密钥）。
 *
 * 运行：node examples/rewrite-fake-client.ts
 */

import type { LlmClient, LlmRequest, LlmResponse } from '@remove-ai-feel/rewriter';
import { rewriteText } from '@remove-ai-feel/rewriter';

/** 假模型客户端：第一次返回 AI 腔文本，重写后返回人类文本。 */
class ScriptedClient implements LlmClient {
  readonly provider = 'deepseek' as const;
  readonly model = 'fake-deepseek';
  private calls = 0;
  readonly requests: LlmRequest[] = [];

  async complete(request: LlmRequest): Promise<LlmResponse> {
    this.calls += 1;
    this.requests.push(request);
    if (this.calls === 1) {
      return {
        content: '总的来说，这是一段温暖的对话。首先，我们应该感谢彼此；其次，希望对你有所帮助。',
      };
    }
    return { content: '行 那就这样 我晚点过来' };
  }
}

const client = new ScriptedClient();
const result = await rewriteText({
  provider: 'deepseek',
  scene: 'chat',
  text: '总的来说，希望这次交流对你有所帮助；如果你还有任何问题，请随时告诉我。',
  client,
});

console.log('最终文本：', result.text);
console.log('模型调用次数：', result.attempts);
console.log('重写次数：', result.styleRetries);
console.log('最终 AI 腔：', `${result.aiFlavor.verdict}（${result.aiFlavor.score} 分）`);
console.log(
  '剩余问题：',
  result.issues.map((issue) => `${issue.code}: ${issue.message}`),
);
console.log('包装提示词版本：', result.packVersion);
