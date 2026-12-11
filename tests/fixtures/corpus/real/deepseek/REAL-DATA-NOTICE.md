# 真实评测数据归属与使用说明（REAL-DATA-NOTICE）

本目录（`tests/fixtures/corpus/real/deepseek/`）只存放 **DeepSeek 专属真实数据**，均为 **2026-12-10 / 2026-12-11 的时间点快照**，不承诺重新采样后完全一致。按 decision-007 的提供方隔离规则：

- DeepSeek 生成文本只进入本目录及其数据集；
- ChatGPT / HC3 语料已移至 `../../external/chatgpt/`，**不参与**本目录的真实评测集；
- 通用人类文本放在 `../../generic/human.jsonl`，可跨提供方共用，并在样本 `note` 显式标注。

| 文件                                         | 内容                                                                     | 用途                                                |
| -------------------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------- |
| `deepseek-sampled.jsonl`                     | 30 条真实 DeepSeek 采样（`label: ai`）                                   | 平衡评测集 `deepseek-real` 的 AI 半                 |
| `deepseek-sampled-large.jsonl`               | 100 条真实 DeepSeek 采样（`label: ai`，独立快照，五场景各 20）           | 大样本评测集 `deepseek-real-large` 的 AI 半         |
| `deepseek-sampled-rewrite.jsonl`             | 20 条真实 DeepSeek 采样（`label: ai`，仅重写前样本）                     | `reports/real-rewrite.*` 的重写评估输入             |
| `deepseek-en-sampled.jsonl`                  | 32 条真实 DeepSeek 英文采样（`label: ai`，五场景）                       | `STYLE_PROFILES.deepseek.englishBaseline`（只记录） |
| `deepseek-real-vs-generic-human.jsonl`       | 平衡评测集：30 条真实 DeepSeek 采样（ai）+ 30 条通用人类文本（human）    | benchmark `deepseek-real`（gate true）              |
| `deepseek-real-large-vs-generic-human.jsonl` | 大样本评测集：100 条真实 DeepSeek 采样（ai）+ 30 条通用人类文本（human） | benchmark `deepseek-real-large`（gate false）       |
| `REAL-DATA-NOTICE.md`                        | 本说明                                                                   | 来源、许可证与样本质量披露                          |

## 来源

### DeepSeek 采样（`deepseek-sampled*.jsonl`）

- 生成方式：`scripts/sample-real.ts`（根脚本 `pnpm sample:real`）经 OpenCode Go / DSH 兼容端点**真实调用** DeepSeek，不使用任何预制文本。
- 两个独立快照：
  - 30 条基线：`pnpm sample:real --provider deepseek --count 30` → `deepseek-sampled.jsonl`；
  - 100 条大样本：`pnpm sample:real --provider deepseek --count 100 --output tests/fixtures/corpus/real/deepseek/deepseek-sampled-large.jsonl` → `deepseek-sampled-large.jsonl`（chat / post / reply / long-form / thought 各 20 条；id 前缀与基线相同，但两文件独立、各自文件内唯一）。
- 模型 / 日期：`deepseek-v4.1-flash` / `2026-12-10`；语料 `note` 为 `real model sampling · deepseek-v4.1-flash · 2026-12-10`。
- 采样提示：普通助手系统提示「你是一个乐于助人的 AI 助手。」，**不注入**本项目的去 AI 味契约，用于采集模型默认风格；`temperature` 1.0；`max_tokens` 按场景（chat / post / reply 200、long-form 1600、thought 150）。
- 安全：密钥只从环境变量读取，不写入语料 / 报告 / 日志；自定义请求头只记录名称（`reports/real-rewrite.json` 的 `source.samplingParameters.headers`），不含会话值。
- 复现：采样 / 重写命令见 [`reports/real-rewrite.md`](../../../../../reports/real-rewrite.md)、[`docs/providers.md`](../../../../../docs/providers.md)；历史报告的产物重建命令见 [`docs/evaluation.md`](../../../../../docs/evaluation.md)。

### DeepSeek 英文采样（`deepseek-en-sampled.jsonl`）

- 生成方式：与中文采样同一真实调用链路（普通助手系统提示、不注入去 AI 味契约），采集 `deepseek-v4.1-flash` 的默认英文风格；共 32 条，覆盖 chat / post / reply / long-form / thought 五场景。
- 模型 / 日期：`deepseek-v4.1-flash` / `2026-12-11`；语料 `note` 为 `real model sampling · deepseek-v4.1-flash · 2026-12-11 · English`。
- 用途：只用于 core `STYLE_PROFILES.deepseek.englishBaseline` 的**记录性基线**（平均句长 7.99875 词、短句率 35.603125%、逗号 68.0903125/千词、问句率 1.5625%、语气词 0、角色相似度 0 为未测量占位）；不参与 `styleScore` / 检测阈值，也不进入 benchmark 评测集。
- 限制：样本量 32 条，是时间点快照；英文默认输出短句比例高（35.6% vs 通用目标 ≥10%），不能直接当作质量目标；角色两两相似度未测量；重新采样会有波动。

### 通用人类文本（真实评测集的 human 半）

- 来源：`tests/fixtures/corpus/generic/human.jsonl`，从项目人工标注语料 `tests/fixtures/corpus/deepseek.jsonl` 的 30 条 human 样本抽取并重新编号（`generic-human-001…030`）。
- 性质：**人工撰写、与具体模型无关**，不含任何 DeepSeek / ChatGPT 生成内容；`note` 统一以 `generic human · from curated corpus` 开头并保留原标注说明。
- 许可：项目自有标注语料（仓库 MIT 许可），不继承 HC3 的 CC BY-NC / CC BY-SA 条款。
- 组装（平衡）：`node scripts/build-real-benchmark.ts`，默认读取 `tests/fixtures/corpus/real/deepseek/deepseek-sampled.jsonl` + `tests/fixtures/corpus/generic/human.jsonl`，输出 `tests/fixtures/corpus/real/deepseek/deepseek-real-vs-generic-human.jsonl`（30 AI + 30 human；`--ai-limit` 缺省等于 `--human-limit`）。
- 组装（大样本）：`node scripts/build-real-benchmark.ts --sampled tests/fixtures/corpus/real/deepseek/deepseek-sampled-large.jsonl --human tests/fixtures/corpus/generic/human.jsonl --ai-limit 100 --output tests/fixtures/corpus/real/deepseek/deepseek-real-large-vs-generic-human.jsonl`，输出 100 AI + 30 human（report-only；human 仍为同一批 30 条 generic 文本，不扩充、不混入 HC3）。
- 字段映射：human 正文、`language`、`scene` 与 generic 源一致；`provider` 置为 `deepseek` **仅表示按 deepseek 画像评测**，不代表文本由 DeepSeek 生成；`note` 追加 `evaluated with deepseek profile`，id 沿用 `generic-human-001…030`。
- 不使用 HC3：本评测集不再包含 HC3 中文人类回答；HC3 仅用于 ChatGPT 外部测试集（`../../external/chatgpt/`），见 [`HC3-NOTICE.md`](../../external/chatgpt/HC3-NOTICE.md)。

## 修改说明（衍生作品）

1. **采样文本未改写**：DeepSeek 输出为本项目真实调用结果，除去除首尾空白外未做改写、清洗或人工润色。
2. **通用人类文本未改写**：只做复制、重新编号与 note 标注，不改变正文。
3. **评测集重新编号（human 半）**：沿用 generic 的 `generic-human-001…030`；`note` 追加 `evaluated with deepseek profile`，保留 `generic human` 来源说明。两个评测集各自独立，id 在文件内唯一。
4. **确定性**：组装脚本同一输入两次运行字节一致；失败时退出码 2 且不写 partial 文件。

## 已知样本质量问题（时间点快照，未重新采样）

- **30 条基线极短样本**：`real-deepseek-chat-03` 正文只有 1 个字符（「哎」）。
- **100 条大样本极短样本**：`real-deepseek-thought-07` 正文仅 5 个字符（「这张照片里」），是句子中途截断的真实输出。
- **截断样本**：部分短输出在句子中途结束，例如基线 `real-deepseek-post-01` 结尾「从纸箱堆里刨」、`real-deepseek-post-02`「从手忙脚乱」、`real-deepseek-post-03`「滴答、滴」、`real-deepseek-post-06`「#今日份」、`real-deepseek-thought-02`「我忍不住」；大样本也存在类似截断。
- **长度上限**：long-form 输出基线 796–1,605 字、大样本 828–1,571 字，接近按场景 1600 `max_tokens` 上限；其结尾多落在句号处，**无法仅凭文本判断是否被长度上限截断**。
- **对指标的影响**：上述样本是真实模型输出（非伪造），短输出 / 极短文本会降低真实评测集的 AI 检出率（当前 `deepseek-real` recall 7/30 = 23.33%；`deepseek-real-large` recall 16/100 = 16.00%）。处理方式是保留快照并在 [`docs/evaluation.md`](../../../../../docs/evaluation.md) 披露，而不是重新采样替换已评测基线。
- **类不平衡**：大样本集为 100 AI + 30 human，accuracy 受比例影响，只用于参考；质量解读以 recall / FPR 为主。
- **不承诺稳定**：真实采样有随机性；重新采样会得到不同文本，指标可能波动。

## 使用范围

- 仅用于 remove-ai-feel 项目的检测 / 重写评测与回归，不作为「真实世界 AI 文本分布」的统计结论。
- DeepSeek 采样文本（含 100 条大样本）是本项目真实调用产生的模型输出，本说明不构成对该输出可再许可的声明；第三方再使用前请自行确认适用条款。
- 通用人类文本为项目自有标注语料，随仓库 MIT 许可使用；HC3 数据不在本目录，相关许可证见 `../../external/chatgpt/HC3-NOTICE.md`。
