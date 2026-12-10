# Spec — spec-003 真实模型采样与外部测试集评测

## 背景

spec-001 建立了检测 / 提示词包 / 重写管线 / CLI，spec-002 建立了配置驱动 benchmark 与结果图，但当前评测数据全部为人工构造的标注测试集，缺少**真实模型输出**与**公开测试集**的验证，README 的可信度仍有限。

用户要求：

1. 用真实模型采样（DeepSeek 可经 OpenCode Go / DSH 兼容端点调用；OpenAI 在本环境不可达、无密钥，ChatGPT 暂不采样）；
2. 调研更多公开的 AI 文本检测测试集；
3. 继续测试：在真实采样数据与外部测试集上运行 benchmark，更新结果与文档。

本环境实测：`api.github.com`、`hf-mirror.com`（HuggingFace 镜像）、OpenCode Go 端点可达；`huggingface.co`、`openai.com`、Wikipedia、raw.githubusercontent.com 不可达。OpenCode Go 需要 DSH 归属头（`x-opencode-session` 等）才能路由。

## 目标

1. **真实采样能力**：rewriter 客户端支持自定义请求头；新增一键采样脚本 `pnpm sample:real`，从环境变量读取密钥，按固定话题 × 场景调用真实模型生成标注语料（JSONL），不打印 / 不提交密钥。
2. **真实重写效果评测**：对采样输出运行本项目 `rewriteText` 管线，统计改写前后 AI 腔分数与结构指标，输出报告与结果图，证明「真实模型输出 → 去 AI 味」的实际效果。
3. **真实数据检测评测**：用真实 DeepSeek 输出（AI 类）+ 真实人类文本（HC3 中文人类回答，human 类）组成真实评测集，benchmark 生成 `docs/assets/eval-deepseek-real.svg` 与报告；README 展示真实结果（仅 DeepSeek，ChatGPT 未采样不展示）。
4. **外部测试集调研与接入**：调研 ≥8 个公开 AI 文本检测数据集（HC3、CHEAT、M4、TuringBench、GPT-wiki-intro、RAID、SemEval-2024 Task 8、MGTBench 等），记录语言 / 规模 / 标签 / 许可证 / 获取方式 / 适用性；通过镜像下载 HC3 中文子集样本（CC BY-SA 4.0）并集成为外部测试集（结果进报告 / 文档，不进 README 图表）。
5. **继续测试**：在真实采样集、外部 HC3 集上运行 benchmark，记录指标；所有新脚本有测试；质量门禁全绿；独立验收 PASS。

## 非目标

- 不调用 OpenAI API（环境不可达且无密钥）；ChatGPT 真实采样留待有密钥 / 网络的环境（脚本支持 `--provider chatgpt`，代码路径就绪）。
- 不把 ChatGPT 未采样结果或外部 ChatGPT 语料结果放进 README 图表与结论（外部 HC3 结果只进报告 / 文档）。
- 不下载完整大型数据集（只取受控样本，控制仓库体积）；不做模型训练或检测器蒸馏。
- 不修改 core / prompts 规则与冻结契约；不改变已有 benchmark 语义。

## 当前行为

- 采样：无任何真实模型采样入口；`rewriter` 客户端不支持自定义请求头，无法访问需要归属头的 OpenCode Go 端点。
- 评测：benchmark 仅配置人工构造的 `deepseek.jsonl` 数据集；无真实输出、无外部数据集。
- README 只有人工构造测试集结果。

## 目标行为

### 场景 A：真实模型采样

```bash
# 环境变量提供密钥（不写入仓库）：
#   DEEPSEEK_API_KEY / DEEPSEEK_BASE_URL / DEEPSEEK_MODEL
pnpm sample:real --provider deepseek --count 30 --output tests/fixtures/corpus/real/deepseek-sampled.jsonl \
  --header "x-opencode-session: <uuid>" --header "x-deepseek-harness-session-id: <uuid>" \
  --header "User-Agent: deepseek-harness/<version> (+https://github.com/deepseek-ai/deepseek-harness)"
```

- 读取固定话题库（多场景），逐条调用真实模型生成普通助手风格输出，写入 JSONL（`label: ai`、`provider`、`language`、`scene`、`note` 标注真实采样模型与日期）；
- 缺少密钥 / 配置错误 → exit 2 中文提示；HTTP 错误 → exit 3；
- `--dry-run` 只打印将发送的请求数量与话题，不联网、不需要密钥；
- 任何日志 / 错误不包含密钥。

### 场景 B：真实输出重写效果

```bash
pnpm sample:real --provider deepseek --count 20 --rewrite \
  --output tests/fixtures/corpus/real/deepseek-sampled.jsonl
```

- 对每条采样输出运行本项目 `rewriteText`（同一 provider / scene）；
- 统计改写前后：AI 腔平均分、平均句长、短句率、逗号密度、styleScore、lint 通过率、重写次数；
- 输出 `reports/real-rewrite.json`、`reports/real-rewrite.md`、`docs/assets/eval-real-rewrite.svg`（真实数据，确定性聚合）。

### 场景 C：真实数据 benchmark

```bash
pnpm benchmark
```

- `eval/benchmark.config.json` 增加真实数据集：真实 DeepSeek 采样（ai）+ HC3 中文人类回答（human），生成 `docs/assets/eval-deepseek-real.svg`；
- 增加外部 HC3 数据集（human vs ChatGPT 回答）用于交叉验证，报告写入 `reports/`，不在 README 展示；
- README Evaluation 增加真实结果图与数字（仅 DeepSeek），保留人工构造测试集结果并说明两者定位。

### 场景 D：外部测试集调研

- `docs/research/ai-text-datasets.md`：≥8 个候选数据集，字段：名称 / 语言 / 规模 / 标签 / 许可证 / 获取方式 / 环境可达性 / 与本项目适配度 / 已接入情况；
- `scripts/fetch-hc3.ts`：从镜像（默认 `https://hf-mirror.com`，可配置）下载 HC3 中文子集（medicine / open_qa / finance），按 `--limit` 抽取样本，转换为项目 JSONL + 许可证归属文件；失败时中文报错，不产生 partial 输出。

## 功能需求

- **FR-1 客户端自定义请求头**：`HttpClientOptions` 增加可选 `headers: Record<string, string>`，合并进请求头（不覆盖必填 Authorization / Content-Type 的语义需明确：自定义头优先，允许覆盖 User-Agent 等），有单测与文档说明；供 OpenCode Go / DSH 归属头使用。
- **FR-2 采样脚本**：新增 `scripts/sample-real.ts` 与根脚本 `"sample:real"`；支持 `--provider` / `--count`（1–100）/ `--output` / `--header name:value`（可重复）/ `--rewrite` / `--dry-run` / `--delay-ms` / `--help`；话题库覆盖五种场景（每场景 ≥4 个话题）；输出 JSONL 字段与现有语料兼容；失败退出码 0 / 2 / 3；不打印密钥。
- **FR-3 重写效果评测**：`--rewrite` 对采样结果运行 `rewriteText`，聚合 before / after 指标与样本级明细，输出确定性 JSON / Markdown / SVG（手写，零依赖）；无真实数据时不伪造结果。
- **FR-4 真实评测集组装**：真实采样 ai 样本 + HC3 中文 human 样本组成 `tests/fixtures/corpus/real/deepseek-real-vs-human.jsonl`（等量 / 近似等量，id 唯一、字段合法）；生成方式可复现（文档记录命令与来源）。
- **FR-5 外部数据集调研与接入**：见场景 D；HC3 样本 ≤120 条、仓库体积可控（≤500KB），包含 CC BY-SA 4.0 归属与来源说明文件；转换脚本有测试。
- **FR-6 benchmark 集成**：配置新增真实数据集（出 README 图）与外部 HC3 数据集（仅报告）；产物确定性、可重复生成；既有 deepseek 人工数据集保留。
- **FR-7 README 更新**：Evaluation 增加「真实模型输出」结果图与数字（仅 DeepSeek；注明真实采样模型 / 来源 / 局限）；不出现 ChatGPT 未采样结果；中英一致。
- **FR-8 文档**：`docs/research/ai-text-datasets.md`、`docs/evaluation.md`（真实采样 / 外部集 / 许可证 / 复现命令）、`docs/providers.md`（自定义头 / OpenCode Go 归属头说明）、README；更新 decision-006。
- **FR-9 测试**：headers 合并、采样脚本（假 fetch：成功 / 缺密钥 / HTTP 错误 / dry-run / 计数上限 / 不泄露密钥）、重写效果聚合（假客户端）、HC3 转换（fixture，字段 / 标签 / 许可证文件）、benchmark 新数据集配置；全部不联网。
- **FR-10 真实运行与结果**：实际执行一次真实采样（DeepSeek）与一次 `--rewrite`，提交真实语料与报告 / 图；benchmark 在所有数据集上 exit 0 或如实记录未达标项。

## 边界条件

- 缺少 `DEEPSEEK_API_KEY` / base URL / model：采样脚本 exit 2，中文提示所需环境变量，不发起请求。
- HTTP 4xx / 5xx、超时：exit 3，中文错误，不打印密钥与完整请求体。
- `--count` 超范围 / 非整数：exit 2；`--header` 非法格式：exit 2。
- 输出目录不存在：自动创建；写盘失败：exit 2。
- `--dry-run`：不读密钥、不联网，退出码 0。
- HC3 镜像不可达 / 文件格式变化：转换脚本中文报错、不写 partial 文件；样本数超出源数据：如实截断并提示。
- 真实采样可能受模型随机性影响：语料与报告均提交固定产物，报告记录模型、日期与参数，不承诺再次采样完全一致。
- 外部数据集许可证：必须保留来源与 CC BY-SA 4.0 归属说明，不改变原文；仓库说明使用范围。
- 重写评测中的模型调用失败：记录失败样本数，报告如实标注，不伪造成功。

## 技术约束

- 遵循 `constitution/tech-stack.md`：Node ≥24、TS 7、ESM、零运行时依赖、Vitest；脚本与 CLI 一致使用中文注释 / 错误。
- 采样脚本复用 `@remove-ai-feel/rewriter` 的客户端与 `@remove-ai-feel/core` / `prompts` 的指标与提示词，不另写一套。
- 密钥只从环境变量读取；禁止写入仓库、日志、语料、报告与测试快照。
- 网络访问仅限：OpenCode Go / DeepSeek 兼容端点（真实采样）、`hf-mirror.com`（HC3 样本）、GitHub API（调研）；不访问 OpenAI / HuggingFace 直连。
- 新增语料 / 报告 / 图体积受控（仓库总增量 < 2MB，单个 JSONL < 500KB）。

## 兼容性要求

- 不改变现有 benchmark 配置字段语义与退出码；新增 datasets 追加即可。
- 不改变 core / prompts / 冻结契约；rewriter 新增可选字段向后兼容。
- `tests/integration/corpus.test.ts` 既有断言保持通过；新增语料不破坏现有并集规则（external / real 语料独立目录，不修改原三份语料）。

## 验收标准

- [ ] AC-1：rewriter 客户端支持自定义请求头并有单测；`docs/providers.md` 说明 OpenCode Go / DSH 归属头与安全注意。
- [ ] AC-2：`pnpm sample:real` 脚本可用：`--dry-run` 不联网；假 fetch 测试覆盖成功 / 缺密钥 / HTTP 错误 / 计数上限 / header 解析 / 不泄露密钥；真实运行产出 ≥30 条 DeepSeek 采样语料并提交。
- [ ] AC-3：`--rewrite` 真实运行产出 before / after 报告与图；聚合逻辑有测试；报告记录真实模型、日期、参数与失败数，无伪造。
- [ ] AC-4：`docs/research/ai-text-datasets.md` 覆盖 ≥8 个数据集且含语言 / 规模 / 标签 / 许可证 / 获取与环境可达性；HC3 中文样本（≤120 条）已接入并含 CC BY-SA 4.0 归属文件；转换脚本有测试。
- [ ] AC-5：benchmark 配置含真实数据集与外部 HC3 数据集；`pnpm benchmark` 生成 `reports/`、`docs/assets/eval-deepseek-real.svg` 等产物，两次运行字节一致；结果与 README 数字一致。
- [ ] AC-6：README（中英）含真实 DeepSeek 采样结果图与数字，注明模型 / 来源 / 局限；无 ChatGPT 未采样结果；人工测试集与真实测试集结果定位清晰。
- [ ] AC-7：`pnpm typecheck` / `pnpm test` / `pnpm format:check` / `pnpm check` 全绿，测试数量 ≥ 366（只增不减）；无联网测试、无真实密钥入库。
- [ ] AC-8：docs / decision-006 / AGENTS / tech-stack 相关文档同步；真实语料与外部数据的来源、许可证与复现命令可追溯。
- [ ] AC-9：独立验收 Agent 按 AC-1 ~ AC-8 复验 PASS（含真实采样语料真实性、密钥安全、README 与产物一致性、外部数据归属）。

## 待确认问题

- 无阻塞。按用户授权自行决策：真实采样使用本机可用的 OpenCode Go 端点（DeepSeek 模型）与环境变量密钥，不写入仓库；ChatGPT 未采样不展示；外部数据集仅接入小样本 HC3 并保留归属；真实采样与重写调用会产生少量 token 成本（本环境计费为 0 / 额度内），采样数量控制在 ≤30 条 + ≤20 条重写。
