# Task Handoff — acceptance spec-004：提供方语料隔离与重新测试

## Role

Acceptance（独立验收 Agent；不得修改业务代码 / 语料 / README / 文档）

## Goal

验收 spec-004：评测语料按提供方隔离（DeepSeek 与 ChatGPT 不混用、generic human 共用）、脚本 / 配置 / 文档同步、重新测试结果；产出 `specs/spec-004-provider-data-separation/acceptance.md` 与 `.ai/prompts/implementation-report-acceptance-spec004.md`。共享任务：`task-17`（开始前 claim）。

## Context

用户指出 ChatGPT 与 DeepSeek 语料不同，不能混用；通用人类文本可共用。实施完成：

- `tests/fixtures/corpus/generic/human.jsonl`：30 条通用人类文本（来自人工标注语料 human，重新 id，note 标 generic）。
- `tests/fixtures/corpus/real/deepseek/`：DeepSeek 采样、重写输入、`deepseek-real-vs-generic-human.jsonl`（30 ai + 30 generic human）、REAL-DATA-NOTICE。
- `tests/fixtures/corpus/external/chatgpt/`：HC3 中文样本 + NOTICE。
- 旧混合 `real/deepseek-real-vs-human.jsonl` 删除；build-real-benchmark / fetch-hc3 / sample-real 默认路径更新；benchmark `deepseek-real` 新文件、`chatgpt-hc3` report-only；482 测试；README 真实检测描述改为 generic human。

## Project Mode

NEW

## Spec / Decision

- `specs/spec-004-provider-data-separation/spec.md`（AC-1 ~ AC-8）、`plan.md`
- `.ai/decisions/decision-007-provider-data-separation.md`
- `.ai/prompts/implementation-report-spec004.md`
- `.ai/prompts/task-handoff-spec004.md`

## Scope

可写：`specs/spec-004-provider-data-separation/acceptance.md`、`.ai/prompts/implementation-report-acceptance-spec004.md`。其余只读。

## Out of Scope

- 不修改代码 / 语料 / README / 文档 / 配置；不重新采样 / 不调用模型；不联网；不 commit / push / 切分支 / 创建子 Agent。

## Constraints

- 全量 `pnpm check`（应为 30 文件 / 482 测试）、`pnpm benchmark` 两次字节一致、`node scripts/build-real-benchmark.ts` + `cmp`、`pnpm sample:real --dry-run`、`pnpm fetch:hc3 --help`。
- 重点核验：
  1. **分类无混用**：`real/deepseek/` 下 ai 样本 provider=deepseek、无 ChatGPT 生成文本；`external/chatgpt/` 下 provider=chatgpt、无 DeepSeek 生成文本；`generic/human.jsonl` 全 label=human、无模型生成 note。
  2. **数据组成**：`deepseek-real-vs-generic-human.jsonl` 30 ai + 30 generic human（60 条、id 唯一、provider=deepseek、human note 标 generic）；旧混合文件不存在。
  3. **脚本 / 配置路径**：build 默认输出与现有文件字节一致；fetch 默认 `external/chatgpt/`；sample 默认 `real/deepseek/`；benchmark 配置 `deepseek-real` / `chatgpt-hc3` 路径正确，gate/report-only 语义不变。
  4. **重新测试**：benchmark exit 0；`deepseek-real` accuracy 0.6167 / recall 0.2333 / FPR 0；`chatgpt-hc3` 0.5 / 0 / 0 report-only；两次产物字节一致；README 中英真实检测描述为 generic human、数字 7/30、0/30，且无 ChatGPT 未实测结果。
  5. **文档 / 许可证 / 残留**：docs 分类规则、目录、复现、NOTICE（HC3 许可）同步；旧路径无功能性残留（测试内「已删除」断言除外）；链接可达；无密钥。
  6. **质量门禁**：482 测试、无 skip/only、无联网测试；core/prompts 冻结契约未改。
- 只记录实际执行结果；FAIL 列出可复现问题与返工项。

## Acceptance Criteria

- [ ] `acceptance.md` 含 Result（PASS / FAIL）、AC-1 ~ AC-8 覆盖表与证据、Validation（Risk Level、实际命令与结果）、Issues / Regression Risks / Required Rework。
- [ ] 至少包含：分类检查证据、数据组成、build/fetch/sample 默认路径、benchmark 两次一致、README 一致性、测试数量。
- [ ] `.ai/prompts/implementation-report-acceptance-spec004.md` 写入验收报告。

## Commands

```bash
git status --short --branch
pnpm check
pnpm benchmark
cp reports/benchmark.json /tmp/s4.json && pnpm benchmark >/dev/null && cmp /tmp/s4.json reports/benchmark.json
cp tests/fixtures/corpus/real/deepseek/deepseek-real-vs-generic-human.jsonl /tmp/s4-real.jsonl && node scripts/build-real-benchmark.ts && cmp /tmp/s4-real.jsonl tests/fixtures/corpus/real/deepseek/deepseek-real-vs-generic-human.jsonl
pnpm sample:real --dry-run --count 2
pnpm fetch:hc3 --help
node -e 'const fs=require("fs"); const rows=fs.readFileSync("tests/fixtures/corpus/generic/human.jsonl","utf8").trim().split("\n").map(JSON.parse); console.log(rows.length, new Set(rows.map(r=>r.label)), rows.every(r=>!/deepseek|chatgpt|model/i.test(r.note)))'
grep -rn "real/deepseek-real-vs-human\|external/hc3-zh-sample\|real/deepseek-sampled" --exclude-dir=node_modules --exclude-dir=.git . | head
grep -rInE 'sk-[A-Za-z0-9]{20,}|Bearer [A-Za-z0-9]{20,}' --exclude-dir=node_modules --exclude-dir=.git . | head
```

## Expected Output

最终消息返回 `# Acceptance Report`（Result / Spec Coverage / Validation / Issues / Regression Risks / Required Rework），说明分类是否真正隔离、数据来源与重新测试结果、README 是否只展示 DeepSeek；然后 `team_task_update` 将 task-17 标记 complete。不得修改业务代码或伪造结果。
