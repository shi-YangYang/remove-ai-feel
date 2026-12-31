/**
 * GPT-6.3 Astra 批量跑分（Codex CLI，每请求 10 道题）。
 * 第一遍批量生成普通 AI 回答，第二遍批量用 GPT-6.3 的编辑提示词改写；返回 JSON 后本地评分。
 * 需要本机 Codex 已登录；不调用任何外部 API key。
 */
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { buildModelSystem, getModelSpec } from '../packages/prompts/src/index.ts';
import { detectAiFlavor } from '../packages/core/src/index.ts';
import { diffFacts } from '../packages/rewriter/src/facts.ts';

const CODEX = '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex';
const arg = (n: string, f: string) => {
  const i = process.argv.indexOf(n);
  const v = i >= 0 ? process.argv[i + 1] : undefined;
  return v || f;
};
const LIMIT = Number(arg('--limit', '100'));
const BATCH = Number(arg('--batch-size', '10'));
const SEED = Number(arg('--seed', '20261230'));
const OUT = arg('--output', 'result/reports/gpt-6.3-batch.json');
const MODEL = arg('--model', 'gpt-6.3-astra');
const rowsAll = readFileSync('datasets/public-qa/questions-human.jsonl', 'utf8')
  .trim()
  .split('\n')
  .map(
    (l) => JSON.parse(l) as { id: string; question: string; human_reply: string; source: string },
  );
let state = SEED >>> 0;
const rnd = () => {
  state = (state * 1664525 + 1013904223) >>> 0;
  return state / 4294967296;
};
const rows = [...rowsAll];
for (let i = rows.length - 1; i > 0; i--) {
  const j = Math.floor(rnd() * (i + 1));
  [rows[i], rows[j]] = [rows[j]!, rows[i]!];
}
const chosen = rows.slice(0, LIMIT);
const spec = getModelSpec(MODEL);
const work = mkdtempSync(join(tmpdir(), 'gpt-6.3-batch-'));

function stripFence(s: string): string {
  return s
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}
function extractArray(s: string): { id: string; answer: string }[] {
  const clean = stripFence(s);
  const start = clean.indexOf('[');
  const end = clean.lastIndexOf(']');
  if (start < 0 || end < start) throw new Error('no JSON array');
  const arr = JSON.parse(clean.slice(start, end + 1)) as { id?: string; answer?: string }[];
  return arr
    .map((x) => ({ id: String(x.id ?? ''), answer: String(x.answer ?? '') }))
    .filter((x) => x.id && x.answer);
}
function codex(prompt: string, name: string): string {
  const out = join(work, `${name}.txt`);
  execFileSync(
    CODEX,
    [
      'exec',
      '--ephemeral',
      '--ignore-user-config',
      '--skip-git-repo-check',
      '-s',
      'read-only',
      '-m',
      MODEL,
      '-c',
      'model_reasoning_effort=low',
      '-c',
      'approval_policy=never',
      '-C',
      work,
      '-o',
      out,
      prompt,
    ],
    { stdio: ['ignore', 'ignore', 'ignore'], timeout: 900000 },
  );
  return readFileSync(out, 'utf8');
}
function bigramOverlap(a: string, b: string): number {
  const set = (t: string) => {
    const s = new Set<string>();
    for (let i = 0; i < t.length - 1; i++) s.add(t.slice(i, i + 2));
    return s;
  };
  const l = set(a);
  const r = set(b);
  if (!l.size) return 1;
  return [...l].filter((x) => r.has(x)).length / l.size;
}
function score(before: number, after: number, len: number, bg: number, facts: number): number {
  const drop =
    before <= 0 ? (after <= 0 ? 1 : 0) : Math.max(0, Math.min(1, (before - after) / before));
  const lq = len >= 0.9 && len <= 1.1 ? 1 : Math.max(0, Math.min(1, 1 - Math.abs(len - 1) / 0.5));
  return 45 * drop + 20 * lq + 20 * Math.max(0, Math.min(1, (bg - 0.3) / 0.7)) + 15 * facts;
}
function questionList(list: typeof chosen): string {
  return JSON.stringify(
    list.map((r) => ({ id: r.id, question: r.question })),
    null,
    2,
  );
}
function answerList(pairs: { id: string; answer: string }[]): string {
  return JSON.stringify(
    pairs.map((p) => ({ id: p.id, answer: p.answer })),
    null,
    2,
  );
}
const results: any[] = [];
const totalBatches = Math.ceil(chosen.length / BATCH);
for (let bi = 0; bi < totalBatches; bi++) {
  const batch = chosen.slice(bi * BATCH, (bi + 1) * BATCH);
  const baselinePrompt = `You are a typical helpful AI assistant. Answer each of the following ${batch.length} questions directly and completely, without mentioning being an AI.\nReturn ONLY a JSON array of objects: [{"id":"...","answer":"..."}]. Do not add markdown.\n\nQuestions:\n${questionList(batch)}`;
  let baseline: { id: string; answer: string }[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      baseline = extractArray(codex(baselinePrompt, `b${bi}-${attempt}`));
      if (baseline.length >= batch.length) break;
    } catch (e) {
      console.error(`baseline batch ${bi} attempt ${attempt}:`, String(e).slice(0, 120));
    }
  }
  const bmap = new Map(baseline.map((x) => [x.id, x.answer]));
  const prompts = batch
    .map((r) => ({ id: r.id, text: bmap.get(r.id) ?? '' }))
    .filter((x) => x.text);
  if (prompts.length < batch.length) {
    console.error(`baseline incomplete batch ${bi}: ${prompts.length}/${batch.length}`);
  }
  const system = buildModelSystem(spec, 'en');
  const rewritePrompt = `${system}\n\nEdit each of the following ${prompts.length} answers. Input answers are non-empty.\nReturn ONLY a JSON array: [{"id":"...","answer":"..."}]. Do not use markdown in the JSON.\n\nAnswers:\n${JSON.stringify(
    prompts.map((p) => ({ id: p.id, answer: p.text })),
    null,
    2,
  )}`;
  let rewritten: { id: string; answer: string }[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      rewritten = extractArray(codex(rewritePrompt, `r${bi}-${attempt}`));
      if (rewritten.length >= prompts.length) break;
    } catch (e) {
      console.error(`rewrite batch ${bi} attempt ${attempt}:`, String(e).slice(0, 120));
    }
  }
  const rmap = new Map(rewritten.map((x) => [x.id, x.answer]));
  for (const r of batch) {
    const base = bmap.get(r.id) ?? '';
    const out = rmap.get(r.id) ?? '';
    const before = base ? detectAiFlavor(base).score : 0;
    const after = out ? detectAiFlavor(out).score : before;
    const fd = diffFacts(base, out || base);
    const len = out && base ? out.length / base.length : 0;
    const bg = out && base ? bigramOverlap(base, out) : 0;
    const s =
      base && out
        ? score(before, after, len, bg, fd.missing.length + fd.added.length === 0 ? 1 : 0)
        : 0;
    results.push({
      id: r.id,
      source: r.source,
      before,
      after,
      score: s,
      lengthRatio: len,
      bigram: bg,
      mismatch: fd.missing.length + fd.added.length,
      empty: !out,
      baselineLen: base.length,
      rewrittenLen: out.length,
    });
    console.log(
      `batch ${bi + 1}/${totalBatches} ${r.id} ${before}->${after} score=${s.toFixed(1)} len=${len.toFixed(2)} bg=${bg.toFixed(2)}${!out ? ' EMPTY' : ''}`,
    );
  }
  writeFileSync(
    join(work, 'progress.json'),
    JSON.stringify({ done: results.length, results }, null, 2),
  );
}
const n = results.length;
const avg = (k: string) => results.reduce((s, r) => s + Number(r[k] ?? 0), 0) / Math.max(1, n);
const summary = {
  model: MODEL,
  date: '2026-12-31',
  dataset: 'datasets/public-qa/questions-human.jsonl',
  limit: LIMIT,
  batchSize: BATCH,
  n,
  before: avg('before'),
  after: avg('after'),
  score: avg('score'),
  lengthRatio: avg('lengthRatio'),
  bigram: avg('bigram'),
  mismatchRate: results.filter((r) => r.mismatch > 0).length / Math.max(1, n),
  empty: results.filter((r) => r.empty).length,
};
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({ summary, results }, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
