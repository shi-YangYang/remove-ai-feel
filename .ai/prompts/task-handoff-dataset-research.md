# Task Handoff — dataset-research：公开测试集调研与 HC3 中文样本接入

## Role

Implementation（数据调研 + 外部样本接入）

## Goal

完成公开 AI 文本检测数据集调研（≥8 个，含语言 / 规模 / 标签 / 许可证 / 获取方式 / 本环境可达性），并实现 `scripts/fetch-hc3.ts` 从 hf-mirror 下载 HC3 中文小样本、转换为项目 JSONL、附 CC BY-SA 4.0 归属文件；转换逻辑有测试。共享任务：`task-11`（开始前 claim）。

## Context

用户要求「调研更多测试集并继续测试」。`remove-ai-feel` 已有 benchmark（人工语料）与真实模型采样（另一并行任务）。本环境网络：`huggingface.co` 直连不可达，`hf-mirror.com` 可达（API 与文件下载），`api.github.com` 可达，`raw.githubusercontent.com` 不可达。HC3 数据集（Hello-SimpleAI/HC3，CC BY-SA 4.0）可通过 hf-mirror 获取中文子集：`medicine.jsonl`（约 2.7MB）与 `open_qa.jsonl`（约 2.9MB）是直接文件（非 LFS）；`all.jsonl` 为 LFS 大文件（73MB），不要下载。

## Project Mode

NEW

## Spec

- `specs/spec-003-real-data-eval/spec.md`（FR-5、边界条件、AC-4）
- `specs/spec-003-real-data-eval/plan.md`（外部数据集调研设计、HC3 接入、接口约定）
- `.ai/decisions/decision-006-real-data-eval.md`

## Relevant Files

必读：`AGENTS.md`、`constitution/tech-stack.md`、`.ai/rules/`、上述 Spec / Plan / Decision、已有 `docs/research/` 文档风格、`packages/cli/src/io.ts` 的语料格式（`CorpusSample`）、现有 `tests/fixtures/corpus/*.jsonl` 格式。

## Scope

可写：

- `docs/research/ai-text-datasets.md`（新建）
- `scripts/fetch-hc3.ts`（新建）、`scripts/fetch-hc3.test.ts`（新建）
- `tests/fixtures/corpus/external/`（新建：`hc3-zh-sample.jsonl`、`HC3-NOTICE.md`）
- `.ai/prompts/implementation-report-dataset-research.md`

只读：代码包、README、eval 配置、既有语料、根 `package.json`、specs / constitution / .ai 其他文件。

## Out of Scope

- 不修改代码包 / README / eval 配置 / 既有三份语料 / 根 package.json；不 commit / push / 切分支；不创建子 Agent。
- 不访问 huggingface.co 直连、OpenAI、Wikipedia；不下载 HC3 full / LFS 大文件；不引入依赖（Node 内置 fetch / fs / path 即可）。

## Constraints

- 技术约束：Node ≥24 原生 TS、ESM、可擦除语法、相对导入 `.ts`、零依赖、中文注释 / 错误。
- 调研文档 `docs/research/ai-text-datasets.md`：
  - ≥8 个公开数据集：至少包含 HC3、CHEAT、M4 / MGTBench、TuringBench、GPT-wiki-intro、RAID、SemEval-2024 Task 8、HART（或 DeFakeTextDetect / MGTBench 等）；
  - 每个记录：名称 / 语言 / 规模 / 标签结构 / 许可证 / 获取方式（HF / GitHub / 申请）/ 本环境可达性（直连 HF 不可达，hf-mirror 可用等）/ 与本项目适配度 / 是否已接入；
  - 元数据通过 `https://hf-mirror.com/api/datasets/<id>` 与 `api.github.com` 调研，注明查询时间与来源 URL；无法确认的项明确写「未核实」，不编造数字；
  - 环境可达性一节说明：HF 直连超时、hf-mirror 可用、GitHub API 可用 / raw 不可用。
- `scripts/fetch-hc3.ts`：
  - 参数：`--output <path>`（默认 `tests/fixtures/corpus/external/hc3-zh-sample.jsonl`）、`--mirror <url>`（默认 `https://hf-mirror.com`）、`--categories medicine,open_qa`（默认这两类）、`--limit <n>`（每类样本对数，默认 30，1..200）、`--notice <path>`（默认同目录 `HC3-NOTICE.md`）、`--help`；
  - 下载 URL 形如 `https://hf-mirror.com/datasets/Hello-SimpleAI/HC3/resolve/main/medicine.jsonl`（跟随 302；Node fetch 默认 follow）；处理非 2xx、超时（≥60s）、JSON 行解析错误 → exit 2 中文错误，**不写 partial 输出**；
  - HC3 行格式（每行一个 JSON 对象）：`{"question": "...", "human_answers": ["..."], "chatgpt_answers": ["..."]}`；对每类取前 `--limit` 行，每行取第 1 条 human 答案与第 1 条 chatgpt 答案；空 / 过短（<10 字）样本跳过并计数；
  - 输出 JSONL：`{ id, text, label:"human"|"ai", provider:"chatgpt", language:"zh", scene:"reply"|"chat"（可统一用 "reply" 或按类别映射）, note:"HC3/<category>/<index> · CC BY-SA 4.0" }`；id 唯一（如 `hc3-zh-medicine-human-001`、`hc3-zh-medicine-ai-001`）；总样本 ≤ 2×categories×limit，文件 ≤ 500KB；
  - 写 `HC3-NOTICE.md`：数据来源（Hello-SimpleAI/HC3、https://huggingface.co/datasets/Hello-SimpleAI/HC3、经 hf-mirror 获取）、许可证 CC BY-SA 4.0、版权、修改说明（抽样、格式转换、仅取每条首个回答）、生成命令与日期、免责声明；
  - 允许 `--categories` 同时包含 medicine 与 open_qa；失败时（任一类别下载失败）整体 exit 2 且不写输出。
- 测试 `scripts/fetch-hc3.test.ts`：用本地 fixture 字符串（2–3 行 HC3 格式）测试转换纯函数（导出 `convertHc3Content` 或类似）；断言字段 / 标签 / id 唯一 / limit / 跳过过短 / note；写入临时目录并断言 NOTICE 内容含 CC BY-SA 4.0 与来源；错误路径（非法 JSON 行）抛中文错误；下载函数可用假 fetch 注入（若将 HTTP 与转换拆分，请导出可注入 fetch 的函数）。不联网。
- 实际运行：完成后用脚本下载 HC3 中文样本（每类 30 对 → 120 条）到仓库，确认体积 ≤ 500KB；`pnpm exec vitest run scripts/fetch-hc3.test.ts` 通过；不要修改根 package.json（协调 Agent 添加 npm 脚本）。

## Acceptance Criteria

- [ ] `docs/research/ai-text-datasets.md` 覆盖 ≥8 数据集，字段齐全、来源可核对、环境可达性说明准确。
- [ ] `scripts/fetch-hc3.ts --help` 可用；实际运行生成 `tests/fixtures/corpus/external/hc3-zh-sample.jsonl`（120 条左右，human / ai 各半，id 唯一，label 合法）与 `HC3-NOTICE.md`（含 CC BY-SA 4.0 归属）。
- [ ] 转换 / 错误路径测试通过，不联网；脚本失败不产生 partial 文件。
- [ ] 下载样本体积 ≤ 500KB；未修改范围外文件；实施报告写入 `.ai/prompts/implementation-report-dataset-research.md`。
- [ ] 报告如实记录：调研到的数据集列表、HC3 下载条数与来源 URL、许可证、未能接入的数据集及原因。

## Commands

```bash
node scripts/fetch-hc3.ts --help
node scripts/fetch-hc3.ts --limit 5 --output /tmp/hc3-test.jsonl --notice /tmp/HC3-NOTICE.md
pnpm exec vitest run scripts/fetch-hc3.test.ts
# 实际运行（生成仓库样本）
node scripts/fetch-hc3.ts
wc -c tests/fixtures/corpus/external/hc3-zh-sample.jsonl
# 调研参考
curl -sS "https://hf-mirror.com/api/datasets/Hello-SimpleAI/HC3" | head -c 400
```

## Expected Output

最终消息返回 `# Implementation Report`（Summary / Files Changed / Important Decisions / Validation（Risk Level S2，实际命令与结果）/ Known Limitations / Remaining Questions），说明调研表格摘要、HC3 样本统计（源行数、输出条数、文件大小）、许可证归属与未接入数据集；然后 `team_task_update` 将 task-11 标记 complete。不得编造调研数据或下载失败却声称成功。
