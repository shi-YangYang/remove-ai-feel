import { describe, expect, it } from 'vitest';
import {
  STYLE_PROFILES,
  averagePairwiseSimilarity,
  charBigramCosine,
  evaluateStyleTargets,
  getStyleProfile,
  splitSentences,
  structureMetrics,
  styleScore,
} from '../index.ts';
import type { StructureMetrics } from '../types.ts';

describe('splitSentences（句子切分）', () => {
  it('按中英句末标点与换行切分，保留句末标点', () => {
    expect(splitSentences('嗯。今天不错！明天见？\n好')).toEqual([
      '嗯。',
      '今天不错！',
      '明天见？',
      '好',
    ]);
  });

  it('英文句号需后跟空白才切分', () => {
    expect(splitSentences('Yeah, sounds good. See you tomorrow. How are you?')).toEqual([
      'Yeah, sounds good.',
      'See you tomorrow.',
      'How are you?',
    ]);
    expect(splitSentences('The value is 3.14 today.')).toEqual(['The value is 3.14 today.']);
  });

  it('空文本返回空数组', () => {
    expect(splitSentences('')).toEqual([]);
    expect(splitSentences('   \n  ')).toEqual([]);
  });
});

describe('structureMetrics — 中文口径', () => {
  it('对已知语料给出可复现的全量指标', () => {
    const metrics = structureMetrics(['嗯', '今天有点累，我先回去了', '明天见？']);
    expect(metrics.messages).toBe(3);
    expect(metrics.language).toBe('zh');
    expect(metrics.totalChars).toBe(16);
    expect(metrics.hanChars).toBe(14);
    expect(metrics.latinWords).toBe(0);
    expect(metrics.sentenceCount).toBe(3);
    expect(metrics.avgSentenceLength).toBe(4.67);
    expect(metrics.sentenceLengthStdDev).toBe(3.86);
    expect(metrics.shortSentenceRatio).toBe(0.6667);
    expect(metrics.commasPerKilo).toBe(71.43);
    expect(metrics.periodsPerKilo).toBe(0);
    expect(metrics.questionRatio).toBe(0.3333);
    expect(metrics.particlesPerKilo).toBe(71.43);
    expect(metrics.repeatOpeningRatio).toBe(0);
    expect(metrics.connectorMonotony).toBe(0);
    expect(metrics.emDashPerKilo).toBe(0);
    expect(metrics.bulletRatio).toBe(0);
    expect(metrics.boldRatio).toBe(0);
  });

  it('重复开头与连接词单一可被度量', () => {
    const repeated = structureMetrics(['我先走。我先忙。', '我先说。']);
    expect(repeated.repeatOpeningRatio).toBe(1);
    const connectors = structureMetrics(['首先这样。', '首先那样。', '其次再说。']);
    expect(connectors.connectorMonotony).toBeCloseTo(2 / 3, 4);
  });

  it('破折号按千字符统计', () => {
    const metrics = structureMetrics(['这是一句话——真的']);
    expect(metrics.emDashPerKilo).toBe(111.11);
  });

  it('列表行与加粗行按行占比统计', () => {
    expect(structureMetrics(['- item one\n- item two\nplain']).bulletRatio).toBe(0.6667);
    expect(structureMetrics(['**重点**\nplain']).boldRatio).toBe(0.5);
  });

  it('空语料与纯空白语料返回全零而不抛错', () => {
    for (const metrics of [structureMetrics([]), structureMetrics(['', '   '])]) {
      expect(metrics.messages).toBeDefined();
      expect(metrics.sentenceCount).toBe(0);
      expect(metrics.avgSentenceLength).toBe(0);
      expect(metrics.shortSentenceRatio).toBe(0);
      expect(metrics.commasPerKilo).toBe(0);
      expect(metrics.emDashPerKilo).toBe(0);
      expect(metrics.bulletRatio).toBe(0);
    }
  });

  it('中英混排时标注 mixed 并按字符口径统计', () => {
    const metrics = structureMetrics(['这是 mixed English words']);
    expect(metrics.language).toBe('mixed');
    expect(metrics.hanChars).toBe(2);
    expect(metrics.latinWords).toBe(3);
    expect(metrics.sentenceCount).toBe(1);
    expect(metrics.avgSentenceLength).toBeGreaterThan(0);
  });
});

describe('structureMetrics — 英文口径', () => {
  it('英文句长按词、分母千词', () => {
    const metrics = structureMetrics(['Yeah, sounds good. See you tomorrow.']);
    expect(metrics.language).toBe('en');
    expect(metrics.latinWords).toBe(6);
    expect(metrics.sentenceCount).toBe(2);
    expect(metrics.avgSentenceLength).toBe(3);
    expect(metrics.shortSentenceRatio).toBe(1);
    expect(metrics.commasPerKilo).toBe(166.67);
    expect(metrics.periodsPerKilo).toBe(333.33);
    expect(metrics.particlesPerKilo).toBe(0);
  });

  it('英文短句阈值按词（≤5 词）', () => {
    const metrics = structureMetrics([
      'I went home. I ate dinner. I read a very long book about ancient history today.',
    ]);
    // 3 个句子：3 词、3 词、12 词，2/3 为 ≤5 词短句。
    expect(metrics.sentenceCount).toBe(3);
    expect(metrics.shortSentenceRatio).toBe(0.6667);
  });

  it('英文连接词单一比例可被度量', () => {
    const metrics = structureMetrics(['However, we tried. Similarly, we failed.']);
    expect(metrics.connectorMonotony).toBe(1);
  });
});

describe('相似度（char-bigram 余弦）', () => {
  it('相同文本相似度为 1，不同文本更低', () => {
    expect(charBigramCosine('今天天气不错', '今天天气不错')).toBeCloseTo(1, 6);
    expect(charBigramCosine('今天天气不错', '我去场地看看')).toBeLessThan(0.2);
    expect(charBigramCosine('', '')).toBe(0);
    expect(charBigramCosine('只有一个字', '')).toBe(0);
  });

  it('两两平均相似度：文本越同质越高', () => {
    const homogeneous = averagePairwiseSimilarity([
      ['今天天气不错', '今天天气很好'],
      ['今天天气不错', '今天天气不错'],
      ['今天天气不错', '今天天气挺好'],
    ]);
    const diverse = averagePairwiseSimilarity([
      ['今天天气不错'],
      ['我去场地看看'],
      ['那就先这样吧'],
    ]);
    expect(homogeneous).toBeGreaterThan(diverse);
    expect(homogeneous).toBeLessThanOrEqual(1);
  });

  it('少于两个角色时返回 0', () => {
    expect(averagePairwiseSimilarity([])).toBe(0);
    expect(averagePairwiseSimilarity([['只有一个角色']])).toBe(0);
  });
});

describe('STYLE_PROFILES / getStyleProfile', () => {
  it('deepseek 画像：实测基线、中文目标与检测阈值', () => {
    const profile = STYLE_PROFILES.deepseek;
    expect(profile.id).toBe('deepseek');
    expect(profile.defaultLanguage).toBe('zh');
    expect(profile.detection).toEqual({ minLength: 40, verdictAi: 55, verdictMild: 30 });
    expect(profile.targets.avgSentenceLength).toBe(18);
    expect(profile.targets.shortSentenceRatio).toBe(0.1);
    expect(profile.targets.commasPerKilo).toBe(70);
    expect(profile.targets.questionRatio).toBe(0.03);
    expect(profile.targets.roleSimilarity).toBe(0.11);
    expect(profile.targets.emDashPerKilo).toBe(6);
    expect(profile.targets.bulletRatio).toBe(0.05);
    expect(profile.baseline).toEqual({
      avgSentenceLength: 23.8,
      shortSentenceRatio: 0.005,
      commasPerKilo: 88,
      questionRatio: 0.011,
      particlesPerKilo: 2.98,
      roleSimilarity: 0.135,
    });
    expect(profile.englishBaseline).toEqual({
      avgSentenceLength: 7.99875,
      shortSentenceRatio: 0.35603125,
      commasPerKilo: 68.0903125,
      questionRatio: 0.015625,
      particlesPerKilo: 0,
      roleSimilarity: 0,
    });
    expect(profile.notes.join('')).toContain('32 条');
    expect(profile.notes.join('')).toContain('不参与 styleScore');
  });

  it('chatgpt 画像：基线明确为 null，说明标注待标定', () => {
    const profile = STYLE_PROFILES.chatgpt;
    expect(profile.id).toBe('chatgpt');
    expect(profile.defaultLanguage).toBe('en');
    expect(profile.baseline).toBeNull();
    expect(profile.englishBaseline).toBeNull();
    expect(profile.notes.join('')).toContain('待真实语料标定');
    expect(profile.detection).toEqual({ minLength: 120, verdictAi: 50, verdictMild: 28 });
  });

  it('englishBaseline 为可选字段：两个画像都显式提供（DeepSeek 实测 / ChatGPT null）', () => {
    expect('englishBaseline' in STYLE_PROFILES.deepseek).toBe(true);
    expect('englishBaseline' in STYLE_PROFILES.chatgpt).toBe(true);
    expect(STYLE_PROFILES.deepseek.englishBaseline).not.toBeNull();
    expect(STYLE_PROFILES.chatgpt.englishBaseline).toBeNull();
  });

  it('两个画像都有英文目标（avg ≤22 词、问句 ≥0.02、破折号 ≤4）', () => {
    for (const profile of Object.values(STYLE_PROFILES)) {
      expect(profile.englishTargets.avgSentenceLength).toBe(22);
      expect(profile.englishTargets.shortSentenceRatio).toBe(0.1);
      expect(profile.englishTargets.commasPerKilo).toBe(80);
      expect(profile.englishTargets.questionRatio).toBe(0.02);
      expect(profile.englishTargets.emDashPerKilo).toBe(4);
      expect(profile.englishTargets.bulletRatio).toBe(0.05);
    }
  });

  it('getStyleProfile 返回同一画像对象', () => {
    expect(getStyleProfile('deepseek')).toBe(STYLE_PROFILES.deepseek);
    expect(getStyleProfile('chatgpt')).toBe(STYLE_PROFILES.chatgpt);
  });
});

/** 构造可控的结构指标样本。 */
function metricsOf(overrides: Partial<StructureMetrics> = {}): StructureMetrics {
  return {
    messages: 100,
    language: 'zh',
    totalChars: 1000,
    hanChars: 900,
    latinWords: 0,
    sentenceCount: 50,
    avgSentenceLength: 12,
    sentenceLengthStdDev: 6,
    shortSentenceRatio: 0.2,
    commasPerKilo: 50,
    periodsPerKilo: 40,
    questionRatio: 0.1,
    particlesPerKilo: 10,
    repeatOpeningRatio: 0.1,
    connectorMonotony: 0.2,
    emDashPerKilo: 1,
    bulletRatio: 0.01,
    boldRatio: 0,
    ...overrides,
  };
}

describe('styleScore（结构文风分）', () => {
  it('结构越像人分数越高，且夹紧在 0–100', () => {
    const human = styleScore(metricsOf(), { roleSimilarity: 0.05 });
    const ai = styleScore(
      metricsOf({
        avgSentenceLength: 24,
        shortSentenceRatio: 0.005,
        commasPerKilo: 88,
        questionRatio: 0.011,
        repeatOpeningRatio: 0.4,
        emDashPerKilo: 8,
        bulletRatio: 0.2,
      }),
      { roleSimilarity: 0.135 },
    );
    expect(human).toBe(100);
    expect(ai).toBeLessThan(human);
    expect(ai).toBeGreaterThanOrEqual(0);
    expect(
      styleScore(metricsOf({ avgSentenceLength: 200 }), { roleSimilarity: 1 }),
    ).toBeGreaterThanOrEqual(0);
  });

  it('角色相似度超过目标会扣分', () => {
    const withoutRole = styleScore(metricsOf());
    const withHighSimilarity = styleScore(metricsOf(), { roleSimilarity: 0.3 });
    expect(withHighSimilarity).toBeLessThan(withoutRole);
  });

  it('英文语言切换使用英文目标（avg 25 词仍接近满分）', () => {
    const en = styleScore(metricsOf({ language: 'en', avgSentenceLength: 25, latinWords: 900 }));
    const zh = styleScore(metricsOf({ avgSentenceLength: 25 }));
    expect(en).toBe(94);
    expect(en).toBeGreaterThan(zh);
  });

  it('provider 参数可切换；中文目标下 deepseek 与 chatgpt 同分', () => {
    const result = metricsOf({ avgSentenceLength: 24, shortSentenceRatio: 0.02 });
    expect(styleScore(result, { provider: 'chatgpt' })).toBe(
      styleScore(result, { provider: 'deepseek' }),
    );
  });
});

describe('evaluateStyleTargets（目标对照）', () => {
  it('中文全部达标时 passed=true，共 7 项检查', () => {
    const result = evaluateStyleTargets(
      metricsOf({
        avgSentenceLength: 15,
        shortSentenceRatio: 0.15,
        commasPerKilo: 60,
        questionRatio: 0.05,
        emDashPerKilo: 2,
        bulletRatio: 0.01,
      }),
      0.09,
    );
    expect(result.passed).toBe(true);
    expect(result.checks).toHaveLength(7);
    expect(result.checks.map((check) => check.key)).toEqual([
      'avgSentenceLength',
      'shortSentenceRatio',
      'commasPerKilo',
      'questionRatio',
      'roleSimilarity',
      'emDashPerKilo',
      'bulletRatio',
    ]);
  });

  it('中文未达标时 passed=false 并给出逐项明细', () => {
    const result = evaluateStyleTargets(
      metricsOf({
        avgSentenceLength: 20,
        shortSentenceRatio: 0.05,
        commasPerKilo: 80,
        questionRatio: 0.02,
        emDashPerKilo: 9,
        bulletRatio: 0.3,
      }),
      0.14,
    );
    expect(result.passed).toBe(false);
    expect(result.checks.filter((check) => !check.passed)).toHaveLength(7);
    expect(
      result.checks.every((check) => check.direction === 'max' || check.direction === 'min'),
    ).toBe(true);
  });

  it('角色相似度要求严格小于目标（等于目标不达标）', () => {
    const result = evaluateStyleTargets(
      metricsOf({
        avgSentenceLength: 15,
        shortSentenceRatio: 0.15,
        commasPerKilo: 60,
        questionRatio: 0.05,
        emDashPerKilo: 2,
        bulletRatio: 0.01,
      }),
      0.11,
    );
    expect(result.passed).toBe(false);
    expect(result.checks.find((check) => check.key === 'roleSimilarity')?.passed).toBe(false);
  });

  it('英文文本按英文目标对照（avg 20 词达标）', () => {
    const result = evaluateStyleTargets(
      metricsOf({
        language: 'en',
        latinWords: 900,
        avgSentenceLength: 20,
        shortSentenceRatio: 0.15,
        commasPerKilo: 60,
        questionRatio: 0.05,
        emDashPerKilo: 2,
        bulletRatio: 0.01,
      }),
      0.09,
      'chatgpt',
    );
    expect(result.passed).toBe(true);
    expect(result.checks[0]?.label).toContain('词/句');
    expect(result.checks[2]?.label).toContain('每千词');
  });
});
