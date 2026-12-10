# Spec — spec-001 Foundation：remove-ai-feel 去 AI 味工具包

## 背景

用户要求初始化 `remove-ai-feel` 项目，目标解决 DeepSeek、ChatGPT 输出「语言过于 AI 化」的问题，并明确：

1. 参考 `agent-town` 项目的去 AI 化实现，可直接迁移其已验证的做法（用户本人所写）；
2. 本次初始化完成后同时把内容搭建好，后续基于此继续开发；
3. 目录结构必须符合行业规范，尤其 DeepSeek 与 ChatGPT 的提示词可能略有不同。

`agent-town` 的 spec-005 / decision-013 已验证「DeepSeek 专属文风层」有效：生成前常驻文风契约 + 角色声音卡 + 生成后代码检测 + 出站清洗 + 不达标一次重写 + `eval:style` 评测。本项目把该经验提炼为独立工具包，并按提供方拆分提示词，避免通用 humanizer 的泛化失效。

调研依据：`docs/research/deepseek.md`（DeepSeek V4.1-Flash 参数事实、DSH 生态项目、agent-town 实测基线）、`docs/research/chatgpt.md`（ChatGPT 英文 AI 腔特征与参数约束）。

## 目标

1. 建立符合 `AGENTS.md` 的完整 Agent 结构（constitution / specs / .ai / docs / tests），并初始化可运行的 pnpm workspace 仓库。
2. 实现 `@remove-ai-feel/core`：中英 AI 腔检测（规则 + 引号豁免 + 密度归一化 + 0–100 分 + 提供方阈值）、出站清洗、中英结构指标、角色相似度、文风评分与目标对照、lint；全部为可单测纯函数，零运行时依赖。
3. 实现 `@remove-ai-feel/prompts`：DeepSeek 与 ChatGPT 两套独立提示词包（各自契约、反模式、场景约束、采样参数），支持中英双语、场景（chat / post / reply / long-form / thought）与生成 / 改写两种提示词构建。
4. 实现 `@remove-ai-feel/rewriter`：DeepSeek / ChatGPT OpenAI 兼容客户端（可注入 fetch、超时、密钥只读环境），`generateStyled` / `rewriteText` 管线（构建提示词 → 调用 → 清洗 → 检测 → 不达标最多重写一次），返回可观测元数据。
5. 实现 `@remove-ai-feel/cli`：`lint / clean / score / prompt / rewrite / eval / providers` 七个命令，支持 stdin、文件、`--json`、稳定退出码与 `--dry-run`。
6. 提供标注语料 fixtures 与检测准确率回归；提供跨包集成测试；`pnpm typecheck`、`pnpm test`、`pnpm format:check` 全绿。
7. 文档齐备：架构、检测规则、提示词包、provider 接入、评测、调研、README（中英，Banner + 徽章）。
8. 初始化 Git 在 `dev` 分支开发（本次不提交、不推送，等待用户授权）。

## 非目标

- 不做「绕过第三方 AI 检测器」的工具；不以检测分数作为唯一质量目标。
- 不实现前端界面 / Web 演练场（roadmap Phase 3）；`.ai/rules/frontend-design.md` 仅为后续预留。
- 不实现 npm 发布构建产物；当前以 Node 24 原生 TS 运行（decision-001）。
- 不调用真实模型 API 做自动化测试；不产生任何 API 费用；不引入另一个 LLM 做文风评审。
- 不做角色人设系统、多角色一致性（agent-town 的声音卡属于产品内能力，本项目只保留 `persona` / `sampleLines` 提示词入口）。
- 不引入第三方运行时依赖（commander、zod、dotenv 等均不使用）。

## 当前行为

仓库仅有 `LICENSE`、空的 Git 初始提交与 `main` 分支；无业务代码、无工程配置、无 Agent 结构。`agent-town` 项目内已有可参考实现：`apps/server/src/llm/style.ts`（约 1133 行）、`llm/voice.ts`、`llm/prompts.ts`、`specs/spec-005-deepseek-voice/`、`docs/research/deepseek-voice.md`。

## 目标行为

### 场景 A：开发者使用库检测文本

```ts
import { detectAiFlavor, cleanOutbound, structureMetrics, lintSpeech } from '@remove-ai-feel/core';

detectAiFlavor('不是因为你不够努力，而是因为方法不对。', { provider: 'deepseek' });
// { score: ≥55, verdict: 'ai', hits: [{ ruleId: 'negation-parallel', ... }], ... }

cleanOutbound('**总结**：很高兴为您服务，希望有帮助！😄');
// 去掉 Markdown、emoji、客服套话，保留语义

lintSpeech('首先，我们需要明确目标；其次，拆解步骤。', { maxChars: 60, provider: 'deepseek' });
// [{ code: 'written_connector', severity: 'error', ... }]
```

### 场景 B：开发者用提示词包约束生成

```ts
import { buildHumanizePrompt } from '@remove-ai-feel/prompts';

const prompt = buildHumanizePrompt({
  provider: 'deepseek',
  scene: 'chat',
  topic: '回应朋友约饭',
  language: 'zh',
});
prompt.system; // 含 DeepSeek 常驻契约 + 中文反模式 + chat 场景数值约束
prompt.parameters; // { temperature: 1.1, thinking: 'disabled', notes: [...] }

const gptPrompt = buildHumanizePrompt({
  provider: 'chatgpt',
  scene: 'chat',
  language: 'en',
  topic: 'reply to a friend',
});
gptPrompt.system; // 英文契约 + ChatGPT 英文反模式（delve / In conclusion / Certainly 等）
gptPrompt.parameters; // { reasoningEffort: 'minimal', verbosity: 'low', ... }，不含 temperature
```

### 场景 C：真实模型改写（需要用户密钥，手动执行）

```bash
pnpm raf -- rewrite input.txt --provider deepseek --scene chat
```

CLI 读取文本 → 检测原问题 → 用 DeepSeek 改写提示词调用模型 → 清洗 → 检测；不达标最多重写 1 次；stdout 输出最终文本，stderr 输出 attempts / styleRetries / 分数等元数据。无密钥时以退出码 2 报配置错误，不联网、不泄露密钥。

### 场景 D：离线使用 CLI

```bash
pbpaste | pnpm raf -- lint --provider chatgpt --json
pnpm raf -- prompt --provider deepseek --scene post --topic "下班" --json
pnpm raf -- eval tests/fixtures/corpus/benchmark.jsonl --provider deepseek
pnpm raf -- providers
```

所有离线命令不联网；`eval` 输出检测准确率、AI/human 平均分与混淆矩阵，低于阈值时退出码 1。

## 功能需求

- **FR-1 core 检测**：`packages/core/src/detect/` 实现 `detectAiFlavor(text, options)`。中文规则 ≥20 条（移植 agent-town `AI_TELL_PATTERNS`，含空转词/伪严谨/书面连接词/总结/升华/否定平行/排比/导览/客服/咨询/元关系/元 AI/旁白/整行旁白/Markdown/emoji/破折号/公文/分点/宣传/镜像复述），英文规则 ≥14 条（助手开场白/收尾语/as an AI/delve/not just but/In conclusion/transition/hedging/em-dash/emoji/markdown/rule-of-three 等）。规则含 id/name/category/language/weight/pattern/example；扫描前剥离成对引号内容；按 `visibleLength` 密度归一化（短文本下限来自提供方画像）；输出 0–100 分、`human|mild|ai` 判定、命中清单与语言。
- **FR-2 core 清洗**：`cleanOutbound(text, options?)` 去除 Markdown 装饰、emoji、包裹引号、整行动作旁白 / 括注、思考残留、中英文客服套话、英文助手开场白与收尾语、句末「。」；保留句内正常括号与语义；清洗后为空时返回空串（由调用方回退原文）。
- **FR-3 core 指标与评分**：`structureMetrics(texts)` 输出中英双语结构指标（句长 / 短句率 / 逗号与句号密度 / 问句率 / 语气词 / 重复开头 / 连接词单一 / 破折号 / 列表与加粗占比）；`charBigramCosine` / `averagePairwiseSimilarity` 计算文本相似度；`styleScore` 与 `evaluateStyleTargets` 按提供方画像与语言给出 0–100 分与逐项 PASS/FAIL；`STYLE_PROFILES` 含 deepseek（有实测基线）与 chatgpt（基线待标定，标注明确）。
- **FR-4 core lint**：`lintSpeech(text, options)` 检查超长、逗号过多、AI 腔分数、场景规则组（客服腔 / 书面连接词 / 元评论 / 旁白 / 总结升华 / 否定平行 / 导览 / 格式装饰）、重复开头、问句超限；`needsStyleRetry` 判定是否需要重写；`lintConversation(texts, options)` 追加批次结构检查（平均句长、重复开头、连接词单一、短句缺失）。
- **FR-5 prompts 提供方包**：`packages/prompts/src/providers/deepseek/` 与 `chatgpt/` 各自包含 `contract.ts`（常驻文风契约，中英双语）、`anti-patterns.ts`（反模式清单）、`parameters.ts`（场景采样参数与说明）、`prompts.ts`（`build` / `buildRewrite`）、`index.ts`（导出 `PromptPack`）。DeepSeek 参数：thinking disabled、temperature 分场景（chat 1.1 / post 1.0 / reply 0.95 / long-form 0.9 / thought 0.85）、不设 top_p 与 penalty；ChatGPT 参数：reasoningEffort、verbosity、maxOutputTokens，不设 temperature（推理模型不支持，说明写入 notes）。两者默认语言分别为 zh / en，但均支持 zh 与 en。
- **FR-6 prompts 场景与注册表**：`SCENE_DEFAULTS` 给出五种场景的默认约束；`resolveLintLimits(scene, constraints?)` 由场景默认值放宽出 lint 硬上限供 CLI / 管线复用；`buildHumanizePrompt(request)` / `buildRewritePrompt(request)` 按 provider 分发并把参数附到 `BuiltPrompt`；`listPromptPacks` / `PROMPT_PACKS` 暴露包元信息（provider / version / defaultLanguage / languages / description）。
- **FR-7 rewriter 客户端**：`createDeepSeekClient` / `createChatGPTClient` / `createClient(provider, options?)` 使用全局 `fetch`（可注入 `fetchImpl`），基于 `resolveProviderConfig(provider, env)` 读取 API key / baseURL / model，支持超时与 `--dry-run` 请求体预览；请求体映射按 provider 差异化（temperature / thinking / reasoning_effort / verbosity / max_tokens）；错误类型区分配置错误、HTTP 错误、超时；密钥永不写入日志与返回值。
- **FR-8 rewriter 管线**：`generateStyled(options)` 与 `rewriteText(options)`：构建提示词 → 调用客户端 → 清洗 → 检测（`detectAiFlavor` + `lintSpeech`，阈值来自场景约束）→ 有 error 且 `styleRetries < maxRetries`（默认 1）时带具体 issues 构建重写提示词再调用 → 返回 `text/rawText/attempts/styleRetries/issues/aiFlavor/metrics/prompt/packVersion/model/usage`；失败不抛文风错误（返回最后一次结果），网络 / 配置错误正常抛出。
- **FR-9 CLI**：七个命令按上文行为实现；`runCli(argv, io?)` 可在进程内测试；支持 `--help`、`--version`、`--json`；退出码：0 成功 / 无问题，1 检测不达标 / 目标失败 / 准确率不足，2 参数或配置错误，3 模型请求错误；文件不存在、空输入、未知 provider/scene 给中文错误提示。
- **FR-10 语料与评测**：`tests/fixtures/corpus/` 提供 `deepseek.jsonl`、`chatgpt.jsonl`、`benchmark.jsonl` 标注语料（每类 ≥10 条，含 human / ai，覆盖中英文与典型 AI 腔）；`eval` 支持语料校验、按 provider 过滤、混淆矩阵、准确率与退出码；集成测试断言 AI 类检出率 ≥ 80%、人类类误报率 ≤ 20%。
- **FR-11 工程与文档**：根 `package.json` / `pnpm-workspace.yaml` / `tsconfig*.json` / `vitest.config.ts` / Prettier / `.gitignore` / `.env.example` / `.github/workflows/ci.yml` 完成；README.md 与 README.zh-CN.md 按 Standard Readme（Banner、徽章、Install、Usage、Contributing、License 齐全）；`docs/` 补齐架构、检测规则、提示词包、provider、评测与两份调研；`constitution/`、`specs/`、`.ai/` 完整且与本 Spec 一致。
- **FR-12 测试**：core / prompts / rewriter / cli 各自有单元测试；`tests/integration/` 覆盖跨包链路；测试不联网、不读取真实密钥；不删除、不跳过、不放宽既有断言（本 Spec 为新增，无历史断言）。

## 边界条件

- 空文本：检测返回 human / 0 分；清洗返回空串；lint 返回 `empty` error；CLI 报错退出码 2。
- 极短文本（「嗯」「行」「OK」）：不因密度归一化误判为 AI；英文短句同样使用短文本下限。
- 引号内内容（`「不是…而是…」`）不计入命中；英文引号内同理。
- 中英混排：检测语言按汉字 / 拉丁词占比判定，中英规则可同文本命中；结构指标以主导语言口径计算并在结果中标注。
- 只有一个角色 / 无对比文本时，`averagePairwiseSimilarity` 返回 0。
- 模型返回空文本、Markdown 代码块、整段旁白：清洗后为空时回退原始文本并保留 issues；不抛异常。
- 模型调用超时 / HTTP 非 2xx / 缺少密钥：抛出可识别错误，CLI 映射到退出码 2 或 3，不打印密钥。
- 语料行 JSON 非法、缺字段、label 非法、provider 非法：`eval` 报错并以退出码 2 退出，不 partial 输出。
- Windows / macOS / Linux 路径与换行：仅使用 Node 内建 `node:fs` / `node:path`；不依赖 shell 命令。
- 多文件输入：逐文件处理，任一失败不影响其他文件输出，最终退出码取最严重值。

## 技术约束

- 遵循 `constitution/tech-stack.md`：Node ≥24、TypeScript 7、ESM、pnpm 12 workspace、零运行时依赖、Vitest 5。
- Node 原生 TS 运行要求只使用可擦除语法：禁止 `enum`、`namespace`、参数属性、`import =`；类型导入使用 `import type`；源码内相对导入使用 `.ts` 扩展名。
- 跨包契约：`packages/core/src/types.ts`、`packages/prompts/src/types.ts` 冻结；实施不得修改其公共类型（确需变更先报告协调 Agent）。
- 各包 `src/index.ts` 只导出公共 API；内部实现文件不被其他包直接引用（CLI 只能通过包入口消费 core / prompts / rewriter）。
- 测试不得发起真实网络请求；客户端测试通过 `fetchImpl` 注入。
- 不打印、不记录、不提交 API key；`.env` 已在 `.gitignore` 中。
- 中文注释与文档优先；代码标识符用英文。

## 兼容性要求

- 无既有 API / 数据 / 配置需要兼容（NEW 项目）。
- 从 agent-town 迁移的规则 id、评分公式、指标口径尽量保持同名同义，便于对照；允许为独立工具包调整阈值与命名，但须在 `docs/detection-rules.md` 说明差异。
- 提示词包带 `version`（初始 `0.1.0`），`BuiltPrompt.packVersion` 进入 CLI / 评测输出，供后续版本对比。

## 验收标准

- [ ] AC-1：`pnpm install`、`pnpm typecheck`、`pnpm test`、`pnpm format:check` 全部通过；测试文件覆盖四个 package 的公共 API，无 skip / only。
- [ ] AC-2：核心检测器对 `tests/fixtures/corpus/` 标注语料的 AI 类检出率 ≥ 80%、人类类误判率 ≤ 20%；引号豁免、短文本下限、密度归一化、提供方阈值差异均有测试。
- [ ] AC-3：清洗器覆盖 Markdown、emoji、旁白 / 括注、中英文客服套话、助手开场收尾、句末句号与包裹引号；不误删句内正常括号；空结果回退策略经测试验证。
- [ ] AC-4：结构指标、角色相似度、`styleScore`、`evaluateStyleTargets` 对 deepseek / chatgpt 两个画像与中英两种语言均可用；deepseek 中文目标沿用 agent-town 基线（avg ≤18、短句 ≥10%、逗号 ≤70/千字、问句 ≥3%、相似度 <0.11）；chatgpt 基线明确标为待标定。
- [ ] AC-5：DeepSeek 与 ChatGPT 提示词包独立成目录，契约 / 反模式 / 参数内容可区分：DeepSeek 包含中文数值约束与 thinking disabled / temperature 分场景，ChatGPT 包含英文反模式清单与 reasoningEffort / verbosity 且不设 temperature；两包均支持 zh / en、五种场景与生成 / 改写提示词；`listPromptPacks` 可列出两包版本。
- [ ] AC-6：`generateStyled` / `rewriteText` 在假客户端返回「先 AI 腔后人类文本」时恰好重写 1 次（attempts=2、styleRetries=1、最终文本为人类文本）；无 error 时不重写；达到最大重试后返回最后一次结果；客户端异常向上抛出。
- [ ] AC-7：CLI 七个命令均可运行：`lint` / `score` / `clean` / `prompt` / `providers` / `eval` 离线可用并有进程内测试，`rewrite --dry-run` 不联网且输出提示词与请求参数；退出码 0/1/2/3 与 `--json` 输出经测试断言。
- [ ] AC-8：真实客户端请求体映射有假 fetch 测试：DeepSeek 携带 temperature 与 thinking 关闭策略、不携带 top_p / penalty；ChatGPT 携带 reasoning_effort / verbosity、不携带 temperature；缺少密钥抛配置错误且错误信息不含密钥。
- [ ] AC-9：`tests/fixtures/corpus/` 三份语料均通过 `eval` 校验；`eval --provider deepseek` 与 `--provider chatgpt` 输出分组准确率、混淆矩阵与平均分；准确率不足时退出码 1。
- [ ] AC-10：README.md / README.zh-CN.md 按 Standard Readme 组织（标题 → Banner → 徽章 → 一行简介 → 语言互链 → Install → Usage → 自定义章节 → API → Contributing → License），Banner 相对路径可加载，至少 3 个可核实徽章，中英章节与命令一致。
- [ ] AC-11：`docs/` 含 architecture、detection-rules、prompt-packs、providers、evaluation、research/deepseek、research/chatgpt，内容与实现一致（命令、API、参数、阈值）；每个 provider 的提示词差异有明确说明与来源。
- [ ] AC-12：Agent 结构完整：`AGENTS.md`（含项目特定配置）、`constitution/`（mission / roadmap / tech-stack）、`specs/README.md` + `_template/` + 本 Spec、`.ai/decisions/`（≥4 条 Decision）、`.ai/rules/`（前后端规范）、`.ai/workflows/`、`.ai/prompts/` 交接文件齐备；Git 在 `dev` 分支开发，无未授权 commit / push。
- [ ] AC-13：安全：仓库与测试输出不含真实密钥；`.env` 未被跟踪；无网络依赖的测试；CI 配置按锁文件安装并通过 typecheck / format:check / test。
- [ ] AC-14：独立验收 Agent 逐项核对本 Spec 并给出 PASS；若 FAIL，返工后重新独立验收通过。

## 待确认问题

- 无阻塞问题。以下按用户「参考 agent-town 直接 copy、同时把内容搭建好」的授权自行决策，并记录 Decision：
  - 产品形态采用 TypeScript 库 + CLI（而非提示词收藏、Web 应用或 SaaS）；Web 演练场列入 roadmap Phase 3。
  - 目标提供方首批为 DeepSeek 与 ChatGPT；ChatGPT 基线暂无实测语料，目标值标注为「初始、待标定」。
  - 当前阶段不产出构建产物、不发布 npm（Node 24 原生 TS 运行）；Phase 3 再引入构建。
  - 本次不执行 commit / push，完成后由用户审查并授权 Git 操作。
