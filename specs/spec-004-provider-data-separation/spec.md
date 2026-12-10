# Spec — spec-004 评测数据按提供方隔离与重新测试

## 背景

用户指出：**ChatGPT 与 DeepSeek 的语料 / 数据集不一样，不能混用；通用（非特定模型）的人类文本可以共用。** 当前 spec-003 的真实评测集把 HC3 中文人类回答（属于 ChatGPT 对比语料 HC3）与真实 DeepSeek 输出放在同一数据集 `deepseek-real-vs-human.jsonl` 中，存在提供方语料混用问题；外部 HC3 目录也未按提供方分类。需要重新分类并重新测试。

## 目标

1. 建立明确的语料分类规则：提供方专属生成文本（DeepSeek / ChatGPT）独立目录与数据集，不交叉混用；通用人类文本可共用并显式标注 `generic`。
2. 重构语料目录：
   - DeepSeek 真实数据：`tests/fixtures/corpus/real/deepseek/`（采样 / 重写评估 / 真实评测集 / 归属说明）。
   - 外部 ChatGPT 数据：`tests/fixtures/corpus/external/chatgpt/`（HC3 中文样本 + NOTICE）。
   - 通用人类文本：`tests/fixtures/corpus/generic/human.jsonl`（从人工标注语料抽取的 30 条人类文本，不含任何模型生成内容，显式 `source: generic`）。
3. DeepSeek 真实评测集改为 **真实 DeepSeek 输出（ai）+ 通用人类文本（human）**，不再使用 HC3 human；文件更名为 `deepseek-real-vs-generic-human.jsonl`。
4. ChatGPT 外部评测集单独保留 HC3（ChatGPT 回答 vs HC3 human），provider 标为 `chatgpt`，report-only，不与 DeepSeek 数据混合。
5. 更新组装脚本、下载脚本、benchmark 配置、报告、文档、README（如数字变化）与许可证归属；重新运行 benchmark 与全部测试。
6. 新增/更新测试，验证“无提供方混用”、分类目录、脚本默认路径、benchmark 数据集来源；质量门禁全绿；独立验收 PASS。

## 非目标

- 不重新调用模型、不重新采样（沿用 spec-003 真实 DeepSeek 快照）。
- 不改变检测规则 / 阈值 / 提示词包；不改变 spec-003 已验收的真实重写结果数字。
- 不把 ChatGPT 结果放进 README（仍未完成本项目自有 ChatGPT 采样）。
- 不新增运行时依赖；不改变 benchmark 语义（gate / report-only 保持）。

## 当前行为

- `tests/fixtures/corpus/real/deepseek-real-vs-human.jsonl` = 30 真实 DeepSeek + 30 HC3 human（混用）。
- `tests/fixtures/corpus/external/hc3-zh-sample.jsonl`（ChatGPT 语料）与 DeepSeek 数据同层，缺乏分类。
- `scripts/build-real-benchmark.ts` 默认从 HC3 取 human；`scripts/fetch-hc3.ts` 输出到 external 根目录。
- benchmark 配置 `deepseek-real` 引用混合数据集。

## 目标行为

### 场景 A：分类目录

```text
tests/fixtures/corpus/
├── generic/human.jsonl                 # 通用人类文本（30 条，不含模型生成内容）
├── real/deepseek/
│   ├── deepseek-sampled.jsonl          # 真实 DeepSeek 采样（ai）
│   ├── deepseek-sampled-rewrite.jsonl  # 重写评估输入（ai）
│   ├── deepseek-real-vs-generic-human.jsonl  # DeepSeek ai + generic human
│   └── REAL-DATA-NOTICE.md
└── external/chatgpt/
    ├── hc3-zh-sample.jsonl             # HC3 ChatGPT 回答 + HC3 human（chatgpt）
    └── HC3-NOTICE.md
```

### 场景 B：重新测试

```bash
pnpm benchmark
# deepseek-real：DeepSeek 真实输出 + generic human
# chatgpt-hc3：HC3（report-only，不进 README）
# 生成 reports/benchmark.* 与 docs/assets/eval-deepseek-real.svg
```

## 功能需求

- **FR-1 通用人类文本**：新增 `tests/fixtures/corpus/generic/human.jsonl`（≥30 条，中文，人工撰写，无模型生成），字段 `id / text / label:"human" / language:"zh" / scene / note`（不含 provider 或标 `generic`）；来源可为既有标注语料的人类样本（复制并重新 id），文档说明。
- **FR-2 目录与文件迁移**：真实 DeepSeek 文件移入 `real/deepseek/`；HC3 文件与 NOTICE 移入 `external/chatgpt/`；删除旧的混合文件 `real/deepseek-real-vs-human.jsonl` 与旧路径（git mv / 重写），更新所有引用。
- **FR-3 组装脚本**：`scripts/build-real-benchmark.ts` 默认读取 `real/deepseek/deepseek-sampled.jsonl` + `generic/human.jsonl`，输出 `real/deepseek/deepseek-real-vs-generic-human.jsonl`；参数支持 `--human-limit`（默认 30）；human 样本 `provider` 置为 `deepseek`（评测画像）且 note 标注 `generic human`；确定性、字节可复现、失败不写 partial。
- **FR-4 下载脚本**：`scripts/fetch-hc3.ts` 默认输出 `external/chatgpt/hc3-zh-sample.jsonl` 与 `external/chatgpt/HC3-NOTICE.md`；默认数据集仍为 HC3-Chinese；文档 / 测试同步。
- **FR-5 benchmark 配置**：`deepseek-real` corpus 指向新文件，名称改为「DeepSeek 真实采样（AI） vs 通用人类文本」；`hc3-external` 改名为 `chatgpt-hc3`（或保持 id 但明确 provider），corpus 指向 `external/chatgpt/...`，gate false；deepseek-zh 不变。
- **FR-6 重新测试与产物**：运行 `pnpm benchmark` 重新生成 `reports/benchmark.json/.md`、`docs/assets/eval-deepseek-real.svg`；更新 `reports/real-rewrite` 相关路径（如语料移动）；两次运行字节一致；报告按提供方分组、无混用。
- **FR-7 README**：真实结果数字如变化则更新；数据集描述改为「通用人类文本」（不写 HC3）；仍不展示 ChatGPT 未实测结果；中英一致。
- **FR-8 文档**：`docs/evaluation.md` 说明分类规则、目录、数据集组成、复现命令、许可证；`docs/research/ai-text-datasets.md` 更新路径与 HC3 归属；`REAL-DATA-NOTICE` / `HC3-NOTICE` 同步新路径；`.ai/decisions/decision-007-*` 记录决策。
- **FR-9 测试**：分类规则检查（DeepSeek 目录无 ChatGPT 生成样本、ChatGPT 目录无 DeepSeek 生成样本、generic 无模型生成）、build script 默认输出、fetch script 默认路径、benchmark 配置引用存在；全部不联网。

## 边界条件

- 迁移后旧路径引用（docs / reports / README / 测试 / 配置）必须全部更新；不得留下断链。
- generic human 与原始 `deepseek.jsonl` human 样本重复时，id 唯一且明确 `note` 来源；不得把 AI 样本复制进 generic。
- 真实语料不重新采样；移动后 `reports/real-rewrite.json.source.corpus` 路径同步（重建报告或更新 source），数字不变。
- HC3 许可证归属随文件迁移保留；medicine CC BY-NC 4.0 说明不丢失。
- 任何脚本失败不写 partial 文件；benchmark 阈值与 gate 语义不变。

## 技术约束

- 遵循现有技术栈与零依赖；Node 原生 TS；中文注释 / 错误；测试不联网、不读密钥。
- 不修改 core / prompts / rewriter 公共契约与检测逻辑；不改变 spec-003 真实采样数据内容（仅移动 / 组装）。
- 目录调整属于高影响变更：按 `.ai/decisions/decision-007` 留痕并同步 `constitution/tech-stack.md` 目录说明。

## 兼容性要求

- benchmark 配置字段语义不变；数据集 id 可调整但需同步文档 / README / 报告。
- 既有测试（spec-001/002/003）保持通过；测试数量只增不减（≥475）。
- spec-003 验收结论保留；本 Spec 验收后更新当前 Spec 引用。

## 验收标准

- [ ] AC-1：目录分类完成，`generic/human.jsonl` 存在且 ≥30 条纯人类文本；DeepSeek / ChatGPT 语料目录不交叉。
- [ ] AC-2：`deepseek-real-vs-generic-human.jsonl` 为 30 DeepSeek ai + 30 generic human，旧混合文件移除；组装脚本默认生成且字节可复现。
- [ ] AC-3：HC3 移至 `external/chatgpt/`，NOTICE 完整（CC BY-NC / CC BY-SA），fetch 脚本默认路径更新。
- [ ] AC-4：benchmark 配置引用新路径，`pnpm benchmark` exit 0，报告 / 图按提供方清晰展示，无混用；两次运行字节一致。
- [ ] AC-5：README 中英真实结果与数据集描述更新且无 ChatGPT 未实测结果；链接 / 图可达。
- [ ] AC-6：docs / NOTICE / 决策 / tech-stack 目录说明同步；旧路径无残留引用（grep 检查）。
- [ ] AC-7：`pnpm check` 全绿，≥475 测试，无 skip/only；不联网测试；无密钥。
- [ ] AC-8：独立验收 Agent PASS（重新分类正确、数据来源可追溯、重新测试结果真实）。

## 待确认问题

- 无阻塞。按用户指示：DeepSeek / ChatGPT 专属语料不混用，通用人类文本共用；沿用已采样数据，不重新调用模型。
