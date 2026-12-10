# Implementation Report — pipeline-cli：rewriter + CLI + 语料与集成测试

## Summary

按 `specs/spec-001-foundation/spec.md`（FR-7 ~ FR-10）与 `plan.md` 公共接口契约，在写作用域内完成：

- `@remove-ai-feel/rewriter`：OpenAI 兼容客户端（可注入 `fetch`、超时、提供方参数映射、错误类型、密钥不泄露）、`resolveProviderConfig` / `buildRequestBody` 与 `generateStyled` / `rewriteText` 管线（构建提示词 → 调用 → 清洗 → 检测 → 不达标最多重写一次，返回完整元数据）；
- `@remove-ai-feel/cli`：`lint / clean / score / prompt / rewrite / eval / providers` 七个命令，`runCli(argv, io?)` 进程内可测，稳定退出码 0/1/2/3 与 `--json`，`rewrite --dry-run` 不联网；
- `tests/fixtures/corpus/`：三份 JSONL 标注语料（deepseek 24 条、chatgpt 22 条、benchmark 46 条；每份 human / ai 各 ≥ 10）；
- `tests/integration/`：管线、CLI、语料三份跨包集成测试；
- `.ai/prompts/implementation-report-pipeline-cli.md`：本报告。

未修改 core / prompts / 根配置 / docs / constitution / specs / `.ai` 其他文件；未切换分支、未 commit / push、未新增依赖、未联网。

## Files Changed

```text
packages/rewriter/src/types.ts                        # 客户端 / 管线公共类型（新建，包内稳定契约）
packages/rewriter/src/config.ts                       # 环境变量解析 + ProviderConfigError / LlmRequestError / LlmTimeoutError
packages/rewriter/src/clients/openai-compatible.ts    # buildRequestBody + HTTP 客户端（超时 / 错误 / 密钥不泄露）
packages/rewriter/src/clients/deepseek.ts             # DeepSeek 客户端工厂
packages/rewriter/src/clients/chatgpt.ts              # ChatGPT 客户端工厂
packages/rewriter/src/clients/index.ts                # createClient 分发
packages/rewriter/src/pipeline.ts                     # generateStyled / rewriteText（清洗 → 检测 → 最多一次重写）
packages/rewriter/src/index.ts                        # 包公共入口
packages/rewriter/src/config.test.ts                  # 6 用例
packages/rewriter/src/clients/clients.test.ts         # 15 用例（假 fetch）
packages/rewriter/src/pipeline.test.ts                # 18 用例（假客户端）

packages/cli/src/errors.ts                            # CliError（退出码 2/1）
packages/cli/src/io.ts                                # CliIo、stdin / 文件读取、JSONL 语料解析与校验
packages/cli/src/args.ts                              # parseArgs 解析与 provider / scene / 数字校验
packages/cli/src/cli.ts                               # 命令分发、全局帮助 / 版本、退出码映射
packages/cli/src/commands/lint.ts                     # lint
packages/cli/src/commands/clean.ts                    # clean
packages/cli/src/commands/score.ts                    # score
packages/cli/src/commands/prompt.ts                   # prompt
packages/cli/src/commands/providers.ts                # providers
packages/cli/src/commands/eval.ts                     # eval（混淆矩阵 / 准确率 / 分组 / 门槛）
packages/cli/src/commands/rewrite.ts                  # rewrite（含 --dry-run 与进程内测试钩子）
packages/cli/src/index.ts                             # bin 入口 + 公共导出（isEntryPoint 判断，导入不触发执行）
packages/cli/src/__tests__/cli.test.ts                # 43 用例

tests/fixtures/corpus/deepseek.jsonl                  # 24 条（zh，12 ai / 12 human）
tests/fixtures/corpus/chatgpt.jsonl                   # 22 条（en 为主 + 2 条 zh，11 ai / 11 human）
tests/fixtures/corpus/benchmark.jsonl                 # 46 条合并视图（id 唯一）
tests/integration/pipeline.test.ts                    # core + prompts + rewriter 链路（8 用例）
tests/integration/cli.test.ts                         # 七命令进程内集成（9 用例）
tests/integration/corpus.test.ts                      # 语料结构与准确率门槛（8 用例）
```

## Important Decisions

1. **客户端创建即校验密钥**：`createClient` / `createDeepSeekClient` / `createChatGPTClient` 在缺少密钥时同步抛 `ProviderConfigError`（含环境变量名、不含密钥值），不联网；`resolveProviderConfig` 保持返回 `apiKey: undefined`，供 `providers` / `--dry-run` 等离线路径使用。`LlmTimeoutError` 继承 `LlmRequestError`，CLI 优先识别超时。
2. **参数映射严格按提供方**：DeepSeek 发送 `temperature` / `max_tokens`，thinking 关闭不发送 `thinking` 字段（显式 enabled 才发）；不发送 `top_p` / `frequency_penalty` / `presence_penalty`。ChatGPT 发送 `reasoning_effort` / `verbosity` / `max_tokens`，绝不发送 `temperature`。`--dry-run` 与实际调用共用 `buildRequestBody`，预览即真实请求体。
3. **管线语义（decision-004）**：`maxRetries` 默认 1；`styleRetries = attempts - 1`；`attempts` 为模型调用次数；`issues` 为最后一次检测（`lintSpeech`，阈值由 `resolveLintLimits(scene, constraints)` 给出）；`aiFlavor` / `metrics` 均为最终文本；网络 / 配置错误上抛，文风不达标不抛错。只有 `clean:false` 或清洗结果为空回退原文时 `cleaned=false`。
4. **改写首轮语义**：`rewriteText` 先对输入文本 `lintSpeech` 检出 issues，第一次调用即使用 `buildRewritePrompt`（`attempt=1`，问题清单写「第 1 轮未通过」）；生成场景首轮用 `buildHumanizePrompt`。
5. **提示词语言**：`language` 缺省使用提供方包默认语言（DeepSeek zh / ChatGPT en），与 `buildHumanizePrompt` 行为一致；`--dry-run` 用同一规则构建，保证预览与真实调用一致。
6. **CLI 退出码映射**：命令内只抛 `CliError(2)` 或原始模型错误；`runCli` 统一映射：检测不达标 / 目标未过 / 准确率不足 → 1；参数 / 文件 / 输入 / 配置错误 → 2；`LlmTimeoutError` / `LlmRequestError` → 3。`rewrite` 文风未达标仍返回 0（返回最后一次结果）。
7. **pnpm 前导 `--` 兼容**：`pnpm raf -- <命令>` 会把 `--` 原样透传给脚本，`runCli` 忽略 argv 开头的 `--`，保证 README / constitution 记录的用法可用；已加测试断言。
8. **CLI 可测试性**：`runCli(argv, io?)` 全部通过 `CliIo` 读写，测试注入内存收集器；`rewrite` 真实调用通过包内测试钩子 `setRewriteClientFactoryForTest` 注入假客户端，从而离线断言退出码 0/3 与输出，不联网；该钩子不从包入口导出。
9. **eval 口径**：AI 检出率 = `label=ai` 中 `verdict !== 'human'`；human 误报率 = `label=human` 中 `verdict !== 'human'`；准确率、AI / human 平均分与 2×3 混淆矩阵；`--provider` 过滤时「缺省 provider 的样本仍参与」，并始终输出按 provider 分组统计；非法语料（JSON / 字段 / label / provider / language / scene / 重复 id）退出码 2 且不 partial 输出。
10. **语料构造**：AI 样本覆盖总结腔、客服腔、书面连接词、否定平行、心理咨询腔、公文腔、宣传腔、旁白、Markdown / emoji、英文 `Certainly` / `delve` / `In conclusion` / `not just…but` / hedging / hype 等；human 样本为自然口语 / 书面文本且经检测器逐条校验不误判。

## Validation

- **Risk Level: S3**（新增两个 package 的公共 API、CLI 用户入口、语料与评测门槛；跨包集成）。

### 检查项与结果

| 检查                            | 命令                                                                                                                | 结果                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 全量测试                        | `pnpm test`                                                                                                         | ✅ **304 passed / 0 failed / 0 skipped**（16 个测试文件）：core 107 + prompts 90 + rewriter 39 + cli 43 + integration 25                                                                                                                                                                                                                                                                   |
| 类型检查（本任务 package）      | `pnpm exec tsc -p packages/rewriter/tsconfig.json --noEmit`、`pnpm exec tsc -p packages/cli/tsconfig.json --noEmit` | ✅ 通过                                                                                                                                                                                                                                                                                                                                                                                    |
| 类型检查（仓库根）              | `pnpm typecheck`                                                                                                    | ✅ **退出码 0**。协调侧已补充根 workspace devDependencies（core / prompts / rewriter / cli）并 `pnpm install`，此前 `examples/` 的 bare import 解析失败已消除；examples 由协调侧负责，本任务未修改。                                                                                                                                                                                       |
| 格式检查（本任务作用域）        | `pnpm exec prettier --check packages/rewriter packages/cli tests`                                                   | ✅ All matched files use Prettier code style                                                                                                                                                                                                                                                                                                                                               |
| 格式检查（仓库根）              | `pnpm format:check`                                                                                                 | ⚠️ **未通过，失败均在本任务写作用域外**：21 个范围外文件待格式化（`AGENTS.md`、`constitution/tech-stack.md`、`docs/`×10、`README*.md`、`specs/`×4、`.ai/prompts/`×2、`examples/`×2、`packages/prompts/src/registry.test.ts`）；本任务写作用域（packages/rewriter、packages/cli、tests/）与本报告执行 `prettier --check` 全部通过。协调 Agent 已确认由其集成阶段统一 `pnpm format` 并复验。 |
| CLI 冒烟 `--help`               | `node packages/cli/src/index.ts --help`                                                                             | ✅ exit 0，列出七个命令与全局选项                                                                                                                                                                                                                                                                                                                                                          |
| CLI 冒烟 `providers`            | `node packages/cli/src/index.ts providers`                                                                          | ✅ exit 0，输出 DeepSeek / ChatGPT 两包元信息、默认模型、环境变量、五场景参数                                                                                                                                                                                                                                                                                                              |
| CLI 冒烟 `lint`                 | 文件：`node packages/cli/src/index.ts lint tests/fixtures/corpus/deepseek.jsonl --json`；stdin human                | ✅ 文件 exit 1（检出 AI 味，JSON 含 results / hits / summary）；stdin human exit 0                                                                                                                                                                                                                                                                                                         |
| CLI 冒烟 `score`                | `node packages/cli/src/index.ts score tests/fixtures/corpus/deepseek.jsonl`                                         | ✅ exit 1（该语料整体不满足单条结构目标），输出指标 + 7 项目标 PASS/FAIL                                                                                                                                                                                                                                                                                                                   |
| CLI 冒烟 `clean`                | `node packages/cli/src/index.ts clean tests/fixtures/corpus/deepseek.jsonl`                                         | ✅ exit 0，输出去装饰后的文本                                                                                                                                                                                                                                                                                                                                                              |
| CLI 冒烟 `prompt`               | `--provider deepseek --scene post --topic 下班`、`--provider chatgpt --json`                                        | ✅ exit 0，system / user / parameters 分段；两提供方语言与参数可区分                                                                                                                                                                                                                                                                                                                       |
| CLI 冒烟 `eval`（三份语料）     | `eval deepseek.jsonl --provider deepseek`、`eval chatgpt.jsonl --provider chatgpt`、`eval benchmark.jsonl`          | ✅ 均 exit 0；准确率 1.0 / AI 检出率 1.0 / human 误报率 0；benchmark 输出 deepseek 与 chatgpt 分组                                                                                                                                                                                                                                                                                         |
| CLI 冒烟 `rewrite --dry-run`    | `rewrite --provider deepseek --dry-run`、`--provider chatgpt --dry-run --json`                                      | ✅ exit 0，不创建客户端、不需要密钥，输出提示词与请求体预览（DeepSeek 含 temperature、ChatGPT 不含）                                                                                                                                                                                                                                                                                       |
| CLI 冒烟 `rewrite` 无密钥       | `printf 你好 \| node packages/cli/src/index.ts rewrite --provider deepseek`                                         | ✅ exit 2，stderr 提示设置 `DEEPSEEK_API_KEY`，不打印密钥、不联网                                                                                                                                                                                                                                                                                                                          |
| CLI 冒烟 `pnpm raf`             | `printf ... \| pnpm raf -- lint`、`pnpm raf -- --version`                                                           | ✅ 兼容 pnpm 透传的前导 `--`，分别 exit 0                                                                                                                                                                                                                                                                                                                                                  |
| 语料门槛（独立脚本 / 集成测试） | `tests/integration/corpus.test.ts` + `eval`                                                                         | ✅ deepseek：AI 12/12 检出、human 0/12 误报；chatgpt：AI 11/11、human 0/11；benchmark：AI 23/23、human 0/23（远超 ≥80% / ≤20% 门槛）                                                                                                                                                                                                                                                       |
| 无网络 / 无密钥                 | 全部测试使用假 `fetchImpl` / 假 `LlmClient`；CLI 测试临时删除 key 环境变量                                          | ✅ 测试无真实网络请求，无真实密钥                                                                                                                                                                                                                                                                                                                                                          |
| 范围检查                        | `git status` / 文件清单                                                                                             | ✅ 仅新增写作用域内文件与 `.ai/prompts/implementation-report-pipeline-cli.md`；未修改 core / prompts / 根配置 / docs 等                                                                                                                                                                                                                                                                    |

### 语料与 eval 指标

| 语料              | 条数 | AI / human | AI 检出率     | human 误报率 | 准确率 | AI 平均分 / human 平均分 |
| ----------------- | ---- | ---------- | ------------- | ------------ | ------ | ------------------------ |
| `deepseek.jsonl`  | 24   | 12 / 12    | 1.00（12/12） | 0.00（0/12） | 1.00   | 87.50 / 0                |
| `chatgpt.jsonl`   | 22   | 11 / 11    | 1.00（11/11） | 0.00（0/11） | 1.00   | 66.18 / 0                |
| `benchmark.jsonl` | 46   | 23 / 23    | 1.00（23/23） | 0.00（0/23） | 1.00   | 77.30 / 0                |

语料 AI 样本覆盖规则（union）：中文 19 类（总结腔、客服腔、书面连接词、否定平行、空转词、伪严谨、升华、导览、Markdown、emoji、旁白、公文、心理、排比、宣传、破折号、元关系、镜像复述、AI 自指）；英文 18 类（助手开场 / 收尾、delve、大词、not just but、not about it、In conclusion、连接词、hedging、排比、破折号、Markdown、复述、鸡汤、hype、As an AI、助手口吻等）。

## Known Limitations

1. **仓库根 `pnpm format:check` 仍待协调侧统一修复**：21 个未格式化文件全部在本任务写作用域外（协调侧文档、其他 Agent 文件、examples）；本任务作用域与报告已通过 Prettier 检查。根 `pnpm typecheck` 已在协调侧补充依赖后恢复通过（退出码 0）。
2. **真实模型 API 未联调**：本次无用户密钥，客户端行为由假 `fetch` / 假客户端覆盖；真实 DeepSeek / ChatGPT 参数支持的最终事实以官方文档为准（代码注释与 `--dry-run` 已提供核对手段）。
3. **语料为手工构造**：AI / human 样本来自规则与调研经验，门槛（80% / 20%）为初始值；检测器在当前语料上准确率 1.0，不代表真实大规模语料上的泛化效果（`docs/evaluation.md` 已注明）。
4. **human 平均分为 0**：当前选用的自然文本未命中任何规则；后续扩充真实语料后平均分分布会更有参考价值。
5. **`eval` 只评检测、不评 lint**：与 Spec / docs 口径一致；场景 lint 只在 `lint` 命令与重写管线中生效。
6. **CLI 不提供全部 core 选项**：如 lint 自定义 `--max-chars`、prompt 自定义 constraints 等未暴露为命令行参数（Spec FR-9 未要求）；如需可后续扩展。

## Remaining Questions

1. 仓库根 `pnpm format:check` 由协调 Agent 在集成阶段执行 `pnpm format` 后复验（已确认，非本任务遗留代码问题）。
2. 语料是否需要在后续阶段加入更多真实模型输出（Phase 2 按真实语料 p90 标定）——当前已满足 AC-2 / AC-9 初始门槛。
3. 真实 DeepSeek / ChatGPT 联调与参数事实核对留待 Phase 2（需用户密钥与费用授权），本次以 `--dry-run` 与假 fetch 覆盖映射行为。
