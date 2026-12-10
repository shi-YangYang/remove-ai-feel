/**
 * `eval` 命令：在标注语料上评测检测效果（离线）。
 *
 * 指标（docs/evaluation.md）：
 * - AI 类检出率（recall）= label=ai 中 verdict !== human 的比例；
 * - human 误报率 = label=human 中被判 mild / ai 的比例；
 * - 准确率 = (AI 正确检出 + human 正确判 human) / 总数；
 * - AI / human 平均分与 2×3 混淆矩阵；
 * - 按语料 `provider` 字段分组输出。
 *
 * 退出码：0 达到 `--min-accuracy`；1 未达到；2 参数 / 语料错误。
 */

import { detectAiFlavor } from '@remove-ai-feel/core';
import type { AiFlavorVerdict, ProviderId } from '@remove-ai-feel/core';
import { parseCommandOptions, parseNumberOption, resolveProvider } from '../args.ts';
import { CliError } from '../errors.ts';
import { parseCorpus, readTextFile, writeJson, writeLine } from '../io.ts';
import type { CliIo, CorpusSample } from '../io.ts';

/** 默认准确率门槛。 */
const DEFAULT_MIN_ACCURACY = 0.8;

/** 命令用法。 */
const USAGE = `用法：remove-ai-feel eval <corpus.jsonl> [选项]

在标注语料（JSONL，字段 id / text / label / provider? / language? / scene? / note?）上
评测检测准确率、AI 检出率、human 误报率、平均分与混淆矩阵。

选项：
  -p, --provider <deepseek|chatgpt>  只评测该提供方样本（缺省 provider 的样本仍参与）
      --min-accuracy <0-1>          准确率门槛（默认 0.8）
      --json                        输出 JSON
  -h, --help                        显示帮助

退出码：0 达到门槛；1 未达到；2 参数 / 语料错误。`;

/** 逐条判定结果。 */
type VerdictCount = Record<AiFlavorVerdict, number>;

/** 混淆矩阵：行 = 标注，列 = 判定。 */
interface ConfusionMatrix {
  ai: VerdictCount;
  human: VerdictCount;
}

/** 单组（总体或按 provider）统计。 */
interface EvalStats {
  provider: string;
  total: number;
  ai: number;
  human: number;
  aiDetected: number;
  humanDetected: number;
  accuracy: number;
  recall: number;
  falsePositiveRate: number;
  avgAiScore: number;
  avgHumanScore: number;
  confusion: ConfusionMatrix;
}

/** 一条已评测样本。 */
interface EvaluatedSample {
  sample: CorpusSample;
  group: string;
  verdict: AiFlavorVerdict;
  score: number;
}

/** 四舍五入到指定小数位。 */
function roundTo(value: number, digits = 4): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** 空判定计数。 */
function emptyVerdictCount(): VerdictCount {
  return { human: 0, mild: 0, ai: 0 };
}

/** 计算一组样本的统计。 */
function computeStats(provider: string, entries: readonly EvaluatedSample[]): EvalStats {
  const confusion: ConfusionMatrix = { ai: emptyVerdictCount(), human: emptyVerdictCount() };
  let aiCount = 0;
  let humanCount = 0;
  let aiDetected = 0;
  let humanDetected = 0;
  let aiScoreTotal = 0;
  let humanScoreTotal = 0;

  for (const entry of entries) {
    confusion[entry.sample.label][entry.verdict] += 1;
    if (entry.sample.label === 'ai') {
      aiCount += 1;
      aiScoreTotal += entry.score;
      if (entry.verdict !== 'human') aiDetected += 1;
    } else {
      humanCount += 1;
      humanScoreTotal += entry.score;
      if (entry.verdict !== 'human') humanDetected += 1;
    }
  }

  const total = entries.length;
  const correct = aiDetected + (humanCount - humanDetected);
  return {
    provider,
    total,
    ai: aiCount,
    human: humanCount,
    aiDetected,
    humanDetected,
    accuracy: total === 0 ? 0 : roundTo(correct / total),
    recall: aiCount === 0 ? 0 : roundTo(aiDetected / aiCount),
    falsePositiveRate: humanCount === 0 ? 0 : roundTo(humanDetected / humanCount),
    avgAiScore: aiCount === 0 ? 0 : roundTo(aiScoreTotal / aiCount, 2),
    avgHumanScore: humanCount === 0 ? 0 : roundTo(humanScoreTotal / humanCount, 2),
    confusion,
  };
}

/** 混淆矩阵一行文本。 */
function renderConfusionRow(label: string, counts: VerdictCount): string {
  return `    ${label.padEnd(5)} → human ${counts.human}, mild ${counts.mild}, ai ${counts.ai}`;
}

/**
 * 执行 eval 命令。
 *
 * @param args 命令参数（不含命令名）
 * @param io 注入的 I/O
 * @returns 退出码
 */
export async function runEval(args: readonly string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseCommandOptions(
    args,
    {
      provider: { type: 'string', short: 'p' },
      'min-accuracy': { type: 'string' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
    USAGE,
  );
  if (values.help === true) {
    writeLine(io, USAGE);
    return 0;
  }

  if (positionals.length !== 1) {
    throw new CliError(2, `eval 需要一个语料文件路径（收到 ${positionals.length} 个）\n\n${USAGE}`);
  }
  const corpusPath = positionals[0] ?? '';
  const filterProvider: ProviderId | undefined =
    values.provider === undefined ? undefined : resolveProvider(values.provider);
  const minAccuracy =
    parseNumberOption(values['min-accuracy'], '--min-accuracy', { min: 0, max: 1 }) ??
    DEFAULT_MIN_ACCURACY;

  const content = await readTextFile(corpusPath);
  const samples = parseCorpus(content, corpusPath);
  const filtered = samples.filter(
    (sample) =>
      filterProvider === undefined ||
      sample.provider === undefined ||
      sample.provider === filterProvider,
  );
  if (filtered.length === 0) {
    throw new CliError(2, `没有可评测的样本：${corpusPath}（provider=${filterProvider}）`);
  }

  const evaluated: EvaluatedSample[] = filtered.map((sample) => {
    const provider = sample.provider ?? filterProvider ?? 'deepseek';
    const flavor = detectAiFlavor(sample.text, { provider });
    const group = sample.provider ?? filterProvider ?? '未标注';
    return { sample, group, verdict: flavor.verdict, score: flavor.score };
  });

  const groupKeys = [...new Set(evaluated.map((entry) => entry.group))];
  const groupStats = groupKeys.map((group) =>
    computeStats(
      group,
      evaluated.filter((entry) => entry.group === group),
    ),
  );
  const overall = computeStats('总体', evaluated);
  const passed = overall.accuracy >= minAccuracy;

  if (values.json === true) {
    writeJson(io, {
      corpus: corpusPath,
      provider: filterProvider ?? null,
      minAccuracy,
      passed,
      total: overall.total,
      accuracy: overall.accuracy,
      recall: overall.recall,
      falsePositiveRate: overall.falsePositiveRate,
      avgAiScore: overall.avgAiScore,
      avgHumanScore: overall.avgHumanScore,
      confusion: overall.confusion,
      groups: groupStats,
    });
    return passed ? 0 : 1;
  }

  writeLine(io, `语料：${corpusPath}（${samples.length} 条，参与评测 ${overall.total} 条）`);
  if (filterProvider !== undefined) writeLine(io, `provider 过滤：${filterProvider}`);
  writeLine(io);
  writeLine(io, `准确率：${overall.accuracy}（门槛 ${minAccuracy}）${passed ? '达标' : '未达标'}`);
  writeLine(
    io,
    `AI 检出率：${overall.recall}（label=ai ${overall.ai} 条，检出 ${overall.aiDetected} 条）`,
  );
  writeLine(
    io,
    `human 误报率：${overall.falsePositiveRate}（label=human ${overall.human} 条，误报 ${overall.humanDetected} 条）`,
  );
  writeLine(io, `平均分：AI ${overall.avgAiScore} / human ${overall.avgHumanScore}`);
  writeLine(io, '混淆矩阵（行 = 标注，列 = 判定）：');
  writeLine(io, renderConfusionRow('ai', overall.confusion.ai));
  writeLine(io, renderConfusionRow('human', overall.confusion.human));

  writeLine(io);
  writeLine(io, '按 provider 分组：');
  for (const group of groupStats) {
    writeLine(
      io,
      `  ${group.provider}：样本 ${group.total}，准确率 ${group.accuracy}，AI 检出率 ${group.recall}，human 误报率 ${group.falsePositiveRate}，平均分 AI ${group.avgAiScore} / human ${group.avgHumanScore}`,
    );
  }
  return passed ? 0 : 1;
}
