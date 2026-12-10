# Implementation Report — acceptance spec-004

## Summary

对 spec-004（评测语料按提供方隔离与重新测试）完成独立验收，结论 **PASS**。AC-1 ~ AC-8 均通过；语料隔离、重新测试数字、脚本默认路径、README 口径、许可证归属与测试门禁均已亲自复跑或读取产物核验。

关键结果：

- `pnpm check`：EXIT 0；typecheck 与 Prettier 通过；30 个测试文件 / 482 个测试全部通过。
- `pnpm benchmark`：EXIT 0；`deepseek-real` 61.67% / 23.33% / 0%；`chatgpt-hc3` 50% / 0% / 0% 为 report-only；连续两次运行四份产物字节一致。
- `node scripts/build-real-benchmark.ts`：60 条（30 ai + 30 human），与仓库现有语料逐字节一致（sha256 `65ca495c…`）。
- `pnpm sample:real --dry-run --count 2` 与 `pnpm fetch:hc3 --help`：EXIT 0；默认路径分别为 `real/deepseek/` 与 `external/chatgpt/`。
- 分类检查：`real/deepseek/` 110 条全 `provider: deepseek` 且与 HC3 正文交集 0；`external/chatgpt/` 120 条全 `provider: chatgpt` 且与 DeepSeek 正文交集 0；`generic/human.jsonl` 30 条全 human、无 provider、与所有 AI 语料交集 0。
- 旧混合文件已删除；旧路径在 docs / reports / scripts / eval / 配置中无功能性引用。
- README 中英仅展示 DeepSeek 结果，描述 generic human，保留 7/30 与 0/30，无 HC3 / ChatGPT 未实测结果。
- `packages/core/src/types.ts`、`packages/prompts/src/types.ts` 哈希与 HEAD 相同；无新增依赖，lockfile 未变更。
- 无真实密钥、无 `.skip` / `.only` / `.todo`、测试内无真实全局网络调用。

本次记录两项非阻断文档问题：`docs/research/ai-text-datasets.md:234` 的 `HC3-NOTICE.md` 体积仍为 3,365 B（实际 3,751 B）；`docs/evaluation.md:104-129` 的配置示例未列 `deepseek-real`。两项均不影响 AC-1 ~ AC-8 的隔离、重测、许可证或链接结论。

本次只写两个验收产物，未修改业务代码、语料、README、业务文档或配置；未切换分支、未 commit / push、未创建子 Agent、未联网、未调用模型 API。按 handoff 运行 benchmark / build 会重写产物与真实评测集，运行前后字节和 sha256 一致。

## Validation

- Risk Level: **S2**（跨语料目录、脚本默认路径、benchmark 配置与产物、NOTICE 许可证、README / 文档与测试；检测规则、阈值、提示词与公共契约保持不变）。

| 检查            | 实际命令 / 操作                                                                                         | 实际结果                                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 全量门禁        | `pnpm check`                                                                                            | EXIT 0；typecheck 通过；Prettier 通过；30 个测试文件 / 482 个测试通过                                                  |
| benchmark       | `pnpm benchmark`，连续两次，`cmp` / `sha256sum -c`                                                      | EXIT 0；2 个 gate 达标，1 个 report-only 仅报告；四份产物两次字节一致，且与运行前基线一致                              |
| 真实评测集组装  | 备份后 `node scripts/build-real-benchmark.ts` + `cmp`                                                   | EXIT 0；60 条（30 ai + 30 human）；字节一致；sha256 `65ca495c…`                                                        |
| 组装错误路径    | `--human-limit 31` 输出到临时路径                                                                       | EXIT 2；中文错误；目标文件未创建                                                                                       |
| 采样 dry-run    | `pnpm sample:real --dry-run --count 2`                                                                  | EXIT 0；默认为 `tests/fixtures/corpus/real/deepseek/deepseek-sampled.jsonl`；未联网                                    |
| HC3 帮助        | `pnpm fetch:hc3 --help`                                                                                 | EXIT 0；默认输出 `tests/fixtures/corpus/external/chatgpt/hc3-zh-sample.jsonl`，NOTICE 同目录                           |
| 语料分类与交集  | Node 解析全部 JSONL                                                                                     | generic 30 全 human、无 provider；real/deepseek 110 条全 deepseek；external/chatgpt 120 条全 chatgpt；跨目录正文交集 0 |
| 真实评测集来源  | Node 对比评测集与采样 / generic                                                                         | AI 文本逐条对应 `deepseek-sampled.jsonl`；human 文本逐条对应 `generic/human.jsonl`；60 个唯一 id；note 来源标注正确    |
| 指标交叉核对    | `pnpm raf -- eval ... --provider deepseek --min-accuracy 0.55 --json`                                   | 60 条；accuracy 0.6167；recall 0.2333；FPR 0；混淆矩阵与报告一致                                                       |
| README / 文档   | 对照 `reports/benchmark.*`、`reports/real-rewrite.*`、中英 README、`docs/evaluation.md`                 | 74.23 / 1.67、12.05 / 1.88、40.00% / 87.50%、22.9 / 20.7、16/4、7/30、0/30 一致；无 HC3 / ChatGPT 结果                 |
| 旧路径          | `find` + `grep`（排除 node_modules / .git）                                                             | 旧文件不存在；功能路径无命中；剩余命中仅为历史 specs / `.ai` 与删除断言                                                |
| 文档链接 / SVG  | Markdown 相对链接检查；Python XML 解析                                                                  | 49 个相对链接 0 broken；SVG 合法；真实图含 generic human、30 / 30 与 provider deepseek                                 |
| 许可证          | 阅读 `HC3-NOTICE.md`、`REAL-DATA-NOTICE.md`，统计 note                                                  | HC3 整体 CC BY-SA 4.0；medicine 30+30 全 CC BY-NC 4.0；open_qa 30+30 全 CC BY-SA 4.0；real 目录说明 generic human      |
| 密钥            | 正则扫描 `sk-` / `Bearer` / 会话头值；检查 `.env` / `.gitignore`                                        | 仅测试假值与文档占位；`.env` 不存在且被忽略                                                                            |
| 冻结契约 / 依赖 | `git hash-object` 对比 HEAD；`git diff -- packages/core packages/prompts`；检查 package.json / lockfile | core / prompts types.ts 哈希一致；core / prompts 无 diff；无新增依赖                                                   |
| 测试完整性      | grep 测试标记、全局 fetch；统计测试文件数                                                               | 30 个测试文件；无 `.skip` / `.only` / `.todo` / `.fails`；测试中无真实全局 `fetch(` 调用                               |
| 工作区          | `git status --short --branch`                                                                           | 在 `dev`；未 commit / push / 切分支；验收产物之外的业务文件未修改                                                      |

## Findings

- AC-1 ~ AC-8 全部 PASS；独立验收未采信实施报告的 PASS 结论，关键项均重新运行或读取产物。
- I-1（非阻断）：`docs/research/ai-text-datasets.md:234` 的 `HC3-NOTICE.md` 体积 3,365 B 与实际 3,751 B 不一致。
- I-2（非阻断）：`docs/evaluation.md:104-129` 的配置示例未列实际配置中的 `deepseek-real`。
- 残余风险：`deepseek-real` 阈值接近当前指标；30 + 30 小样本与真实语料的 1 字 / 截断样本会压低 recall；HC3 report-only 结果不代表 ChatGPT 实测；generic 文本与人工语料 human 半复用正文。

## Files Changed

| 文件                                                      | 改动                                                                 |
| --------------------------------------------------------- | -------------------------------------------------------------------- |
| `specs/spec-004-provider-data-separation/acceptance.md`   | 新增独立验收报告：Result、AC-1 ~ AC-8 覆盖、Validation、Issues、风险 |
| `.ai/prompts/implementation-report-acceptance-spec004.md` | 本验收实施报告                                                       |

## Result

**PASS**。AC-1 ~ AC-8 通过；无阻断返工项。I-1 / I-2 为可选文档清理，不影响本次结论。
