/**
 * 中文 AI 腔规则表（22 条，迁移自 agent-town `style.ts` 的 `AI_TELL_PATTERNS`）。
 *
 * 保留原规则 id / 权重 / 正则 / 示例，便于与 agent-town 的历史评测对照；
 * 仅做通用化调整：去掉角色 / 组织领域概念，补充 `language: 'zh'`。
 *
 * 类别覆盖：空转词、伪严谨、书面连接词、总结腔、升华、否定平行、排比、导览、客服腔、
 * 心理咨询腔、元关系评论、AI 自指、旁白 / 情绪解释、整行旁白、Markdown、emoji、破折号、
 * 公文腔、分点列举、宣传腔、镜像复述、假装亲近。
 */

import type { AiTellRule } from '../types.ts';

/** 中文 AI 腔规则（顺序稳定，评测按此顺序展示命中）。 */
export const ZH_AI_TELL_RULES: readonly AiTellRule[] = [
  {
    id: 'empty-filler',
    name: '空转填充词',
    category: 'empty-talk',
    language: 'zh',
    weight: 3,
    pattern: /其实|说白了|老实说|说实话|不得不说|可以说|不可否认/,
    example: '说实话，其实我也没想好',
  },
  {
    id: 'pseudo-rigor',
    name: '伪严谨',
    category: 'pseudo-rigor',
    language: 'zh',
    weight: 7,
    pattern: /一定程度上|某种意义上|某种程度上|从某种角度|总体而言|整体而言|客观地(讲|说)/,
    example: '在一定程度上，这取决于……',
  },
  {
    id: 'written-connector',
    name: '书面连接词',
    category: 'written-connector',
    language: 'zh',
    weight: 7,
    pattern:
      /首先|其次|再次|此外|总之|综上|总而言之|由此可见|因此|然而|与此同时|值得注意的是|换句话说/,
    example: '首先……其次……此外……',
  },
  {
    id: 'summary-tone',
    name: '总结腔',
    category: 'summary',
    language: 'zh',
    weight: 9,
    pattern:
      /总的来说|归根结底|说到底|这一切|或许这就是|也许这就是|这大概就是|这就是.{0,8}(的意义|答案|魅力)|(值得|需要)被记住/,
    example: '总的来说，今天是很充实的一天',
  },
  {
    id: 'elevation',
    name: '升华/金句',
    category: 'elevation',
    language: 'zh',
    weight: 8,
    pattern:
      /人间烟火|岁月静好|温柔以待|愿(你|我们|大家)|(这|那)一刻.{0,8}(值得|美好|温柔)|(都|也)会(好起来|过去的)|(这|那)就是(生活|成长|青春)/,
    example: '愿我们都能被这个世界温柔以待',
  },
  {
    id: 'negation-parallel',
    name: '否定平行（不是…而是…）',
    category: 'negation',
    language: 'zh',
    weight: 11,
    pattern:
      /不是[^。！？\n，]{1,12}[，,]?\s*而是|不仅[^。！？\n]{1,12}[，,]?\s*而且|并非[^。！？\n]{1,12}[，,]?\s*而是/,
    example: '不是因为你不够努力，而是因为方法不对',
  },
  {
    id: 'triple-parallel',
    name: '三连排比',
    category: 'parallel',
    language: 'zh',
    weight: 5,
    pattern: /(?:[^，。！？\n]{2,6}，){2,4}[^，。！？\n]{2,6}(?:[。！？]|$)/,
    example: '认真、克制、有分寸',
  },
  {
    id: 'guide-tone',
    name: '导览腔',
    category: 'guide',
    language: 'zh',
    weight: 7,
    pattern: /让我们|接下来|下面(我|我们)|一起来看看|一起看看|带你(看看|了解)|我们来看/,
    example: '接下来，让我们一起看看今天的安排',
  },
  {
    id: 'service-tone',
    name: '客服腔',
    category: 'service',
    language: 'zh',
    weight: 9,
    pattern:
      /有什么(可以|能)帮|很高兴(为您|为你)|希望(对|能帮)(你|您)(有所)?(帮助|有用)|随时(告诉|联系|找)我|还有(什么|别的)(需要|问题)|请随时|乐意为您/,
    example: '很高兴为您服务，还有什么可以帮您？',
  },
  {
    id: 'therapist-tone',
    name: '心理咨询腔',
    category: 'therapist',
    language: 'zh',
    weight: 9,
    pattern:
      /听起来(你|您)|我能(感觉到|理解)|我理解(你|您)|看得出你|看起来你(很|有点|有些|似乎)|(你|您)的(感受|情绪)(很|非常)?(重要|值得)/,
    example: '听起来你很失望，我能感觉到你的焦虑',
  },
  {
    id: 'meta-relationship',
    name: '元关系评论',
    category: 'meta-relationship',
    language: 'zh',
    weight: 6,
    pattern:
      /我们之间|和你(聊天|说话|相处).{0,8}(让|觉得|很)|认识你.{0,8}(真好|很开心)|有你在.{0,8}(真好|安心)/,
    example: '和你聊天总是让我觉得很放松',
  },
  {
    id: 'meta-ai',
    name: '元话语/AI 自指',
    category: 'meta-ai',
    language: 'zh',
    weight: 10,
    pattern:
      /作为(一个|一名)?(AI|人工智能|语言模型|助手)|我是(一个)?(AI|人工智能|语言模型)|以下(是|为)我|希望(以上|这些|这条).{0,8}(有帮助|对你有用|能帮到)/,
    example: '作为一个人工智能，我无法……',
  },
  {
    id: 'emotion-narration',
    name: '情绪解释/小说旁白',
    category: 'narration',
    language: 'zh',
    weight: 8,
    pattern:
      /(他|她|它|我)?(心里|心中)(一沉|一暖|一紧)|(不禁|忍不住)(笑|叹|说|想)|(缓缓|轻轻|微微)(地)?(说|笑|点|摇)|眉头(一皱|微皱)|(目光|眼神|嘴角|眼中)(里|中)?(闪|露|带|一)/,
    example: '他感到心里一沉，缓缓地说……',
  },
  {
    id: 'stage-direction',
    name: '整行动作旁白',
    category: 'stage-direction',
    language: 'zh',
    weight: 10,
    pattern: /^\s*[（(【\[][^）)】\]\n]{0,40}[）)】\]]\s*$|^\s*\*[^*\n]{1,40}\*\s*$/m,
    example: '（他笑了笑，转身走开）',
  },
  {
    id: 'markdown-decor',
    name: 'Markdown 装饰',
    category: 'format',
    language: 'zh',
    weight: 6,
    pattern: /\*\*[^*\n]+\*\*|^#{1,6}\s|^\s*[-*+]\s+|`[^`\n]+`/m,
    example: '**重点**、`代码`、- 列表',
  },
  {
    id: 'emoji',
    name: 'emoji 装饰',
    category: 'emoji',
    language: 'zh',
    weight: 6,
    pattern: /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}\u{2B00}-\u{2BFF}]/u,
    example: '今天真开心 😄✨',
  },
  {
    id: 'dash',
    name: '破折号',
    category: 'dash',
    language: 'zh',
    weight: 5,
    pattern: /——|—/,
    example: '我想说的——其实很简单',
  },
  {
    id: 'official-tone',
    name: '公文腔',
    category: 'official',
    language: 'zh',
    weight: 7,
    pattern:
      /建立健全|积极推动|进一步(加强|推进|提升)|深入推进|切实做好|落实到位|新台阶|新高度|抓手|举措|长效机制/,
    example: '进一步建立健全长效机制',
  },
  {
    id: 'enumeration',
    name: '分点列举',
    category: 'enumeration',
    language: 'zh',
    weight: 6,
    pattern: /(?:^\s*(?:\d+[.、)]|[一二三四五六七八九十]+[、.]))|(?:第一[，,].{0,20}第二[，,])/m,
    example: '第一，……第二，……',
  },
  {
    id: 'marketing-hype',
    name: '宣传腔',
    category: 'hype',
    language: 'zh',
    weight: 6,
    pattern:
      /令人(向往|感动|期待|回味)|充满(活力|希望|温暖|力量)|别具一格|独树一帜|不容错过|完美的|绝佳的/,
    example: '充满活力的现场，令人回味',
  },
  {
    id: 'mirror-echo',
    name: '镜像复述',
    category: 'mirror',
    language: 'zh',
    weight: 4,
    pattern: /(你刚才说|你刚才提到|你说的是).{0,12}(吗|对吧|呢)|我(完全)?理解你的意思/,
    example: '你刚才说今天很累，对吗',
  },
  {
    id: 'false-intimacy',
    name: '假装亲近',
    category: 'meta-relationship',
    language: 'zh',
    weight: 4,
    pattern: /我懂你|我(完全)?明白你的感受|你说得对/,
    example: '我懂你，我完全明白你的感受',
  },
];
