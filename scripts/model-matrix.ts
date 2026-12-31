/**
 * 真实模型矩阵：对公共数据集里的问题 + 人类回答，用每个模型型号的编辑提示词真实调用。
 *
 * 需要环境变量：ALI_API_KEY（Ali 订阅）、OPENCODE_GO_API_KEY（OpenCode Go 订阅）。
 * 不在仓库内保存密钥；默认取公共数据集前 2 条，可用 --limit 调整。
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { buildModelPrompt, MODEL_SPECS } from '../packages/prompts/src/index.ts';

interface QaRow {
  id: string;
  question: string;
  human_reply: string;
  source: string;
  language: string;
}
interface Result {
  model: string;
  family: string;
  provider: string;
  apiModel: string;
  questionId: string;
  ok: boolean;
  empty: boolean;
  latencyMs: number;
  content: string;
  error?: string;
}

const limitArg = process.argv.indexOf('--limit');
const LIMIT = limitArg >= 0 ? Number(process.argv[limitArg + 1] ?? 2) : 2;
const dataset = readFileSync('datasets/public-qa/questions-human.jsonl', 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line) as QaRow)
  .slice(0, LIMIT);
const KEY = {
  ali: process.env.ALI_API_KEY ?? '',
  codex: '',
  'opencode-go': process.env.OPENCODE_GO_API_KEY ?? '',
};
const BASE = {
  ali: 'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1',
  'opencode-go': 'https://opencode.ai/inference/go/v1',
  codex: '',
};
const results: Result[] = [];
const session = crypto.randomUUID();

async function call(spec: (typeof MODEL_SPECS)[number], row: QaRow): Promise<Result> {
  const prompt = buildModelPrompt(spec, {
    text: row.human_reply,
    question: row.question,
    language: spec.defaultLanguage,
  });
  const headers: Record<string, string> = {
    Authorization: `Bearer ${KEY[spec.provider]}`,
    'Content-Type': 'application/json',
  };
  if (spec.provider === 'opencode-go') {
    headers['x-opencode-session'] = session;
    headers['x-deepseek-harness-session-id'] = session;
    headers['User-Agent'] =
      'deepseek-harness/0.2.2-rc.5 (+https://github.com/deepseek-ai/deepseek-harness)';
  }
  const started = Date.now();
  try {
    const response = await fetch(`${BASE[spec.provider]}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: spec.apiModel,
        messages: [
          { role: 'system', content: prompt.system },
          { role: 'user', content: prompt.user },
        ],
        temperature: spec.parameters.temperature,
        max_tokens: spec.parameters.maxOutputTokens,
      }),
    });
    const text = await response.text();
    const data = JSON.parse(text) as {
      choices?: { message?: { content?: string } }[];
      error?: { message?: string };
    };
    const content = data.choices?.[0]?.message?.content?.trim() ?? '';
    return {
      model: spec.id,
      family: spec.family,
      provider: spec.provider,
      apiModel: spec.apiModel,
      questionId: row.id,
      ok: response.ok,
      empty: content === '',
      latencyMs: Date.now() - started,
      content,
      error: response.ok ? undefined : (data.error?.message ?? text.slice(0, 200)),
    };
  } catch (error) {
    return {
      model: spec.id,
      family: spec.family,
      provider: spec.provider,
      apiModel: spec.apiModel,
      questionId: row.id,
      ok: false,
      empty: true,
      latencyMs: Date.now() - started,
      content: '',
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

for (const spec of MODEL_SPECS.filter((s) => s.provider !== 'codex')) {
  for (const row of dataset) {
    const result = await call(spec, row);
    results.push(result);
    console.log(
      `${result.ok ? 'OK' : 'ERR'} ${spec.id} ${row.id} ${result.empty ? 'EMPTY' : `${result.content.length} chars`} ${result.latencyMs}ms`,
    );
  }
}

const summary = MODEL_SPECS.map((spec) => {
  const rows = results.filter((r) => r.model === spec.id);
  return {
    model: spec.id,
    family: spec.family,
    provider: spec.provider,
    apiModel: spec.apiModel,
    calls: rows.length,
    ok: rows.filter((r) => r.ok).length,
    empty: rows.filter((r) => r.ok && r.empty).length,
    avgLatencyMs: Math.round(rows.reduce((s, r) => s + r.latencyMs, 0) / Math.max(1, rows.length)),
  };
});
const output = {
  date: '2026-12-30',
  dataset: 'datasets/public-qa/questions-human.jsonl',
  limit: LIMIT,
  models: summary,
  results,
};
const outPath =
  process.argv[process.argv.indexOf('--output') + 1] ?? 'result/reports/model-matrix.json';
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(output, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
