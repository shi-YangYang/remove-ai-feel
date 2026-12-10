/**
 * 历史重写报告重建工具测试（`scripts/rebuild-real-rewrite.ts`）。
 *
 * 全部离线：用固定文本 + 假改写执行器构造报告，重建只做数据处理与渲染，
 * 不调用真实模型；产物只写临时目录。
 */

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildRewriteReport,
  evaluateRewrites,
  REWRITE_REPORT_SCHEMA_VERSION,
} from './real-rewrite-eval.ts';
import type { RealRewriteReport, RewriteSampleResult } from './real-rewrite-eval.ts';
import { renderRealRewriteJson } from './real-rewrite-report.ts';
import {
  parseRebuildArgs,
  REBUILD_SAMPLING_NOTE,
  runRebuildRealRewrite,
} from './rebuild-real-rewrite.ts';
import type { RebuildRealRewriteIo } from './rebuild-real-rewrite.ts';

/** 已创建的临时目录，测试结束后清理。 */
const createdDirs: string[] = [];

afterEach(async () => {
  for (const dir of createdDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

/** 创建临时工作目录。 */
async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'raf-rebuild-rewrite-'));
  createdDirs.push(dir);
  return dir;
}

/** 捕获输出的内存 I/O。 */
function createCapturedIo(): {
  io: RebuildRealRewriteIo;
  output: () => string;
  errors: () => string;
} {
  const out: string[] = [];
  const err: string[] = [];
  return {
    io: {
      out: (text) => {
        out.push(text);
      },
      err: (text) => {
        err.push(text);
      },
    },
    output: () => out.join(''),
    errors: () => err.join(''),
  };
}

/** 典型 AI 腔文本。 */
const AI_TEXT = '总的来说，这不是一段普通的对话，而是充满温度的交流。首先我们需要理解。';

/** 典型人类文本。 */
const HUMAN_TEXT = '行 那明天下午吧 我看看时间再回你';

/** 评估两行（第二行失败）的旧报告；旧报告没有 samplingParameters。 */
async function createStoredReport(): Promise<RealRewriteReport> {
  const samples: RewriteSampleResult[] = await evaluateRewrites({
    rows: [
      { id: 'real-deepseek-chat-01', scene: 'chat', text: AI_TEXT },
      { id: 'real-deepseek-post-01', scene: 'post', text: AI_TEXT },
    ],
    provider: 'deepseek',
    rewrite: async (row) => {
      if (row.scene === 'post') throw new Error('请求超时（mock）');
      return {
        text: HUMAN_TEXT,
        packVersion: '0.1.0',
        attempts: 2,
        styleRetries: 1,
        cleaned: true,
      };
    },
  });
  return buildRewriteReport({
    corpus: 'tests/fixtures/corpus/real/deepseek/snapshot.jsonl',
    provider: 'deepseek',
    model: 'deepseek-v4.1-flash',
    note: 'real model sampling · deepseek-v4.1-flash · 2026-12-10',
    samples,
    // 旧报告实际没有该字段；这里给占位值，重建时必须被覆盖。
    samplingParameters: {
      requestedCount: 0,
      temperature: null,
      maxTokensByScene: {},
      systemPrompt: '',
      delayMs: 0,
      headers: [],
      note: '旧报告占位',
    },
  });
}

describe('parseRebuildArgs', () => {
  it('默认值 / 请求头名称与间隔校验', () => {
    expect(parseRebuildArgs([])).toEqual({
      report: 'reports/real-rewrite.json',
      delayMs: 200,
      headers: [],
      help: false,
    });
    expect(
      parseRebuildArgs(['--report', 'x.json', '--delay-ms', '0', '--header-name', 'User-Agent']),
    ).toMatchObject({ report: 'x.json', delayMs: 0, headers: ['User-Agent'] });
    expect(() => parseRebuildArgs(['--delay-ms', '-1'])).toThrow('非负整数');
    expect(() => parseRebuildArgs(['--delay-ms', '1.5'])).toThrow('非负整数');
    expect(() => parseRebuildArgs(['--header-name', 'bad name'])).toThrow('名称非法');
    expect(() => parseRebuildArgs(['--unknown'])).toThrow('未知参数');
  });
});

describe('runRebuildRealRewrite', () => {
  it('--help 退出码 0，说明不重新调用模型', () => {
    const captured = createCapturedIo();
    return runRebuildRealRewrite(['--help'], captured.io).then((code) => {
      expect(code).toBe(0);
      expect(captured.output()).toContain('rebuild-real-rewrite');
      expect(captured.output()).toContain('不重新调用模型');
      expect(captured.errors()).toBe('');
    });
  });

  it('补录 samplingParameters、保留 summary / samples、复现路径取自 source，且确定性', async () => {
    const dir = await createTempDir();
    const stored = await createStoredReport();
    const reportPath = join(dir, 'real-rewrite.json');
    await writeFile(reportPath, renderRealRewriteJson(stored), 'utf8');
    const reportPaths = {
      json: join(dir, 'out/real-rewrite.json'),
      markdown: join(dir, 'out/real-rewrite.md'),
      svg: join(dir, 'out/eval-real-rewrite.svg'),
    };
    const captured = createCapturedIo();
    const args = [
      '--report',
      reportPath,
      '--delay-ms',
      '250',
      '--header-name',
      'x-opencode-session',
      '--header-name',
      'User-Agent',
    ];
    expect(await runRebuildRealRewrite(args, captured.io, { cwd: dir, reportPaths })).toBe(0);
    expect(captured.output()).toContain('未重新调用模型');

    const rebuilt = JSON.parse(await readFile(reportPaths.json, 'utf8')) as RealRewriteReport;
    expect(rebuilt.schemaVersion).toBe(REWRITE_REPORT_SCHEMA_VERSION);
    expect(rebuilt.source.samplingParameters).toEqual({
      requestedCount: 2,
      temperature: 1,
      maxTokensByScene: { chat: 200, post: 200 },
      systemPrompt: '你是一个乐于助人的 AI 助手。',
      delayMs: 250,
      headers: ['x-opencode-session', 'User-Agent'],
      note: REBUILD_SAMPLING_NOTE,
    });
    // 指标与样本明细逐字节保持（重建不改变数字）。
    expect(JSON.stringify(rebuilt.summary)).toBe(JSON.stringify(stored.summary));
    expect(JSON.stringify(rebuilt.samples)).toBe(JSON.stringify(stored.samples));

    const markdown = await readFile(reportPaths.markdown, 'utf8');
    expect(markdown).toContain('采样参数：temperature 1');
    expect(markdown).toContain('max_tokens chat 200 / post 200');
    expect(markdown).toContain('--count 2');
    expect(markdown).toContain('--output tests/fixtures/corpus/real/deepseek/snapshot.jsonl');
    expect(markdown).toContain('--delay-ms 250');
    expect(markdown).toContain('--header "x-opencode-session: <值>"');
    const svg = await readFile(reportPaths.svg, 'utf8');
    expect(svg.startsWith('<svg ')).toBe(true);
    expect(svg).toContain('采样参数：temperature 1');

    // 确定性：同一输入再跑一次字节一致。
    const first = {
      json: await readFile(reportPaths.json, 'utf8'),
      markdown,
      svg,
    };
    expect(await runRebuildRealRewrite(args, captured.io, { cwd: dir, reportPaths })).toBe(0);
    expect(await readFile(reportPaths.json, 'utf8')).toBe(first.json);
    expect(await readFile(reportPaths.markdown, 'utf8')).toBe(first.markdown);
    expect(await readFile(reportPaths.svg, 'utf8')).toBe(first.svg);
  });

  it('报告损坏 / 文件不存在 / JSON 非法 → 退出码 2，不写产物', async () => {
    const dir = await createTempDir();
    const reportPaths = {
      json: join(dir, 'out/real-rewrite.json'),
      markdown: join(dir, 'out/real-rewrite.md'),
      svg: join(dir, 'out/eval-real-rewrite.svg'),
    };

    const missing = createCapturedIo();
    expect(
      await runRebuildRealRewrite(['--report', join(dir, 'nope.json')], missing.io, {
        cwd: dir,
        reportPaths,
      }),
    ).toBe(2);
    expect(missing.errors()).toContain('读取报告失败');

    const brokenPath = join(dir, 'broken.json');
    await writeFile(brokenPath, 'not-json', 'utf8');
    const broken = createCapturedIo();
    expect(
      await runRebuildRealRewrite(['--report', brokenPath], broken.io, { cwd: dir, reportPaths }),
    ).toBe(2);
    expect(broken.errors()).toContain('不是合法 JSON');

    const invalidPath = join(dir, 'invalid.json');
    await writeFile(invalidPath, JSON.stringify({ schemaVersion: 1 }), 'utf8');
    const invalid = createCapturedIo();
    expect(
      await runRebuildRealRewrite(['--report', invalidPath], invalid.io, { cwd: dir, reportPaths }),
    ).toBe(2);
    expect(invalid.errors()).toContain('缺少 source');

    await expect(readFile(reportPaths.json, 'utf8')).rejects.toThrow();
  });
});
