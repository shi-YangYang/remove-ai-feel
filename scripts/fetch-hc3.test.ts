/**
 * `scripts/fetch-hc3.ts` 测试。
 *
 * 覆盖：
 * - HC3 中文 JSONL → 项目语料的转换（字段 / 标签 / limit / 跳过空与过短 / 去重 / note）；
 * - 归属文件内容（CC BY-SA 4.0、逐子集更严格许可、来源、修改说明、生成日期）；
 * - 参数解析（默认值、范围校验、未知子集、未知参数、--help）；
 * - 下载错误路径（HTTP 非 2xx、超时、重试）与「失败不写 partial 文件」；
 * - 主流程成功 / 失败退出码。
 *
 * 全部测试不联网：下载通过注入假 fetch；写盘只落在系统临时目录。
 */

import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildHc3FileUrl,
  buildHc3Notice,
  convertHc3Content,
  DATASET_URL,
  DEFAULT_CATEGORIES,
  DEFAULT_DATASET,
  DEFAULT_LIMIT,
  DEFAULT_MIRROR,
  DEFAULT_OUTPUT_PATH,
  fetchHc3CategoryContent,
  Hc3Error,
  helpText,
  main,
  MAX_ATTEMPTS,
  MAX_SAMPLE_BYTES,
  parseHc3Args,
} from './fetch-hc3.ts';
import type { ConvertStats } from './fetch-hc3.ts';

/** 每个测试创建的临时目录，测试结束后统一清理。 */
const tempDirs: string[] = [];

/** 创建临时目录。 */
async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'remove-ai-feel-hc3-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { force: true, recursive: true })));
});

/** 构造一行 HC3 中文格式 JSONL。 */
function hc3Line(question: string, humanAnswers: string[], chatgptAnswers: string[]): string {
  return JSON.stringify({ question, human_answers: humanAnswers, chatgpt_answers: chatgptAnswers });
}

/** 一组合法 fixture 文本（所有回答均 ≥ 10 字）。 */
const HUMAN_TEXT_1 = '先把伤口用清水冲洗干净，再用碘伏消毒，最后用干净纱布包好。';
const AI_TEXT_1 = '针对你的情况，建议先保持局部清洁干燥，必要时到皮肤科门诊进一步检查。';
const HUMAN_TEXT_2 = '这台老式收音机我修过，多半是电容鼓包了，换一个同规格的就行。';
const AI_TEXT_2 = '这类故障通常与电源滤波电容老化有关，可以拆机检查电容外观是否异常。';

/** 两行合法 fixture。 */
function validContent(): string {
  return [
    hc3Line('同房要注意哪些卫生？', [HUMAN_TEXT_1], [AI_TEXT_1]),
    hc3Line('老收音机没声音怎么修？', [HUMAN_TEXT_2], [AI_TEXT_2]),
  ].join('\n');
}

/** open_qa 子集的两行合法 fixture（文本与 medicine fixture 不同，避免跨子集去重）。 */
function validOpenQaContent(): string {
  return [
    hc3Line(
      '怎么快速记住英语单词？',
      ['我一般把单词放进例句里记，第二天再默写一遍，比死背拼写管用。'],
      ['可以尝试间隔重复结合例句记忆，并配合主动回忆练习来巩固效果。'],
    ),
    hc3Line(
      '煮米饭水放多少？',
      ['新米少放点水，水面高过米大概一个指节就够了，我都是用食指量的。'],
      ['通常米水比例约为 1:1.2，可按个人口感和米的品种适度调整。'],
    ),
  ].join('\n');
}

/** 假 fetch 处理函数。 */
type FakeHandler = () => Response | Promise<Response>;

/** 假 fetch：按 URL 中的 `<category>.jsonl` 选择响应，并记录调用次数。 */
function createFakeFetch(handlers: Record<string, FakeHandler>): {
  fetchImpl: typeof fetch;
  calls: string[];
} {
  const calls: string[] = [];
  const impl = async (input: string | URL | Request): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push(url);
    for (const [category, handler] of Object.entries(handlers)) {
      if (url.includes(`/${category}.jsonl`)) return handler();
    }
    throw new Error(`测试未配置的 URL：${url}`);
  };
  return { fetchImpl: impl as unknown as typeof fetch, calls };
}

/** 200 响应。 */
function ok(body: string): FakeHandler {
  return () => new Response(body, { status: 200 });
}

/** 指定状态码响应。 */
function status(code: number): FakeHandler {
  return () => new Response('', { status: code });
}

/** 收集 stdout / stderr 的测试依赖。 */
function createIo(): {
  stdout: string[];
  stderr: string[];
  deps: { stdout: (text: string) => void; stderr: (text: string) => void };
} {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    stdout,
    stderr,
    deps: {
      stdout: (text: string): void => void stdout.push(text),
      stderr: (text: string): void => void stderr.push(text),
    },
  };
}

/** 固定日期（用于断言归属文件生成日期）。 */
const FIXED_DATE = new Date('2026-12-10T06:00:00.000Z');

/** 构造归属文件参数。 */
function noticeOptions(overrides: Partial<Parameters<typeof buildHc3Notice>[0]> = {}) {
  const stats: ConvertStats[] = [
    {
      category: 'medicine',
      sourceLines: 30,
      human: 30,
      ai: 30,
      skippedEmpty: 0,
      skippedShort: 0,
      skippedDuplicate: 0,
    },
    {
      category: 'open_qa',
      sourceLines: 30,
      human: 30,
      ai: 30,
      skippedEmpty: 1,
      skippedShort: 2,
      skippedDuplicate: 3,
    },
  ];
  return {
    dataset: DEFAULT_DATASET,
    mirror: DEFAULT_MIRROR,
    categories: ['medicine', 'open_qa'],
    limit: 30,
    stats,
    sampleCount: 120,
    sampleBytes: 40 * 1024,
    outputPath: DEFAULT_OUTPUT_PATH,
    noticePath: 'tests/fixtures/corpus/external/chatgpt/HC3-NOTICE.md',
    generatedAt: FIXED_DATE,
    ...overrides,
  };
}

describe('buildHc3FileUrl', () => {
  it('拼接镜像下载地址并去掉镜像尾部斜杠', () => {
    expect(buildHc3FileUrl('https://hf-mirror.com', 'Hello-SimpleAI/HC3-Chinese', 'medicine')).toBe(
      'https://hf-mirror.com/datasets/Hello-SimpleAI/HC3-Chinese/resolve/main/medicine.jsonl',
    );
    expect(buildHc3FileUrl('https://example.com/', 'a/b', 'open_qa')).toBe(
      'https://example.com/datasets/a/b/resolve/main/open_qa.jsonl',
    );
  });
});

describe('convertHc3Content', () => {
  it('把每行转换为 human / ai 两条样本，字段与项目语料兼容', () => {
    const result = convertHc3Content(validContent(), { category: 'medicine', limit: 10 });
    expect(result.stats).toEqual({
      category: 'medicine',
      sourceLines: 2,
      human: 2,
      ai: 2,
      skippedEmpty: 0,
      skippedShort: 0,
      skippedDuplicate: 0,
    });
    expect(result.samples).toHaveLength(4);
    const human = result.samples[0];
    const ai = result.samples[1];
    expect(human).toBeDefined();
    expect(ai).toBeDefined();
    expect(human?.id).toBe('hc3-zh-medicine-human-001');
    expect(human?.label).toBe('human');
    expect(human?.text).toBe(HUMAN_TEXT_1);
    expect(human?.provider).toBe('chatgpt');
    expect(human?.language).toBe('zh');
    expect(human?.scene).toBe('reply');
    expect(human?.note).toBe('HC3-Chinese/medicine/line-1 · CC BY-NC 4.0');
    expect(ai?.id).toBe('hc3-zh-medicine-ai-001');
    expect(ai?.label).toBe('ai');
    expect(ai?.text).toBe(AI_TEXT_1);
    // 同一行先 human 后 ai，第二行序号递增。
    expect(result.samples[2]?.id).toBe('hc3-zh-medicine-human-002');
    expect(result.samples[3]?.id).toBe('hc3-zh-medicine-ai-002');
    // id 必须唯一。
    expect(new Set(result.samples.map((sample) => sample.id)).size).toBe(result.samples.length);
  });

  it('open_qa 子集 note 使用 CC BY-SA 4.0（MIT 源数据按数据集整体许可提供）', () => {
    const result = convertHc3Content(validContent(), { category: 'open_qa', limit: 10 });
    expect(result.samples[0]?.note).toBe('HC3-Chinese/open_qa/line-1 · CC BY-SA 4.0');
  });

  it('只处理前 limit 行，超出部分如实截断', () => {
    const thirdLine = hc3Line(
      '第三行问题',
      ['第三行的人类回答内容，长度肯定超过十个字。'],
      ['第三行的 AI 回答内容，长度也超过十个字。'],
    );
    const content = [validContent(), thirdLine].join('\n');
    const result = convertHc3Content(content, { category: 'open_qa', limit: 2 });
    expect(result.stats.sourceLines).toBe(2);
    expect(result.samples).toHaveLength(4);
    expect(result.samples.some((sample) => sample.text.includes('第三行'))).toBe(false);
  });

  it('跳过空、过短与重复文本并计数', () => {
    const content = [
      hc3Line('空与短', [''], ['太短']),
      hc3Line('正常行', [HUMAN_TEXT_1], [AI_TEXT_1]),
      hc3Line('重复行', [HUMAN_TEXT_1], [AI_TEXT_1]),
    ].join('\n');
    const result = convertHc3Content(content, { category: 'medicine', limit: 10 });
    expect(result.stats.sourceLines).toBe(3);
    expect(result.stats.human).toBe(1);
    expect(result.stats.ai).toBe(1);
    expect(result.stats.skippedEmpty).toBe(1);
    expect(result.stats.skippedShort).toBe(1);
    expect(result.stats.skippedDuplicate).toBe(2);
    expect(result.samples.map((sample) => sample.text)).toEqual([HUMAN_TEXT_1, AI_TEXT_1]);
  });

  it('跨子集共享去重集合时，重复文本被跳过', () => {
    const seenTexts = new Set<string>();
    const first = convertHc3Content(validContent(), {
      category: 'medicine',
      limit: 10,
      seenTexts,
    });
    const second = convertHc3Content(validContent(), {
      category: 'open_qa',
      limit: 10,
      seenTexts,
    });
    expect(first.samples).toHaveLength(4);
    expect(second.samples).toHaveLength(0);
    expect(second.stats.skippedDuplicate).toBe(4);
  });

  it('非法 JSON 行抛出带行号的中文错误', () => {
    const content = `${validContent()}\n{"question": "坏的 JSON", "human_answers": [`;
    expect(() => convertHc3Content(content, { category: 'medicine', limit: 10 })).toThrow(Hc3Error);
    expect(() => convertHc3Content(content, { category: 'medicine', limit: 10 })).toThrow(
      /第 3 行：不是合法 JSON/u,
    );
  });

  it('回答字段格式变化时抛出中文错误（不产生残缺样本）', () => {
    const content = JSON.stringify({
      question: '格式错误',
      human_answers: '不是数组',
      chatgpt_answers: [],
    });
    expect(() => convertHc3Content(content, { category: 'medicine', limit: 10 })).toThrow(
      /human_answers/u,
    );
    const notObject = '["不是对象"]';
    expect(() => convertHc3Content(notObject, { category: 'medicine', limit: 10 })).toThrow(
      /必须是 JSON 对象/u,
    );
  });

  it('未知子集与非法 limit 抛出中文错误', () => {
    expect(() => convertHc3Content(validContent(), { category: 'unknown', limit: 10 })).toThrow(
      /未知 HC3 子集/u,
    );
    expect(() => convertHc3Content(validContent(), { category: 'medicine', limit: 0 })).toThrow(
      /转换行数上限非法/u,
    );
  });
});

describe('buildHc3Notice', () => {
  it('包含 CC BY-SA 4.0 归属、来源、更严格许可、修改说明与生成日期', () => {
    const notice = buildHc3Notice(noticeOptions());
    expect(notice).toContain('# HC3 中文样本归属与使用说明（HC3-NOTICE）');
    expect(notice).toContain('CC BY-SA 4.0');
    expect(notice).toContain(DATASET_URL);
    expect(notice).toContain('Hello-SimpleAI/HC3-Chinese');
    expect(notice).toContain('CC BY-NC 4.0');
    expect(notice).toContain('Chinese Medical Dialogue');
    expect(notice).toContain('WebTextQA & BaikeQA');
    expect(notice).toContain('生成日期：2026-12-10');
    expect(notice).toContain('修改说明（衍生作品）');
    expect(notice).toContain('--categories medicine,open_qa --limit 30');
    expect(notice).toContain('合计输出 **120** 条样本');
    expect(notice).toContain('- medicine：源数据 Chinese Medical Dialogue');
    expect(notice).toContain(
      'open_qa：读取 30 行 → 输出 human 30 条、ai 30 条；跳过 空 1 / 过短 2 / 重复 3',
    );
    expect(notice).toContain('按 **CC BY-SA 4.0** 提供');
  });

  it('不含 medicine 时不写 CC BY-NC 专属说明', () => {
    const notice = buildHc3Notice(
      noticeOptions({ categories: ['open_qa'], stats: [noticeOptions().stats[1]!] }),
    );
    expect(notice).toContain('CC BY-SA 4.0');
    expect(notice).not.toContain('其中 **medicine** 子集派生自');
  });
});

describe('parseHc3Args', () => {
  it('返回默认参数，归属文件默认与输出同目录', () => {
    const options = parseHc3Args([]);
    expect(options.help).toBe(false);
    expect(options.mirror).toBe(DEFAULT_MIRROR);
    expect(options.dataset).toBe(DEFAULT_DATASET);
    expect(options.categories).toEqual([...DEFAULT_CATEGORIES]);
    expect(options.limit).toBe(DEFAULT_LIMIT);
    expect(options.outputPath).toBe(DEFAULT_OUTPUT_PATH);
    expect(options.noticePath).toBe('tests/fixtures/corpus/external/chatgpt/HC3-NOTICE.md');
  });

  it('解析自定义参数：去重子集、去掉镜像尾部斜杠、按输出目录推导归属路径', () => {
    const options = parseHc3Args([
      '--limit',
      '5',
      '--categories',
      'medicine,finance,medicine',
      '--mirror',
      'https://example.com/',
      '--dataset',
      'Hello-SimpleAI/HC3-Chinese',
      '--output',
      'tmp/hc3/custom.jsonl',
    ]);
    expect(options.limit).toBe(5);
    expect(options.categories).toEqual(['medicine', 'finance']);
    expect(options.mirror).toBe('https://example.com');
    expect(options.noticePath).toBe('tmp/hc3/HC3-NOTICE.md');
  });

  it('--help 优先返回且不校验其他参数', () => {
    const options = parseHc3Args(['--help', '--limit', 'abc']);
    expect(options.help).toBe(true);
  });

  it('非法参数抛出中文错误', () => {
    expect(() => parseHc3Args(['--limit', '0'])).toThrow(/超出范围/u);
    expect(() => parseHc3Args(['--limit', '201'])).toThrow(/超出范围/u);
    expect(() => parseHc3Args(['--limit', 'abc'])).toThrow(/必须是整数/u);
    expect(() => parseHc3Args(['--unknown'])).toThrow(/参数解析失败/u);
    expect(() => parseHc3Args(['--categories', 'nope'])).toThrow(/未知子集/u);
    expect(() => parseHc3Args(['--categories', ', ,'])).toThrow(/至少需要一个/u);
    expect(() => parseHc3Args(['--mirror', 'ftp://example.com'])).toThrow(/http\(s\)/u);
    expect(() => parseHc3Args(['--dataset', 'not-a-dataset-id'])).toThrow(/owner\/name/u);
    expect(() => parseHc3Args(['--output', 'same.jsonl', '--notice', 'same.jsonl'])).toThrow(
      /不能是同一个文件/u,
    );
  });
});

describe('fetchHc3CategoryContent', () => {
  const url =
    'https://hf-mirror.com/datasets/Hello-SimpleAI/HC3-Chinese/resolve/main/medicine.jsonl';
  const noopSleep = (): Promise<void> => Promise.resolve();

  it('成功时返回响应文本', async () => {
    const { fetchImpl } = createFakeFetch({ medicine: ok(validContent()) });
    const content = await fetchHc3CategoryContent({
      category: 'medicine',
      url,
      fetchImpl,
      sleep: noopSleep,
    });
    expect(content).toBe(validContent());
  });

  it('不可重试的 404 直接失败（只请求一次）', async () => {
    const { fetchImpl, calls } = createFakeFetch({ medicine: status(404) });
    await expect(
      fetchHc3CategoryContent({ category: 'medicine', url, fetchImpl, sleep: noopSleep }),
    ).rejects.toThrow(/下载 HC3 子集失败：medicine（HTTP 404/u);
    expect(calls).toHaveLength(1);
  });

  it('可重试的 500 重试到上限后失败', async () => {
    const { fetchImpl, calls } = createFakeFetch({ medicine: status(500) });
    await expect(
      fetchHc3CategoryContent({ category: 'medicine', url, fetchImpl, sleep: noopSleep }),
    ).rejects.toThrow(/HTTP 500/u);
    expect(calls).toHaveLength(MAX_ATTEMPTS);
  });

  it('超时 / 网络错误转成中文错误', async () => {
    const timeoutFetch = (async () => {
      const error = new Error('aborted');
      error.name = 'TimeoutError';
      throw error;
    }) as unknown as typeof fetch;
    await expect(
      fetchHc3CategoryContent({
        category: 'medicine',
        url,
        fetchImpl: timeoutFetch,
        sleep: noopSleep,
      }),
    ).rejects.toThrow(/请求超时/u);
  });
});

describe('main', () => {
  it('成功时写出 JSONL 与归属文件，输出中文摘要', async () => {
    const dir = await makeTempDir();
    const outputPath = join(dir, 'external', 'hc3-zh-sample.jsonl');
    const noticePath = join(dir, 'external', 'HC3-NOTICE.md');
    const { fetchImpl } = createFakeFetch({
      medicine: ok(validContent()),
      open_qa: ok(validOpenQaContent()),
    });
    const io = createIo();
    const exitCode = await main(
      [
        '--output',
        outputPath,
        '--notice',
        noticePath,
        '--categories',
        'medicine,open_qa',
        '--limit',
        '2',
      ],
      { fetchImpl, now: () => FIXED_DATE, ...io.deps },
    );
    expect(exitCode).toBe(0);
    expect(io.stderr).toEqual([]);
    expect(existsSync(outputPath)).toBe(true);
    expect(existsSync(noticePath)).toBe(true);

    const lines = (await readFile(outputPath, 'utf8'))
      .split('\n')
      .filter((line) => line.trim() !== '');
    expect(lines).toHaveLength(8);
    const samples = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(new Set(samples.map((sample) => sample.id)).size).toBe(8);
    expect(samples[0]?.provider).toBe('chatgpt');
    expect(samples[0]?.language).toBe('zh');
    const notice = await readFile(noticePath, 'utf8');
    expect(notice).toContain('CC BY-SA 4.0');
    expect(notice).toContain('CC BY-NC 4.0');
    expect(notice).toContain('生成日期：2026-12-10');
    expect(io.stdout.join('')).toContain('输出：');
    expect(io.stdout.join('')).toContain('8 条');
  });

  it('--help 返回 0 且不发起下载', async () => {
    const io = createIo();
    const fetchImpl = (async () => {
      throw new Error('--help 不应发起下载');
    }) as unknown as typeof fetch;
    const exitCode = await main(['--help'], { fetchImpl, ...io.deps });
    expect(exitCode).toBe(0);
    expect(io.stdout.join('')).toContain('用法：node scripts/fetch-hc3.ts');
    expect(io.stderr).toEqual([]);
  });

  it('参数错误返回 2、中文 stderr、不发起下载', async () => {
    const io = createIo();
    const { fetchImpl, calls } = createFakeFetch({});
    const exitCode = await main(['--limit', '0'], { fetchImpl, ...io.deps });
    expect(exitCode).toBe(2);
    expect(calls).toEqual([]);
    expect(io.stderr.join('')).toContain('错误：');
    expect(io.stderr.join('')).toContain('超出范围');
  });

  it('第二个子集下载失败时整体返回 2，且不写任何 partial 文件', async () => {
    const dir = await makeTempDir();
    const outputPath = join(dir, 'external', 'hc3-zh-sample.jsonl');
    const noticePath = join(dir, 'external', 'HC3-NOTICE.md');
    const { fetchImpl } = createFakeFetch({
      medicine: ok(validContent()),
      open_qa: status(404),
    });
    const io = createIo();
    const exitCode = await main(
      ['--output', outputPath, '--notice', noticePath, '--categories', 'medicine,open_qa'],
      { fetchImpl, now: () => FIXED_DATE, ...io.deps },
    );
    expect(exitCode).toBe(2);
    expect(io.stderr.join('')).toContain('下载 HC3 子集失败：open_qa');
    expect(io.stderr.join('')).toContain('HTTP 404');
    expect(existsSync(outputPath)).toBe(false);
    expect(existsSync(noticePath)).toBe(false);
    expect(existsSync(join(dir, 'external'))).toBe(false);
  });

  it('转换失败（源数据格式变化）时返回 2，且不写任何输出文件', async () => {
    const dir = await makeTempDir();
    const outputPath = join(dir, 'hc3.jsonl');
    const noticePath = join(dir, 'HC3-NOTICE.md');
    const { fetchImpl } = createFakeFetch({
      medicine: ok('{"question": "坏的 JSON", "human_answers": ['),
    });
    const io = createIo();
    const exitCode = await main(
      ['--output', outputPath, '--notice', noticePath, '--categories', 'medicine'],
      { fetchImpl, now: () => FIXED_DATE, ...io.deps },
    );
    expect(exitCode).toBe(2);
    expect(io.stderr.join('')).toContain('不是合法 JSON');
    expect(existsSync(outputPath)).toBe(false);
    expect(existsSync(noticePath)).toBe(false);
  });

  it('输出体积超过 500KB 时返回 2 且不写文件', async () => {
    const dir = await makeTempDir();
    const outputPath = join(dir, 'hc3.jsonl');
    const noticePath = join(dir, 'HC3-NOTICE.md');
    const hugeText = `${'长'.repeat(MAX_SAMPLE_BYTES)}`;
    const content = hc3Line('体积测试', [HUMAN_TEXT_1], [hugeText]);
    const { fetchImpl } = createFakeFetch({ medicine: ok(content) });
    const io = createIo();
    const exitCode = await main(
      ['--output', outputPath, '--notice', noticePath, '--categories', 'medicine', '--limit', '1'],
      { fetchImpl, now: () => FIXED_DATE, ...io.deps },
    );
    expect(exitCode).toBe(2);
    expect(io.stderr.join('')).toContain('超过上限');
    expect(existsSync(outputPath)).toBe(false);
    expect(existsSync(noticePath)).toBe(false);
  });
});

describe('helpText', () => {
  it('包含用法、选项、退出码与许可证说明', () => {
    const text = helpText();
    expect(text).toContain('用法：node scripts/fetch-hc3.ts');
    expect(text).toContain('--categories');
    expect(text).toContain('--limit');
    expect(text).toContain('退出码：0 成功；2');
    expect(text).toContain('CC BY-SA 4.0');
    expect(text).toContain('CC BY-NC 4.0');
  });
});
