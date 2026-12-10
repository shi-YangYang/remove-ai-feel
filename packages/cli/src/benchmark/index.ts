/**
 * `@remove-ai-feel/cli` benchmark 模块公共入口。
 *
 * 只导出配置加载、指标评测、结果图与报告产出的公共 API；命令层（commands/benchmark.ts）
 * 通过本入口组合流程，测试也直接引用这些纯函数。
 */

export { DEFAULT_BENCHMARK_THRESHOLDS, loadBenchmarkConfig, resolveThresholds } from './config.ts';
export type {
  BenchmarkConfig,
  BenchmarkDatasetConfig,
  BenchmarkOutputConfig,
  BenchmarkThresholds,
} from './config.ts';

export {
  SCORE_DISTRIBUTION_BINS,
  describeThresholdFailures,
  evaluateBenchmark,
  evaluateDataset,
  formatPercent,
} from './metrics.ts';
export type {
  BenchmarkDatasetInput,
  BenchmarkDatasetResult,
  BenchmarkGroupStats,
  ConfusionMatrix,
  ScoreDistribution,
  VerdictCount,
} from './metrics.ts';

export { escapeXml, renderBenchmarkChart } from './chart.ts';
export type { BenchmarkChartOptions } from './chart.ts';

export {
  buildBenchmarkReport,
  renderBenchmarkJson,
  renderBenchmarkMarkdown,
  writeBenchmarkArtifacts,
} from './report.ts';
export type { BenchmarkArtifactPaths, BenchmarkReport } from './report.ts';
