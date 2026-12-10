# Implementation Report — Acceptance：spec-002 评测基准与 README 结果

## Summary

作为与 `benchmark-agent`、`dataset-agent` 均无关的独立验收 Agent（`task-9`），对 spec-002「评测基准机制、结果图、README 结果」做独立验收。未采信两份实施报告结论：亲自运行全量质量门禁与 `pnpm benchmark`（两次）、复核确定性、独立交叉计算指标、复现配置 / 语料 / 阈值 / 写盘错误路径与多数据集多 provider 路径，并逐项核对 README 真实性、SVG 内容与转义、语料规模与并集、测试数量与改动范围。

**Result: PASS**（详见 `specs/spec-002-eval-benchmark/acceptance.md`）。AC-1 ~ AC-10 全部通过；无阻塞问题、无需返工；记录 5 条非阻塞文案 / 精度建议。

本轮未修改任何业务代码、测试、语料、README、文档或配置；仅写入本报告与 `specs/spec-002-eval-benchmark/acceptance.md` 两个验收产物。未切分支、未 commit / push、未联网、未创建子 Agent。

## Files Changed

新增（写作用域内）：

| 文件                                                      | 说明                                                                                                                |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `specs/spec-002-eval-benchmark/acceptance.md`             | 验收结果：Result / Spec Coverage（AC-1 ~ AC-10、FR、边界条件、范围）/ Validation / Issues / Risks / Required Rework |
| `.ai/prompts/implementation-report-acceptance-spec002.md` | 本验收复验报告                                                                                                      |

写作用域外无任何修改；`git status` 中交付物仍为既有未提交状态，未新增 commit。

## Important Decisions

1. **不采信实施报告结论，关键 AC 全部自行实测或阅读断言**：`pnpm benchmark`、退出码、README 数字、SVG 数值、语料统计、测试数量、错误路径均重新执行 / 独立计算，未直接引用实施报告的自测数字。
2. **确定性验证采用「运行前备份 + 连续两次运行 + SHA-256」三重对比**：首次运行前备份仓库产物，运行后与备份 `cmp`，再运行第二次与首次 `cmp`，三个产物的 SHA-256 完全一致，确认产物真实来自 `pnpm benchmark` 且同输入字节可复现。
3. **指标正确性用两路独立证据**：① 同语料 `raf eval --json`（spec-001 已验收的独立实现）与 `benchmark --json` 逐字段对比；② 自写脚本对混合语料按混淆矩阵公式独立复算 accuracy / precision / recall / FPR / F1 / 平均分 / 分布，避免只信被测代码的单元测试。
4. **错误路径全部在 `/tmp` 临时配置 + 临时输出目录复现**，避免污染仓库产物；覆盖非法配置、空 / 非法 / 缺字段语料、重复 id、多数据集中途失败（验证无 partial 产物）、阈值失败 exit 1 仍写产物、输出不可写 exit 2、`--help` / `--json` / 非法参数。
5. **README 真实性以「中英评测节 + SVG 文本 + JSON 数字」三方对照**：评测节与 SVG 中 `chatgpt` 零命中；数字逐项对齐 JSON（平均分 README 为一位小数舍入，记入非阻塞观察）；并核对结果图相对路径、链接可达与 XML 合法性。
6. **改动范围独立核验**：`git status` 确认 core / prompts / rewriter / 冻结 `types.ts` / spec-001 / `chatgpt.jsonl` 均未改动；既有测试仅同步 2 处语料规模期望值；测试总数 314 → 366（+52，全部为 benchmark 相关）。
7. **不把非阻塞文案问题升级为返工**：`docs/evaluation.md` 两处描述精度、README 平均分舍入与未显式标注「ChatGPT 未实测」、README 删除 Style baseline 行等，均为不影响 AC-4 / AC-6 / AC-9 实质判定的事项，记入 acceptance Issues 并给出修改建议，不阻塞 PASS。

## Validation

- Risk Level: **S2**（CLI 新命令与 benchmark 模块、配置 / 产物格式、语料扩充与文档；不涉及数据库 / 认证 / 公共 API 契约变更；按 handoff 执行全量门禁 + 关键行为定向复现）。
- 环境：Node v24.20.0、pnpm 12.17.0、Vitest 5.1.2、TypeScript 7。

| 检查                           | 命令 / 方式                                                                               | 实际结果                                                                                                                                                                |
| ------------------------------ | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 依赖与锁文件                   | `pnpm install --frozen-lockfile`                                                          | exit 0（Lockfile is up to date, resolution step is skipped）                                                                                                            |
| 类型检查                       | `pnpm typecheck`                                                                          | exit 0                                                                                                                                                                  |
| 全量测试                       | `pnpm test`                                                                               | **21 files / 366 tests passed / 0 failed / 0 skipped**（core 107 / prompts 90 / rewriter 39 / cli 105 / integration 25；基线 314 + 52）                                 |
| 格式检查                       | `pnpm format:check`                                                                       | exit 0（All matched files use Prettier code style!）                                                                                                                    |
| 综合检查                       | `pnpm check`                                                                              | exit 0                                                                                                                                                                  |
| 一键评测（首次）               | `pnpm benchmark`                                                                          | exit 0；60 条（30/30），accuracy / precision / recall / F1 100.00%、FPR 0.00%，平均分 AI 74.23 / human 1.67，混淆矩阵 `ai{0,6,24}` / `human{30,0,0}`，三产物生成        |
| 确定性（连续两次）             | 备份产物 → 再运行 → `cmp` + SHA-256                                                       | JSON `2b21b415…` / MD `ce4a7f39…` / SVG `b12c3daf…`，两次及与运行前备份逐字节一致                                                                                       |
| 指标交叉核对                   | `raf eval --json` vs `benchmark --json`；独立脚本复算混合语料                             | 两命令 total / accuracy / recall / FPR / 平均分 / 混淆矩阵逐项相同；独立复算 5 条混合语料 accuracy 0.6、recall / precision / F1 0.6667、FPR 0.5、分布与混淆矩阵全部一致 |
| 错误路径（配置 / 语料）        | `/tmp` 临时配置实跑 8 类非法配置 + 8 类非法语料                                           | 均 exit 2 中文错误，产物数 0（无 partial）                                                                                                                              |
| 多数据集中途失败               | 第一数据集正常 + 第二数据集缺失                                                           | exit 2；第一个数据集的 JSON / MD / SVG 均未写出                                                                                                                         |
| 阈值失败                       | 2 条 human 文本标 ai 的临时语料                                                           | exit 1；JSON / MD / SVG 全部写出，`passed=false`、`recall=0`、`accuracy=0.5`                                                                                            |
| 写盘失败                       | 输出父路径被普通文件占用                                                                  | exit 2「无法写入产物…」，无产物                                                                                                                                         |
| `--json` / `--help` / 非法参数 | 临时配置实跑                                                                              | `--json` 输出可解析完整报告（失败场景 exit 1）；`--help` exit 0；未知选项 / 位置参数 exit 2                                                                             |
| 多数据集 + 多 provider         | 真实 deepseek + chatgpt 语料 + 临时配置                                                   | exit 0；deepseek 60 条 / chatgpt 22 条指标独立；仅 chart 数据集出图（1 个 SVG）                                                                                         |
| 相对路径解析                   | 在 `/tmp` 以相对路径 `--config` 运行                                                      | 输出落在配置文件目录旁，路径解析正确                                                                                                                                    |
| README 真实性                  | 抽取中英 Evaluation 节并脚本比对 JSON                                                     | 图引用存在；12 项规模 / 指标 / 检出构成 / 仅 DeepSeek / 局限声明命中；节内 `chatgpt` 零命中；3 个本地链接可达；平均分一位小数舍入（记录）                               |
| SVG 内容与转义                 | XML 解析 + 文本 / 数值 / 柱高比对                                                         | XML 合法；数据集规模、五项指标、混淆矩阵计数、8 根分布柱高度、平均分、PASS、生成命令脚注均与 JSON 一致；无裸 `&`、无 ChatGPT、无时间戳 / 绝对路径                       |
| 语料                           | 结构脚本 + `HEAD` 对比 + corpus 集成测试                                                  | deepseek 60（30/30、id 唯一、前 24 行逐字节未变、仅追加 36 行）；chatgpt 22 未改；benchmark 82 = 顺序并集且 id 唯一；corpus 测试 8 passed                               |
| 测试质量 / 数量                | 测试输出、grep skip / only / todo、逐文件计数                                             | 366 = 314 + 52（config 11 / metrics 13 / chart 8 / report 9 / CLI 11）；既有包计数不变；无 skip / only / todo                                                           |
| 改动范围 / 契约                | `git status` / `git diff --numstat` / typecheck                                           | core / prompts / rewriter / 冻结 types / spec-001 / chatgpt.jsonl 无改动；仅 cli.test.ts 同步 2 个规模期望值；无新增依赖、lockfile 未变                                 |
| 文档一致性                     | 对照 config.ts / command / report / chart 核对 docs/evaluation.md 与 docs/architecture.md | 配置字段、命令、退出码、产物、默认阈值、模块职责一致；2 处非阻塞文案精度问题记入 Issues                                                                                 |
| Git / 安全                     | `git status / log / branch`；无网络 / 密钥检查                                            | `dev` 分支 2 个既有提交，无新增 commit / push / 切换；未联网、无真实密钥；仅两个验收文件为新增                                                                          |

- Result: **PASS** — AC-1 ~ AC-10 全部通过；一键运行、确定性、错误路径、图表与 README 真实性、语料与测试数量均获独立证据；无阻塞问题。

## Known Limitations

1. 非阻塞文案精度问题：`docs/evaluation.md` 中「`eval` 会输出上述指标」与「各语料规模以 reports 为准」两句在新指标 / 单数据集产物语境下不够精确（详见 acceptance Issues 1–2）；不影响 AC-9 的配置格式 / 命令 / 产物 / 默认阈值准确性与 benchmark 指标定义准确性判定。
2. README 平均分按一位小数展示（74.2 / 1.7），与 JSON / SVG / MD 两位小数（74.23 / 1.67）为一致舍入关系，非数字不一致；建议后续统一两位小数便于逐位核对。
3. README 评测节未显式写「ChatGPT 未实测」（`docs/evaluation.md` 已写明），仅声明「结果仅覆盖 DeepSeek」；AC-4 / AC-6 以不出现未实测结果为准，已满足。
4. README Providers 表在本次改动中删除了 spec-001 的 `Style baseline` 行（有效信息，与 docs/research 一致），属 spec-002 计划范围外的无关改写；建议恢复或记录理由。
5. 100% 指标来自手工构造的规则覆盖语料，非真实模型流量；README / docs 已声明局限，但外部引用需保留该上下文。

## Remaining Questions

- 无阻塞问题。建议协调 Agent 汇总时决定是否顺手处理非阻塞项：① 修正 `docs/evaluation.md` 两句表述；② README 平均分统一两位小数；③ 评测节补「ChatGPT 未实测」一句；④ 恢复或说明 README `Style baseline` 行的删除。
