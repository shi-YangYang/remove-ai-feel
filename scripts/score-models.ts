/**
 * 多模型跑分：公共问题 → 模型原始回答 → 型号专属编辑提示词 → 四项评分。
 *
 * 需要环境变量 ALI_API_KEY / OPENCODE_GO_API_KEY；不在仓库保存密钥。
 * 用法：node scripts/score-models.ts --limit 3 --output result/scoreboards/model-scoreboard.json
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { homedir } from 'node:os';
import { buildModelPrompt, MODEL_SPECS } from '../packages/prompts/src/index.ts';
import { detectAiFlavor, structureMetrics } from '../packages/core/src/index.ts';
import { diffFacts } from '../packages/rewriter/src/facts.ts';

interface QaRow {
  id: string;
  question: string;
  human_reply: string;
  source: string;
  language: 'zh' | 'en';
}
interface CallResult {
  ok: boolean;
  content: string;
  error?: string;
  latencyMs: number;
}
interface RowResult {
  model: string;
  family: string;
  provider: string;
  questionId: string;
  language: string;
  baseline: string;
  rewritten: string;
  before: number;
  after: number;
  scoreDrop: number;
  lengthRatio: number;
  bigram: number;
  factMissing: number;
  factAdded: number;
  empty: boolean;
  score: number;
  error?: string;
}
interface ModelSummary {
  model: string;
  family: string;
  provider: string;
  calls: number;
  ok: number;
  empty: number;
  before: number;
  after: number;
  score: number;
  scoreDrop: number;
  lengthRatio: number;
  bigram: number;
  facts: number;
  avgLatencyMs: number;
}

const arg = (name: string, fallback: string): string => {
  const i = process.argv.indexOf(name);
  const value = i >= 0 ? process.argv[i + 1] : undefined;
  return value ? value : fallback;
};
const LIMIT = Number(arg('--limit', '100'));
const SAMPLE = arg('--sample', 'random');
const SEED = Number(arg('--seed', '20261230'));
const FAMILY = arg('--family', '');
const MODEL = arg('--model', '');
const PROVIDER_OVERRIDE = arg('--provider', '');
const API_MODEL_OVERRIDE = arg('--api-model', '');
const OUT = arg('--output', 'result/scoreboards/model-scoreboard.json');
const DATASET = arg('--dataset', 'datasets/public-qa/questions-human.jsonl');
function dshRef(name: string): string {
  try {
    const text = readFileSync(`${homedir()}/.dsh/.credentials.yaml`, 'utf8');
    const match = text.match(new RegExp(`^\\s+${name}:\\s*(.+)$`, 'm'));
    return match?.[1]?.trim() ?? '';
  } catch {
    return '';
  }
}
const keys = {
  ali: process.env.ALI_API_KEY || dshRef('ALI_API_KEY'),
  codex: '',
  'opencode-go': process.env.OPENCODE_GO_API_KEY || dshRef('OPENCODE_GO_API_KEY'),
};
const specs = MODEL_SPECS.filter(
  (spec) =>
    spec.provider !== 'codex' &&
    (!FAMILY || spec.family === FAMILY) &&
    (!MODEL || spec.id === MODEL),
).map((spec) => ({
  ...spec,
  ...(PROVIDER_OVERRIDE ? { provider: PROVIDER_OVERRIDE as typeof spec.provider } : {}),
  ...(API_MODEL_OVERRIDE ? { apiModel: API_MODEL_OVERRIDE } : {}),
}));
const base = {
  ali: 'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1',
  'opencode-go': 'https://opencode.ai/inference/go/v1',
  codex: '',
};
const session = crypto.randomUUID();

async function chat(
  spec: (typeof MODEL_SPECS)[number],
  messages: { role: string; content: string }[],
  maxTokens: number,
): Promise<CallResult> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${keys[spec.provider]}`,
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
    const response = await fetch(`${base[spec.provider]}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: spec.apiModel,
        messages,
        temperature: spec.parameters.temperature ?? 0.7,
        max_tokens: maxTokens,
        ...(spec.id === 'minimax-m3' || spec.id === 'deepseek-v4.1-flash-1214'
          ? { reasoning_effort: 'low' }
          : {}),
      }),
    });
    const data = JSON.parse(await response.text()) as {
      choices?: { message?: { content?: string } }[];
      error?: { message?: string };
    };
    const raw = data.choices?.[0]?.message?.content?.trim() ?? '';
    let content = raw
      .replace(/<(?:think|thinking)>[\s\S]*?(?:<\/(?:think|thinking)>|$)/gi, '')
      .trim();
    // MiniMax 有时把完整答案放在 think 块里、最终 content 为空；保留其可见文本参与评测。
    if (content === '' && /<(?:think|thinking)>/i.test(raw))
      content = raw.replace(/<\/?(?:think|thinking)>/gi, '').trim();
    return {
      ok: response.ok,
      content,
      error: response.ok ? undefined : (data.error?.message ?? 'request failed'),
      latencyMs: Date.now() - started,
    };
  } catch (error) {
    return {
      ok: false,
      content: '',
      error: error instanceof Error ? error.message : String(error),
      latencyMs: Date.now() - started,
    };
  }
}

function bigramOverlap(a: string, b: string): number {
  const set = (text: string) => {
    const s = new Set<string>();
    for (let i = 0; i < text.length - 1; i++) s.add(text.slice(i, i + 2));
    return s;
  };
  const left = set(a);
  const right = set(b);
  if (left.size === 0) return 1;
  return [...left].filter((x) => right.has(x)).length / left.size;
}
const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));

function score(
  before: number,
  after: number,
  lengthRatio: number,
  bigram: number,
  facts: number,
): { drop: number; total: number } {
  const drop = before <= 0 ? (after <= 0 ? 1 : 0) : clamp((before - after) / before);
  const len =
    lengthRatio >= 0.9 && lengthRatio <= 1.1 ? 1 : clamp(1 - Math.abs(lengthRatio - 1) / 0.5);
  const bg = clamp((bigram - 0.3) / 0.7);
  const total = 45 * drop + 20 * len + 20 * bg + 15 * facts;
  return { drop, total };
}

const allRows = readFileSync(DATASET, 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line) as QaRow);
const grouped = new Map<string, QaRow[]>();
for (const row of allRows) {
  const list = grouped.get(row.source) ?? [];
  list.push(row);
  grouped.set(row.source, list);
}
const rows: QaRow[] = [];
if (SAMPLE === 'random') {
  const arr = [...allRows];
  let state = SEED >>> 0;
  const random = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  rows.push(...arr.slice(0, LIMIT));
} else {
  for (let i = 0; rows.length < LIMIT; i++) {
    let added = false;
    for (const list of grouped.values()) {
      const item = list[i];
      if (item) {
        rows.push(item);
        added = true;
        if (rows.length >= LIMIT) break;
      }
    }
    if (!added) break;
  }
}
const results: RowResult[] = [];
for (const spec of specs) {
  for (const row of rows) {
    const baselinePrompt =
      row.language === 'zh'
        ? '你是一个典型的 AI 助手。直接、完整、礼貌地回答用户问题，不要提及你是 AI。'
        : 'You are a typical helpful AI assistant. Answer the user question directly and completely; do not mention being an AI.';
    const baseline = await chat(
      spec,
      [
        { role: 'system', content: baselinePrompt },
        { role: 'user', content: row.question },
      ],
      spec.id === 'minimax-m3' ? 2048 : 8192,
    );
    if (!baseline.ok || baseline.content === '') {
      results.push({
        model: spec.id,
        family: spec.family,
        provider: spec.provider,
        questionId: row.id,
        language: row.language,
        baseline: baseline.content,
        rewritten: '',
        before: 0,
        after: 0,
        scoreDrop: 0,
        lengthRatio: 0,
        bigram: 0,
        factMissing: 0,
        factAdded: 0,
        empty: true,
        score: 0,
        error: baseline.error ?? 'empty baseline',
      });
      console.log('ERR', spec.id, row.id, 'baseline');
      continue;
    }
    const prompt = buildModelPrompt(spec, {
      text: baseline.content,
      question: row.question,
      language: row.language,
    });
    const rewrite = await chat(
      spec,
      [
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user },
      ],
      2048,
    );
    const before = detectAiFlavor(baseline.content).score;
    const after = rewrite.content ? detectAiFlavor(rewrite.content).score : before;
    const fact = diffFacts(baseline.content, rewrite.content || baseline.content);
    const len = rewrite.content ? rewrite.content.length / baseline.content.length : 0;
    const bg = rewrite.content ? bigramOverlap(baseline.content, rewrite.content) : 0;
    const s = score(before, after, len, bg, fact.missing.length + fact.added.length === 0 ? 1 : 0);
    results.push({
      model: spec.id,
      family: spec.family,
      provider: spec.provider,
      questionId: row.id,
      language: row.language,
      baseline: baseline.content,
      rewritten: rewrite.content,
      before,
      after,
      scoreDrop: s.drop,
      lengthRatio: len,
      bigram: bg,
      factMissing: fact.missing.length,
      factAdded: fact.added.length,
      empty: rewrite.content === '',
      score: rewrite.ok && rewrite.content ? s.total : 0,
      error: rewrite.ok ? undefined : rewrite.error,
    });
    console.log(
      spec.id,
      row.id,
      before,
      '->',
      after,
      'score',
      s.total.toFixed(1),
      'len',
      len.toFixed(2),
      'bg',
      bg.toFixed(2),
      'facts',
      fact.missing.length,
      fact.added.length,
    );
  }
}

const summary: ModelSummary[] = specs
  .map((spec) => {
    const list = results.filter((r) => r.model === spec.id);
    const ok = list.filter((r) => !r.error && !r.empty);
    const avg = (k: keyof RowResult) =>
      list.reduce((s, r) => s + Number(r[k] ?? 0), 0) / Math.max(1, list.length);
    return {
      model: spec.id,
      family: spec.family,
      provider: spec.provider,
      calls: list.length,
      ok: ok.length,
      empty: list.filter((r) => r.empty).length,
      before: avg('before'),
      after: avg('after'),
      score: avg('score'),
      scoreDrop: avg('scoreDrop'),
      lengthRatio: avg('lengthRatio'),
      bigram: avg('bigram'),
      facts: list.reduce((s, r) => s + r.factMissing + r.factAdded, 0) / Math.max(1, list.length),
      avgLatencyMs: 0,
    };
  })
  .sort((a, b) => b.score - a.score);
const report = {
  date: '2026-12-30',
  dataset: DATASET,
  limit: LIMIT,
  scoring: {
    weights: { scoreDrop: 45, length: 20, bigram: 20, facts: 15 },
    lengthTarget: '0.9–1.1',
    bigramNormalization: '(bg-0.3)/0.7',
  },
  ranking: summary,
  results,
};
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n');
console.log(
  JSON.stringify(
    summary.map((x) => ({
      model: x.model,
      score: Number(x.score.toFixed(1)),
      before: x.before,
      after: x.after,
      length: x.lengthRatio,
      bigram: x.bigram,
      empty: x.empty,
    })),
    null,
    2,
  ),
);
