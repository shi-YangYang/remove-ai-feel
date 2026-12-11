/**
 * 真实评测集组装脚本测试（`scripts/build-real-benchmark.ts`）。
 *
 * 全部离线：临时目录 + 小型 fixture，不联网、不写仓库被跟踪文件
 * （仅「默认参数与仓库现有语料一致」用例读取仓库语料，输出仍写临时目录）。
 * spec-004 起 human 半使用通用人类文本，不再使用 HC3。
 */

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assembleRealBenchmarkRows,
  DEFAULT_HUMAN_PATH,
  DEFAULT_OUTPUT_PATH,
  DEFAULT_SAMPLED_PATH,
  parseBuildRealBenchmarkArgs,
  runBuildRealBenchmark,
  serializeRealBenchmarkRows,
} from './build-real-benchmark.ts';
import type { BuildRealBenchmarkIo } from './build-real-benchmark.ts';
import { parseCorpusRows } from './sample-real-lib.ts';

/** 已创建的临时目录，测试结束后清理。 */
const createdDirs: string[] = [];

afterEach(async () => {
  for (const dir of createdDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

/** 创建临时工作目录。 */
async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'raf-build-real-'));
  createdDirs.push(dir);
  return dir;
}

/** 捕获输出的内存 I/O。 */
function createCapturedIo(): {
  io: BuildRealBenchmarkIo;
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

/** 一行真实采样（AI）。 */
function aiRow(id: string, scene = 'chat'): Record<string, string> {
  return {
    id,
    text: `真实采样文本 ${id}`,
    label: 'ai',
    provider: 'deepseek',
    language: 'zh',
    scene,
    note: 'real model sampling · deepseek-v4.1-flash · 2026-12-10',
  };
}

/** 一行通用人类文本（不写 provider，与 `generic/human.jsonl` 一致）。 */
function humanRow(index: number): Record<string, string> {
  return {
    id: `generic-human-${String(index).padStart(3, '0')}`,
    text: `通用人类文本 ${index}`,
    label: 'human',
    language: 'zh',
    scene: 'reply',
    note: `generic human · from curated corpus · 标注 ${index}`,
  };
}

/** 把对象数组写成 JSONL 文件。 */
async function writeJsonl(path: string, rows: readonly object[]): Promise<void> {
  await writeFile(path, `${rows.map((row) => JSON.stringify(row)).join('\n')}\n`, 'utf8');
}

/** 准备 fixture：2 条 AI + 3 条 human（含 1 条 AI 以验证只取 human）。 */
async function createFixture(dir: string): Promise<{ sampled: string; human: string }> {
  const sampled = join(dir, 'sampled.jsonl');
  const human = join(dir, 'human.jsonl');
  await writeJsonl(sampled, [
    aiRow('real-deepseek-chat-01'),
    aiRow('real-deepseek-post-01', 'post'),
  ]);
  await writeJsonl(human, [humanRow(1), { ...humanRow(2), label: 'ai' }, humanRow(3), humanRow(4)]);
  return { sampled, human };
}

describe('parseBuildRealBenchmarkArgs', () => {
  it('默认值与 --human-limit 校验', () => {
    expect(parseBuildRealBenchmarkArgs([])).toEqual({
      sampled: 'tests/fixtures/corpus/real/deepseek/deepseek-sampled.jsonl',
      human: 'tests/fixtures/corpus/generic/human.jsonl',
      aiLimit: 30,
      humanLimit: 30,
      output: 'tests/fixtures/corpus/real/deepseek/deepseek-real-vs-generic-human.jsonl',
      help: false,
    });
    expect(DEFAULT_SAMPLED_PATH).toContain('/real/deepseek/');
    expect(DEFAULT_HUMAN_PATH).toBe('tests/fixtures/corpus/generic/human.jsonl');
    expect(DEFAULT_OUTPUT_PATH).toContain('/real/deepseek/');
    expect(parseBuildRealBenchmarkArgs(['--human-limit', '5']).humanLimit).toBe(5);
    // --ai-limit 缺省跟随 --human-limit；显式值可单独设为 100（大样本模式）。
    expect(parseBuildRealBenchmarkArgs(['--human-limit', '5']).aiLimit).toBe(5);
    expect(parseBuildRealBenchmarkArgs(['--ai-limit', '100'])).toMatchObject({
      aiLimit: 100,
      humanLimit: 30,
    });
    expect(parseBuildRealBenchmarkArgs(['--human-limit', '5', '--ai-limit', '100'])).toMatchObject({
      aiLimit: 100,
      humanLimit: 5,
    });
    expect(parseBuildRealBenchmarkArgs(['--ai-limit', '100', '--human-limit', '5'])).toMatchObject({
      aiLimit: 100,
      humanLimit: 5,
    });
    expect(() => parseBuildRealBenchmarkArgs(['--human-limit', '0'])).toThrow('正整数');
    expect(() => parseBuildRealBenchmarkArgs(['--human-limit', '1.5'])).toThrow('正整数');
    expect(() => parseBuildRealBenchmarkArgs(['--ai-limit', '0'])).toThrow('正整数');
    expect(() => parseBuildRealBenchmarkArgs(['--ai-limit', 'abc'])).toThrow('正整数');
    expect(() => parseBuildRealBenchmarkArgs(['--ai-limit'])).toThrow('需要一个值');
    expect(() => parseBuildRealBenchmarkArgs(['--unknown'])).toThrow('未知参数');
    expect(() => parseBuildRealBenchmarkArgs(['--output'])).toThrow('需要一个值');
  });
});

describe('runBuildRealBenchmark', () => {
  it('--help 退出码 0，输出参数与规则', () => {
    const captured = createCapturedIo();
    return runBuildRealBenchmark(['--help'], captured.io).then((code) => {
      expect(code).toBe(0);
      expect(captured.output()).toContain('用法：node scripts/build-real-benchmark.ts');
      expect(captured.output()).toContain('--human-limit');
      expect(captured.output()).toContain('--ai-limit');
      expect(captured.output()).toContain('100');
      expect(captured.output()).toContain('通用人类文本');
      expect(captured.output()).toContain('HC3 / ChatGPT 语料不参与本数据集');
      expect(captured.errors()).toBe('');
    });
  });

  it('组装 AI + generic human 各 n 条：字段顺序、id、provider 与 note 映射正确，且确定性', async () => {
    const dir = await createTempDir();
    const { sampled, human } = await createFixture(dir);
    const output = join(dir, 'real.jsonl');
    const captured = createCapturedIo();
    const args = ['--sampled', sampled, '--human', human, '--human-limit', '2', '--output', output];
    expect(await runBuildRealBenchmark(args, captured.io, { cwd: dir })).toBe(0);
    expect(captured.output()).toContain('组装完成：4 条（2 ai + 2 human）');

    const content = await readFile(output, 'utf8');
    expect(content.endsWith('\n')).toBe(true);
    const rows = content
      .trimEnd()
      .split('\n')
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(rows.map((row) => Object.keys(row))).toEqual([
      ['id', 'text', 'label', 'provider', 'language', 'scene', 'note'],
      ['id', 'text', 'label', 'provider', 'language', 'scene', 'note'],
      ['id', 'text', 'label', 'provider', 'language', 'scene', 'note'],
      ['id', 'text', 'label', 'provider', 'language', 'scene', 'note'],
    ]);
    expect(rows.map((row) => row.id)).toEqual([
      'real-deepseek-chat-01',
      'real-deepseek-post-01',
      'generic-human-001',
      'generic-human-002',
    ]);
    expect(rows.map((row) => row.label)).toEqual(['ai', 'ai', 'human', 'human']);
    expect(rows[0]?.note).toBe('real model sampling · deepseek-v4.1-flash · 2026-12-10');
    expect(rows[0]?.scene).toBe('chat');
    // generic 里的 ai 行不参与 human 半；human 按原始顺序取前 2 条（001、003）。
    expect(rows[2]).toMatchObject({
      text: '通用人类文本 1',
      provider: 'deepseek',
      language: 'zh',
      scene: 'reply',
      note: 'generic human · from curated corpus · 标注 1 · evaluated with deepseek profile',
    });
    expect(rows[3]?.note).toContain('标注 3');

    // 确定性：同一输入再跑一次字节一致。
    expect(await runBuildRealBenchmark(args, captured.io, { cwd: dir })).toBe(0);
    expect(await readFile(output, 'utf8')).toBe(content);
  });

  it('--human-limit 1 只输出 1 + 1 条，human id 从 001 开始', async () => {
    const dir = await createTempDir();
    const { sampled, human } = await createFixture(dir);
    const output = join(dir, 'real.jsonl');
    const code = await runBuildRealBenchmark(
      ['--sampled', sampled, '--human', human, '--human-limit', '1', '--output', output],
      createCapturedIo().io,
      { cwd: dir },
    );
    expect(code).toBe(0);
    const rows = parseCorpusRows(await readFile(output, 'utf8'));
    expect(rows.map((row) => row.label)).toEqual(['ai', 'human']);
    expect(rows[1]?.id).toBe('generic-human-001');
  });

  it('采样 AI 不足 / human 不足 → 退出码 2、中文错误、不写输出文件', async () => {
    const dir = await createTempDir();
    const { sampled, human } = await createFixture(dir);
    const output = join(dir, 'real.jsonl');
    const insufficient = createCapturedIo();
    expect(
      await runBuildRealBenchmark(
        ['--sampled', sampled, '--human', human, '--human-limit', '3', '--output', output],
        insufficient.io,
        { cwd: dir },
      ),
    ).toBe(2);
    expect(insufficient.errors()).toContain('真实采样 AI 样本不足');
    await expect(readFile(output, 'utf8')).rejects.toThrow();

    // AI 足够（4 条）但 human 只有 3 条：报 human 不足。
    const enoughAi = join(dir, 'enough-ai.jsonl');
    await writeJsonl(enoughAi, [aiRow('a-01'), aiRow('a-02'), aiRow('a-03'), aiRow('a-04')]);
    const insufficientHuman = createCapturedIo();
    expect(
      await runBuildRealBenchmark(
        ['--sampled', enoughAi, '--human', human, '--human-limit', '4', '--output', output],
        insufficientHuman.io,
        { cwd: dir },
      ),
    ).toBe(2);
    expect(insufficientHuman.errors()).toContain('通用人类样本不足');
    await expect(readFile(output, 'utf8')).rejects.toThrow();

    // 显式大 AI 条数但采样不足：错误提示 --ai-limit，而不是 --human-limit。
    const insufficientLargeAi = createCapturedIo();
    expect(
      await runBuildRealBenchmark(
        [
          '--sampled',
          sampled,
          '--human',
          human,
          '--human-limit',
          '2',
          '--ai-limit',
          '3',
          '--output',
          output,
        ],
        insufficientLargeAi.io,
        { cwd: dir },
      ),
    ).toBe(2);
    expect(insufficientLargeAi.errors()).toContain('真实采样 AI 样本不足');
    expect(insufficientLargeAi.errors()).toContain('--ai-limit');
    await expect(readFile(output, 'utf8')).rejects.toThrow();
  });

  it('大样本模式 --ai-limit 100：输出 100 AI + 30 human，id 唯一且确定性', async () => {
    const dir = await createTempDir();
    const sampled = join(dir, 'sampled-large.jsonl');
    const human = join(dir, 'human.jsonl');
    await writeJsonl(
      sampled,
      Array.from({ length: 100 }, (_, index) =>
        aiRow(`large-${String(index + 1).padStart(3, '0')}`),
      ),
    );
    await writeJsonl(
      human,
      Array.from({ length: 30 }, (_, index) => humanRow(index + 1)),
    );
    const output = join(dir, 'large.jsonl');
    const captured = createCapturedIo();
    const args = ['--sampled', sampled, '--human', human, '--ai-limit', '100', '--output', output];
    expect(await runBuildRealBenchmark(args, captured.io, { cwd: dir })).toBe(0);
    expect(captured.output()).toContain('组装完成：130 条（100 ai + 30 human）');
    const content = await readFile(output, 'utf8');
    const rows = content
      .trimEnd()
      .split('\n')
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(rows).toHaveLength(130);
    expect(rows.filter((row) => row.label === 'ai')).toHaveLength(100);
    expect(rows.filter((row) => row.label === 'human')).toHaveLength(30);
    expect(new Set(rows.map((row) => row.id)).size).toBe(130);
    expect(rows.every((row) => row.provider === 'deepseek')).toBe(true);
    // 确定性：同一输入再跑一次字节一致。
    expect(await runBuildRealBenchmark(args, captured.io, { cwd: dir })).toBe(0);
    expect(await readFile(output, 'utf8')).toBe(content);
  });

  it('文件不存在 / 非法 JSON / id 重复 → 退出码 2，不写 partial 文件', async () => {
    const dir = await createTempDir();
    const { sampled, human } = await createFixture(dir);
    const output = join(dir, 'real.jsonl');

    const missing = createCapturedIo();
    expect(
      await runBuildRealBenchmark(
        ['--sampled', join(dir, 'nope.jsonl'), '--human', human, '--output', output],
        missing.io,
        { cwd: dir },
      ),
    ).toBe(2);
    expect(missing.errors()).toContain('读取语料失败');

    const broken = join(dir, 'broken.jsonl');
    await writeFile(broken, 'not-json\n', 'utf8');
    const invalid = createCapturedIo();
    expect(
      await runBuildRealBenchmark(
        ['--sampled', broken, '--human', human, '--output', output],
        invalid.io,
        { cwd: dir },
      ),
    ).toBe(2);
    expect(invalid.errors()).toContain('不是合法 JSON');

    // id 重复：同一采样文件里出现重复 id。
    const duplicated = join(dir, 'duplicated.jsonl');
    await writeJsonl(duplicated, [aiRow('dup-01'), aiRow('dup-01')]);
    const conflict = createCapturedIo();
    expect(
      await runBuildRealBenchmark(
        ['--sampled', duplicated, '--human', human, '--human-limit', '2', '--output', output],
        conflict.io,
        { cwd: dir },
      ),
    ).toBe(2);
    expect(conflict.errors()).toContain('id 重复');

    // generic human 显式写了非法 provider：报错，不被 fallback 掩盖。
    const badProvider = join(dir, 'bad-provider.jsonl');
    await writeJsonl(badProvider, [{ ...humanRow(1), provider: 'generic' }]);
    const wrongProvider = createCapturedIo();
    expect(
      await runBuildRealBenchmark(
        ['--sampled', sampled, '--human', badProvider, '--human-limit', '1', '--output', output],
        wrongProvider.io,
        { cwd: dir },
      ),
    ).toBe(2);
    expect(wrongProvider.errors()).toContain('provider 非法');

    await expect(readFile(output, 'utf8')).rejects.toThrow();
  });

  it('仓库 100 条大样本按 --ai-limit 100 组装，与已提交大样本评测集字节一致', async () => {
    const dir = await createTempDir();
    const output = join(dir, 'large.jsonl');
    const code = await runBuildRealBenchmark(
      [
        '--sampled',
        'tests/fixtures/corpus/real/deepseek/deepseek-sampled-large.jsonl',
        '--ai-limit',
        '100',
        '--output',
        output,
      ],
      createCapturedIo().io,
      { cwd: process.cwd() },
    );
    expect(code).toBe(0);
    const generated = await readFile(output, 'utf8');
    const expected = await readFile(
      resolve(
        process.cwd(),
        'tests/fixtures/corpus/real/deepseek/deepseek-real-large-vs-generic-human.jsonl',
      ),
      'utf8',
    );
    expect(generated).toBe(expected);
  });

  it('默认参数生成的文件与仓库现有真实评测集字节一致', async () => {
    const dir = await createTempDir();
    const output = join(dir, 'real.jsonl');
    const code = await runBuildRealBenchmark(['--output', output], createCapturedIo().io, {
      cwd: process.cwd(),
    });
    expect(code).toBe(0);
    const generated = await readFile(output, 'utf8');
    const expected = await readFile(
      resolve(
        process.cwd(),
        'tests/fixtures/corpus/real/deepseek/deepseek-real-vs-generic-human.jsonl',
      ),
      'utf8',
    );
    expect(generated).toBe(expected);
  });
});

describe('assembleRealBenchmarkRows / serializeRealBenchmarkRows', () => {
  it('纯函数：拒绝多提供方混用，序列化字段顺序稳定', () => {
    const rows = parseCorpusRows(
      [JSON.stringify(aiRow('a-1')), JSON.stringify({ ...aiRow('a-2'), provider: 'chatgpt' })].join(
        '\n',
      ),
    );
    const human = parseCorpusRows(
      [JSON.stringify(humanRow(1)), JSON.stringify(humanRow(2))].join('\n'),
      { fallbackProvider: 'deepseek' },
    );
    expect(() => assembleRealBenchmarkRows(rows, human, 2, 2)).toThrow('多个提供方');
    const assembled = assembleRealBenchmarkRows(rows.slice(0, 1), human, 1, 1);
    const content = serializeRealBenchmarkRows(assembled);
    expect(content.split('\n')[0]).toBe(
      '{"id":"a-1","text":"真实采样文本 a-1","label":"ai","provider":"deepseek","language":"zh","scene":"chat","note":"real model sampling · deepseek-v4.1-flash · 2026-12-10"}',
    );
    expect(content.endsWith('\n')).toBe(true);
  });
});
