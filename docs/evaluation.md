# 评测 — 语料、指标与目标

评测用于回答两个问题：**检测器能不能识别真实的 AI 腔**、**提示词包 / 参数调整有没有让输出更像人**。所有评测基于确定性指标与标注语料，可复现、零 token。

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

语料位置（当前规模：deepseek 24 条 / chatgpt 22 条 / benchmark 46 条）：

```text
tests/fixtures/corpus/
├── deepseek.jsonl     # 中文为主，deepseek 场景（12 ai + 12 human）
├── chatgpt.jsonl      # 英文为主（含中文样本），chatgpt 场景（11 ai + 11 human）
└── benchmark.jsonl    # 合并语料，id 唯一，用于综合评测（23 ai + 23 human）
```

当前 fixtures 基线（2026-12，`pnpm raf -- eval` 实测）：benchmark 46 条准确率 1.0、AI 检出率 1.0、human 误报率 0；按 provider 过滤时 deepseek 24 条（12/12 检出、0/12 误报）、chatgpt 22 条（11/11 检出、0/11 误报）。语料为手工构造，该结果不代表真实大规模语料的泛化能力。

新增语料要求：AI 类应覆盖常见规则（总结腔、客服腔、书面连接词、否定平行、英文助手套话等）；human 类应为自然口语 / 书面文本，不能故意写成 AI 腔。避免主观争议过大的样本，标注理由写入 `note`。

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

## 指标定义

对语料逐条运行 `detectAiFlavor`（按样本 `provider` 选择阈值，缺省 deepseek），得到 `verdict: human | mild | ai`：

- **AI 类检出率（recall）** = `label=ai` 中 `verdict !== 'human'` 的比例（mild 或 ai 都算检出）。
- **人类类误报率（false positive rate）** = `label=human` 中被判为 `mild` 或 `ai` 的比例。
- **准确率（accuracy）** = `(AI 类正确检出数 + human 类正确判 human 数) / 总数`。
- **平均分**：分别给出 AI 类与 human 类的平均 `score`（0–100），用于观察区分度。
- **混淆矩阵**：label × verdict 的计数表（2×3）。

CLI 的 `eval` 会输出上述指标；集成测试 `tests/integration/corpus.test.ts` 断言 fixtures 的 AI 检出率 ≥ 80%、human 误报率 ≤ 20%（初始门槛，随语料扩充可提高）。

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

ChatGPT 的中文输出沿用 deepseek 中文结构目标；ChatGPT 画像的 baseline 为 `null`，表示尚无实测基线，Phase 2 用真实语料标定。

## 与 Spec 验收的关系

- `specs/spec-001-foundation/spec.md` 的 AC-2 / AC-9 要求语料检出率与误报率门槛，由 `tests/integration/corpus.test.ts` 断言。
- AC-4 要求目标对照对两个画像、两种语言均可用，由 `packages/core` 的评分测试覆盖。
- 提示词包版本（`packVersion`）会进入生成结果与 CLI 输出；Phase 2 做提示词 A/B 时，用同一语料 + 不同 packVersion 对比。

## 局限

- fixtures 是手工构造的样本（agent-town 调研经验 + 常见 AI 腔），不是大规模真实语料；门槛（80% / 20%）为初始值，Phase 2 用真实输出扩充并重新标定。
- 检测结论只代表「规则与结构判断」，不等于人类读者的主观感受；不以检测分数作为唯一质量目标（见 constitution 非目标）。
- 标注存在主观性：同一句在不同场景（对话 vs 长文）是否算 AI 味可能不同，`scene` 字段用于后续按场景分组评测。
- 当前不评测「改写后文本是否改变事实」；该约束由提示词和调用方边界保证，属于 Phase 2 的评测扩展方向。
