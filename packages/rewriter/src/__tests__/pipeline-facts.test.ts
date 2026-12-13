/**
 * 事实保真测试（decision-013）：数字 / 日期 / 百分比 / 专名 / 缩写缺失或新增时
 * 触发一次保真修复，仍失败记录 fact_loss / fact_gain；与 low_fidelity 并存。
 */

import { describe, expect, it } from 'vitest';
import type { ProviderId } from '@remove-ai-feel/core';
import { rewriteText } from '../pipeline.ts';
import type { LlmClient, LlmRequest, LlmResponse } from '../types.ts';

const ORIGINAL =
  '总的来说，2026年12月11日的会议确认预算为 1,000 万元，增长 25%，并引用《三体》和 NASA 的报告。';
const MISSING_FACTS = '会议确认预算是一千万元，增长了两成，还引用了《三体》和 NASA 的报告';
const REPAIRED =
  '会议在2026年12月11日确认，预算为 1,000 万元，增长 25%，并引用了《三体》和 NASA 的报告';
const STILL_MISSING = '会议确认预算为 1,000 万元，增长 25%，并引用了《三体》和 NASA 的报告';
const FACT_GAIN =
  '会议在2026年12月11日确认，预算为 1,000 万元，增长 25%，并引用了《三体》、NASA 和 ESA 的报告，预计提升 50%';
const LONG_ORIGINAL =
  '总的来说，2026年12月11日的会议确认预算为 1,000 万元，增长 25%，并引用《三体》和 NASA 的报告。会议还讨论了后续安排，强调需要持续跟进执行情况，确保各项措施落实到位，并在下一次会议上复盘进展与问题。';
const LONG_SHORT = '会议确认预算增加，引用了《三体》和 NASA 的报告';

interface FakeClient extends LlmClient {
  requests: LlmRequest[];
}

function createFakeClient(provider: ProviderId, responses: readonly string[]): FakeClient {
  const requests: LlmRequest[] = [];
  let index = 0;
  return {
    provider,
    model: 'fake-model',
    requests,
    async complete(request: LlmRequest): Promise<LlmResponse> {
      requests.push(request);
      const content = responses[Math.min(index, responses.length - 1)] ?? '';
      index += 1;
      return { content };
    },
  };
}

function options(client: LlmClient, text: string = ORIGINAL) {
  return { provider: 'deepseek' as const, scene: 'chat' as const, text, client };
}

describe('rewriteText 事实保真', () => {
  it('事实缺失时触发一次保真修复，修复后达标', async () => {
    const client = createFakeClient('deepseek', [MISSING_FACTS, REPAIRED]);
    const result = await rewriteText(options(client));

    expect(result.attempts).toBe(2);
    expect(result.text).toBe(REPAIRED);
    expect(client.requests).toHaveLength(2);
    expect(client.requests[1]?.user).toContain('缺少的事实：');
    expect(client.requests[1]?.user).toContain('2026-12-11');
    expect(result.issues.map((issue) => issue.code)).not.toContain('fact_loss');
    expect(result.issues.map((issue) => issue.code)).not.toContain('fact_gain');
  });

  it('修复后仍缺失时记录 fact_loss', async () => {
    const client = createFakeClient('deepseek', [MISSING_FACTS, STILL_MISSING]);
    const result = await rewriteText(options(client));

    expect(result.attempts).toBe(2);
    expect(result.text).toBe(STILL_MISSING);
    expect(result.issues.map((issue) => issue.code)).toContain('fact_loss');
  });

  it('新增原文没有的事实记录 fact_gain', async () => {
    const client = createFakeClient('deepseek', [FACT_GAIN, FACT_GAIN]);
    const result = await rewriteText(options(client));

    expect(result.attempts).toBe(2);
    expect(result.issues.map((issue) => issue.code)).toContain('fact_gain');
  });

  it('事实缺失与 low_fidelity 并存时两个 issue 都记录', async () => {
    const client = createFakeClient('deepseek', [LONG_SHORT, LONG_SHORT]);
    const result = await rewriteText(options(client, LONG_ORIGINAL));

    const codes = result.issues.map((issue) => issue.code);
    expect(result.attempts).toBe(2);
    expect(codes).toContain('fact_loss');
    expect(codes).toContain('low_fidelity');
  });

  it('事实完全保留且长度达标时不触发修复', async () => {
    const client = createFakeClient('deepseek', [REPAIRED]);
    const result = await rewriteText(options(client));

    expect(result.attempts).toBe(1);
    expect(result.issues.map((issue) => issue.code)).not.toContain('fact_loss');
  });
});
