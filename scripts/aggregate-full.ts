/** 汇总 result/full/<family>/*.jsonl 的全量 1200 题结果，生成总榜。 */
import { readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

interface Row {
  model: string;
  family: string;
  questionId: string;
  before: number;
  after: number;
  score: number;
  lengthRatio: number;
  bigram: number;
  factMissing: number;
  factAdded: number;
  empty: boolean;
  error?: string;
}
const root = 'result/full';
const groups = new Map<string, { family: string; rows: Row[]; file: string; mtime: number }>();
for (const family of readdirSync(root)) {
  const dir = join(root, family);
  if (!statSync(dir).isDirectory()) continue;
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.jsonl'))) {
    const m = name.match(/^(.+?)(?:\.v[\d.]+)?\.jsonl$/);
    if (!m || /\.v[\d.]+\.jsonl$/.test(name) || /-v1\.\d+\.\d+\.jsonl$/.test(name)) continue;
    const model = m[1] ?? '';
    const file = join(dir, name);
    const rawRows = readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Row);
    const byQuestion = new Map<string, Row>();
    for (const r of rawRows) {
      const old = byQuestion.get(r.questionId);
      if (!old || (old.error && !r.error)) byQuestion.set(r.questionId, r);
    }
    const rows = [...byQuestion.values()];
    const prev = groups.get(model);
    const mtime = statSync(file).mtimeMs;
    const countValid = (list: Row[]) => list.filter((r) => !r.error).length;
    // 优先选有效题数更多、其次更新的文件。
    if (
      !prev ||
      countValid(rows) > countValid(prev.rows) ||
      (countValid(rows) === countValid(prev.rows) && mtime > prev.mtime)
    )
      groups.set(model, { family, rows, file, mtime });
  }
}
const avg = (rows: Row[], k: keyof Row) =>
  rows.reduce((s, r) => s + Number(r[k] ?? 0), 0) / Math.max(1, rows.length);
const ranking = [...groups.entries()]
  .map(([model, g]) => {
    const valid = g.rows.filter((r) => !r.error && !r.empty);
    const avgValid = (k: keyof Row) =>
      valid.reduce((s, r) => s + Number(r[k] ?? 0), 0) / Math.max(1, valid.length);
    return {
      model,
      family: g.family,
      file: g.file,
      n: g.rows.length,
      valid: valid.length,
      errors: g.rows.filter((r) => r.error).length,
      empty: g.rows.filter((r) => !r.error && r.empty).length,
      score: avgValid('score'),
      scoreIncludingErrors: g.rows.reduce((s, r) => s + r.score, 0) / Math.max(1, g.rows.length),
      before: avgValid('before'),
      after: avgValid('after'),
      lengthRatio: avgValid('lengthRatio'),
      bigram: avgValid('bigram'),
      factMissing: valid.filter((r) => r.factMissing > 0).length,
      factAdded: valid.filter((r) => r.factAdded > 0).length,
    };
  })
  .sort((a, b) => b.score - a.score);
const out = { date: new Date().toISOString().slice(0, 10), totalModels: ranking.length, ranking };
writeFileSync('result/scoreboards/model-scoreboard-full.json', JSON.stringify(out, null, 2) + '\n');
const lines = [
  '# 多模型全量 1200 题跑分',
  '',
  '| 排名 | 模型 | 家族 | n | 分数 | 改写前 | 改写后 | 长度 | bigram | 事实缺失/新增 | 空输出 | 错误 |',
  '| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
];
ranking.forEach((m, i) =>
  lines.push(
    `| ${i + 1} | ${m.model} | ${m.family} | ${m.n} | ${m.score.toFixed(1)} | ${m.before.toFixed(1)} | ${m.after.toFixed(1)} | ${(m.lengthRatio * 100).toFixed(1)}% | ${(m.bigram * 100).toFixed(1)}% | ${m.factMissing}/${m.factAdded} | ${m.empty} | ${m.errors} |`,
  ),
);
lines.push(
  '',
  '数据：`datasets/public-qa/questions-human.jsonl` 全部 1200 条；每个型号生成 baseline 后用该型号编辑提示词改写。',
);
writeFileSync('result/scoreboards/model-scoreboard-full.md', lines.join('\n') + '\n');
console.log(
  JSON.stringify(
    ranking.map((m) => ({
      model: m.model,
      n: m.n,
      score: Number(m.score.toFixed(1)),
      empty: m.empty,
      errors: m.errors,
    })),
    null,
    2,
  ),
);
