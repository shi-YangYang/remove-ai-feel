# Decision-007：评测语料按提供方隔离，通用人类文本可共用

## Context

用户指出 ChatGPT 与 DeepSeek 的语料 / 数据集不同，不能混用；通用（非模型特定）的人类文本可以共用。spec-003 的真实评测集 `deepseek-real-vs-human.jsonl` 使用真实 DeepSeek 输出 + HC3 中文人类回答（HC3 属 ChatGPT 对比语料），存在来源混用；外部 HC3 与 DeepSeek 语料同层，分类不清晰。

## Decision

1. **分类规则**：生成文本按提供方隔离——DeepSeek 生成文本只进入 DeepSeek 数据集，ChatGPT 生成文本只进入 ChatGPT 数据集；不得交叉作为 AI 类样本。通用人类文本（人工撰写、与模型无关）可共用，但需显式放入 `generic/` 并在 note 标注。
2. **目录**：
   - `tests/fixtures/corpus/real/deepseek/`：DeepSeek 真实采样、重写评估输入、真实评测集、数据归属说明；
   - `tests/fixtures/corpus/external/chatgpt/`：HC3 中文（ChatGPT 回答 + human）、NOTICE；
   - `tests/fixtures/corpus/generic/human.jsonl`：从既有标注语料抽取的通用人类文本（30 条，无模型生成）。
3. **DeepSeek 真实评测集**：真实 DeepSeek 输出（ai）+ generic human（human），更名 `deepseek-real-vs-generic-human.jsonl`；不再使用 HC3 human。
4. **ChatGPT 外部评测集**：HC3 保持独立，provider `chatgpt`，report-only，不进 README；其 human 回答属 HC3 数据集的一部分，不拆给 DeepSeek 使用。
5. **脚本与配置**：`build-real-benchmark` 默认读 generic human；`fetch-hc3` 默认输出到 `external/chatgpt/`；benchmark 配置与报告路径同步，gate/report-only 语义不变。
6. **README**：只展示 DeepSeek 的人工集与真实集结果；真实集描述改为 generic human，不写 HC3；ChatGPT 未实测结论不展示。

## Reason

- 提供方不同意味着生成分布、提示词、风格不同；把 ChatGPT 语料的人类半边用于 DeepSeek 评测会造成来源不清与结论混淆。
- 通用人类文本与具体模型无关，可以共用来评估「像不像人」，但必须显式标记，避免被误读为某提供方专属数据。
- 目录级隔离让 README / 报告 / 复验都能直接看出数据来源，降低后续混用风险。
- 不重新采样：spec-003 的真实快照已验收，分类调整只需重组与重测，保持结果可追溯。

## Alternatives

- **继续使用 HC3 human 作为 DeepSeek 人类对照**：来源混用，用户明确反对；不采纳。
- **为每个提供方单独建完整 benchmark 入口**：当前配置已支持多数据集与 provider 字段，目录隔离足够；不增加入口复杂度。
- **重新采样 DeepSeek 或 ChatGPT**：无必要且改变已验收快照；不采纳。
- **删除 HC3 外部数据**：调研与交叉验证仍有价值，保留但隔离；不采纳删除。

## Consequences

- 真实 DeepSeek 评测的 human 半边变为通用人工文本（30 条），指标可能变化；README / 报告需按实际重新生成，不承诺与旧数字完全一致。
- 通用人类文本与人工标注语料存在内容复用，需在 note 标明来源；后续扩充 generic 语料时保持「无模型生成」标准。
- 迁移涉及多处路径引用（脚本、配置、文档、NOTICE、报告），需要 grep 检查与测试防止断链。
- HC3 许可证归属随目录迁移保留；ChatGPT 数据仍只在报告 / 文档出现，不进入 README 结论。
