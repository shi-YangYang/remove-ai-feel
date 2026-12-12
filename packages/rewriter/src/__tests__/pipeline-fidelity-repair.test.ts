/**
 * 改写管线的「保真后处理」测试（task-28）。
 *
 * 改写成功后若长度 < 原文 75% 或 char-bigram 重合 < 0.30，额外发起一次「保真修复」
 * 调用（不占 maxRetries 的 lint 重试预算）：failedText 用当前改写文本，
 * extraInstructions 放原文与补齐要求；修复后仍低保真则返回修复结果并追加 low_fidelity。
 * 全部使用假 LlmClient，不联网。
 */

import { describe, expect, it } from 'vitest';
import type { ProviderId } from '@remove-ai-feel/core';
import { generateStyled, rewriteText } from '../pipeline.ts';
import type { LlmClient, LlmRequest, LlmResponse } from '../types.ts';

/** 长文本原文（107 可见字符，AI 腔明显）。 */
const LONG_ORIGINAL =
  '总的来说，这不是一段普通的对话，而是充满温度的交流。首先，我们需要理解对方的处境，其次，需要感受那些没有被说出口的情绪。每一次认真的倾听，都像是在对方心里点了一盏灯；每一句真诚的回应，都让这段关系变得更值得被记住。';

/** 过度压缩的改写：只保留一句话，长度约 19%、bigram 0.15。 */
const SHORT_REWRITE = '这更像一场有温度的对话，不只是普通交流';

/** 保真改写：长度 83%、bigram 0.48、无 lint 问题。 */
const FAITHFUL_REWRITE =
  '这更像一场有温度的交流，不只是普通的对话。先理解对方现在处在什么处境，再去感受那些没说出口的情绪。认真听一次，就像在对方心里点了一盏灯；真诚地回应一句，也会让这段关系更值得记住';

/** 英文长原文（285 可见字符）。 */
const LONG_ORIGINAL_EN =
  "Overall, this is not just an ordinary conversation; it is a warm exchange full of care. First, we need to understand the other person's situation, and then feel the emotions that were never spoken aloud. Every serious act of listening is like lighting a lamp in someone's heart; every sincere reply makes the relationship worth remembering.";

/** 英文过度压缩改写（长度 18%）。 */
const SHORT_REWRITE_EN = 'This is a warm exchange, not just an ordinary conversation.';

/** 英文保真改写（长度 90%、bigram 0.89）。 */
const FAITHFUL_REWRITE_EN =
  "This feels more like a warm exchange than an ordinary conversation. Start by understanding where the other person is right now, then feel the emotions they never said out loud. Listening carefully is like lighting a lamp in someone's heart; replying sincerely makes the relationship worth remembering";

interface FakeClient extends LlmClient {
  /** 客户端收到的全部请求（按调用顺序）。 */
  requests: LlmRequest[];
}

/** 创建按顺序返回文本的假客户端；响应耗尽后重复最后一条。 */
function createFakeClient(provider: ProviderId, responses: readonly string[]): FakeClient {
  const requests: LlmRequest[] = [];
  let index = 0;
  return {
    provider,
    model: provider === 'deepseek' ? 'deepseek-flash' : 'gpt-5-mini',
    requests,
    async complete(request: LlmRequest): Promise<LlmResponse> {
      requests.push(request);
      const content = responses[Math.min(index, responses.length - 1)] ?? '';
      index += 1;
      return { content };
    },
  };
}

/** 构造 long-form 改写选项（原文足够长，会进入保真后处理）。 */
function rewriteOptions(client: LlmClient, text: string = LONG_ORIGINAL) {
  return {
    provider: 'deepseek' as const,
    scene: 'long-form' as const,
    text,
    client,
  };
}

describe('rewriteText 保真后处理', () => {
  it('输出过短时发起一次保真修复，修复后达标（attempts=2）', async () => {
    const client = createFakeClient('deepseek', [SHORT_REWRITE, FAITHFUL_REWRITE]);
    const result = await rewriteText(rewriteOptions(client));

    expect(result.attempts).toBe(2);
    expect(result.text).toBe(FAITHFUL_REWRITE);
    expect(client.requests).toHaveLength(2);
    expect(result.issues.some((issue) => issue.code === 'low_fidelity')).toBe(false);

    const repairRequest = client.requests[1];
    expect(repairRequest?.system).toContain('第 2 次尝试');
    // failedText 用当前改写文本。
    expect(repairRequest?.user).toContain(SHORT_REWRITE);
    // extraInstructions 放原文与修复要求。
    expect(repairRequest?.user).toContain('【保真修复要求】');
    expect(repairRequest?.user).toContain(LONG_ORIGINAL);
    expect(repairRequest?.user).toContain('保留当前版本的口吻和句式');
    expect(repairRequest?.user).toContain('把原文被删掉的事实、细节、例子、数字、结尾补回来');
    expect(repairRequest?.user).toContain('不要新增事实');
    expect(repairRequest?.user).toContain('不要恢复 AI 腔');
    expect(repairRequest?.user).toContain('长度至少为原文的 75%');
    expect(repairRequest?.user).toContain('字符重合度至少为 30%');
  });

  it('修复后仍低保真：返回修复结果并追加 low_fidelity issue，不抛错', async () => {
    const client = createFakeClient('deepseek', [SHORT_REWRITE, SHORT_REWRITE]);
    const result = await rewriteText(rewriteOptions(client));

    expect(result.attempts).toBe(2);
    expect(result.text).toBe(SHORT_REWRITE);
    expect(result.issues.some((issue) => issue.code === 'low_fidelity')).toBe(true);
  });

  it('正常保真改写不触发修复', async () => {
    const client = createFakeClient('deepseek', [FAITHFUL_REWRITE]);
    const result = await rewriteText(rewriteOptions(client));

    expect(result.attempts).toBe(1);
    expect(result.text).toBe(FAITHFUL_REWRITE);
    expect(client.requests).toHaveLength(1);
    expect(result.issues).toEqual([]);
  });

  it('maxRetries=0 时保真修复仍会执行（不占 lint 重试预算）', async () => {
    const client = createFakeClient('deepseek', [SHORT_REWRITE, FAITHFUL_REWRITE]);
    const result = await rewriteText({ ...rewriteOptions(client), maxRetries: 0 });

    expect(result.attempts).toBe(2);
    expect(result.text).toBe(FAITHFUL_REWRITE);
    expect(client.requests).toHaveLength(2);
  });

  it('修复输出为空时保留修复前结果并标记 low_fidelity', async () => {
    const client = createFakeClient('deepseek', [SHORT_REWRITE, '']);
    const result = await rewriteText(rewriteOptions(client));

    expect(result.attempts).toBe(2);
    expect(result.text).toBe(SHORT_REWRITE);
    expect(result.cleaned).toBe(true);
    expect(result.issues.some((issue) => issue.code === 'low_fidelity')).toBe(true);
  });

  it('修复输出退回原文时保留修复前结果并标记 low_fidelity', async () => {
    const client = createFakeClient('deepseek', [SHORT_REWRITE, LONG_ORIGINAL]);
    const result = await rewriteText(rewriteOptions(client));

    expect(result.attempts).toBe(2);
    expect(result.text).toBe(SHORT_REWRITE);
    expect(result.issues.some((issue) => issue.code === 'low_fidelity')).toBe(true);
  });

  it('英文修复提示包含英文原文、75% 与补齐要求', async () => {
    const client = createFakeClient('deepseek', [SHORT_REWRITE_EN, FAITHFUL_REWRITE_EN]);
    const result = await rewriteText({
      ...rewriteOptions(client, LONG_ORIGINAL_EN),
      language: 'en',
    });

    expect(result.attempts).toBe(2);
    expect(result.text).toBe(FAITHFUL_REWRITE_EN);

    const repairRequest = client.requests[1];
    expect(repairRequest?.user).toContain('[Fidelity repair requirements]');
    expect(repairRequest?.user).toContain(LONG_ORIGINAL_EN);
    expect(repairRequest?.user).toContain("Keep the current version's voice and sentence patterns");
    expect(repairRequest?.user).toContain(
      'restore the facts, details, examples, numbers and ending',
    );
    expect(repairRequest?.user).toContain('add no new facts');
    expect(repairRequest?.user).toContain('do not bring back the AI tone');
    expect(repairRequest?.user).toContain('at least 75% as long as the original');
    expect(repairRequest?.user).toContain('30% character-bigram overlap');
  });

  it('空输出保护保持：空串重试后达标，不触发保真修复', async () => {
    const client = createFakeClient('deepseek', ['', FAITHFUL_REWRITE]);
    const result = await rewriteText({ ...rewriteOptions(client), maxRetries: 1 });

    expect(result.attempts).toBe(2);
    expect(result.text).toBe(FAITHFUL_REWRITE);
    expect(client.requests).toHaveLength(2);
    expect(client.requests[1]?.user).toContain('上一轮输出为空');
  });

  it('原样返回保护保持：原样重试后达标，不触发保真修复', async () => {
    const client = createFakeClient('deepseek', [LONG_ORIGINAL, FAITHFUL_REWRITE]);
    const result = await rewriteText({ ...rewriteOptions(client), maxRetries: 1 });

    expect(result.attempts).toBe(2);
    expect(result.text).toBe(FAITHFUL_REWRITE);
    expect(client.requests).toHaveLength(2);
    expect(client.requests[1]?.user).toContain('上一次你原样返回了原文');
  });

  it('生成场景不触发保真修复', async () => {
    const client = createFakeClient('deepseek', [FAITHFUL_REWRITE]);
    const result = await generateStyled({
      provider: 'deepseek',
      scene: 'long-form',
      topic: '写一段日常记录',
      client,
    });

    expect(result.attempts).toBe(1);
    expect(client.requests).toHaveLength(1);
  });
});
