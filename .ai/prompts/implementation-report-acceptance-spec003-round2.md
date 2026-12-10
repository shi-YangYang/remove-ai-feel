# Implementation Report — acceptance spec-003 round 2

## Summary

对 spec-003 返工结果完成第 2 轮独立验收，结论 **PASS**。第 1 轮阻塞的 AC-3 / AC-8 已闭环：真实重写报告记录完整采样参数；复现命令从 `source` 生成并指向实际语料；新增可复现的真实评测集组装脚本且与现有语料字节一致；文档修正与真实目录许可证归属完成。

本轮仅写两个验收产物：

- `specs/spec-003-real-data-eval/acceptance.md`
- `.ai/prompts/implementation-report-acceptance-spec003-round2.md`

未修改业务代码、语料、README、业务文档或配置；未切换分支、未 commit / push、未创建子 Agent、未联网、未调用模型 API。

## Validation

- Risk Level: **S2**（真实采样 / 报告 schema / 外部语料 / benchmark 产物 / README 结果，涉及溯源、许可证与评测语义）。

| 检查               | 实际命令 / 操作                                                                                            | 实际结果                                                                                                                             |
| ------------------ | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 全量门禁           | `pnpm check`                                                                                               | 退出码 0；typecheck 通过；Prettier 通过；**29 个测试文件 / 475 个测试**全部通过                                                      |
| benchmark 两次     | `pnpm benchmark` × 2，运行前后 SHA-256 比对                                                                | 两次退出码 0；四个产物字节一致，且与运行前基线一致                                                                                   |
| 真实评测集组装     | 备份后 `node scripts/build-real-benchmark.ts`，再 `cmp`                                                    | 退出码 0；60 条（30 ai + 30 human）；与备份字节一致，SHA-256 `136740d8…`                                                             |
| 组装错误路径       | `--human-limit 31` 指向临时输出                                                                            | 退出码 2；中文错误；目标文件未创建                                                                                                   |
| 采样 dry-run       | 清除 `DEEPSEEK_*` / `OPENAI_*` 后 `pnpm sample:real --dry-run --count 2`                                   | 退出码 0；仅显示 2 条计划与“不读密钥、不联网”；未发起请求                                                                            |
| HC3 帮助           | `pnpm fetch:hc3 --help`                                                                                    | 退出码 0；输出参数、退出码、默认数据集与许可证说明                                                                                   |
| 重写报告复算       | Node 读取 `reports/real-rewrite.json`                                                                      | before 12.05 / lint 40.00%；after 1.88 / 87.50%；16 成功 / 4 失败；失败样本 `after=null`；与报告汇总一致                             |
| 报告参数           | Node 检查 `source.samplingParameters`                                                                      | `requestedCount 20`、`temperature 1`、五个场景 max_tokens、普通助手 system prompt、`delayMs 200`、三个 header 名称、重建 note 齐全   |
| 复现命令           | 阅读 `reports/real-rewrite.md` 与 `renderReproduceCommand` 测试                                            | 输出为 `deepseek-sampled-rewrite.jsonl`；provider / count / delay / header 来自 source；无旧路径硬编码                               |
| 历史报告重建       | `runRebuildRealRewrite` 将 JSON / MD / SVG 写入临时目录后与仓库报告比较                                    | 退出码 0；summary / samples 序列化字节一致；MD 复现路径仍为 `deepseek-sampled-rewrite.jsonl`；note 保持历史补录说明                  |
| benchmark 交叉核对 | `pnpm raf -- eval tests/fixtures/corpus/real/deepseek-real-vs-human.jsonl --provider deepseek --json`      | 默认门槛下 exit 1（预期）；accuracy 0.6167、recall 0.2333、FPR 0，与 `reports/benchmark.json` 一致                                   |
| README / 文档      | 对照 `reports/benchmark.*`、`reports/real-rewrite.*`、SVG、README 中英版                                   | 74.23 / 1.67、12.05 / 1.88、40.00% / 87.50%、22.9 / 20.7、16/4、7/30、0/30 一致；相对链接无缺失                                      |
| SVG                | Python `xml.etree.ElementTree` 解析四个 SVG                                                                | 全部合法 XML；`eval-real-rewrite.svg` 含参数、前后数字、失败说明、max_tokens、system prompt；无 NaN / undefined                      |
| 许可证 / 归属      | 阅读 `HC3-NOTICE.md`、`REAL-DATA-NOTICE.md`、`docs/evaluation.md`、`docs/research/ai-text-datasets.md`     | HC3 整体 CC BY-SA 4.0、medicine CC BY-NC 4.0；real 目录 HC3 human 归属与 CC BY-NC 明确；样本体积 83,855 B、NOTICE 3,365 B 与文档一致 |
| 密钥扫描           | 正则扫描 `sk-` / `Bearer` / UUID / 归属头值（排除 `node_modules` / `.git`）；检查 `.env` 与 `git ls-files` | 仅测试假值与文档占位符；无真实 key / token / 会话 UUID；`.env` 不存在且被忽略                                                        |
| 冻结契约           | `git hash-object` 对比 HEAD 的 core / prompts `types.ts`                                                   | 两个哈希与 HEAD 一致；core / prompts 无 diff                                                                                         |
| 测试完整性         | 检查测试删除行、`.skip` / `.only` / `.todo`、网络调用                                                      | 仅语料条数断言随 60 条语料更新（46→82、24→60）和 import 调整；无删测 / 跳过 / 放宽；无真实网络调用                                   |
| 工作区             | `git status --short --branch`                                                                              | 在 `dev`；本轮未修改业务代码 / 语料 / README / 业务文档 / 配置；未 commit / push                                                     |

## Findings

- 第 1 轮 I-1 ~ I-4 的阻塞项均已关闭；I-5 的样本质量限制已披露；I-6 的 real 目录归属已补齐；I-7 的真实检测图仍只在报告 / 文档展示，README 使用真实重写图 + 检测文字数字，符合 AC-6。
- 非阻断 I-R2-1：`REAL-DATA-NOTICE.md` 与 `docs/evaluation.md` 的 `post-*` 截断示例未注明具体语料文件；两个真实语料复用相同 id，示例分别对应 `deepseek-sampled.jsonl` 或 `deepseek-sampled-rewrite.jsonl`。核心披露与文件表准确，建议后续加文件名限定。
- 非阻断 I-R2-2：`source.samplingParameters` 是历史报告重建补录值，`note` 已明确说明，不伪装为运行时自动持久化；符合返工允许范围。
- 残余风险：`deepseek-real` gate 阈值偏低；1 字 / 截断样本压低 recall；`build-real-benchmark` 写盘非原子，但输入校验失败路径已验证不写输出。

## Files Changed

| 文件                                                             | 改动                                                                                    |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `specs/spec-003-real-data-eval/acceptance.md`                    | 更新为第 2 轮 PASS；保留第 1 轮 FAIL 摘要；补 AC / R 覆盖、证据、Issues、风险与返工结论 |
| `.ai/prompts/implementation-report-acceptance-spec003-round2.md` | 本验收报告                                                                              |

## Result

**PASS**。第 1 轮 AC-3 / AC-8 阻塞项已修复，AC-1 ~ AC-9 本轮复验通过；无 Required Rework，仅保留 I-R2-1 / I-R2-2 两项非阻断清理建议。
