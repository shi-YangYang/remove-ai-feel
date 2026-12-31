# 评测 — 语料、指标与目标

本文件是 **DREP v1.1**（De-AI Rewrite Evaluation Protocol）的操作说明；协议正文、指标定义、数据分层与复现要求见 [`docs/evaluation-protocol.md`](evaluation-protocol.md)。

评测服务于一个目标：**让 AI 输出读起来不像 AI**。因此：

1. **主评测**是改写效果——真实 AI 文本改写前后是否更像人、是否保住信息；
2. **辅助评测**是规则检测器对显式 AI 腔表面特征的覆盖，用于自查；
3. 所有离线评测基于确定性指标与标注语料，可复现、零 token；需要真实模型的改写评测单独记录模型、日期与成本。

## 语料格式（JSONL）

benchmark 语料每行一个 JSON 对象：

```json
{
  "id": "cred-qa-v3-001-ai",
  "text": "与职业斯诺克选手交手是种独特的体验……",
  "label": "ai",
  "provider": "deepseek",
  "language": "zh",
  "scene": "reply",
  "note": "C-ReD question answer · deepseek-v3 · pair v3-001 · original_id 1"
}
```

| 字段       | 必填 | 说明                                                     |
| ---------- | ---- | -------------------------------------------------------- |
| `id`       | 是   | 唯一标识（C-ReD 子集为 `cred-qa-<pair_id>-<ai\|human>`） |
| `text`     | 是   | 非空文本                                                 |
| `label`    | 是   | `ai`（DeepSeek 生成）或 `human`（同题人类回答）          |
| `provider` | 否   | `deepseek` / `chatgpt`；评测过滤与分组用                 |
| `language` | 否   | `zh` / `en` / `mixed`；缺省由检测器判定                  |
| `scene`    | 否   | `chat` / `post` / `reply` / `long-form` / `thought`      |
| `note`     | 否   | 标注说明（来源、pair、original_id；不参与计算）          |

评测数据只保留 **C-ReD `question answer` 领域的 DeepSeek 子集**（decision-010）：

```text
tests/fixtures/corpus/
└── external/
    └── cred/
        ├── deepseek-qa-triples.jsonl    # 200 组三元组：question / deepseek_answer / human_answer
        ├── deepseek-qa-benchmark.jsonl  # 400 行扁平语料：AI / human 各 200，id 唯一
        └── CRED-NOTICE.md               # 来源、抽样规则、无显式许可证说明与引用
```

三元组每行字段：

| 字段              | 说明                                              |
| ----------------- | ------------------------------------------------- |
| `id` / `pair_id`  | `cred-qa-v3-001` / `v3-001`；V3 100 组、R1 100 组 |
| `question`        | C-ReD 原始 prompt（含字数等要求）                 |
| `question_title`  | 问题标题                                          |
| `deepseek_answer` | DeepSeek-V3 / DeepSeek-R1 回答                    |
| `human_answer`    | 同 `original_id` 的人类回答                       |
| `generator`       | `deepseek-v3` / `deepseek-r1`                     |
| `original_id`     | C-ReD 原始 human 行 id；V3 / R1 同题共享          |
| `source`          | 固定为 `C-ReD/question answer`                    |
| `language`        | `zh`                                              |

数据规则：

- 抽样固定：按原始 CSV 顺序取前 100 条 V3 + 前 100 条 R1，human 按 `original_id` 匹配；无法配对的跳过。抽样与字段转换只做重命名与 id 生成，不改写原文。
- 三元组 `id` / `pair_id` 唯一；benchmark 行 `id` 唯一；AI / human 行通过 `id` 前缀（`cred-qa-<pair_id>-ai/-human`）与三元组关联。
- 同一 human 回答同题服务 V3 / R1 两条 AI 回答，因此 200 行 human 对应 100 段不同文本（同题同答）；AI 文本不重复。
- `provider=deepseek` 表示生成方；human 行的 `provider` 只表示评测画像，human 文本本身不是 DeepSeek 生成。
- C-ReD 仓库当前**没有显式 LICENSE**；本仓库只保存 200 组抽样、引用与 [`CRED-NOTICE.md`](../tests/fixtures/corpus/external/cred/CRED-NOTICE.md)，再分发 / 商用前需自行核对原仓库条款。

benchmark 的条数、AI / human 比例与实测指标以
[`result/benchmark/benchmark.md`](../result/benchmark/benchmark.md) / [`result/benchmark/benchmark.json`](../result/benchmark/benchmark.json)
为准（产物随语料 / 规则更新重新生成，不在此处长期写死数字）。新增评测数据前必须先记录 Decision，并说明来源、许可证与分层归属。

## 命令

```bash
# 单语料快速检查（C-ReD DeepSeek Q&A 子集）
pnpm raf -- eval tests/fixtures/corpus/external/cred/deepseek-qa-benchmark.jsonl

# 机器可读输出 / 调整准确率门槛
pnpm raf -- eval tests/fixtures/corpus/external/cred/deepseek-qa-benchmark.jsonl --json
pnpm raf -- eval tests/fixtures/corpus/external/cred/deepseek-qa-benchmark.jsonl --min-accuracy 0.4
```

参数：

| 参数             | 默认   | 说明                                                                             |
| ---------------- | ------ | -------------------------------------------------------------------------------- |
| `<corpus.jsonl>` | 必填   | 语料路径                                                                         |
| `--provider`     | 不过滤 | 只评测指定提供方的样本（按样本 `provider` 字段过滤；缺省 provider 的样本仍参与） |
| `--min-accuracy` | `0.8`  | 准确率门槛，低于该值退出码 1                                                     |
| `--json`         | 关闭   | 输出 JSON，便于 CI / 脚本消费                                                    |

退出码：0 = 达到门槛；1 = 未达到；2 = 参数 / 语料错误（非法 JSON、缺字段、label / provider 非法、文件不存在）。

> 真实 Q&A 子集的准确率约 0.495（见下文），默认 0.8 门槛下 `eval` 会如实返回退出码 1；快速自查可用 `--min-accuracy 0.4`。benchmark 把该数据集设为 report-only，不把这条真实数据的低指标变成 CI 失败。

## benchmark：配置驱动的一键评测

`eval` 适合单份语料的快速检查；需要**可复现、带产物**的评测时使用 `benchmark`：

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
      "id": "cred-deepseek-qa",
      "name": "C-ReD DeepSeek Q&A 子集（200 组问答，AI / human 各 200 行）",
      "corpus": "../tests/fixtures/corpus/external/cred/deepseek-qa-benchmark.jsonl",
      "provider": "deepseek",
      "gate": false
    }
  ],
  "outputs": {
    "json": "../result/benchmark/benchmark.json",
    "markdown": "../result/benchmark/benchmark.md"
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
- `gate: false`：**report-only**。仍会逐条评测并写入 `result/benchmark/benchmark.json` / `result/benchmark/benchmark.md`（如配置 `chart` 则照常出图，图上标注 `report-only（不参与总体判定）`），但不影响总体 `passed` 与退出码；JSON 中每个数据集带 `gate` / `reportOnly` 字段，CLI 摘要标注 `[gate]` / `[report-only]`。用于真实数据交叉验证与限制记录，不对外作为质量结论。
- 若全部数据集都是 report-only，总体判定视为通过（退出码 0），报告明确标注「没有 gate 数据集」。

**当前唯一数据集 `cred-deepseek-qa` 为 report-only、不配置 chart**：规则检测器在真实 DeepSeek Q&A 文本上 recall 为 0，按质量门槛会持续失败；report-only 保留真实结果，同时不阻塞 CI。需要正式回归门槛时，先记录 Decision 再新增 gate 数据集。

### 产物

- `result/benchmark/benchmark.json`：完整指标（五项指标、混淆矩阵、平均分、10 桶分数分布、按 scene / language 分组、阈值与 PASS/FAIL、每个数据集的 `gate` / `reportOnly`）；
- `result/benchmark/benchmark.md`：摘要表（含「用途」列）+ 数据集说明 + 指标 + 混淆矩阵 + 分组 + 阈值判定。
- 结果图：只有配置了 `chart` 的数据集才生成手写 SVG（数据集规模、五项指标条形、2×3 混淆矩阵、AI vs human 分数分布与生成命令脚注）。当前配置不出图。

产物确定性：不含时间戳、随机数或运行环境绝对路径，同一输入两次运行字节一致；JSON / Markdown 同时保持 Prettier 可校验格式，可作为长期回归基线提交仓库。

### 命令与退出码

```bash
pnpm benchmark                                             # 一键评测（默认配置）
pnpm raf -- benchmark --config eval/benchmark.config.json   # 等价 CLI 用法
pnpm raf -- benchmark --config my.config.json --json        # 输出 JSON 报告到 stdout
```

退出码：0 = 全部 **gate** 数据集达标（只有 report-only 时视为通过）；1 = 存在 gate 数据集未达标（产物仍写出）；2 = 配置 / 语料 / 写出错误（不写 partial 产物）。report-only 数据集不参与退出码。图表只对配置了 `chart` 的数据集生成。

### 加入自己的测试集

1. 按「语料格式」准备 JSONL（`id` / `text` / `label` 必填，`provider` / `language` / `scene` / `note` 可选）。
2. 在 `eval/benchmark.config.json` 的 `datasets[]` 增加一项，填 `id` / `name` / `corpus` / `provider`，可选 `gate`（缺省 true；真实 / 外部交叉验证集用 false）、`chart` 与 `thresholds`。
3. 运行 `pnpm benchmark`；未达标时按报告中的混淆矩阵与分组定位样本，调整语料或规则后重跑。**不要为了通过而修改阈值或伪造语料。**

## C-ReD DeepSeek Q&A 子集（唯一评测数据）

### 来源与抽样

- 数据集：**C-ReD: A Comprehensive Chinese Benchmark for AI-Generated Text Detection Derived from Real-World Prompts**（ACL 2026 Findings）；
- 论文：<https://arxiv.org/abs/2604.11796>；仓库：<https://github.com/HeraldofLight/C-ReD>；
- 子集：`benchmark data/question answer/` 下的 DeepSeek-V3 / DeepSeek-R1 / human 三个 CSV；
- 抽样：按原始 CSV 顺序各取前 100 条可配对的 DeepSeek 回答，human 按 `original_id` 匹配；
- 产物：200 组三元组 + 400 行 benchmark；AI / human 各 200 行，`provider=deepseek`、`language=zh`、`scene=reply`；
- 许可证：C-ReD 仓库无显式 LICENSE；仓库只保存抽样、引用与 NOTICE，再分发需遵守原仓库条款。

### 当前检测自查结果

| 指标                 | 结果    | 说明                               |
| -------------------- | ------- | ---------------------------------- |
| 准确率               | 49.50%  | AI / human 各 200 行               |
| 精确率 / F1          | 0 / 0   | 检出样本中无真正 AI 样本           |
| AI 检出率（recall）  | 0.00%   | 200 条 DeepSeek 回答几乎不命中规则 |
| human 误报率（FPR）  | 1.00%   | 200 条人类回答中 2 条被判 mild     |
| 平均 AI 腔分         | 2.88    | AI 行                              |
| 平均人类文本分       | 3.72    | human 行                           |
| 混淆矩阵（ai 行）    | 200/0/0 | human / mild / ai                  |
| 混淆矩阵（human 行） | 198/2/0 | human / mild / ai                  |

这组数字说明：**规则检测器不是通用 AIGC 检测器**，在真实社区问答文本上几乎不命中 AI 回答；它是「显式 AI 腔表面特征」自查工具。该结果作为真实数据基线如实展示，不粉饰、不外推为检测能力。结果由 `pnpm benchmark` 重新生成，两次运行字节一致。

### 改写评测方法

- **输入**：C-ReD 三元组里的 DeepSeek-V3 / R1 回答；同题 human 回答作为结构与节奏参考，不参与改写。
- **改写栈**：编辑提示词 + `deepseek-v4.1-flash`（1214 快照）；数据生成模型（V3 / R1）与改写栈不同，结果描述**提示词 + 改写器**。
- **流程**：`rewriteText` 对每条文本执行「检测 → 清洗 → 编辑」；AI 腔分数 ≤2 且无 lint 问题时跳过（零模型调用）；默认不做风格重试；空输出 / 原样返回恢复一次；改写后长度 / bigram / 事实异常执行一次保真修复；分数未下降时质量门回退原文。
- **指标**：改写前后 AI 腔均分、句长 / 短句占比（对照同题 human）、长度保留率、bigram 重合率、lint 通过率、原样 / 空输出 / 失败数。
- **产物**：改写结果与一次性评测数字需要真实模型调用，只写本地报告（默认 `samples/rewrite/real-rewrite.*`），**不提交仓库**；仓库不保留自采样或改写结果数据集。
- **复现**：`pnpm sample:real --provider deepseek --count 20 --rewrite`（需要密钥；采样输出默认写 `samples/`，已被 `.gitignore` 忽略）。协议要求记录模型、日期、采样参数与失败样本，见 [`docs/evaluation-protocol.md`](evaluation-protocol.md) 与 [`docs/research/cred-rewrite-eval.md`](research/cred-rewrite-eval.md)。

## 指标定义

对语料逐条运行 `detectAiFlavor`（按样本 `provider` 选择阈值，缺省 deepseek），得到 `verdict: human | mild | ai`：

- **AI 类检出率（recall）** = `label=ai` 中 `verdict !== 'human'` 的比例（mild 或 ai 都算检出）。
- **人类类误报率（false positive rate）** = `label=human` 中被判为 `mild` 或 `ai` 的比例。
- **准确率（accuracy）** = `(AI 类正确检出数 + human 类正确判 human 数) / 总数`。
- **精确率（precision）** = `(判为 mild/ai 的样本中真实 label=ai 的数量) / (全部判为 mild/ai 的样本数)`。
- **F1** = precision 与 recall 的调和平均（两者任一为 0 时 F1 为 0）。
- **平均分**：分别给出 AI 类与 human 类的平均 `score`（0–100），用于观察区分度。
- **混淆矩阵**：label × verdict 的计数表（2×3）。`benchmark` 额外输出 10 桶分数分布（0–9 … 90–100）与按 `scene` / `language` 分组的 accuracy / recall / FPR；未标注 scene 归入「未标注」，未标注 language 使用检测器判定语言。

CLI 的 `eval` 输出 recall / FPR / accuracy / AI 与 human 平均分及 2×3 混淆矩阵；precision、F1、分数分布、按 scene / language 分组与阈值判定由 `benchmark` 输出。`tests/integration/corpus.test.ts` 断言 C-ReD 子集的结构、配对、去重与标签合法，并断言 human 误报率 ≤ 20%；**不再断言人工语料时代的 80% 检出率**——真实 Q&A 数据上的 recall 由 `result/benchmark/benchmark.md` 如实记录。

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

ChatGPT 的中文输出沿用 deepseek 中文结构目标；ChatGPT 画像的 `baseline` / `englishBaseline` 均为 `null`，表示尚无实测基线。

### 英文实测基线（`englishBaseline`）

DeepSeek 画像在 `STYLE_PROFILES.deepseek.englishBaseline` 记录 2026-12-11 的 32 条英文真实输出（`deepseek-v4.1-flash`，五场景）：平均句长 7.99875 词、短句率 35.603125%、逗号 68.0903125/千词、问句率 1.5625%、语气词 0、角色相似度 0（未测量占位）。该字段只记录、**不参与** `styleScore` 与检测阈值；ChatGPT 为 `null`。英文基线为本地采样快照，**样本不随仓库保留**；来源与限制见 [`docs/research/deepseek.md`](research/deepseek.md)。

## 与 Spec 验收的关系

- `tests/integration/corpus.test.ts` 断言 C-ReD 子集结构（200 组 / 400 行）、id / pair_id 唯一、human 与 AI 配对、benchmark 去重与标签，以及检测器 human 误报率上限。
- `specs/spec-008-cred-deepseek-only/spec.md` 的 AC-1 ~ AC-5 要求只保留 C-ReD DeepSeek 子集、benchmark 配置仅 `cred-deepseek-qa`、旧语料与旧产物删除、`pnpm check` 全绿；由本文件的命令与 `packages/cli/src/benchmark/` 测试覆盖。
- `specs/spec-002-eval-benchmark/spec.md` 的配置驱动 benchmark、确定性产物与 SVG 结果图能力保留；当前配置只用 report-only 数据集、不出图。
- 提示词包版本（`packVersion`）会进入生成结果与 CLI 输出；做提示词 A/B 时，用同一语料 + 不同 packVersion 对比。

## 局限

- **单一数据源**：评测数据只有 C-ReD `question answer` 一个领域，样本长度集中在短问答（86–300 字符），不能代表长文、对话、社媒等场景；检测结论只对这份快照成立。
- **规则检测器召回很低**：真实 DeepSeek Q&A 回答上 recall 0、accuracy 49.5%，说明当前规则只覆盖显式 AI 腔表面特征，不是通用 AIGC 检测器；主指标仍是改写效果，不是 provenance 检测。
- **C-ReD 无显式 LICENSE**：仓库只保留 200 组抽样与引用；再分发、商用或衍生使用前需自行核对原仓库 / 论文作者要求，详见 [`CRED-NOTICE.md`](../tests/fixtures/corpus/external/cred/CRED-NOTICE.md)。
- **配对结构**：同一 human 回答服务同题 V3 / R1 两条 AI 回答，benchmark 的 200 行 human 只对应 100 段不同文本；统计时不要按行数把 human 当 200 个独立样本。
- **检测指标是快照**：结果随规则与语料版本变化，由 `pnpm benchmark` 重新生成；不承诺规则升级后数值不变。
- **改写评测需真实模型**：仓库不提交模型输出与一次性改写数字；本地运行有随机性，需按 DREP 记录模型、日期、参数与全部失败样本。
- **不评测事实一致性**：改写是否改变事实由提示词与调用方边界约束，属于后续评测扩展方向。
- **图表**：当前 benchmark 配置不生成 SVG；需要图表时先为该数据集配置 `chart`，再重新运行 `pnpm benchmark`。
