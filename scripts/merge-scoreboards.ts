/** 合并各家族真实跑分，生成总榜（result/scoreboards/model-scoreboard.json / .md）。 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const files = readdirSync('reports')
  .filter((name) => /^scoreboard-.+\.json$/.test(name))
  .sort();
if (files.length === 0) throw new Error('没有 result/scoreboards/scoreboard-*.json');
const boards = files.map((name) => ({
  name,
  data: JSON.parse(readFileSync(join('reports', name), 'utf8')) as {
    ranking: any[];
    results: any[];
    limit: number;
    dataset: string;
  },
}));
const ranking = boards.flatMap((b) => b.data.ranking).sort((a, b) => b.score - a.score);
const report = {
  date: new Date().toISOString().slice(0, 10),
  sourceBoards: files,
  limit: boards[0]?.data.limit ?? 0,
  dataset: boards[0]?.data.dataset ?? '',
  ranking,
  results: boards.flatMap((b) => b.data.results),
};
writeFileSync('result/scoreboards/model-scoreboard.json', JSON.stringify(report, null, 2) + '\n');
const lines = [
  '# 多模型真实跑分总榜',
  '',
  `- 数据：${report.dataset}（每型号前 ${report.limit} 题）`,
  '',
  '| 排名 | 模型 | 家族 | 分数 | 改写前 | 改写后 | 长度 | bigram | 事实异常 | 空输出 |',
  '| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
];
ranking.forEach((m, i) =>
  lines.push(
    `| ${i + 1} | ${m.model} | ${m.family} | ${m.score.toFixed(1)} | ${m.before.toFixed(1)} | ${m.after.toFixed(1)} | ${(m.lengthRatio * 100).toFixed(1)}% | ${(m.bigram * 100).toFixed(1)}% | ${m.facts} | ${m.empty} |`,
  ),
);
lines.push(
  '',
  '评分公式：45% AI 腔降幅 + 20% 长度保真 + 20% bigram + 15% 事实保真；失败/空输出记 0。',
  '',
);
writeFileSync('result/scoreboards/model-scoreboard.md', lines.join('\n'));
console.log(`merged ${files.length} boards, ${ranking.length} models`);
