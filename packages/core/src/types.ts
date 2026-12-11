/**
 * remove-ai-feel 核心类型契约（冻结）。
 *
 * 本文件是 `@remove-ai-feel/core` 的公共类型来源，被 prompts / rewriter / cli 引用。
 * 修改本文件的公共类型属于跨包契约变更，必须先由协调 Agent 记录 Decision 并同步各包。
 */

// ---------------------------------------------------------------------------
// 基础标识
// ---------------------------------------------------------------------------

/** 目标大模型提供方。 */
export type ProviderId = 'deepseek' | 'chatgpt';

/** 文本主语言（按汉字 / 拉丁词占比自动判定，也可显式指定）。 */
export type TextLanguage = 'zh' | 'en' | 'mixed';

/** 去 AI 味处理的场景：不同场景的句长、格式与语气约束不同。 */
export type StyleScene = 'chat' | 'post' | 'reply' | 'long-form' | 'thought';

/** AI 腔判定结果：human 像人、mild 轻度 AI 味、ai 明显 AI 腔。 */
export type AiFlavorVerdict = 'human' | 'mild' | 'ai';

// ---------------------------------------------------------------------------
// AI 腔规则与检测
// ---------------------------------------------------------------------------

/** AI 腔规则类别（评测报告按类别聚合）。 */
export type AiTellCategory =
  // 中文结构类
  | 'empty-talk'
  | 'pseudo-rigor'
  | 'written-connector'
  | 'summary'
  | 'elevation'
  | 'negation'
  | 'parallel'
  | 'guide'
  | 'service'
  | 'therapist'
  | 'meta-relationship'
  | 'meta-ai'
  | 'narration'
  | 'stage-direction'
  | 'format'
  | 'emoji'
  | 'dash'
  | 'official'
  | 'enumeration'
  | 'hype'
  | 'mirror'
  // 英文 AI 腔专有
  | 'assistant-tone'
  | 'cliche'
  | 'hedging'
  | 'triad';

/** 规则匹配的文本语言。 */
export type RuleLanguage = 'zh' | 'en';

/** 一条 AI 腔规则。 */
export interface AiTellRule {
  /** 稳定 id（测试、评测与重写提示引用）。 */
  id: string;
  /** 中文名称（写入重写提示，模型能读懂）。 */
  name: string;
  category: AiTellCategory;
  /** 规则适用的文本语言；检测时只对同语言文本生效。 */
  language: RuleLanguage;
  /** 命中权重：越像 AI 越高（3–11）。 */
  weight: number;
  /** 匹配正则（不带 g，由检测器复制为全局）。 */
  pattern: RegExp;
  /** 反例 / 说明，写入注释与重写提示。 */
  example: string;
  /** 仅对指定提供方生效；缺省表示所有提供方。 */
  providers?: readonly ProviderId[];
}

/** 单条规则的命中。 */
export interface AiFlavorHit {
  ruleId: string;
  name: string;
  category: AiTellCategory;
  weight: number;
  /** 命中次数（最多统计 3 次用于展示）。 */
  matches: number;
  /** 命中示例（引号内内容已剥离）。 */
  examples: string[];
}

/** AI 腔检测结果。 */
export interface AiFlavorResult {
  /** 0–100，越高越像 AI 腔。 */
  score: number;
  verdict: AiFlavorVerdict;
  hits: AiFlavorHit[];
  /** 检测时判定的文本语言。 */
  language: TextLanguage;
  /** 参与密度归一化的有效长度（短文本下限已应用）。 */
  effectiveLength: number;
}

/** AI 腔检测选项。 */
export interface DetectOptions {
  /** 按提供方选择检测阈值（默认 deepseek）。 */
  provider?: ProviderId;
  /** 显式指定语言；缺省自动判定。 */
  language?: TextLanguage;
  /** 覆盖密度归一化的短文本下限（字符数）。 */
  minLength?: number;
  /** 覆盖密度 → 分数倍率（默认 2）。 */
  scoreMultiplier?: number;
}

// ---------------------------------------------------------------------------
// 出站清洗
// ---------------------------------------------------------------------------

/** 出站清洗选项；缺省全部开启。 */
export interface CleanOptions {
  /** 去 Markdown 装饰（标题、列表、粗斜体、链接、代码标记）。 */
  markdown?: boolean;
  /** 去 emoji / 装饰符号。 */
  emoji?: boolean;
  /** 去除整行动作旁白、括注与思考残留。 */
  stageDirections?: boolean;
  /** 去除客服套话（中英文）。 */
  serviceClichés?: boolean;
  /** 去除英文助手的开场白 / 收尾语（Certainly、I hope this helps 等）。 */
  assistantPreamble?: boolean;
  /** 去除包裹整段文本的成对引号。 */
  wrappingQuotes?: boolean;
  /** 去掉句末「。」（对话 / 动态场景默认开）。 */
  trailingPeriod?: boolean;
  /** 保留原有换行（默认 false，多行压成单行）。 */
  keepLineBreaks?: boolean;
}

// ---------------------------------------------------------------------------
// 结构指标与评分
// ---------------------------------------------------------------------------

/**
 * 结构指标（越接近人类语料越好；单位随文本语言变化，见各字段注释）。
 */
export interface StructureMetrics {
  /** 文本条数。 */
  messages: number;
  /** 主导语言。 */
  language: TextLanguage;
  /** 可见字符数（去空白，含标点）。 */
  totalChars: number;
  /** 汉字数。 */
  hanChars: number;
  /** 拉丁词数（连续字母/数字算一个词）。 */
  latinWords: number;
  sentenceCount: number;
  /** 平均句长：中文按可见汉字/句，英文按词/句。 */
  avgSentenceLength: number;
  /** 句长标准差（越大节奏越有变化）。 */
  sentenceLengthStdDev: number;
  /** 短句占比：中文 ≤6 字，英文 ≤5 词。 */
  shortSentenceRatio: number;
  /** 逗号密度：中文每千汉字，英文每千词。 */
  commasPerKilo: number;
  /** 句号密度：中文每千汉字，英文每千词。 */
  periodsPerKilo: number;
  /** 问句率：以 ？/ ? 结尾的句子占比。 */
  questionRatio: number;
  /** 语气词密度（每千汉字；英文语境为 0）。 */
  particlesPerKilo: number;
  /** 重复开头比例（开头两字/词在全部句子中出现 ≥2 次的句子占比）。 */
  repeatOpeningRatio: number;
  /** 连接词单一比例（最高频书面连接词占全部连接词的比例）。 */
  connectorMonotony: number;
  /** 破折号密度（每千字符，中英通用）。 */
  emDashPerKilo: number;
  /** 列表行占比（Markdown 列表 / 编号行）。 */
  bulletRatio: number;
  /** 加粗标记占比（`**x**` / `__x__`）。 */
  boldRatio: number;
}

/** 文风目标（方向见 evaluateStyleTargets：max 表示不超过，min 表示不低于）。 */
export interface StyleTargets {
  /** 平均句长（中文按字、英文按词）。 */
  avgSentenceLength: number;
  /** 短句占比下限。 */
  shortSentenceRatio: number;
  /** 逗号密度上限。 */
  commasPerKilo: number;
  /** 问句率下限。 */
  questionRatio: number;
  /** 角色 / 说话人两两相似度上限。 */
  roleSimilarity: number;
  /** 破折号密度上限（每千字符）。 */
  emDashPerKilo: number;
  /** 列表行占比上限。 */
  bulletRatio: number;
}

/** 已测基线（用于评测对照；无可靠基线时为 null）。 */
export interface StyleBaseline {
  avgSentenceLength: number;
  shortSentenceRatio: number;
  commasPerKilo: number;
  questionRatio: number;
  particlesPerKilo: number;
  roleSimilarity: number;
}

/** 提供方检测阈值。 */
export interface StyleProfileDetection {
  /** 密度归一化的短文本下限（字符数）。 */
  minLength: number;
  /** 判为 ai 的分数阈值。 */
  verdictAi: number;
  /** 判为 mild 的分数阈值。 */
  verdictMild: number;
}

/** 某个目标提供方的文风画像。 */
export interface StyleProfile {
  id: ProviderId;
  label: string;
  /** 该提供方提示词包的默认语言。 */
  defaultLanguage: TextLanguage;
  detection: StyleProfileDetection;
  /** 中文文本目标。 */
  targets: StyleTargets;
  /** 英文文本目标。 */
  englishTargets: StyleTargets;
  /** 中文实测基线；尚未标定时为 null。 */
  baseline: StyleBaseline | null;
  /**
   * 英文实测基线；null 表示已确认待标定，缺省表示尚未提供。
   * 只记录真实采样指标，不参与 styleScore / 检测阈值（需单独决策后才使用）。
   */
  englishBaseline?: StyleBaseline | null;
  /** 画像说明（写入文档与评测输出）。 */
  notes: readonly string[];
}

/** 单项目标检查。 */
export interface StyleTargetCheck {
  key: keyof StyleTargets;
  label: string;
  value: number;
  target: number;
  /** max：值应 ≤ target；min：值应 ≥ target。 */
  direction: 'max' | 'min';
  passed: boolean;
}

/** 目标对照结果。 */
export interface StyleTargetEvaluation {
  passed: boolean;
  checks: StyleTargetCheck[];
}

/** 文风评分选项。 */
export interface StyleScoreOptions {
  provider?: ProviderId;
  roleSimilarity?: number;
}

// ---------------------------------------------------------------------------
// lint
// ---------------------------------------------------------------------------

/** 一条 lint 问题。 */
export interface LintIssue {
  /** 稳定问题码（重写提示、CLI 输出与测试引用）。 */
  code: string;
  severity: 'error' | 'warn';
  /** 中文说明（直接拼进重写提示）。 */
  message: string;
}

/** 单条文本 lint 选项。 */
export interface SpeechLintOptions {
  /**
   * 最大长度：中文按可见字符数、英文按拉丁词数（mixed 按可见字符数），超过即 error。
   * 与提示词的数值目标使用同一语言单位。
   */
  maxChars: number;
  /** 最大逗号数（默认 2）。 */
  maxCommas?: number;
  /** 最大问句数（缺省不限制）。 */
  maxQuestions?: number;
  /** AI 腔分数上限（默认 60，达到即 error）。 */
  aiScoreLimit?: number;
  /** 场景（默认 chat）；thought / long-form 放宽部分检查。 */
  scene?: StyleScene;
  /** 提供方检测阈值（默认 deepseek）。 */
  provider?: ProviderId;
  /** 语言（默认按文本自动判定）。 */
  language?: TextLanguage;
}

/** 整段 / 多条文本 lint 选项。 */
export interface ConversationLintOptions {
  /** 单句最大字数（默认 60）。 */
  maxLineChars?: number;
  /** 单句最大逗号数（默认 2）。 */
  maxLineCommas?: number;
  /** 平均句长上限（中文按字，默认 18）。 */
  maxAvgChars?: number;
  /** 短句阈值（中文按字，默认 8）。 */
  shortLineChars?: number;
  /** AI 腔分数上限（逐句检测，默认 70）。 */
  aiScoreLimit?: number;
  /** 提供方检测阈值（默认 deepseek）。 */
  provider?: ProviderId;
  /** 语言（默认自动判定）。 */
  language?: TextLanguage;
}

/** 整段 lint 结果。 */
export interface ConversationLintResult {
  issues: LintIssue[];
  /** 每句 lint 结果（下标与输入一致）。 */
  lineIssues: LintIssue[][];
  metrics: StructureMetrics;
}
