# Tech Stack — remove-ai-feel

## 总览

| 项              | 选型                                                                                                                               |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 语言            | TypeScript 7.x（严格模式，ESM，`erasableSyntaxOnly`）                                                                              |
| Runtime         | Node.js >= 24（原生 TypeScript 类型擦除，无需 tsx / ts-node）                                                                      |
| 包管理器        | pnpm 12（workspace monorepo）                                                                                                      |
| 仓库结构        | `packages/core`、`packages/prompts`、`packages/rewriter`、`packages/cli` 四个 package                                              |
| 运行时依赖      | 零第三方运行时依赖（仅 Node 内建模块与全局 `fetch`）                                                                               |
| 单元 / 集成测试 | Vitest 5（Node 环境，forks pool）                                                                                                  |
| 格式            | Prettier 3（`pnpm format` / `pnpm format:check`）                                                                                  |
| 类型检查        | `tsc --noEmit`（TypeScript 7）                                                                                                     |
| 外部服务        | DeepSeek 官方 API（OpenAI 兼容，可选）、OpenAI / ChatGPT（Chat Completions 兼容，可选）；仅用户显式配置密钥并运行 `rewrite` 时调用 |
| CI              | GitHub Actions：`pnpm install --frozen-lockfile` → `typecheck` → `format:check` → `test`                                           |
| 部署            | 当前阶段为本地库 / CLI，无服务端部署；Web 演练场与 npm 发布见 roadmap Phase 3                                                      |

## 业务代码目录与职责

```text
packages/
├── core/                     # @remove-ai-feel/core：纯函数核心引擎（零依赖）
│   └── src/
│       ├── types.ts          # 【冻结】公共类型契约
│       ├── detect/           # AI 腔检测：中文规则、英文规则、引号豁免、密度归一化
│       ├── clean/            # 出站清洗：Markdown/emoji/旁白/客服腔/助手开场收尾
│       ├── metrics/          # 结构指标、角色相似度、文风评分、目标对照
│       ├── lint/             # 单条 / 整段 lint
│       ├── profiles.ts       # DeepSeek / ChatGPT 文风画像（阈值、基线、目标、说明）
│       └── index.ts
├── prompts/                  # @remove-ai-feel/prompts：提供方分目录的提示词包
│   └── src/
│       ├── types.ts          # 【冻结】提示词公共类型契约
│       ├── shared/           # 跨提供方共享的工具（场景默认值、片段拼装、few-shot 渲染）
│       ├── providers/
│       │   ├── deepseek/     # DeepSeek 专属：契约、反模式、参数、提示词构建
│       │   └── chatgpt/      # ChatGPT 专属：契约、反模式、参数、提示词构建
│       ├── registry.ts       # 提供方注册表与 buildHumanizePrompt / buildRewritePrompt
│       └── index.ts
├── rewriter/                 # @remove-ai-feel/rewriter：客户端 + 重写管线
│   └── src/
│       ├── types.ts          # 客户端 / 管线公共类型
│       ├── clients/          # OpenAI 兼容 HTTP 客户端（DeepSeek / ChatGPT 适配）
│       ├── config.ts         # 环境变量与提供方配置解析
│       ├── pipeline.ts       # 生成 / 改写 → 清洗 → 检测 → 一次重写
│       └── index.ts
└── cli/                      # @remove-ai-feel/cli：命令行入口
    └── src/
        ├── index.ts          # bin 入口（Node 直接运行 TS）
        ├── cli.ts            # 命令分发、帮助 / 版本、退出码
        ├── args.ts           # 参数解析与校验（node:util parseArgs）
        ├── errors.ts         # CLI 错误到退出码的映射
        ├── commands/         # lint / clean / score / prompt / rewrite / eval / benchmark / providers
        ├── benchmark/        # 配置驱动评测：config / metrics / chart / report
        ├── io.ts             # stdin / 文件 / JSON 输出 / 语料读取
        └── __tests__/        # CLI 命令测试（进程内调用）
eval/                         # benchmark 配置（benchmark.config.json）
reports/                      # benchmark / 真实重写产物（JSON / Markdown / SVG 索引）
scripts/                      # 真实采样 / 外部数据下载等一次性工具（不进 packages）
examples/                     # 可运行示例（检测清洗 / 提示词预览 / 假客户端重写）
tests/                        # 跨包集成测试与标注语料
├── fixtures/corpus/          # 标注语料（JSONL；生成文本按提供方隔离，通用人类文本共用）
│   ├── generic/              # 通用人类文本（与模型无关；human.jsonl 30 条）
│   ├── real/deepseek/        # DeepSeek 专属：真实采样、重写输入、真实评测集与 REAL-DATA-NOTICE
│   └── external/chatgpt/     # ChatGPT 专属：HC3 中文样本（human + ChatGPT 回答）与 HC3-NOTICE
└── integration/              # 跨包集成测试（检测 + 提示词 + 管线串联）
docs/                         # 架构、规则、提示词包、provider、评测、调研
specs/                        # SDD 规格
constitution/                 # 项目使命、路线、技术栈
.ai/                          # Agent 决策、规则、流程、任务交接
```

## 关键架构约定

- **契约冻结**：`packages/core/src/types.ts` 与 `packages/prompts/src/types.ts` 是跨包公共契约，实施期间冻结；变更须由协调 Agent 记录 Decision 并同步 prompts / rewriter / cli。
- **零运行时依赖**：core / prompts / rewriter 只用 Node 内建能力；CLI 参数解析使用 `node:util` 的 `parseArgs`，不引入 commander 等依赖。
- **提供方隔离**：每个提供方的提示词内容放在 `packages/prompts/src/providers/<provider>/`，共享代码只放接口与拼装工具；DeepSeek 与 ChatGPT 的契约、反模式、参数可独立演进。
- **测试不联网**：API 客户端通过 `fetchImpl` 注入；所有测试使用假 fetch / 假客户端，真实密钥不入库、不入日志。
- **中文优先、双语**：检测规则按语言拆分为 `detection`（zh/en），指标按语言切换口径；提示词包同时支持中文与英文请求。
- **Node 原生 TS 运行**：源码只使用可擦除语法（禁用 enum / namespace / 参数属性），包 `exports` 指向 `src/index.ts`，CLI 由 Node 直接执行 TypeScript；发布 npm 包前再引入构建（见 `.ai/decisions/decision-001-tech-stack-and-monorepo.md`）。
- **不引入另一个 LLM 做质检**：检测与评分是确定性代码；重写最多一次，避免成本与不确定性。
- **评测可复现**：`pnpm benchmark` 按 `eval/benchmark.config.json` 批量评测并生成 `reports/` 与 `docs/assets/eval-deepseek*.svg`；产物确定性（无时间戳 / 随机数），同输入两次运行字节一致（decision-005）。

## 常用命令

```bash
pnpm install              # 安装依赖（首次 / 依赖变化后）
pnpm typecheck            # tsc --noEmit 类型检查（整个 workspace）
pnpm test                 # Vitest 单元 + 集成测试
pnpm test:watch           # Vitest watch
pnpm format               # Prettier 格式化
pnpm format:check         # Prettier 检查（CI 使用）
pnpm check                # typecheck + format:check + test
pnpm benchmark            # 配置驱动的一键评测：生成 reports/ 与 docs/assets/ 结果图
pnpm sample:real --dry-run # 真实模型采样（需 DEEPSEEK_*/OPENAI_* 环境变量与可选归属头；dry-run 不联网）
pnpm fetch:hc3            # 从 hf-mirror 下载 HC3 中文小样本并生成外部语料

pnpm raf -- --help        # CLI 帮助（等价于 node packages/cli/src/index.ts）
pnpm raf -- lint <file>   # 离线检测 AI 味（无参数时读 stdin）
pnpm raf -- score <file>  # 结构指标 + 文风评分 + 目标对照
pnpm raf -- prompt --provider deepseek --scene chat --topic "..."  # 预览提示词
pnpm raf -- eval tests/fixtures/corpus/benchmark.jsonl --provider deepseek
```

真实模型改写（需要密钥，会产生 API 费用）：

```bash
cp .env.example .env      # 填写 DEEPSEEK_API_KEY 或 OPENAI_API_KEY（.env 已被 git 忽略）
pnpm raf -- rewrite input.txt --provider deepseek --scene chat
pnpm raf -- rewrite --provider chatgpt --language en   # 从 stdin 读取
```

## 环境变量（均有默认值，均可选）

| 变量                | 默认                        | 说明                                                                  |
| ------------------- | --------------------------- | --------------------------------------------------------------------- |
| `DEEPSEEK_API_KEY`  | 空                          | DeepSeek 密钥；缺失时 `rewrite --provider deepseek` 报配置错误        |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com`  | DeepSeek API 基地址                                                   |
| `DEEPSEEK_MODEL`    | `deepseek-flash`            | DeepSeek 模型名；可用 `--model` 覆盖                                  |
| `OPENAI_API_KEY`    | 空                          | OpenAI / ChatGPT 密钥；缺失时 `rewrite --provider chatgpt` 报配置错误 |
| `OPENAI_BASE_URL`   | `https://api.openai.com/v1` | OpenAI API 基地址                                                     |
| `OPENAI_MODEL`      | `gpt-5-mini`                | ChatGPT 模型名；可用 `--model` 覆盖                                   |

密钥只从环境变量或本地 `.env`（Node `--env-file-if-exists=.env`）读取，禁止提交、禁止写入日志与报告。

## 外部依赖与限制

- 依赖仅来自 npm 公共 registry；运行时零三方依赖。
- 真实模型 API 需要用户自己的密钥，会产生 token 费用；默认测试与 CLI 离线命令不调用网络。真实采样可经 OpenCode Go / DSH 兼容端点（需归属头，通过 `--header` 传入），也可用于其他 OpenAI 兼容服务；OpenAI 官方 API 在本开发环境不可达。
- 外部数据集通过 `hf-mirror.com` 获取（HuggingFace 直连在本环境不可达）；HC3 样本按 `HC3-NOTICE.md` 的逐子集许可证使用（medicine 源 CC BY-NC 4.0，open_qa 为 CC BY-SA 4.0）。
- DeepSeek / ChatGPT 的 API 参数能力会随版本变化（thinking、temperature、reasoning_effort、verbosity 等），参数映射以 `docs/providers.md` 记录为准，调用前可 `--dry-run` 预览请求体。
- 当前不产出构建产物：Node 24 直接运行 TypeScript 源码；发布 npm 需补构建（roadmap Phase 3）。
- 当前无数据库、无持久化、无服务端部署。

## 已知技术取舍

- **源码直跑 vs 构建产物**：省去打包配置、保持仓库轻量，代价是无法直接发布 npm 包；Phase 3 引入构建时需保持公共 API 不变。
- **规则检测 vs LLM 评审**：规则可复现、零 token、可单测，但覆盖面有限；通过语料标定、结构指标与版本迭代补足，不引入 LLM 评审。
- **一次重写 vs 多候选**：一次重写成本可控、延迟有限；多候选自评（每次生成 3–5 条再打分）留待 Phase 2 作为可选策略评估。
- **单 package 独立 vs 单仓库单包**：按职责拆四个 package，边界清晰、可分别消费；代价是 workspace 配置与跨包契约维护成本。
