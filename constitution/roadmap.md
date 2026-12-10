# Roadmap — remove-ai-feel

本路线记录阶段目标，不替代具体 Spec。每个阶段的交付物以对应 Spec 的验收标准为准。

## Phase 0 — 项目初始化（本次任务）

- 建立 SDD Agent 结构：`AGENTS.md`、`constitution/`、`specs/`、`.ai/`、`docs/`、`tests/`。
- 确定技术栈、仓库结构（pnpm workspace + 四个 package）与目录职责，记录重要决策。
- 产出第一个 Spec：`specs/spec-001-foundation/`。

## Phase 1 — Foundation：可用的去 AI 味工具包（本次任务，spec-001）

目标：离线可用、可测试、可评测的库 + CLI，作为后续开发的稳定基座。

- `@remove-ai-feel/core`：中英 AI 腔规则（含 agent-town 已验证的中文规则与新增英文规则）、引号豁免、密度归一化、0–100 分；出站清洗；中英结构指标；角色相似度；文风评分与目标对照；lint。
- `@remove-ai-feel/prompts`：提供方分目录（DeepSeek / ChatGPT）的提示词包，各自契约、反模式、场景约束、采样参数；`buildHumanizePrompt` / `buildRewritePrompt` 注册表；双语支持。
- `@remove-ai-feel/rewriter`：DeepSeek / ChatGPT 客户端（env 配置、可注入 fetch），`generateStyled` / `rewriteText` 管线：清洗 → 检测 → 不达标最多重写一次，结果带 attempts / styleRetries / issues / metrics。
- `@remove-ai-feel/cli`：`lint / clean / score / prompt / rewrite / eval / providers`，支持 stdin、文件、JSON 输出与稳定退出码。
- 标注语料 fixtures、检测准确率与目标对照评测；单元 + 集成测试；类型检查、格式检查、CI。
- 文档：架构、检测规则、提示词包、provider 接入、评测、调研（DeepSeek / ChatGPT）、README（中英）、Banner 与徽章。

## Phase 2 — Calibration：真实语料标定与 A/B 评测

目标：把「经验阈值」变成有数据支撑的配置。

- 收集真实 DeepSeek / ChatGPT 输出，扩充标注语料，按语料 p90 重新标定中英文规则阈值与目标。
- 提示词包版本迭代（v0.2、v0.3）与 A/B 评测报告：同一批任务下不同提示词 / 参数的指标对比。
- 检测器准确率、误报率、规则命中分布的报告与回归基线；`eval` 支持多文件、分组统计与阈值校验。
- 可选：规则热更新 / 自定义规则扩展接口（在确有必要时再引入，避免过度设计）。

## Phase 3 — Productization：真实调用与可用界面

- 真实 API 联调与错误处理（重试、超时、限流、流式），生产级客户端能力。
- `remove-ai-feel serve`：本地 HTTP 服务 / Web 演练场（React + Vite），在线检测、改写前后对比与提示词预览；前端遵循 `.ai/rules/frontend-design.md`。
- 发布 npm 包：引入构建产物（dist + d.ts）与版本发布流程。
- DSH 插件 / MCP server 接入，使 Agent 可以直接调用检测与改写能力。

## Phase 4 — Expansion：更多提供方与生态

- 增加 Claude、Gemini 等提供方提示词包与阈值（结构保持一致，内容独立）。
- 支持更多语言（英文以外的语种）与行业文风（新闻、公文、社媒、小说对话等）。
- 浏览器扩展 / 编辑器插件等轻量输入入口。
