# Implementation Report — 公开测试集调研与 HC3 中文样本接入（spec-003 FR-5 / task-11）

## Summary

完成 spec-003 FR-5：

1. **调研文档**：新建 `docs/research/ai-text-datasets.md`，覆盖 10 个可核实的公开 AI 文本检测数据集（HC3、CHEAT、M4、MGTBench、TuringBench、GPT-wiki-intro、RAID、SemEval-2024 Task 8、ArguGPT、OpenLLMText），逐项记录语言 / 规模 / 标签结构 / 许可证 / 获取方式 / 本环境可达性 / 适配度 / 接入状态；另设「未纳入 / 未核实」清单（HART、DeFakeTextDetect、HF `acmc/cheat` 身份、MGTBench 数据、M4 大文件、SemEval 官方数据）。
2. **下载 / 转换脚本**：新建 `scripts/fetch-hc3.ts`（零依赖、Node 原生 TS、中文注释与错误），实现镜像下载、按 `--limit` 抽取、HC3 → 项目语料 JSONL 转换、CC BY-SA 4.0 归属文件生成；失败统一 exit 2 且不写 partial 文件。
3. **测试**：新建 `scripts/fetch-hc3.test.ts`，26 个用例，全部不联网（注入假 fetch；写盘只落系统临时目录），覆盖转换字段 / 标签 / limit / 跳过空与过短 / 去重 / note、归属文件内容、参数校验、下载错误与重试、主流程成功与失败退出码、500KB 体积上限、`--help`。
4. **实际接入**：从 hf-mirror 实际下载 HC3 中文版 `medicine.jsonl`（1,074 行 / 1,609,192 B）与 `open_qa.jsonl`（3,293 行 / 6,529,129 B），生成 `tests/fixtures/corpus/external/hc3-zh-sample.jsonl`（120 条：60 human + 60 ai，83,855 B ≪ 500KB）与 `tests/fixtures/corpus/external/HC3-NOTICE.md`（3,365 B，含 CC BY-SA 4.0 归属与更严格源许可说明）。

## Files Changed

新增（均在 task-11 写作用域内）：

- `docs/research/ai-text-datasets.md` — 公开数据集调研（10 个数据集 + 可达性实测 + HC3 接入说明 + 未核实清单）。
- `scripts/fetch-hc3.ts` — HC3 中文子集下载 / 抽取 / 转换 / NOTICE 生成脚本。
- `scripts/fetch-hc3.test.ts` — 脚本与转换逻辑测试（26 用例，不联网）。
- `tests/fixtures/corpus/external/hc3-zh-sample.jsonl` — 实际下载转换产物（120 条，83,855 B）。
- `tests/fixtures/corpus/external/HC3-NOTICE.md` — 归属 / 来源 / 修改说明 / 统计 / 免责声明。
- `.ai/prompts/implementation-report-dataset-research.md` — 本报告。

未修改：代码包（core / prompts / rewriter / cli）、README（中英）、eval 配置、既有三份语料、根 `package.json`、specs / constitution / `.ai` 其他文件。未 commit / push / 切分支；未创建子 Agent。

> 说明：`vitest.config.ts` 与 `tsconfig.json` 的 include 由协调 Agent（lead）修改以覆盖 `scripts/**`，不属于本 Agent 改动。

## Important Decisions

1. **默认数据集改为 `Hello-SimpleAI/HC3-Chinese`（任务交接中的 URL 有误）**。实测 `Hello-SimpleAI/HC3` 的 `medicine.jsonl`（2,683,640 B）与 `open_qa.jsonl`（2,910,828 B）内容是**英文**，与「中文子集 / language: zh」矛盾；中文内容在独立仓库 `Hello-SimpleAI/HC3-Chinese`（medicine 1,609,192 B / open_qa 6,529,129 B）。脚本默认用 HC3-Chinese，并支持 `--dataset` 覆盖；调研文档第二节记录了两仓库区别与体积证据。
2. **许可证逐子集处理（保留 CC BY-SA 4.0 归属，同时不误报 medicine 许可）**。HC3 整体 CC BY-SA 4.0，但官方声明「源数据许可更严格时以其为准」；中文 medicine 子集源自 CC BY-NC 4.0 的 Chinese Medical Dialogue。因此：样本 `note` 中 medicine 标 `CC BY-NC 4.0`、open_qa 标 `CC BY-SA 4.0`；`HC3-NOTICE.md` 同时写明整体 CC BY-SA 4.0 与 medicine 的更严格许可。若项目要求仓库内外部样本全部为 CC BY-SA 兼容，可把默认子集改为 `open_qa,finance`（脚本已支持，需协调侧决策）。
3. **「失败不写 partial 文件」用「先完成全部下载与转换，再原子写盘」实现**：任一子集下载 / JSON 解析 / 体积校验失败时，两个输出文件都不会创建；写盘先写同目录临时文件再 rename，失败时清理临时文件。
4. **归属文件使用列表而非 Markdown 表格**：`pnpm format:check`（Prettier）会重排 Markdown 表格，脚本动态生成的表格无法保证与仓库格式检查一致；改用列表后脚本输出本身通过 Prettier 检查，`node scripts/fetch-hc3.ts` 重跑产物与已提交文件字节一致。
5. **下载重试策略**：对 429 / 500 / 502 / 503 / 504 与网络错误最多重试 3 次、间隔 1.5s（实测 hf-mirror 突发请求会 429，重试可提高脚本稳定性）；非重试状态码（如 404）立即失败。
6. **`provider: "chatgpt"` 表示语料来源**（HC3 是 ChatGPT 对比语料），human 样本并非 ChatGPT 生成；评测按 `label` 区分，文档已注明避免误用。

## Validation

- Risk Level: **S2**（新增脚本 + 测试 + 调研文档 + 外部语料样本；不改变既有业务代码与评测语义）

- Checks Performed:

  | 检查                 | 命令 / 操作                                                                                                                                                | 实际结果                                                                                                              |
  | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
  | 脚本测试             | `pnpm exec vitest run scripts/fetch-hc3.test.ts`                                                                                                           | 26/26 通过（不联网）                                                                                                  |
  | 类型检查             | `pnpm exec tsc -p tsconfig.json --noEmit`                                                                                                                  | exit 0                                                                                                                |
  | 全量测试             | `pnpm test`（仓库根）                                                                                                                                      | 25 个测试文件 / 449 个用例全部通过（包含本任务新增 26 例）                                                            |
  | 格式化（本任务文件） | `pnpm exec prettier --check docs/research/ai-text-datasets.md scripts/fetch-hc3.ts scripts/fetch-hc3.test.ts tests/fixtures/corpus/external/HC3-NOTICE.md` | 全部通过                                                                                                              |
  | `--help`             | `node scripts/fetch-hc3.ts --help`                                                                                                                         | 输出中文用法 / 选项 / 退出码 / 许可证说明，exit 0                                                                     |
  | 实际下载与转换       | `node scripts/fetch-hc3.ts`                                                                                                                                | exit 0；medicine 读取 30 行 → human 30 + ai 30；open_qa 读取 30 行 → human 30 + ai 30；输出 120 条 / 81.9 KB          |
  | 源数据核对           | 下载后 `wc -l` / `wc -c` / JSON 键检查                                                                                                                     | medicine 1,074 行 / 1,609,192 B；open_qa 3,293 行 / 6,529,129 B；键均为 `question/human_answers/chatgpt_answers`      |
  | 语料格式校验         | 用 `packages/cli/src/io.ts` 的 `parseCorpus` 解析生成文件                                                                                                  | 120 条、human 60 / ai 60、id 唯一、provider=chatgpt、language=zh、scene=reply，全部合法                               |
  | 产物体积             | `wc -c` / 500KB 上限逻辑                                                                                                                                   | 83,855 B ≤ 512,000 B                                                                                                  |
  | 确定性               | 连续运行脚本两次并 `md5sum -c`                                                                                                                             | 两次 JSONL 与 NOTICE 字节一致                                                                                         |
  | 自定义参数冒烟       | `--limit 5 --output /tmp/... --notice /tmp/...`                                                                                                            | exit 0；20 条 / 13,256 B；NOTICE 生成                                                                                 |
  | 错误路径             | `--mirror https://127.0.0.1:9`                                                                                                                             | exit 2；中文错误 `下载 HC3 子集失败：medicine（网络错误：fetch failed；URL：...）`；未创建 partial 文件               |
  | 全仓库 format:check  | `pnpm exec prettier --check .`                                                                                                                             | 仅 `specs/spec-003-real-data-eval/plan.md` 不合规（不在本任务写作用域，交由协调 Agent 处理）；本任务 4 个文件全部通过 |

- Result: **通过**（本任务范围）。仓库级 `pnpm format:check` 目前因 `specs/spec-003-real-data-eval/plan.md` 未格式化而失败（属协调侧文件，本 Agent 未修改）。

## Known Limitations

1. **外部数据集只接入 HC3-Chinese 小样本**：其余 9 个数据集因纯英文、GB/TB 级体积、外部网盘、许可证未核实、官方入口不可达（SemEval-2024 Task 8 官方 GitHub 返回 HTTP 451 DMCA）等原因未接入；无中文公开集可替代。
2. **抽样方式非随机**：HC3 每个子集取文件前 30 行（按原始顺序），不是随机抽样，样本代表性有限；外部样本只用于交叉验证，不进 README 图表（decision-006）。
3. **medicine 子集为 CC BY-NC 4.0**：与仓库整体 MIT 许可并存时需注意外部数据目录的许可证边界；`HC3-NOTICE.md` 已单独说明。是否需要把默认子集改为 `open_qa,finance` 属协调侧决策。
4. **部分调研信息标注「未核实」**：本环境 `web_search` 不可用（HTTP 402）、`raw.githubusercontent.com` 不可达，导致 CHEAT 官方入口、部分数据集体量 / 许可证版本、SemEval 官方语言清单等无法二次核对；文档已逐项标注，未编造数字。
5. **未验证实际下载的候选数据**：M4（38 个 JSONL，约 1.0GB，需 raw.githubusercontent）、MGTBench（Google Drive）、TuringBench / GPT-wiki-intro / RAID / OpenLLMText（LFS 大文件或来源不明）均只核对元数据，未实际下载。
6. **未添加根 npm 脚本**：`package.json` 的 `fetch:hc3` 脚本按任务分工由协调 Agent 添加；当前通过 `node scripts/fetch-hc3.ts` 运行。
7. **任务交接中的默认 URL / 体积与中文需求不一致**：已按「中文子集」语义修正为 HC3-Chinese，并在调研文档与 NOTICE 中记录证据；若验收方按旧 URL 核对需注意此差异。

## Remaining Questions

1. 协调 Agent 是否需要在根 `package.json` 增加 `"fetch:hc3": "node scripts/fetch-hc3.ts"`（写作用域外，本 Agent 未改）。
2. 是否需要在 `eval/benchmark.config.json` 中新增外部 HC3 数据集（任务分工由协调 Agent 在组装阶段处理）；本样本已按 `parseCorpus` 校验可直接使用。
3. medicine 子集 CC BY-NC 4.0 与仓库分发策略是否可接受；若需纯 CC BY-SA 兼容，可切换默认子集为 `open_qa,finance`（脚本与 NOTICE 支持，需重跑并更新文档统计）。
4. 仓库级 `pnpm format:check` 当前失败于 `specs/spec-003-real-data-eval/plan.md`（非本任务文件），请协调 Agent 修复后再跑完整门禁。
