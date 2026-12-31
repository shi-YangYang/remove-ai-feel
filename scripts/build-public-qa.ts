/**
 * 从 HC3（Human ChatGPT Comparison Corpus，CC BY-SA 4.0）构建公共问答数据集。
 *
 * 输入：HC3 all.jsonl（每行 { question, human_answers[], chatgpt_answers[], source }）。
 * 输出：question + human_reply，按 source 分层，固定每层条数，保留来源与许可证。
 * 不包含任何模型回答，供所有模型版本共用。
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

interface Hc3Row {
  question: string;
  human_answers: string[];
  source: string;
}

interface PublicQaRow {
  id: string;
  question: string;
  human_reply: string;
  source: string;
  language: 'zh' | 'en';
  license: 'CC-BY-SA-4.0';
}

const INPUT = process.argv[2] ?? '/tmp/hc3-all.jsonl';
const OUTPUT = process.argv[3] ?? 'datasets/public-qa/questions-human.jsonl';
const PER_SOURCE = Number(process.argv[4] ?? 240);

const rows = readFileSync(INPUT, 'utf8')
  .split('\n')
  .filter((line) => line.trim() !== '')
  .map((line) => JSON.parse(line) as Hc3Row);

const bySource = new Map<string, Hc3Row[]>();
for (const row of rows) {
  if (!row.question?.trim() || !Array.isArray(row.human_answers)) continue;
  const answers = row.human_answers.map((a) => a.trim()).filter(Boolean);
  if (answers.length === 0) continue;
  const source = row.source || 'unknown';
  const list = bySource.get(source) ?? [];
  if (!list.some((existing) => existing.question === row.question)) list.push(row);
  bySource.set(source, list);
}

const out: PublicQaRow[] = [];
for (const source of [...bySource.keys()].sort()) {
  const list = bySource.get(source) ?? [];
  for (const row of list.slice(0, PER_SOURCE)) {
    const answer = row.human_answers
      .map((a) => a.trim())
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)[0];
    if (!answer) continue;
    const language = /[\u4e00-\u9fff]/u.test(row.question) ? 'zh' : 'en';
    const index = out.filter((r) => r.source === source).length + 1;
    out.push({
      id: `hc3-${source.replace(/[^a-z0-9]+/giu, '-').toLowerCase()}-${String(index).padStart(4, '0')}`,
      question: row.question.trim(),
      human_reply: answer,
      source,
      language,
      license: 'CC-BY-SA-4.0',
    });
  }
}

if (out.length < 1000) throw new Error(`公共数据集不足 1000 条：${out.length}`);
mkdirSync(dirname(OUTPUT), { recursive: true });
writeFileSync(OUTPUT, out.map((row) => JSON.stringify(row)).join('\n') + '\n');
console.log(`wrote ${out.length} rows to ${OUTPUT}`);
for (const source of [...bySource.keys()].sort()) {
  console.log(`  ${source}: ${out.filter((row) => row.source === source).length}`);
}
