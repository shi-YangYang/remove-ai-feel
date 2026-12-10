import { describe, expect, it } from 'vitest';
import { cleanOutbound } from '../index.ts';

describe('cleanOutbound — Markdown 装饰', () => {
  it('去粗体与行内代码标记，保留文字', () => {
    expect(cleanOutbound('**早上好**，今天不错')).toBe('早上好，今天不错');
    expect(cleanOutbound('`嗯`')).toBe('嗯');
    expect(cleanOutbound('__重点__内容')).toBe('重点内容');
  });

  it('去标题、列表与引用，多行压成单行', () => {
    expect(cleanOutbound('# 今天\n- 早上好')).toBe('今天 早上好');
    expect(cleanOutbound('> 引用一句\n- 列表一条')).toBe('引用一句 列表一条');
  });

  it('去链接与图片，保留链接文字', () => {
    expect(cleanOutbound('See [docs](https://example.com) for details')).toBe(
      'See docs for details',
    );
    expect(cleanOutbound('![图](a.png)今天不错')).toBe('今天不错');
  });

  it('markdown:false 时保留 Markdown 装饰', () => {
    expect(cleanOutbound('**加粗**内容', { markdown: false })).toBe('**加粗**内容');
  });
});

describe('cleanOutbound — emoji', () => {
  it('去 emoji / 装饰符号', () => {
    expect(cleanOutbound('今天真开心😄✨')).toBe('今天真开心');
  });

  it('emoji:false 时保留 emoji', () => {
    expect(cleanOutbound('今天😄', { emoji: false })).toBe('今天😄');
  });
});

describe('cleanOutbound — 旁白与思考残留', () => {
  it('丢弃整行动作旁白', () => {
    expect(cleanOutbound('（他笑了笑）\n今天不错')).toBe('今天不错');
    expect(cleanOutbound('（阿刚笑了笑，转身走开）')).toBe('');
  });

  it('去句首 / 句尾成对动作旁白', () => {
    expect(cleanOutbound('（笑）今天不错')).toBe('今天不错');
    expect(cleanOutbound('今天不错（笑）')).toBe('今天不错');
    expect(cleanOutbound('（小声）他说我没生气')).toBe('他说我没生气');
  });

  it('不删除句内正常括号内容', () => {
    expect(cleanOutbound('他说（小声）我没生气')).toBe('他说（小声）我没生气');
  });

  it('去思考前缀，保留内容', () => {
    expect(cleanOutbound('思考：今天有点累')).toBe('今天有点累');
    expect(cleanOutbound('备注：明天再聊')).toBe('明天再聊');
  });

  it('AI 自指整句被清除，清洗结果为空', () => {
    expect(cleanOutbound('作为一个人工智能，我无法回答。')).toBe('');
  });

  it('stageDirections:false 时保留旁白', () => {
    expect(cleanOutbound('（笑）今天不错', { stageDirections: false })).toBe('（笑）今天不错');
  });
});

describe('cleanOutbound — 客服套话', () => {
  it('去中文客服套话并清理残留标点', () => {
    expect(cleanOutbound('很高兴为您服务，今天天气不错')).toBe('今天天气不错');
    expect(cleanOutbound('今天有点累，有什么可以帮您的吗')).toBe('今天有点累');
  });

  it('去中文助手收尾套话', () => {
    expect(cleanOutbound('今天有点累。希望这些对你有帮助。')).toBe('今天有点累');
    expect(cleanOutbound('今天有点累，如果你还有其他问题，随时可以问我。')).toBe('今天有点累');
  });

  it('去英文客服套话', () => {
    expect(cleanOutbound('How can I help you today? 今天天气不错')).toBe('今天天气不错');
  });

  it('serviceClichés:false 时保留客服套话', () => {
    expect(cleanOutbound('很高兴为您服务，今天天气不错', { serviceClichés: false })).toBe(
      '很高兴为您服务，今天天气不错',
    );
  });
});

describe('cleanOutbound — 英文助手开场 / 收尾', () => {
  it('去 Certainly / Here is a summary / I hope this helps', () => {
    expect(
      cleanOutbound('Certainly! Here is a quick summary: 今天有点累。 I hope this helps!'),
    ).toBe('今天有点累');
  });

  it("去 Sure, here's 型开场", () => {
    expect(cleanOutbound("Sure, here's a quick plan: 先做这个")).toBe('先做这个');
  });

  it('去 Let me know / Feel free to 型收尾', () => {
    expect(cleanOutbound('今天有点累。 Let me know if you have questions.')).toBe('今天有点累');
    expect(cleanOutbound('Feel free to ask if anything is unclear.')).toBe('');
    expect(cleanOutbound('今天有点累。 If you have any questions, feel free to ask.')).toBe(
      '今天有点累',
    );
  });

  it('去 Here is / Below is 型开场标签', () => {
    expect(cleanOutbound('Here are a few tips: 今天早点休息')).toBe('今天早点休息');
    expect(cleanOutbound('Below is the cleaned text: 今天早点休息')).toBe('今天早点休息');
  });

  it('assistantPreamble:false 时保留助手套话', () => {
    expect(cleanOutbound('Certainly! 今天不错', { assistantPreamble: false })).toBe(
      'Certainly! 今天不错',
    );
  });
});

describe('cleanOutbound — 引号与句末标点', () => {
  it('去包裹引号与句末「。」', () => {
    expect(cleanOutbound('“今天有点累。”')).toBe('今天有点累');
    expect(cleanOutbound('好。')).toBe('好');
  });

  it('保留 ！？… 等句末标点', () => {
    expect(cleanOutbound('好！')).toBe('好！');
    expect(cleanOutbound('不知道…')).toBe('不知道…');
    expect(cleanOutbound('真的？')).toBe('真的？');
  });

  it('wrappingQuotes:false 时保留包裹引号', () => {
    expect(cleanOutbound('“今天不错”', { wrappingQuotes: false })).toBe('“今天不错”');
  });

  it('trailingPeriod:false 时保留句末句号', () => {
    expect(cleanOutbound('好。', { trailingPeriod: false })).toBe('好。');
  });
});

describe('cleanOutbound — 换行、空白与边界', () => {
  it('默认把多行压成单行并压缩空白', () => {
    expect(cleanOutbound('今天  不错\n\n吧')).toBe('今天 不错 吧');
  });

  it('keepLineBreaks:true 时保留换行', () => {
    expect(cleanOutbound('今天  不错\n\n吧', { keepLineBreaks: true })).toBe('今天 不错\n吧');
  });

  it('全部内容被清洗掉时返回空串（调用方回退原文）', () => {
    expect(cleanOutbound('（他笑了笑，转身走开）')).toBe('');
    expect(cleanOutbound('😄')).toBe('');
    expect(cleanOutbound('Certainly!')).toBe('');
  });

  it('干净文本保持不变，空输入返回空', () => {
    expect(cleanOutbound('今天有点累，我先回去了')).toBe('今天有点累，我先回去了');
    expect(cleanOutbound('')).toBe('');
    expect(cleanOutbound('   ')).toBe('');
  });
});
