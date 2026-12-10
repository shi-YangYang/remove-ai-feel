# Task Handoff — spec-004：提供方语料隔离与重新测试

## Role

Implementation

## Goal

按 `specs/spec-004-provider-data-separation/{spec.md,plan.md}` 与 `decision-007` 完成评测语料按提供方隔离（DeepSeek / ChatGPT 不混用，generic human 共用），更新脚本 / 配置 / 文档 / 测试并重新运行 benchmark。共享任务：`task-16`（开始前 claim）。

## Context

用户指出 ChatGPT 与 DeepSeek 的语料数据集不同，不能混用；通用人类文本可以共用。当前 `deepseek-real-vs-human.jsonl` 混用了真实 DeepSeek 输出与 HC3 人类回答（HC3 属 ChatGPT 对比语料），需要重新分类并重新测试；不重新采样。

## Project Mode

NEW

## Scope

可写：`tests/fixtures/corpus/generic/`、`tests/fixtures/corpus/real/`、`tests/fixtures/corpus/external/`、`scripts/`、`reports/`、`docs/evaluation.md`、`docs/research/ai-text-datasets.md`、`docs/assets/eval-deepseek-real.svg`、`eval/`、`constitution/tech-stack.md`、`.ai/prompts/implementation-report-spec004.md`。

只读：README、core / prompts / rewriter、根配置、其他 specs / .ai 文件。**不要修改 README**（协调 Agent 根据新数字更新）。

## Requirements（详见 Spec）

1. **generic human**：从 `tests/fixtures/corpus/deepseek.jsonl` 的 human 样本抽取 30 条，写 `generic/human.jsonl`，重新 id（`generic-human-001..030`），label human、language zh、scene 保留，note 标注「generic human · from curated corpus」；不含任何模型生成内容。
2. **目录迁移**：
   - `real/deepseek-sampled.jsonl` → `real/deepseek/deepseek-sampled.jsonl`
   - `real/deepseek-sampled-rewrite.jsonl` → `real/deepseek/deepseek-sampled-rewrite.jsonl`
   - `real/REAL-DATA-NOTICE.md` → `real/deepseek/REAL-DATA-NOTICE.md` 并更新内容（无 HC3 human 混用；引用 generic）
   - `external/hc3-zh-sample.jsonl` → `external/chatgpt/hc3-zh-sample.jsonl`
   - `external/HC3-NOTICE.md` → `external/chatgpt/HC3-NOTICE.md`（路径 / 内容同步）
   - 删除旧混合文件 `real/deepseek-real-vs-human.jsonl`
3. **组装脚本**：`scripts/build-real-benchmark.ts` 默认 `--sampled real/deepseek/deepseek-sampled.jsonl`、`--human generic/human.jsonl`、输出 `real/deepseek/deepseek-real-vs-generic-human.jsonl`；human 的 provider 置 deepseek，note 标 generic；输出 60 条（30/30），确定性、失败 exit 2 不写 partial；更新测试与帮助。
4. **fetch 脚本**：默认输出 `external/chatgpt/hc3-zh-sample.jsonl` 与 `external/chatgpt/HC3-NOTICE.md`；帮助 / 测试 / 文档同步。
5. **real-rewrite 报告**：语料移动后更新 `reports/real-rewrite.json.source.corpus` 为 `tests/fixtures/corpus/real/deepseek/deepseek-sampled-rewrite.jsonl`，用现有重建工具重渲染 MD/SVG，数字必须不变（12.05→1.88、40→87.5、16/4）。
6. **benchmark 配置**：`deepseek-real` → 新文件、名称「DeepSeek 真实采样（AI） vs 通用人类文本」；`hc3-external` → id `chatgpt-hc3`，名称「HC3 中文外部测试集（ChatGPT 回答 vs human）」，corpus 新路径，gate false，无 chart；`deepseek-zh` 不变。运行 `pnpm benchmark` 重新生成 `reports/benchmark.*`、`docs/assets/eval-deepseek-real.svg`；两次运行字节一致。
7. **文档**：`docs/evaluation.md` 更新分类规则 / 目录 / 数据集组成 / 复现命令 / 许可证；`docs/research/ai-text-datasets.md` 更新路径与 HC3 归属；`constitution/tech-stack.md` 目录树。
8. **测试**：分类断言（DeepSeek 目录无 ChatGPT 生成、ChatGPT 目录无 DeepSeek 生成、generic 全 human 且无模型 note）、build / fetch 默认路径、benchmark 配置引用、旧路径无残留；`pnpm check` 全绿（≥475 测试，只增不减）。

## Constraints

- Node 原生 TS、零依赖、可擦除语法、`.ts` 扩展名、中文注释 / 错误；确定性；不联网、不读密钥、不重新采样。
- 不改检测规则 / 阈值 / 提示词包；不改 spec-003 已验收数字（除 human 来源变化导致的 benchmark 数字如实重算）。
- 不 commit / push / 切分支 / 创建子 Agent。

## Acceptance Criteria

- [ ] generic/human.jsonl 30 条；目录分类完成；旧混合文件删除；旧路径无残留（历史说明除外）。
- [ ] build-real-benchmark 默认生成 30 DeepSeek ai + 30 generic human，字节可复现；fetch-hc3 默认路径正确。
- [ ] `pnpm benchmark` exit 0，产物更新、两次一致；`chatgpt-hc3` report-only，不进 README；DeepSeek 真实集数字如实展示。
- [ ] `pnpm check` 全绿，≥475 测试；文档 / NOTICE / tech-stack 同步。
- [ ] 实施报告写入 `.ai/prompts/implementation-report-spec004.md`；task-16 complete。

## Commands

```bash
pnpm check
node scripts/build-real-benchmark.ts
pnpm benchmark
pnpm exec vitest run tests/integration/corpus.test.ts scripts/build-real-benchmark.test.ts scripts/fetch-hc3.test.ts
grep -rn "deepseek-real-vs-human\|external/hc3-zh-sample" --exclude-dir=node_modules --exclude-dir=.git . | head
```

## Expected Output

最终消息返回 `# Implementation Report`（Summary / Files Changed / Important Decisions / Validation（Risk Level、实际命令与结果）/ Known Limitations / Remaining Questions），说明分类规则落实、迁移路径、重新测试数字（DeepSeek 真实集 / ChatGPT HC3 report-only）、测试数量；然后 `team_task_update` 标记 task-16 complete。不得修改 README 或伪造结果。
