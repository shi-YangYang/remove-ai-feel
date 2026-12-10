# Implementation Report — dataset：扩充 DeepSeek 中文标注测试集（spec-002 FR-7 / AC-7）

## Summary

将 `tests/fixtures/corpus/deepseek.jsonl` 从 24 条（12 ai + 12 human）扩充到 **60 条（30 ai + 30 human）**：

- 现有 24 条（zh-ai-01..12 / zh-human-01..12）**逐字节保持不变**（`git diff` 仅 36 行新增、0 行删除；与 `HEAD` 前 24 行 `cmp` 一致），新增 `zh-ai-13..30`（18 条）与 `zh-human-13..30`（18 条）。
- 新增 AI 类覆盖总结腔、客服腔、书面连接词、否定平行、元关系评论、元话语、心理咨询腔、旁白 / 情绪解释、公文腔、宣传腔、导览腔、分点列举、Markdown、emoji、破折号、空转词 + 伪严谨、中英混排等类别；**单条只含 1–3 类信号**，不堆满规则，长短不一（可见长度 14–133 字）。
- 新增 human 类为自然的人类写法：口语聊天、社媒动态、评论回复、内心碎念、职场沟通、工作日记、个人随笔、正式书面语（请假说明 / 周报）等；含克制的文学书面语与职场正式语体等难例，未针对检测器刻意规避风险表达，也未刻意制造命中。
- `tests/fixtures/corpus/benchmark.jsonl` 重写为 **deepseek.jsonl（60 条）+ chatgpt.jsonl（22 条）的并集**（82 条，41 ai + 41 human），与既有约定一致（已用 `git show HEAD` 核对：旧 benchmark 恰为旧 deepseek + chatgpt 的顺序拼接）。
- `chatgpt.jsonl`、代码、测试、阈值、文档、README 均未修改。

**标注方法声明（诚实性）**：36 条新样本的文本与标注在运行任何检测之前一次性定稿（写入脚本固化），之后只运行了 1 次语料集成测试与 1 次 `eval` 用于如实汇报指标，**没有根据检测器逐条结果筛选、替换或调参样本**。

## Files Changed

写作用域内：

| 文件                                           | 改动                                                            |
| ---------------------------------------------- | --------------------------------------------------------------- |
| `tests/fixtures/corpus/deepseek.jsonl`         | 24 → 60 行（+36 行，现有 24 行未动；30 ai / 30 human，id 唯一） |
| `tests/fixtures/corpus/benchmark.jsonl`        | 46 → 82 行（deepseek 60 + chatgpt 22 顺序拼接并集，id 唯一）    |
| `.ai/prompts/implementation-report-dataset.md` | 本报告                                                          |

写作用域外：无。`git status` 中 `AGENTS.md`、`packages/cli/src/benchmark/`、`specs/spec-002-*` 等改动属于协调 Agent / benchmark-agent 的并行工作，与本任务无关。

## Important Decisions

1. **现有 24 条保持字节级不变**：通过「读取既有行原文 → 追加新行」的方式写入，而非重新序列化全文件；`git diff` 验证仅新增 36 行。
2. **benchmark.jsonl 采用顺序拼接而非去重合并**：先核对 `HEAD` 上旧 benchmark 与「旧 deepseek + 旧 chatgpt」完全一致，再按同一约定生成新文件，降低与基准机制（`benchmark` 命令 / 测试断言）的集成风险。
3. **AI 样本按「已知 AI 腔类别」设计，而非按规则得分设计**：每条 note 记录其语域 / 腔调类别；长度与场景分散（新增 AI：post 5 / reply 4 / long-form 3 / chat 3 / thought 3；新增 human：chat 5 / post 4 / thought 3 / long-form 3 / reply 3），既有单规则样本（如 zh-ai-24 仅总结腔、zh-ai-28 仅破折号 + 空转词），也有多信号样本（如 zh-ai-27 科普长文）。
4. **human 样本保持自然语域，不为降 FPR 而删改**：正式书面语（zh-human-22 请假说明、zh-human-26 文学随笔、zh-human-30 周报）按真实人类写法录入；`note` 只写类别，不做检测器相关描述。
5. **标注字段与既有行完全一致**：`id / text / label / provider=deepseek / language=zh / scene / note`，scene 取值限定 `chat|post|reply|long-form|thought`；两个文件均为 UTF-8 JSONL、每行一个对象、末尾换行。

## Validation

- Risk Level: **S1**（仅数据内容变更；未改任何代码 / 测试 / 阈值 / 文档）
- Checks Performed（实际执行命令与结果）：
  - `pnpm exec vitest run tests/integration/corpus.test.ts` → **Test Files 1 passed (1)，Tests 8 passed (8)**，exit code 0。
  - 结构校验脚本（node 读取三份 JSONL）→ deepseek **60 行 / ai 30 / human 30 / id 唯一 60**；chatgpt 22 行未动；benchmark **82 行 / ai 41 / human 41 / id 唯一 82**；`benchmark` id 集合 == deepseek ∪ chatgpt（82 个）；全部行 `provider=deepseek、language=zh`；字段集合恰为 `id,text,label,provider,language,scene,note`。
  - `git diff --numstat -- tests/fixtures/corpus/` → 两文件各 `36 0`（仅新增）；`head -n 24 deepseek.jsonl | cmp` 与 `HEAD` 版本一致 → 现有 24 条未改。
  - `node packages/cli/src/index.ts eval tests/fixtures/corpus/deepseek.jsonl --provider deepseek --json`（仅用于报告事实）→ exit 0；accuracy **1.0**、recall **1.0**、FPR **0**、avgAiScore **74.23** / avgHumanScore **1.67**；混淆矩阵 ai 类 `{human:0, mild:6, ai:24}`、human 类 `{human:30, mild:0, ai:0}`。
  - `node packages/cli/src/index.ts eval tests/fixtures/corpus/benchmark.jsonl --json`（仅用于报告事实）→ exit 0；82 条 accuracy **1.0**、recall **1.0**、FPR **0**、avgAiScore **72.07** / avgHumanScore **1.22**；混淆矩阵 ai 类 `{human:0, mild:8, ai:33}`、human 类 `{human:41, mild:0, ai:0}`。
  - 新增 36 条的检测事实：18 条 AI 中 12 条判 `ai`、6 条判 `mild`（zh-ai-20/26/27/28/29/30；`mild` 仍计为检出），18 条 human 全部判 `human`；中文 AI 规则覆盖：既有的 11 条必测规则（summary-tone / service-tone / written-connector / negation-parallel / meta-ai / emotion-narration / official-tone / therapist-tone / marketing-hype / guide-tone / mirror-echo）均被命中，AI 样本累计命中 21/22 条中文规则。
  - 未执行：`pnpm typecheck` / `pnpm test` / `pnpm format:check`（本任务仅改数据文件、交接要求只跑 scoped corpus 测试，故未扩大验证范围）。

## Known Limitations

1. **语料指标过于完美（accuracy / recall = 1.0、FPR = 0）**：这是如实结果，不动样本凑数。原因可解释——新增 AI 样本按项目「已知 AI 腔」类别撰写，而检测规则本就来自同一批类别经验；该语料是**手工构造的规则覆盖测试集**，不代表真实大规模模型输出的泛化能力。README / benchmark 报告需按 spec-002 风险表如实写明该局限，不得把 100% 当作真实泛化指标。
2. `docs/evaluation.md` 中「当前规模：deepseek 24 条 / chatgpt 22 条 / benchmark 46 条」与 fixtures 基线数字（12/12、11/11 等）已过时（实际 60 / 22 / 82）；该文件不在本任务写作用域，**需由 benchmark-agent / 协调 Agent 在 spec-002 文档更新时同步**（否则文档与语料不一致，可能影响 AC-9）。
3. `benchmark.jsonl` 中 deepseek 新增样本与 benchmark 机制产出的按 provider 分组统计：`chatgpt` 组仍 22 条（未动）；deepseek 组 60 条。
4. 标注主观性：个别 AI 样本被判 `mild` 属临界样本（如 zh-ai-28 破折号 + 空转词），保留而非删除，以保证语料真实性；human 样本的“难例”（正式书面语）本次恰好未被误判，不代表换语境后仍不误判。
5. 样本仍为中文单语手写短文本，无真实模型输出采集（无密钥 / 不联网），Phase 2 需用真实输出扩充并重新标定。

## Remaining Questions

- 无阻塞问题。
- 交接事项：协调 Agent 运行 `pnpm benchmark` 时，`eval/benchmark.config.json` 的阈值（minAccuracy 0.85 / minRecall 0.8 / maxFalsePositiveRate 0.2）预计全部 PASS（exit 0）；结果图 / JSON 中的数据集规模应显示 60 条（30 ai + 30 human）。
- 交接事项：`docs/evaluation.md` 的语料规模与基线数字需同步更新（见 Known Limitations 2）。
