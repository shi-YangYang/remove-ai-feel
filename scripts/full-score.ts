/**
 * 全量模型跑分：对公共数据集全部 1200 条，逐型号生成 baseline + 专用提示词编辑，断点续跑。
 *
 * 用法：
 *   node scripts/full-score.ts --model glm-5.4 --concurrency 4
 *   node scripts/full-score.ts --family qwen --concurrency 4
 * 结果：reports/full/<family>/<model>.jsonl（每条一行，已有 id 自动跳过）。
 * 凭据：优先 ALI_API_KEY / OPENCODE_GO_API_KEY，缺省读取 ~/.dsh/.credentials.yaml；不打印密钥。
 */
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { buildModelPrompt, MODEL_SPECS } from '../packages/prompts/src/index.ts';
import { detectAiFlavor } from '../packages/core/src/index.ts';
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
  thinkOnly?: boolean;
}
interface RowResult {
  model: string;
  family: string;
  questionId: string;
  source: string;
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
  latencyMs: number;
  error?: string;
}

const arg = (name: string, fallback: string): string => {
  const i = process.argv.indexOf(name);
  const v = i >= 0 ? process.argv[i + 1] : undefined;
  return v ? v : fallback;
};
const FAMILY = arg('--family', '');
const MODEL = arg('--model', '');
const LIMIT = Number(arg('--limit', '1200'));
const CONCURRENCY = Number(arg('--concurrency', '4'));
const PROVIDER_OVERRIDE = arg('--provider', '');
const OUT_DIR = arg('--out-dir', 'reports/full');
const DATASET = arg('--dataset', 'datasets/public-qa/questions-human.jsonl');
const specs = MODEL_SPECS.filter(
  (s) => (!FAMILY || s.family === FAMILY) && (!MODEL || s.id === MODEL),
).map((s) => (PROVIDER_OVERRIDE ? { ...s, provider: PROVIDER_OVERRIDE as typeof s.provider } : s));
if (specs.length === 0) throw new Error('没有匹配的模型');

function dshRef(name: string): string {
  try {
    const text = readFileSync(join(homedir(), '.dsh', '.credentials.yaml'), 'utf8');
    const m = text.match(new RegExp(`^\\s+${name}:\\s*(.+)$`, 'm'));
    return m?.[1]?.trim() ?? '';
  } catch {
    return '';
  }
}
const keys = {
  ali: process.env.ALI_API_KEY || dshRef('ALI_API_KEY'),
  codex: '',
  'opencode-go': process.env.OPENCODE_GO_API_KEY || dshRef('OPENCODE_GO_API_KEY'),
};
const bases = {
  ali: 'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1',
  'opencode-go': 'https://opencode.ai/inference/go/v1',
  codex: '',
};
const session = crypto.randomUUID();
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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
  for (let attempt = 1; attempt <= 3; attempt++) {
    const started = Date.now();
    try {
      const response = await fetch(`${bases[spec.provider]}/chat/completions`, {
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
      if (!response.ok) {
        if (attempt < 3) {
          await sleep(1000 * attempt);
          continue;
        }
        return {
          ok: false,
          content: '',
          error: data.error?.message ?? `HTTP ${response.status}`,
          latencyMs: Date.now() - started,
        };
      }
      const raw = data.choices?.[0]?.message?.content?.trim() ?? '';
      let content = raw
        .replace(/<(?:think|thinking)>[\s\S]*?(?:<\/(?:think|thinking)>|$)/gi, '')
        .trim();
      const thinkOnly = content === '' && /<(?:think|thinking)>/i.test(raw);
      if (thinkOnly) content = raw.replace(/<\/?(?:think|thinking)>/gi, '').trim();
      if (content === '' && attempt < 3) {
        await sleep(1000 * attempt);
        continue;
      }
      return { ok: true, content, latencyMs: Date.now() - started, thinkOnly };
    } catch (error) {
      if (attempt < 3) {
        await sleep(1000 * attempt);
        continue;
      }
      return {
        ok: false,
        content: '',
        error: error instanceof Error ? error.message : String(error),
        latencyMs: Date.now() - started,
      };
    }
  }
  return { ok: false, content: '', error: 'retry exhausted', latencyMs: 0 };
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
): { drop: number; total: number; len: number; bg: number } {
  const drop = before <= 0 ? (after <= 0 ? 1 : 0) : clamp((before - after) / before);
  const len =
    lengthRatio >= 0.9 && lengthRatio <= 1.1 ? 1 : clamp(1 - Math.abs(lengthRatio - 1) / 0.5);
  const bg = clamp((bigram - 0.3) / 0.7);
  return { drop, total: 45 * drop + 20 * len + 20 * bg + 15 * facts, len, bg };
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
console.log(`models=${specs.length} rows=${rows.length} concurrency=${CONCURRENCY}`);

for (const spec of specs) {
  const dir = join(OUT_DIR, spec.family);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${spec.id}.jsonl`);
  const done = new Set<string>();
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').trim().split('\n')) {
      if (!line) continue;
      try {
        const parsed = JSON.parse(line) as RowResult;
        if (!parsed.error) done.add(parsed.questionId);
      } catch {
        /* ignore */
      }
    }
  }
  const todo = rows.filter((row) => !done.has(row.id));
  let cursor = 0;
  let completed = 0;
  console.log(`[${spec.id}] done=${done.size} todo=${todo.length} -> ${file}`);
  async function worker(): Promise<void> {
    while (true) {
      const row = todo[cursor++];
      if (!row) return;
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
      const started = Date.now();
      if (!baseline.ok || baseline.content === '') {
        const result: RowResult = {
          model: spec.id,
          family: spec.family,
          questionId: row.id,
          source: row.source,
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
          latencyMs: baseline.latencyMs,
          error: baseline.error ?? 'empty baseline',
        };
        appendFileSync(file, JSON.stringify(result) + '\n');
        completed++;
        if (completed % 25 === 0)
          console.log(`[${spec.id}] ${done.size + completed}/${rows.length}`);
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
      const s = score(
        before,
        after,
        len,
        bg,
        fact.missing.length + fact.added.length === 0 ? 1 : 0,
      );
      const result: RowResult = {
        model: spec.id,
        family: spec.family,
        questionId: row.id,
        source: row.source,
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
        latencyMs: baseline.latencyMs + rewrite.latencyMs,
        error: rewrite.ok ? undefined : rewrite.error,
      };
      appendFileSync(file, JSON.stringify(result) + '\n');
      completed++;
      if (completed % 25 === 0) console.log(`[${spec.id}] ${done.size + completed}/${rows.length}`);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  console.log(`[${spec.id}] finished, rows=${done.size + completed}`);
}
