import { describe, expect, it } from 'vitest';
import {
  AI_TELL_RULES,
  EN_AI_TELL_RULES,
  ZH_AI_TELL_RULES,
  detectAiFlavor,
  detectLanguage,
  stripQuotedContent,
  visibleLength,
  TEXT_LANGUAGES,
  STYLE_SCENES,
  PROVIDER_IDS,
} from '../index.ts';
import type { AiTellRule } from '../types.ts';

describe('常量与规则表', () => {
  it('提供方 / 场景 / 语言常量完整且顺序稳定', () => {
    expect(PROVIDER_IDS).toEqual(['deepseek', 'chatgpt']);
    expect(STYLE_SCENES).toEqual(['chat', 'post', 'reply', 'long-form', 'thought']);
    expect(TEXT_LANGUAGES).toEqual(['zh', 'en', 'mixed']);
  });

  it('中文规则 ≥20 条，id 唯一、权重与语言合法', () => {
    expect(ZH_AI_TELL_RULES.length).toBeGreaterThanOrEqual(20);
    const ids = new Set<string>();
    for (const rule of ZH_AI_TELL_RULES) {
      expect(rule.id).not.toBe('');
      expect(ids.has(rule.id)).toBe(false);
      ids.add(rule.id);
      expect(rule.language).toBe('zh');
      expect(rule.weight).toBeGreaterThan(0);
      expect(rule.weight).toBeLessThanOrEqual(11);
      expect(rule.pattern).toBeInstanceOf(RegExp);
      expect(rule.pattern.flags.includes('g')).toBe(false);
      expect(rule.example.length).toBeGreaterThan(0);
      expect(rule.name.length).toBeGreaterThan(0);
    }
  });

  it('英文规则 ≥14 条，id 唯一、语言为 en', () => {
    expect(EN_AI_TELL_RULES.length).toBeGreaterThanOrEqual(14);
    const ids = new Set<string>();
    for (const rule of EN_AI_TELL_RULES) {
      expect(ids.has(rule.id)).toBe(false);
      ids.add(rule.id);
      expect(rule.language).toBe('en');
      expect(rule.weight).toBeGreaterThan(0);
      expect(rule.pattern.flags.includes('g')).toBe(false);
      expect(rule.example.length).toBeGreaterThan(0);
    }
  });

  it('合并规则表等于中文 + 英文，且全局 id 唯一', () => {
    expect(AI_TELL_RULES.length).toBe(ZH_AI_TELL_RULES.length + EN_AI_TELL_RULES.length);
    expect(AI_TELL_RULES.slice(0, ZH_AI_TELL_RULES.length)).toEqual([...ZH_AI_TELL_RULES]);
    expect(AI_TELL_RULES.slice(ZH_AI_TELL_RULES.length)).toEqual([...EN_AI_TELL_RULES]);
    const ids = AI_TELL_RULES.map((rule) => rule.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('中文规则 id 与 agent-town 迁移来源对齐', () => {
    const legacyIds = [
      'empty-filler',
      'pseudo-rigor',
      'written-connector',
      'summary-tone',
      'elevation',
      'negation-parallel',
      'triple-parallel',
      'guide-tone',
      'service-tone',
      'therapist-tone',
      'meta-relationship',
      'meta-ai',
      'emotion-narration',
      'stage-direction',
      'markdown-decor',
      'emoji',
      'dash',
      'official-tone',
      'enumeration',
      'marketing-hype',
      'mirror-echo',
      'false-intimacy',
    ];
    const ids = new Set(ZH_AI_TELL_RULES.map((rule) => rule.id));
    for (const id of legacyIds) expect(ids.has(id)).toBe(true);
  });
});

describe('detectLanguage（语言判定）', () => {
  it('纯中文判为 zh', () => {
    expect(detectLanguage('今天有点累，我先回去了')).toBe('zh');
  });

  it('纯英文判为 en', () => {
    expect(detectLanguage('I will be there in ten minutes')).toBe('en');
  });

  it('中英混排且数量接近时判为 mixed', () => {
    expect(detectLanguage('这是中文 mixed English words')).toBe('mixed');
  });

  it('引号内内容不参与语言判定', () => {
    expect(detectLanguage('「全是中文内容」ok')).toBe('en');
  });

  it('空文本按 0 比 0 规则判为 zh', () => {
    expect(detectLanguage('')).toBe('zh');
  });
});

describe('stripQuotedContent / visibleLength', () => {
  it('剥离成对中文引号内容', () => {
    expect(stripQuotedContent('他说「不是…而是…」，然后走了')).toBe('他说，然后走了');
    expect(stripQuotedContent('『完全引用』')).toBe('');
  });

  it('未闭合引号按普通字符保留', () => {
    expect(stripQuotedContent('他说「没说完')).toBe('他说「没说完');
  });

  it('英文直引号内容也剥离', () => {
    expect(stripQuotedContent('He said "not just X, but Y" then left')).toBe('He said  then left');
  });

  it('visibleLength 去空白后计字符', () => {
    expect(visibleLength(' 今天 不错\n')).toBe(4);
    expect(visibleLength('')).toBe(0);
    expect(visibleLength('a b c')).toBe(3);
  });
});

describe('detectAiFlavor（AI 腔检测）', () => {
  it('干净短句判为 human 且 0 分', () => {
    for (const text of ['嗯', '行', '今天有点累', '我先回去了', '明天见？']) {
      const result = detectAiFlavor(text);
      expect(result.verdict).toBe('human');
      expect(result.score).toBe(0);
      expect(result.hits).toHaveLength(0);
    }
  });

  it('空文本返回 human / 0 分 / 空命中，有效长度取短文本下限', () => {
    const result = detectAiFlavor('');
    expect(result.score).toBe(0);
    expect(result.verdict).toBe('human');
    expect(result.hits).toEqual([]);
    expect(result.language).toBe('zh');
    expect(result.effectiveLength).toBe(40);
  });

  it('否定平行命中并判为 ai', () => {
    const result = detectAiFlavor('不是因为你不够努力，而是因为方法不对。');
    expect(result.verdict).toBe('ai');
    expect(result.score).toBeGreaterThanOrEqual(55);
    expect(result.hits.map((hit) => hit.ruleId)).toContain('negation-parallel');
  });

  it('命中包含名称、权重、次数与示例', () => {
    const result = detectAiFlavor('首先，我们要明确目标；其次，拆解步骤。');
    const hit = result.hits.find((entry) => entry.ruleId === 'written-connector');
    expect(hit).toBeDefined();
    expect(hit?.name).toBe('书面连接词');
    expect(hit?.weight).toBe(7);
    expect(hit?.matches).toBe(2);
    expect(hit?.examples.length).toBeGreaterThan(0);
  });

  it('引号内内容不计入命中', () => {
    const result = detectAiFlavor('他说「不是…而是…」，然后走了');
    expect(result.hits.map((hit) => hit.ruleId)).not.toContain('negation-parallel');
    expect(result.verdict).toBe('human');
  });

  it('英文引号内内容同样不计入命中', () => {
    const result = detectAiFlavor('He said "not just X, but Y" and left.');
    expect(result.hits.map((hit) => hit.ruleId)).not.toContain('en-not-just-but');
    expect(result.verdict).toBe('human');
  });

  it('极短文本（≤4 可见字符）分数上限 10', () => {
    const tiny = detectAiFlavor('首先');
    expect(tiny.score).toBe(10);
    expect(tiny.verdict).toBe('human');
  });

  it('密度归一化：命中次数相同、文本更长时分数更高', () => {
    const tiny = detectAiFlavor('首先');
    const long = detectAiFlavor(`${'首先'.repeat(10)}今天还行`);
    expect(long.score).toBeGreaterThan(tiny.score);
  });

  it('提供方阈值差异：同一中文文本 deepseek 判 ai、chatgpt 判 human', () => {
    const text = '首先，我们要明确目标；其次，拆解步骤。';
    expect(detectAiFlavor(text, { provider: 'deepseek' }).verdict).toBe('ai');
    expect(detectAiFlavor(text, { provider: 'chatgpt' }).verdict).toBe('human');
  });

  it('显式 language 覆盖自动判定', () => {
    const result = detectAiFlavor('Certainly! I hope this helps.', { language: 'zh' });
    expect(result.language).toBe('zh');
    expect(result.hits).toEqual([]);
  });

  it('minLength 与 scoreMultiplier 选项生效', () => {
    const text = '首先，我们要明确目标；其次，拆解步骤。';
    const base = detectAiFlavor(text);
    const longerFloor = detectAiFlavor(text, { minLength: 100 });
    const lowerMultiplier = detectAiFlavor(text, { scoreMultiplier: 1 });
    expect(longerFloor.score).toBeLessThan(base.score);
    expect(lowerMultiplier.score).toBeLessThan(base.score);
    expect(lowerMultiplier.effectiveLength).toBe(base.effectiveLength);
  });

  it('中文全部规则可被典型文本命中（≥20 条）', () => {
    const samples: ReadonlyArray<readonly [string, string]> = [
      ['empty-filler', '说实话我也没想好'],
      ['pseudo-rigor', '在一定程度上这取决于天气'],
      ['written-connector', '首先我们要明确目标'],
      ['summary-tone', '总的来说今天很充实'],
      ['elevation', '愿我们都被温柔以待'],
      ['negation-parallel', '不是因为你不够努力，而是因为方法不对'],
      ['triple-parallel', '认真做，慢慢来，别着急'],
      ['guide-tone', '接下来我们一起看看'],
      ['service-tone', '很高兴为您服务'],
      ['therapist-tone', '听起来你很失望'],
      ['meta-relationship', '和你聊天让我觉得很放松'],
      ['meta-ai', '作为一个人工智能，我无法回答'],
      ['emotion-narration', '他心里一沉，缓缓地说'],
      ['stage-direction', '（他笑了笑，转身走开）'],
      ['markdown-decor', '**重点**内容'],
      ['emoji', '今天真开心😄'],
      ['dash', '我想说的——其实很简单'],
      ['official-tone', '进一步建立健全长效机制'],
      ['enumeration', '第一，先做这个；第二，再做那个'],
      ['marketing-hype', '令人向往的生活'],
      ['mirror-echo', '你刚才说今天很累，对吗'],
      ['false-intimacy', '我懂你'],
    ];
    expect(samples.length).toBe(ZH_AI_TELL_RULES.length);
    for (const [ruleId, text] of samples) {
      const result = detectAiFlavor(text);
      expect(
        result.hits.map((hit) => hit.ruleId),
        `规则 ${ruleId} 未命中：${text}`,
      ).toContain(ruleId);
    }
  });

  it('英文全部规则可被典型文本命中（≥14 条）', () => {
    const samples: ReadonlyArray<readonly [string, string]> = [
      ['en-assistant-preamble', 'Certainly! Here is the plan.'],
      ['en-closing-offer', 'That is all. I hope this helps!'],
      ['en-as-an-ai', 'As an AI language model, I cannot help.'],
      ['en-delve-cliche', 'Let us delve into the realm of possibilities.'],
      ['en-important-words', 'This is a crucial approach.'],
      ['en-not-just-but', 'It is not just a tool, but a philosophy.'],
      ['en-not-about-it', "It's not about money, it's about purpose."],
      ['en-in-conclusion', 'In conclusion, we should act.'],
      ['en-written-transition', 'Furthermore, this is important.'],
      ['en-hedging', 'It is important to note that results may vary.'],
      ['en-rule-of-three', 'We focus on building, shipping, and learning.'],
      ['en-em-dash', 'This is the key — really.'],
      ['en-markdown', '**Bold** text here'],
      ['en-numbered-list', '1. First step'],
      ['en-emoji', 'Nice work! 😄'],
      ['en-restating-question', 'You are asking about pricing.'],
      ['en-moralizing', 'Remember that life is a journey.'],
      ['en-hype', 'This game-changing solution will unlock the potential.'],
      ['en-assistant-tone', 'I understand that you are feeling frustrated. I am here to help.'],
    ];
    expect(samples.length).toBe(EN_AI_TELL_RULES.length);
    for (const [ruleId, text] of samples) {
      const result = detectAiFlavor(text);
      expect(
        result.hits.map((hit) => hit.ruleId),
        `规则 ${ruleId} 未命中：${text}`,
      ).toContain(ruleId);
    }
  });

  it('中英混排时两套规则都参与检测', () => {
    const result = detectAiFlavor('首先这里 mixed: Certainly! Delve now.');
    expect(result.language).toBe('mixed');
    const ruleIds = result.hits.map((hit) => hit.ruleId);
    expect(ruleIds).toContain('written-connector');
    expect(ruleIds).toContain('en-delve-cliche');
  });

  it('英文 AI 腔文本按提供方给出不同判定', () => {
    const text = 'Certainly! As an AI language model, I hope this helps.';
    const deepseek = detectAiFlavor(text, { provider: 'deepseek' });
    const chatgpt = detectAiFlavor(text, { provider: 'chatgpt' });
    expect(deepseek.verdict).toBe('ai');
    expect(chatgpt.verdict).toBe('mild');
    expect(deepseek.effectiveLength).toBeLessThan(chatgpt.effectiveLength);
  });

  it('干净英文短句判为 human', () => {
    const result = detectAiFlavor("I'll be there in ten minutes, no worries.");
    expect(result.language).toBe('en');
    expect(result.verdict).toBe('human');
    expect(result.score).toBe(0);
    expect(result.hits).toHaveLength(0);
  });

  it('大量命中时分数夹紧到 100', () => {
    const result = detectAiFlavor('不是A而是B。不是C而是D。不是E而是F。不是G而是H。');
    expect(result.score).toBe(100);
    expect(result.verdict).toBe('ai');
  });

  it('rule category 与 types 契约一致（英文类别名合法）', () => {
    const validCategories = new Set([
      'empty-talk',
      'pseudo-rigor',
      'written-connector',
      'summary',
      'elevation',
      'negation',
      'parallel',
      'guide',
      'service',
      'therapist',
      'meta-relationship',
      'meta-ai',
      'narration',
      'stage-direction',
      'format',
      'emoji',
      'dash',
      'official',
      'enumeration',
      'hype',
      'mirror',
      'assistant-tone',
      'cliche',
      'hedging',
      'triad',
    ]);
    for (const rule of AI_TELL_RULES as readonly AiTellRule[]) {
      expect(validCategories.has(rule.category)).toBe(true);
    }
  });
});
