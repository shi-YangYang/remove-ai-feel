# 评测 — 语料、指标与目标

评测服务于一个目标：**让 AI 输出读起来不像 AI**。因此：

1. **主评测**是改写效果——真实 AI 文本改写前后是否更像人、是否保住信息；
2. **辅助评测**是规则检测器对 AI 腔表面特征的自查，不代表通用 AIGC 检测能力。

所有离线评测基于确定性指标与标注语料，可复现、零 token；需要真实模型的改写评测单独标注 token 成本。

## 语料格式（JSONL）

每行一个 JSON 对象：

```json
{
  "id": "zh-ai-001",
  "text": "总的来说，这是一段充满温度的对话，希望对你有所帮助。",
  "label": "ai",
  "provider": "deepseek",
  "language": "zh",
  "scene": "chat",
  "note": "总结腔 + 客服腔"
}
```

| 字段       | 必填 | 说明                                                |
| ---------- | ---- | --------------------------------------------------- |
| `id`       | 是   | 唯一标识（建议 `<provider>-<label>-<序号>`）        |
| `text`     | 是   | 非空文本                                            |
| `label`    | 是   | `ai`（明显 AI 味）或 `human`（人类写法）            |
| `provider` | 否   | `deepseek` / `chatgpt`；评测过滤与分组用            |
| `language` | 否   | `zh` / `en` / `mixed`；缺省由检测器判定             |
| `scene`    | 否   | `chat` / `post` / `reply` / `long-form` / `thought` |
| `note`     | 否   | 标注说明（不参与计算）                              |

语料位置（按提供方隔离，decision-007）：

```text
tests/fixtures/corpus/
├── deepseek.jsonl     # 中文为主，deepseek 场景（人工构造规则覆盖集）
├── chatgpt.jsonl      # 英文为主（含中文样本），chatgpt 场景（人工构造）
├── benchmark.jsonl    # 人工语料并集，id 唯一，用于综合评测
├── generic/           # 通用人类文本（与模型无关，可跨提供方共用）
│   └── human.jsonl    # 30 条人工撰写文本（无任何模型生成内容，来自人工标注语料 human 半）
├── real/              # 真实模型采样（提供方专属目录）
│   └── deepseek/      # 只放 DeepSeek 生成文本
│       ├── deepseek-sampled.jsonl                  # 真实 DeepSeek 采样（30 条，普通助手风格）
│       ├── deepseek-sampled-large.jsonl            # 真实 DeepSeek 采样（100 条独立快照，五场景各 20）
│       ├── deepseek-sampled-rewrite.jsonl          # 20 条又一采样快照（仅重写前样本；改写结果只存 reports/real-rewrite.*）
│       ├── deepseek-real-vs-generic-human.jsonl    # 平衡真实评测集：30 AI + 30 generic human（gate）
│       ├── deepseek-real-large-vs-generic-human.jsonl # 大样本真实评测集：100 AI + 30 generic human（report-only）
│       └── REAL-DATA-NOTICE.md                     # DeepSeek 采样来源、generic human 说明与样本质量披露
└── external/          # 外部公开数据集样本（提供方专属目录）
    └── chatgpt/       # HC3 属于 ChatGPT 对比语料，只服务 chatgpt-hc3
        ├── hc3-zh-sample.jsonl                     # HC3 中文样本（60 human + 60 ChatGPT 回答）
        └── HC3-NOTICE.md                           # HC3 来源、逐子集许可证与修改说明
```

**分类规则**（decision-007）：

- **生成文本按提供方隔离**：DeepSeek 生成文本只进入 `real/deepseek/` 与 `deepseek-*` 数据集；ChatGPT 生成文本只进入 `external/chatgpt/` 与 `chatgpt-*` 数据集。两者不得交叉充当 AI 类样本。
- **通用人类文本可共用**：`generic/human.jsonl` 为人工撰写、与模型无关的文本；用于 DeepSeek 真实评测集时，`provider` 置为 `deepseek` 仅表示评测画像，`note` 保留 `generic human` 来源标注。
- **不拆 HC3 human 半**：HC3 的 human 与 ChatGPT 回答同属一个对比语料，整体留在 `external/chatgpt/`；DeepSeek 真实评测集不使用 HC3 human。

`benchmark` 配置中的数据集（人工 `deepseek.jsonl`、平衡真实集 `real/deepseek/deepseek-real-vs-generic-human.jsonl`、大样本真实集 `real/deepseek/deepseek-real-large-vs-generic-human.jsonl` 与外部 `external/chatgpt/hc3-zh-sample.jsonl`）的条数、AI / human 比例与实测指标以
[`reports/benchmark.md`](../reports/benchmark.md) / [`reports/benchmark.json`](../reports/benchmark.json)
为准（产物随语料 / 规则更新重新生成，不在此处写死数字）。`chatgpt.jsonl` 与 `benchmark.jsonl` 的检测结果可用
`pnpm raf -- eval <corpus.jsonl>` 复跑。人工语料为手工构造，结果不代表真实大规模语料的泛化能力；真实 / 外部语料的定位见下文「真实数据与外部数据集」。

新增语料要求：AI 类应覆盖常见规则（总结腔、客服腔、书面连接词、否定平行、英文助手套话等）；human 类应为自然口语 / 书面文本，不能故意写成 AI 腔。避免主观争议过大的样本，标注理由写入 `note`。新增真实 / 外部语料时按 decision-007 放入对应提供方目录：DeepSeek 生成文本进 `real/deepseek/`，ChatGPT 生成文本进 `external/chatgpt/`，通用人类文本进 `generic/`，不得交叉混用。

## 命令

```bash
# 综合评测
pnpm raf -- eval tests/fixtures/corpus/benchmark.jsonl

# 按提供方过滤
pnpm raf -- eval tests/fixtures/corpus/deepseek.jsonl --provider deepseek
pnpm raf -- eval tests/fixtures/corpus/chatgpt.jsonl --provider chatgpt

# 机器可读输出 / 调整准确率门槛
pnpm raf -- eval tests/fixtures/corpus/benchmark.jsonl --json
pnpm raf -- eval tests/fixtures/corpus/benchmark.jsonl --min-accuracy 0.85
```

参数：

| 参数             | 默认   | 说明                                                                             |
| ---------------- | ------ | -------------------------------------------------------------------------------- |
| `<corpus.jsonl>` | 必填   | 语料路径                                                                         |
| `--provider`     | 不过滤 | 只评测指定提供方的样本（按样本 `provider` 字段过滤；缺省 provider 的样本仍参与） |
| `--min-accuracy` | `0.8`  | 准确率门槛，低于该值退出码 1                                                     |
| `--json`         | 关闭   | 输出 JSON，便于 CI / 脚本消费                                                    |

退出码：0 = 达到门槛；1 = 未达到；2 = 参数 / 语料错误（非法 JSON、缺字段、label / provider 非法、文件不存在）。

## benchmark：配置驱动的一键评测

`eval` 适合单份语料的快速检查；需要**可复现、带产物与结果图**的评测时使用 `benchmark`：

```bash
pnpm benchmark
# 等价于 node packages/cli/src/index.ts benchmark --config eval/benchmark.config.json
```

### 配置格式

`eval/benchmark.config.json`（相对路径以**配置文件所在目录**为基准解析，绝对路径原样使用）：

```json
{
  "title": "remove-ai-feel detection benchmark",
  "datasets": [
    {
      "id": "deepseek-zh",
      "name": "DeepSeek 中文标注测试集",
      "corpus": "../tests/fixtures/corpus/deepseek.jsonl",
      "provider": "deepseek",
      "gate": true,
      "chart": "../docs/assets/eval-deepseek.svg",
      "thresholds": { "minAccuracy": 0.85, "minRecall": 0.8, "maxFalsePositiveRate": 0.2 }
    },
    {
      "id": "deepseek-real",
      "name": "DeepSeek 真实采样（AI） vs 通用人类文本",
      "corpus": "../tests/fixtures/corpus/real/deepseek/deepseek-real-vs-generic-human.jsonl",
      "provider": "deepseek",
      "gate": true,
      "chart": "../docs/assets/eval-deepseek-real.svg",
      "thresholds": { "minAccuracy": 0.55, "minRecall": 0.2, "maxFalsePositiveRate": 0.1 }
    },
    {
      "id": "chatgpt-hc3",
      "name": "HC3 中文外部测试集（ChatGPT 回答 vs human）",
      "corpus": "../tests/fixtures/corpus/external/chatgpt/hc3-zh-sample.jsonl",
      "provider": "chatgpt",
      "gate": false
    }
  ],
  "outputs": {
    "json": "../reports/benchmark.json",
    "markdown": "../reports/benchmark.md"
  }
}
```

| 字段                    | 必填 | 说明                                                                            |
| ----------------------- | ---- | ------------------------------------------------------------------------------- |
| `title`                 | 是   | 基准标题（写入 JSON / Markdown / SVG）                                          |
| `datasets[].id`         | 是   | 数据集稳定 id（唯一，报告与图表引用）                                           |
| `datasets[].name`       | 是   | 数据集展示名                                                                    |
| `datasets[].corpus`     | 是   | JSONL 语料路径（格式见上）                                                      |
| `datasets[].provider`   | 是   | `deepseek` / `chatgpt`；样本自带 `provider` 时以样本为准                        |
| `datasets[].gate`       | 否   | 是否参与总体判定与退出码；缺省 `true`，`false` 为 report-only                   |
| `datasets[].chart`      | 否   | SVG 结果图输出路径；缺省不出图（report-only 数据集也可出图）                    |
| `datasets[].thresholds` | 否   | 覆盖阈值（`minAccuracy` / `minRecall` / `maxFalsePositiveRate`，均在 0–1 之间） |
| `outputs.json`          | 是   | JSON 报告输出路径                                                               |
| `outputs.markdown`      | 是   | Markdown 摘要输出路径                                                           |

默认阈值：`minAccuracy 0.85`、`minRecall 0.8`、`maxFalsePositiveRate 0.2`。配置严格校验：未知字段、缺必填项、类型 / 范围非法、重复 id、非法 provider / gate 都会以中文错误退出（退出码 2）。

### gate：门槛数据集与 report-only

- `gate: true`（缺省）：参与**总体 `passed` 与命令退出码**，其阈值是回归保护线（防止指标退化），不单独等同于质量目标。
- `gate: false`：**report-only**。仍会逐条评测并写入 `reports/benchmark.json` / `reports/benchmark.md`（如配置 `chart` 则照常出图，图上标注 `report-only（不参与总体判定）`），但不影响总体 `passed` 与退出码；JSON 中每个数据集带 `gate` / `reportOnly` 字段，CLI 摘要标注 `[gate]` / `[report-only]`。用于外部数据集交叉验证与限制记录，不对外作为质量结论。
- 若全部数据集都是 report-only，总体判定视为通过（退出码 0），报告明确标注「没有 gate 数据集」。

### 产物

- `reports/benchmark.json`：完整指标（五项指标、混淆矩阵、平均分、10 桶分数分布、按 scene / language 分组、阈值与 PASS/FAIL、每个数据集的 `gate` / `reportOnly`）；
- `reports/benchmark.md`：摘要表（含「用途」列）+ 数据集说明 + 指标 + 混淆矩阵 + 分组 + 阈值判定；
- `docs/assets/eval-deepseek.svg`：人工标注测试集结果图；
- `docs/assets/eval-deepseek-real.svg`：真实评测集结果图；
- 手写 SVG 均包含数据集规模、五项指标条形、2×3 混淆矩阵、AI vs human 分数分布与生成命令脚注。

产物确定性：不含时间戳、随机数或运行环境绝对路径，同一输入两次运行字节一致；JSON / Markdown 同时保持 Prettier 可校验格式，可作为长期回归基线提交仓库。

### 命令与退出码

```bash
pnpm benchmark                                             # 一键评测（默认配置）
pnpm raf -- benchmark --config eval/benchmark.config.json   # 等价 CLI 用法
pnpm raf -- benchmark --config my.config.json --json        # 输出 JSON 报告到 stdout
```

退出码：0 = 全部 **gate** 数据集达标；1 = 存在 gate 数据集未达标（产物仍写出）；2 = 配置 / 语料 / 写出错误（不写 partial 产物）。report-only 数据集不参与退出码。图表只对配置了 `chart` 的数据集生成。

### 加入自己的测试集

1. 按「语料格式」准备 JSONL（`id` / `text` / `label` 必填，`provider` / `language` / `scene` / `note` 可选）。
2. 在 `eval/benchmark.config.json` 的 `datasets[]` 增加一项，填 `id` / `name` / `corpus` / `provider`，可选 `gate`（缺省 true；外部交叉验证集用 false）、`chart` 与 `thresholds`。
3. 运行 `pnpm benchmark`；未达标时按报告中的混淆矩阵与分组定位样本，调整语料或规则后重跑。**不要为了通过而修改阈值或伪造语料。**

## 自采样输出验证与外部测试集

**自采样输出不是测试集 / 训练集**：`real/deepseek/` 下的 30 / 100 条是项目自己调用模型得到的输出快照，只能用于「真实输出验证」与回归对照；不能当作开源社区测试集，也不能外推为真实世界分布。

**C-ReD 是外部真实测试集**：ACL 2026 Findings 的中文 AI 文本检测基准，包含 DeepSeek-V3/R1、ChatGPT、Qwen 等生成文本与人类文本。我们用它做两件事：

- **改写评测**（主目标）：取 20 条 DeepSeek-V3 文本，改写前后对比 AI 腔分数、句长、短句占比、长度保留与 bigram 重合；人类同题文本作为参考。
- **检测对照**（辅助）：规则检测器在 C-ReD 五个领域 10,982 条 AI / 10,997 条 human 上几乎不命中，说明它不是通用 AIGC 检测器。

结果、方法与许可证说明见 [`docs/research/cred-rewrite-eval.md`](research/cred-rewrite-eval.md)。C-ReD 仓库没有显式 LICENSE，原始文本不进入本仓库；本仓库只保留聚合结果与引用。

### C-ReD 真实文本改写结果（50 条五领域，2026-12-11 快照）

| 指标               |      全部 50 条 | 有 AI 腔子集（17 条） | 人类同题参考 |
| ------------------ | --------------: | --------------------: | -----------: |
| AI 腔平均分        | 2.48 → **1.64** |       7.18 → **4.41** |            — |
| 下降 / 原样 / 变差 |     10 / 38 / 2 |            10 / 7 / 0 |            — |
| 平均句长（字）     |     35.4 → 31.9 |                     — |         41.7 |
| 短句占比           |     0.6% → 1.7% |                     — |         1.6% |
| 长度保留率         |           94.6% |                   89% |            — |
| bigram 重合率      |           82.2% |                   60% |            — |

26/50 条输入本身 AI 腔分数 ≤ 2 且无 lint 问题，直接跳过（零模型调用）；7 条改写触发保真修复（长度 < 75% 或 bigram < 30%）；2 条短新闻变差（0→2/3）。有 AI 腔子集 10 条下降、7 条原样、0 条变差。端点输出有随机性，单轮数字不是稳定承诺。

### 自采样平衡回归集（`deepseek-real`，gate true，出图）

- 名称：**DeepSeek 真实采样（AI） vs 通用人类文本**。
- 组成：`tests/fixtures/corpus/real/deepseek/deepseek-real-vs-generic-human.jsonl` = **30 条真实 DeepSeek 采样输出（ai）** + **30 条通用人类文本（human）**，id 唯一、字段合法；DeepSeek 采样来源、样本质量问题与许可证说明见 [`REAL-DATA-NOTICE.md`](../tests/fixtures/corpus/real/deepseek/REAL-DATA-NOTICE.md)，通用人类文本来源见 [`generic/human.jsonl`](../tests/fixtures/corpus/generic/human.jsonl)。**不再使用 HC3 human**，避免提供方语料混用（decision-007）。
- 组装（可复现）：`node scripts/build-real-benchmark.ts` 默认读取 `real/deepseek/deepseek-sampled.jsonl` 与 `generic/human.jsonl`，取前 30 条 `label: ai` 与 30 条 `label: human` 组装；AI 半字段与采样 note 原样保留，human 半 `provider` 置为 `deepseek`（评测画像）、`note` 保留 `generic human · from curated corpus` 并追加 `evaluated with deepseek profile`，human id 为 `generic-human-001…030`。脚本确定性输出，失败退出码 2 且不写 partial 文件；默认参数生成的文件与仓库现有语料字节一致。
- 采样信息：模型 `deepseek-v4.1-flash`，采样日期 2026-12-10，覆盖 chat / post / reply / long-form / thought 五种场景；采样脚本与复现命令见 `scripts/sample-real.ts`、`docs/providers.md`；真实采样参数（temperature、按场景 max_tokens、普通助手系统提示、请求间隔与请求头名称）记录在 [`reports/real-rewrite.json`](../reports/real-rewrite.json) 的 `source.samplingParameters`。真实采样有随机性，语料与报告为固定时间点快照，不承诺重新采样完全一致。
- 定位：**真实数据回归基线**（防止指标退化），不是质量目标，也不代表检测器在任意真实语料上的上限。阈值刻意低于人工测试集：`minAccuracy 0.55` / `minRecall 0.2` / `maxFalsePositiveRate 0.1`。
- 当前实测（`pnpm benchmark`）：accuracy 0.6167、recall 0.2333、FPR 0；即模型日常闲聊 / 动态类输出大多未被规则判为 AI 腔（对通用人类文本零误报）。这暴露了规则检测器对真实随意输出的保守性，作为后续规则迭代的对照基线，不粉饰为高质量结论。

### 自采样大样本回归集（`deepseek-real-large`，gate false，report-only，不出图）

- 组成：`tests/fixtures/corpus/real/deepseek/deepseek-real-large-vs-generic-human.jsonl` = **100 条真实 DeepSeek 采样输出（ai，独立快照）** + **30 条通用人类文本（human）**，共 130 条，id 唯一、provider 统一为 `deepseek`（human 仅表示评测画像）。
- 来源：100 条来自 `real/deepseek/deepseek-sampled-large.jsonl`（`pnpm sample:real --provider deepseek --count 100 --output tests/fixtures/corpus/real/deepseek/deepseek-sampled-large.jsonl`，普通助手提示、不注入文风契约，五场景各 20 条，2026-12-10 快照）；human 仍为 `generic/human.jsonl` 的 30 条，**不引入 HC3 / ChatGPT 数据**。采样参数、极短 / 截断样本与快照声明见 [`REAL-DATA-NOTICE.md`](../tests/fixtures/corpus/real/deepseek/REAL-DATA-NOTICE.md)。
- 组装（可复现）：AI 与 human 条数分别由 `--ai-limit` / `--human-limit` 控制；默认两者相等（保持既有 30 + 30），大样本显式使用：
  ```bash
  node scripts/build-real-benchmark.ts \
    --sampled tests/fixtures/corpus/real/deepseek/deepseek-sampled-large.jsonl \
    --ai-limit 100 \
    --output tests/fixtures/corpus/real/deepseek/deepseek-real-large-vs-generic-human.jsonl
  ```
  输出确定性、失败不写 partial 文件；同输入重复运行字节一致。
- 类不平衡：AI:human = **100:30**。**accuracy（35.38%）受不平衡与 human 侧全部判对影响，不作为质量目标**；应主要看 recall / FPR 与混淆矩阵。该数据集 `gate: false`，不参与总体判定与退出码。
- 当前实测（`pnpm benchmark`）：**recall 0.1600（16/100：11 条 mild + 5 条 ai 检出）**、**FPR 0（0/30）**、accuracy 0.3538、精确率 1、F1 0.2759；平均分 AI 10.50 / human 1.67。与 30 条基线（recall 23.33%）同属「规则检测器对真实随意输出偏保守」的结论，不宣称大样本带来了质量提升。
- 定位：扩大 DeepSeek 真实样本量以收窄 recall 的抽样误差；report-only 避免不平衡 accuracy 触发 gate，同时保留 `deepseek-real` 的平衡回归基线（decision-008）。

### 真实重写报告（`reports/real-rewrite.*`）

- 产物：[`reports/real-rewrite.json`](../reports/real-rewrite.json)、[`reports/real-rewrite.md`](../reports/real-rewrite.md)、`docs/assets/eval-real-rewrite.svg`；对 `real/deepseek/deepseek-sampled-rewrite.jsonl` 的 20 条真实采样逐条运行 `rewriteText`，统计改写前后 AI 腔平均分、结构指标、文风评分、lint 通过率、重写次数与失败数。**该报告是 2026-12-10 提示词修复前的历史快照（16 成功 / 4 条空输出失败）**；之后已修复分隔符、空输出重试与原样返回重试，最新真实文本结果以 C-ReD 评测为准。
- 报告来源：真实模型 / 日期 / 采样标注 / 提示词包版本，以及 `source.samplingParameters`（temperature、按场景 max_tokens、系统提示、请求间隔、自定义请求头名称、计划条数、参数记录方式）。复现命令由报告记录的参数生成（`--output` 指向 `deepseek-sampled-rewrite.jsonl`），**重新运行会重新采样并覆盖该快照**，需保留时先备份或用 `--output` 指向临时路径。
- 重建历史报告（不重新调用模型）：`node scripts/rebuild-real-rewrite.ts --delay-ms 200 --header-name x-opencode-session --header-name x-deepseek-harness-session-id --header-name User-Agent`。该命令只补录采样参数并重渲染 JSON / Markdown / SVG，汇总数字与样本明细保持不变。

### 外部 HC3 样本（`chatgpt-hc3`，gate false，report-only，不出图）

- 组成：`tests/fixtures/corpus/external/chatgpt/hc3-zh-sample.jsonl` = 120 条（60 human + 60 ChatGPT 回答），来自 HC3-Chinese 的 medicine / open_qa 前 30 行抽样；详情与逐子集许可证见 [`HC3-NOTICE.md`](../tests/fixtures/corpus/external/chatgpt/HC3-NOTICE.md)（medicine 源数据 CC BY-NC 4.0；open_qa 按 CC BY-SA 4.0）。
- 提供方隔离：HC3 属 ChatGPT 对比语料，human 与 ChatGPT 回答一起留在 `external/chatgpt/`，只用于本数据集；**不把 human 半边拆给 DeepSeek 真实评测集**（decision-007）。
- 用途：外部域交叉验证与限制记录，**不进 README 图表与质量结论**；该集里的 AI 类为外部 ChatGPT 语料，不代表本项目对 ChatGPT 的实测。
- 当前实测：accuracy 0.5、recall 0、FPR 0（规则型检测器在该医疗 / 开放问答域几乎不命中），与人工 / 真实评测集形成对照，说明当前规则覆盖面有限，不能外推为通用 AI 文本检测能力。

上述数字是检测器与语料版本相关的快照；更新规则或语料后执行 `pnpm benchmark` 重新生成，不作为固定承诺。外部样本仅用于仓库内交叉验证，转载 / 再分发请遵守 `HC3-NOTICE.md` 的许可证要求。

## 指标定义

对语料逐条运行 `detectAiFlavor`（按样本 `provider` 选择阈值，缺省 deepseek），得到 `verdict: human | mild | ai`：

- **AI 类检出率（recall）** = `label=ai` 中 `verdict !== 'human'` 的比例（mild 或 ai 都算检出）。
- **人类类误报率（false positive rate）** = `label=human` 中被判为 `mild` 或 `ai` 的比例。
- **准确率（accuracy）** = `(AI 类正确检出数 + human 类正确判 human 数) / 总数`。
- **精确率（precision）** = `(判为 mild/ai 的样本中真实 label=ai 的数量) / (全部判为 mild/ai 的样本数)`。
- **F1** = precision 与 recall 的调和平均（两者任一为 0 时 F1 为 0）。
- **平均分**：分别给出 AI 类与 human 类的平均 `score`（0–100），用于观察区分度。
- **混淆矩阵**：label × verdict 的计数表（2×3）。`benchmark` 额外输出 10 桶分数分布（0–9 … 90–100）与按 `scene` / `language` 分组的 accuracy / recall / FPR；未标注 scene 归入「未标注」，未标注 language 使用检测器判定语言。

CLI 的 `eval` 输出 recall / FPR / accuracy / AI 与 human 平均分及 2×3 混淆矩阵；precision、F1、分数分布、按 scene / language 分组与阈值判定由 `benchmark` 输出。集成测试 `tests/integration/corpus.test.ts` 断言 fixtures 的 AI 检出率 ≥ 80%、human 误报率 ≤ 20%（初始门槛，随语料扩充可提高）。

## 结构指标与目标对照

`lint` / `score` 与生成管线共用 `structureMetrics` 与 `STYLE_PROFILES`：

| 指标            | 中文口径                      | 英文口径             |
| --------------- | ----------------------------- | -------------------- |
| 平均句长        | 可见汉字 / 句                 | 词 / 句              |
| 短句占比        | ≤6 字句子 / 全部句子          | ≤5 词句子 / 全部句子 |
| 逗号密度        | 每千汉字                      | 每千词               |
| 句号密度        | 每千汉字                      | 每千词               |
| 问句率          | 以 ？ 结尾的句子占比          | 以 ? 结尾的句子占比  |
| 语气词密度      | 每千汉字                      | 不适用（0）          |
| 破折号密度      | 每千字符                      | 每千字符             |
| 列表 / 加粗占比 | 行数 / 文本行数；加粗标记占比 | 同左                 |

目标值（`STYLE_PROFILES` / `englishTargets`）：

| 项目              | deepseek 中文 | chatgpt 英文 |
| ----------------- | ------------- | ------------ |
| 平均句长          | ≤18 字        | ≤22 词       |
| 短句占比          | ≥10%          | ≥10%         |
| 逗号密度          | ≤70/千字      | ≤80/千词     |
| 问句率            | ≥3%           | ≥2%          |
| 破折号密度        | ≤6/千字       | ≤4/千字      |
| 列表行占比        | ≤5%           | ≤5%          |
| 角色 / 文本相似度 | <0.11         | <0.11        |

ChatGPT 的中文输出沿用 deepseek 中文结构目标；ChatGPT 画像的 `baseline` / `englishBaseline` 均为 `null`，表示尚无实测基线，Phase 2 用真实语料标定。

### 英文实测基线（`englishBaseline`）

DeepSeek 画像在 `STYLE_PROFILES.deepseek.englishBaseline` 记录 2026-12-11 的 32 条真实英文输出（`deepseek-v4.1-flash`，五场景，见 `tests/fixtures/corpus/real/deepseek/deepseek-en-sampled.jsonl`）：平均句长 7.99875 词、短句率 35.603125%、逗号 68.0903125/千词、问句率 1.5625%、语气词 0、角色相似度 0（未测量占位）。该字段只记录、**不参与** `styleScore` 与检测阈值；ChatGPT 为 `null`（待标定）。样本来源与限制见 `REAL-DATA-NOTICE.md` 与 `docs/research/deepseek.md`。

## 与 Spec 验收的关系

- `specs/spec-001-foundation/spec.md` 的 AC-2 / AC-9 要求语料检出率与误报率门槛，由 `tests/integration/corpus.test.ts` 断言。
- AC-4 要求目标对照对两个画像、两种语言均可用，由 `packages/core` 的评分测试覆盖。
- `specs/spec-002-eval-benchmark/spec.md` 的 AC-1 ~ AC-5 要求配置驱动 benchmark、确定性产物与 SVG 结果图，由 `packages/cli/src/benchmark/` 单测与 `packages/cli/src/__tests__/benchmark.test.ts` 覆盖；README 结果图与数字取自 `pnpm benchmark` 的真实输出。
- 提示词包版本（`packVersion`）会进入生成结果与 CLI 输出；Phase 2 做提示词 A/B 时，用同一语料 + 不同 packVersion 对比。

## 局限

- fixtures 是手工构造的样本（agent-town 调研经验 + 常见 AI 腔），不是大规模真实语料；门槛（80% / 20%）为初始值，Phase 2 用真实输出扩充并重新标定。
- README 展示 DeepSeek 的人工标注集图（`eval-deepseek.svg`）与真实输出重写前后图（`eval-real-rewrite.svg`），并用文字给出真实检测结果（30 条基线 7/30 命中、0/30 误标；100 条大样本 16/100 命中、0/30 误标）；真实检测图（`eval-deepseek-real.svg`）、外部 HC3 与 ChatGPT 相关结果只写入报告 / 文档，不对外作为质量结论。ChatGPT 的 provider 代码路径与配置能力已就绪，但尚未完成真实采样。
- 平衡真实评测集为 30 条 AI + 30 条 human，统计置信度有限；大样本集扩充到 100 条 AI，但 human 仍为 30 条，只适合看 recall / FPR，不能用于平衡 accuracy 结论，也不能消除 human 侧的抽样误差。
- 真实采样只代表 `deepseek-v4.1-flash` 在 2026-12-10 的普通助手风格输出，重采样结果可能不同；100 条与 30 条是两个独立快照，指标不可逐条对比。
- 30 条基线含 **1 字样本**（`real-deepseek-chat-03` 正文「哎」）；100 条大样本含 **5 字极短样本**（`real-deepseek-thought-07` 正文「这张照片里」）与部分句子中途截断的短输出（例如 `real-deepseek-post-01` 结尾「从纸箱堆里刨」、`thought-02` 结尾「我忍不住」）。它们是真实模型输出而非伪造，但会压低真实集 recall（30 条基线 7/30 = 23.33%；100 条大样本 16/100 = 16.00%）；long-form 输出接近按场景 1600 `max_tokens` 上限（基线 796–1,605 字、大样本 828–1,571 字），无法仅凭文本确认是否完整。为保留已评测快照未重新采样，细节见 [`REAL-DATA-NOTICE.md`](../tests/fixtures/corpus/real/deepseek/REAL-DATA-NOTICE.md)。
- 检测结论只代表「规则与结构判断」，不等于人类读者的主观感受；不以检测分数作为唯一质量目标（见 constitution 非目标）。
- 标注存在主观性：同一句在不同场景（对话 vs 长文）是否算 AI 味可能不同，`scene` 字段用于后续按场景分组评测。
- 当前不评测「改写后文本是否改变事实」；该约束由提示词和调用方边界保证，属于 Phase 2 的评测扩展方向。
