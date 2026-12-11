# 公开 AI 文本检测数据集调研

> 调研时间：2026-12-10（Asia/Shanghai）。
> 调研目标：为 remove-ai-feel 的检测器寻找可接入的外部评测语料（spec-003 FR-5），优先中文、human vs AI 二分类、可直接获取且许可证清晰的数据集。
> 方法：通过 `https://hf-mirror.com/api/datasets/<id>`（HuggingFace 镜像 API）与 `https://api.github.com`（GitHub REST API）核对数据集卡片、文件清单、体积与许可证；抽样实测下载 HC3 中文版以核实可达性与许可证。HC3 样本、转换脚本与 NOTICE 已按 decision-010 移除；当前仓库评测数据为 C-ReD DeepSeek Q&A 子集（见第五节）。
> 网络限制：本环境 `huggingface.co` 直连不可达、`raw.githubusercontent.com` 不可达，`hf-mirror.com` 与 `api.github.com` 可用；`web_search` 实测返回 HTTP 402（余额不足），因此无法通过搜索引擎或论文页面二次核对的信息统一标注「未核实」，不编造数字。

## 一、结论摘要

1. **当前接入：C-ReD DeepSeek Q&A 子集**（ACL 2026 Findings；200 组三元组 / 400 行 benchmark，见 [`cred-rewrite-eval.md`](cred-rewrite-eval.md) 与 `tests/fixtures/corpus/external/cred/CRED-NOTICE.md`）。HC3 中文版曾用于外部交叉验证，已按 decision-010 删除：仓库不再保留其样本、转换脚本或 NOTICE。
2. **重要修正：`Hello-SimpleAI/HC3` 下的 medicine / open_qa 是英文子集，不是中文子集。** 实测其 `medicine.jsonl` 首行为英文医疗问答（2,683,640 B），`open_qa.jsonl` 首行为英文（2,910,828 B）；中文内容位于独立仓库 `Hello-SimpleAI/HC3-Chinese`。任务交接中的「约 2.7MB / 2.9MB 中文子集」实际对应英文文件体积。
3. **许可证需要逐子集判断**：HC3 整体为 CC BY-SA 4.0，但数据集声明「源数据许可更严格时以其为准」。中文 `medicine` 子集源自 CC BY-NC 4.0 的 Chinese Medical Dialogue，`open_qa` 源数据为 MIT；这是移除前的调研结论，当前仓库不再保存 HC3 样本。
4. **可核实的中文公开 AI 文本检测数据集非常少**：本次调研中只有 HC3-Chinese 具备完整中文问答对与清晰许可证；CHEAT 等中文相关数据集的数据入口/许可证在本环境未能核实。C-ReD 作为中文检测基准由用户指定接入（见第五节）。
5. **其余 9 个候选数据集未接入**，主要原因：纯英文、GB/TB 级体积、许可证未声明或未核实、官方入口不可达（SemEval-2024 Task 8 官方 GitHub 仓库返回 HTTP 451 DMCA）、或数据托管在不可达的 Google Drive。它们仍可作为后续有网络/存储条件时的候选（详见第四节）。
6. **适配度排序（面向本项目当前能力）**：C-ReD（高，已接入；中文、真实社区问答、DeepSeek 生成 + 人类对照）> HC3-Chinese（高，曾接入，已移除）> M4（中，多语多域，但数据约 1.0GB 且文件下载受网络限制）≈ SemEval-2024 Task 8（中，任务设计最接近，镜像可用但非官方且体积 100MB+）> CHEAT（中低，学术摘要领域且入口未核实）> ArguGPT（中低，英文议论文）> RAID / TuringBench / GPT-wiki-intro / OpenLLMText / MGTBench（低：领域、语言、体积或许可证限制）。

## 二、环境与可达性实测

| 目标                                           | 实测结果               | 证据（2026-12-10）                                                                                                                                    |
| ---------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hf-mirror.com` 数据集 API                     | 可达                   | 多个 `/api/datasets/<id>` 返回 HTTP 200；突发连续请求会短暂返回 429，等待 2–5 秒后恢复                                                                |
| `hf-mirror.com` 小文件下载                     | 可达                   | HC3-Chinese `medicine.jsonl` HTTP 200 / 1,609,192 B、`open_qa.jsonl` HTTP 200 / 6,529,129 B（跟随 307 缓存重定向）                                    |
| `hf-mirror.com` LFS 大文件                     | 元数据可见，未下载     | HC3 `all.jsonl` 302 重定向、`x-linked-size: 73,722,850`；TuringBench.zip `x-linked-size: 239,282,873`；RAID train.csv `x-linked-size: 11,779,491,051` |
| `api.github.com` 仓库 / README / contents      | 可达                   | `mbzuai-nlp/M4`、`xinleihe/MGTBench`、`huhailinguist/ArguGPT`、`AdaUchendu/TuringBench` 的仓库信息与 README 均 HTTP 200                               |
| `api.github.com` 官方 SemEval-2024 Task 8 仓库 | 不可达                 | `mbzuai-nlp/SemEval2024-task8` 返回 HTTP 451「Repository access blocked」（reason: dmca，关联 wikihow 数据，2026-09-14）                              |
| `raw.githubusercontent.com`                    | 不可达（环境已知限制） | 影响 M4 仓库内 JSONL 的实际下载验证；本次未重复尝试                                                                                                   |
| `huggingface.co` 直连                          | 不可达（环境已知限制） | 镜像 API 请求缺少 `Accept` 时会被 308 跳转回 huggingface.co，说明原始站点在本环境不可用；脚本显式带 `Accept: */*` 走镜像                              |
| `web_search`                                   | 不可用                 | 实测 HTTP 402（Insufficient Balance），无法用搜索引擎补充核实论文/数据页                                                                              |

> 口径：可达性只代表「本次实测可访问」，不代表长期稳定；未能实际下载的数据集均标注「未验证下载」。

## 三、候选数据集总览

| #   | 数据集              | 语言                                   | 规模（可核实）                                                                                     | 标签结构                                                                          | 许可证（可核实）                                    | 本环境获取                                                      | 适配度                             | 接入状态                             |
| --- | ------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------- | ------------------------------------ |
| 1   | HC3 / HC3-Chinese   | 中、英                                 | 中文版 7 个子集；medicine 1,074 行、open_qa 3,293 行（实测）                                       | 每行问题 + human_answers[] + chatgpt_answers[]                                    | 整体 CC BY-SA 4.0；medicine 源 CC BY-NC 4.0         | hf-mirror 可下载（实测）                                        | 高（中文、二分类、来源清晰）       | 曾接入 120 条（decision-010 已移除） |
| 2   | CHEAT               | 未核实（论文为学术摘要，疑英文）       | 第三方重建仓库称原始 4,514 篇摘要 × 4 个版本                                                       | ChatGPT / AI 润色 / 人机融合 / 人工 四类                                          | 未核实                                              | 官方入口未核实；仅第三方 GitHub 重建仓库                        | 中低（摘要域，入口不明确）         | 未接入                               |
| 3   | M4                  | 多语（en 为主 + ar/bg/de/id/ru/ur 等） | GitHub `data/` 38 个 JSONL，合计 1,005,995,293 B                                                   | 按「领域 × 生成器」分文件（生成文本 vs 人类文本）                                 | 仓库未声明许可证（GitHub API license=null）         | GitHub API 元数据可达；大文件需 raw.githubusercontent（不可达） | 中（多语多域，但体积与网络受限）   | 未接入                               |
| 4   | MGTBench            | 英                                     | 3 个数据集（Essay / WP / Reuters）                                                                 | human vs machine，多生成器                                                        | 代码 MIT；数据基于 Verma et al.，数据自身许可未核实 | 数据在 Google Drive（本环境未验证）                             | 低中（英文 + 外部网盘）            | 未接入                               |
| 5   | TuringBench         | 英                                     | HF 卡片未标注；zip 239,282,873 B                                                                   | human vs machine + 多分类作者归属                                                 | apache-2.0（HF 卡片）                               | hf-mirror 元数据可达，LFS 大文件未下载                          | 低（英文、原因分类任务）           | 未接入                               |
| 6   | GPT-wiki-intro      | 英                                     | 150k 主题（README），约 300k 条文本；zip 127,274,450 B                                             | wiki_intro（人类）vs generated_intro（GPT Curie）                                 | CC（具体版本未在卡片注明，未核实）                  | hf-mirror 元数据可达，LFS 大文件未下载                          | 低（英文百科导语）                 | 未接入                               |
| 7   | RAID                | en / cs / de                           | 10M+ 文档；train.csv 11.8GB、test.csv 1.22GB（实测 linked size）                                   | 11 个模型 × 11 个领域 × 4 解码策略 × 12 对抗攻击；train/extra 有标签、test 无标签 | MIT（HF 卡片）                                      | hf-mirror 元数据可达，文件 1–12GB 未下载                        | 低（体量过大、英文为主）           | 未接入                               |
| 8   | SemEval-2024 Task 8 | en / ar / de / it（HF 镜像标签）       | 镜像：subtaskA 单语 train 119,757；多语 train 172,417；subtaskB train 71,027；subtaskC train 3,649 | subtaskA 检测 / B 归属 / C 混合文本；字段 text/label/model/source/domain 等       | 官方未核实；非官方镜像标 apache-2.0                 | 官方仓库 HTTP 451 DMCA；HF 非官方镜像可用                       | 中（任务设计最接近，但镜像非官方） | 未接入                               |
| 9   | ArguGPT             | 英                                     | 约 8k（4k human vs 4k machine）+ 1k OOD；机器有效样本 4,708                                        | human vs machine（议论文）                                                        | HF 标 `cc`（具体版本未核实）；GitHub 仓库无 LICENSE | hf-mirror 可下载机器作文 CSV；人类作文部分来源受限              | 低中（英文议论文，非问答）         | 未接入                               |
| 10  | OpenLLMText         | 多语（有 `lang` 字段，语种清单未核实） | 344,530 条、850,154,598 B（HF 卡片）                                                               | 字段含 label/agent/domain/type 等                                                 | 未核实（卡片无许可证声明）                          | hf-mirror parquet 可下载（未实际下载验证）                      | 低（来源/许可证不明）              | 未接入                               |

> 说明：表中「规模」只写能从 HF 卡片、GitHub contents/HEAD 或实际下载核实到的数字；论文中难以核对的口径一律不写或标注「未核实」。

## 四、逐数据集详情

### 1. HC3 / HC3-Chinese（调研；已移除，未保留）

| 字段            | 内容                                                                                                                                                                                                                                                                        |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 名称            | Human ChatGPT Comparison Corpus（HC3）；中文版 `Hello-SimpleAI/HC3-Chinese`                                                                                                                                                                                                 |
| 语言            | 中文（HC3-Chinese）、英文（`Hello-SimpleAI/HC3`）                                                                                                                                                                                                                           |
| 规模            | HF 卡片 `10K<n<100K`；中文版含 baike / finance / law / medicine / nlpcc_dbqa / open_qa / psychology 七个子集。实测：medicine 1,074 行 / 1,609,192 B；open_qa 3,293 行 / 6,529,129 B                                                                                         |
| 标签结构        | 每行 `{"question": string, "human_answers": string[], "chatgpt_answers": string[]}`，天然构成 human vs ChatGPT 对比                                                                                                                                                         |
| 许可证          | 数据集整体 **CC BY-SA 4.0**；官方声明「源数据许可更严格时以其为准」。中文子集源数据：medicine ← Chinese Medical Dialogue，**CC BY-NC 4.0**；open_qa ← WebTextQA & BaikeQA，MIT；finance ← FinanceZhidao，CC BY 4.0；psychology ← CC0；law / baike / nlpcc_dbqa 源许可未标注 |
| 获取方式        | `https://huggingface.co/datasets/Hello-SimpleAI/HC3-Chinese`（经 `https://hf-mirror.com/datasets/Hello-SimpleAI/HC3-Chinese/resolve/main/<category>.jsonl` 下载）；论文 <https://arxiv.org/abs/2301.07597>                                                                  |
| 环境可达性      | 实测可达并已下载；`all.jsonl` 为 21,726,779 B 的 LFS 大文件，未下载（按子集文件抽取即可）                                                                                                                                                                                   |
| 与本项目适配度  | **高**：中文问答对、human/AI 二分类、许可证清晰、体积可控；可直接映射到项目语料的 `label` / `provider` / `language` / `scene` 字段                                                                                                                                          |
| 已接入情况      | **未保留**：HC3 中文样本、转换脚本与 NOTICE 已按 decision-010 删除；本文件只保留调研结论，当前评测数据见第五节 C-ReD 子集                                                                                                                                                   |
| 核对时间 / 方式 | 2026-12-10；hf-mirror API + README + 实际下载与行数统计                                                                                                                                                                                                                     |

### 2. CHEAT

| 字段            | 内容                                                                                                                                               |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 名称            | CHEAT: A Large-scale Dataset for Detecting ChatGPT-written Abstracts（Peipeng Yu 等，2023）                                                        |
| 语言            | 未核实（领域为学术摘要；论文语言疑似英文）                                                                                                         |
| 规模            | 第三方重建仓库称原始宽表 `CHEAT_DATASET.csv` 为 4,514 篇摘要 × 4 个版本；原始论文口径未核实                                                        |
| 标签结构        | 第三方重建仓库描述为 4 类：ChatGPT 生成 / AI 润色 / 人机融合（Human-Fusion）/ 人工撰写；原始字段未核实                                             |
| 许可证          | 未核实                                                                                                                                             |
| 获取方式        | 本次受限网络下未找到官方数据入口；仅检索到第三方重建仓库 `Ihshana05/CHEAT-HIRS-Dataset-Splits`（GitHub API 可达）                                  |
| 环境可达性      | 官方入口未核实；HF 上存在同名候选 `acmc/cheat`（30,790 行）与 `acmc/cheat_reduced`，但行数与 4,514×4 不符，**无法确认是 CHEAT 论文数据集**，未采用 |
| 与本项目适配度  | 中低：学术摘要域与项目的中文问答/聊天场景差异较大；4 分类标签需映射为二分类；入口与许可证不明确                                                    |
| 已接入情况      | 未接入（原因：官方入口、许可证、HF 同名条目身份均未核实）                                                                                          |
| 核对时间 / 方式 | 2026-12-10；GitHub repo API + README + hf-mirror 搜索                                                                                              |

### 3. M4

| 字段            | 内容                                                                                                                                                                                      |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 名称            | M4: Multi-generator, Multi-domain, and Multi-lingual Black-Box Machine-Generated Text Detection（EACL 2024）                                                                              |
| 语言            | 多语：文件名显示 arxiv / peerread / reddit / wikihow / wikipedia（英文），另有 arabic、bulgarian、germanwikipedia、id-newspaper、qazh、russian、urdu（`qazh` 对应语种以论文为准，未核实） |
| 规模            | GitHub 仓库 `data/` 下 38 个 JSONL，合计 1,005,995,293 B（单文件 6,067,529–83,235,792 B，GitHub API contents 实测）                                                                       |
| 标签结构        | 按「领域 × 生成器」分文件：arxiv / peerread / reddit / wikihow / wikipedia 等人类文本 vs bloomz / chatGPT / cohere / davinci / dolly / flant5 / llama 生成文本；文件内字段未核实          |
| 许可证          | 仓库未声明许可证（GitHub API `license: null`）；论文/数据使用条款未核实                                                                                                                   |
| 获取方式        | 仓库 <https://github.com/mbzuai-nlp/M4>（README 指引用 GitHub）；论文 <https://aclanthology.org/2024.eacl-long.83/>                                                                       |
| 环境可达性      | GitHub API 元数据可达；实际下载 JSONL 需 `raw.githubusercontent.com`（不可达），**未验证下载**                                                                                            |
| 与本项目适配度  | 中：多语多域、覆盖多种生成器，适合研究跨域泛化；但体积约 1GB、纯英文为主、许可证缺失                                                                                                      |
| 已接入情况      | 未接入（原因：体积、网络下载限制、许可证未声明）                                                                                                                                          |
| 核对时间 / 方式 | 2026-12-10；GitHub repo API + contents 遍历 + README                                                                                                                                      |

### 4. MGTBench

| 字段            | 内容                                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------------------- |
| 名称            | MGTBench: Benchmarking Machine-Generated Text Detection（CCS 2024）                                     |
| 语言            | 英                                                                                                      |
| 规模            | 3 个数据集：Essay、WP、Reuters；条数未核实（数据托管在 Google Drive）                                   |
| 标签结构        | human vs machine；多生成器（README 示例含 Claude / ChatGPT；完整生成器清单未核实）                      |
| 许可证          | 代码仓库 MIT（GitHub API）；数据集自身许可证未核实                                                      |
| 获取方式        | 代码 <https://github.com/xinleihe/MGTBench>；数据经 README 给出的 Google Drive 链接下载（本环境未验证） |
| 环境可达性      | GitHub API 可达；Google Drive 未访问、未验证                                                            |
| 与本项目适配度  | 低中：英文论文/新闻/评论域，任务以检测方法为主；数据获取依赖外部网盘                                    |
| 已接入情况      | 未接入（原因：数据在不可验证的外部网盘、语言与领域不匹配）                                              |
| 核对时间 / 方式 | 2026-12-10；GitHub repo API + README                                                                    |

### 5. TuringBench

| 字段            | 内容                                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 名称            | TuringBench: A Benchmark Environment for Turing Test in the Age of Neural Text Generation（EMNLP Findings 2021）               |
| 语言            | 英                                                                                                                             |
| 规模            | HF 卡片 `size_categories: unknown`；数据集文件 `TuringBench.zip` 的 linked size 为 239,282,873 B（约 228MB）；具体样本数未核实 |
| 标签结构        | 二分类 human vs machine + 多分类作者/生成器归属（HF 卡片描述）                                                                 |
| 许可证          | apache-2.0（HF 数据集卡片）                                                                                                    |
| 获取方式        | <https://huggingface.co/datasets/turingbench/TuringBench>；GitHub 组织页 `AdaUchendu/TuringBench`（仓库无许可证声明）          |
| 环境可达性      | hf-mirror 元数据可达；zip 为 LFS 大文件，未下载验证                                                                            |
| 与本项目适配度  | 低：纯英文、任务包含作者归属、体量较大；对中文去 AI 味检测帮助有限                                                             |
| 已接入情况      | 未接入（原因：英文、体积、无中文样本需求）                                                                                     |
| 核对时间 / 方式 | 2026-12-10；hf-mirror API + 卡片 + HEAD + GitHub repo API                                                                      |

### 6. GPT-wiki-intro

| 字段            | 内容                                                                                                                                      |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 名称            | GPT-wiki-intro（Aaditya Bhat，2023）                                                                                                      |
| 语言            | 英                                                                                                                                        |
| 规模            | 150k 主题（README），每主题 1 条 Wikipedia 导语 + 1 条 GPT 生成导语（约 300k 条文本）；zip linked size 127,274,450 B；HF 标签 `100K<n<1M` |
| 标签结构        | `wiki_intro`（人类）vs `generated_intro`（GPT Curie）；字段含 id/title/长度/prompt 等                                                     |
| 许可证          | HF 卡片 `license: cc`（具体 CC 版本未注明，未核实）                                                                                       |
| 获取方式        | <https://huggingface.co/datasets/aadityaubhat/GPT-wiki-intro>（CSV zip）                                                                  |
| 环境可达性      | hf-mirror 元数据可达；LFS 大文件未下载                                                                                                    |
| 与本项目适配度  | 低：英文百科导语，单轮短文本，与项目聊天/写作场景差异大                                                                                   |
| 已接入情况      | 未接入（原因：英文、百科文体、许可证版本不明确）                                                                                          |
| 核对时间 / 方式 | 2026-12-10；hf-mirror API + 卡片 README + HEAD                                                                                            |

### 7. RAID

| 字段            | 内容                                                                                                                                                                                                              |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 名称            | RAID: A Shared Benchmark for Robust Evaluation of Machine-Generated Text Detectors（ACL 2024）                                                                                                                    |
| 语言            | en / cs / de（HF 卡片；README 领域另有 czech、german 单独 split）                                                                                                                                                 |
| 规模            | README：10M+ 文档、11 个 LLM、11 个领域、4 种解码策略、12 种对抗攻击；实测 linked size：train.csv 11,779,491,051 B、test.csv 1,221,088,550 B；HF 标签 `1M<n<10M` 与卡片 `10M<n<100M` 不一致（以 README/论文为准） |
| 标签结构        | 字段 id / model / decoding / repetition_penalty / attack / domain / title / prompt / generation；README 表格标注 train/extra 有标签、test 无标签；人类 vs 生成模型由 `model` 区分                                 |
| 许可证          | MIT（HF 卡片）                                                                                                                                                                                                    |
| 获取方式        | <https://huggingface.co/datasets/liamdugan/raid>；代码/网站 <https://github.com/liamdugan/raid>、<https://raid-bench.xyz/>                                                                                        |
| 环境可达性      | hf-mirror 元数据可达；单文件 1–12GB，超出仓库体积限制，未下载                                                                                                                                                     |
| 与本项目适配度  | 低：体量巨大、英文/捷克语/德语，定位是检测器鲁棒性基准而非中文评测                                                                                                                                                |
| 已接入情况      | 未接入（原因：体积、语言）                                                                                                                                                                                        |
| 核对时间 / 方式 | 2026-12-10；hf-mirror API + 卡片 README + HEAD                                                                                                                                                                    |

### 8. SemEval-2024 Task 8

| 字段            | 内容                                                                                                                                                                                                                        |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 名称            | SemEval-2024 Task 8: Multidomain, Multimodel and Multilingual Machine-Generated Text Detection                                                                                                                              |
| 语言            | HF 非官方镜像标签 en / ar / de / it（官方语种清单未核实）                                                                                                                                                                   |
| 规模            | 非官方镜像卡片：subtaskA 单语 train 119,757 / dev 5,000 / test 34,272；subtaskA 多语 train 172,417 / dev 4,000 / test 42,378；subtaskB train 71,027 / dev 3,000 / test 18,000；subtaskC train 3,649 / dev 505 / test 11,123 |
| 标签结构        | subtaskA：text/label/model/source/id/domain（二分类检测）；subtaskB 同字段（作者归属）；subtaskC：id/text/label（混合文本检测）                                                                                             |
| 许可证          | 官方未核实；HF 非官方镜像标 apache-2.0                                                                                                                                                                                      |
| 获取方式        | 官方数据入口按 M4 README 指向 `github.com/mbzuai-nlp/SemEval2024-task8`；本环境该仓库返回 HTTP 451 DMCA；HF 非官方镜像 `d0rj/SemEval2024-task8` 可用                                                                        |
| 环境可达性      | 官方仓库不可达（HTTP 451）；hf-mirror 上的非官方镜像元数据可达，数据未下载验证                                                                                                                                              |
| 与本项目适配度  | 中：任务设计（多域多生成器检测）与项目最接近，但以英文为主、镜像非官方、许可证存疑                                                                                                                                          |
| 已接入情况      | 未接入（原因：官方入口被 DMCA 屏蔽、镜像非官方且以英文为主）                                                                                                                                                                |
| 核对时间 / 方式 | 2026-12-10；GitHub API（451）+ hf-mirror API + 镜像 README                                                                                                                                                                  |

### 9. ArguGPT

| 字段            | 内容                                                                                                                                                              |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 名称            | ArguGPT: evaluating, understanding and identifying argumentative essays generated by GPT models（2023）                                                           |
| 语言            | 英                                                                                                                                                                |
| 规模            | 约 8k 人类-机器对比议论文（4k human vs 4k machine）+ 1k OOD；README 表格：7 个 GPT 模型共生成 9,647 篇，有效 4,708 篇；人类侧 WECCL 1,845 / TOEFL 1,680 / GRE 590 |
| 标签结构        | human vs machine（文档级 / 句子级）；机器文本按生成模型标注                                                                                                       |
| 许可证          | HF 卡片 `license: cc`（具体版本未核实）；GitHub 仓库无 LICENSE 文件（API license=null）；TOEFL/GRE 人类作文受原始版权限制                                         |
| 获取方式        | <https://huggingface.co/datasets/SJTU-CL/ArguGPT>（机器作文 CSV）；代码 <https://github.com/huhailinguist/ArguGPT>                                                |
| 环境可达性      | hf-mirror 元数据可达；CSV 为小文件（标签 `1K<n<10K`），未实际下载验证；人类作文部分需从原数据源获取                                                               |
| 与本项目适配度  | 低中：英文议论文，语域与项目聊天/写作场景不同，但 human/machine 对齐质量较高                                                                                      |
| 已接入情况      | 未接入（原因：英文、议论文域、人类数据受版权限制）                                                                                                                |
| 核对时间 / 方式 | 2026-12-10；hf-mirror API + README + GitHub repo API                                                                                                              |

### 10. OpenLLMText

| 字段            | 内容                                                                   |
| --------------- | ---------------------------------------------------------------------- |
| 名称            | OpenLLMText（HF 数据集 `TheItCrOw/OpenLLMText`）                       |
| 语言            | 多语（卡片有 `lang` 字段，语种清单未核实）                             |
| 规模            | 344,530 条、850,154,598 B（HF 卡片 dataset_info，`100K<n<1M`）         |
| 标签结构        | 字段：id / text / domain / date / source / lang / label / agent / type |
| 许可证          | 未核实（HF 卡片无许可证声明）                                          |
| 获取方式        | <https://huggingface.co/datasets/TheItCrOw/OpenLLMText>（parquet）     |
| 环境可达性      | hf-mirror API 元数据可达；parquet 合计约 521MB，未下载                 |
| 与本项目适配度  | 低：来源与许可不明，无法作为可追溯的外部评测集                         |
| 已接入情况      | 未接入（原因：许可证与来源未核实）                                     |
| 核对时间 / 方式 | 2026-12-10；hf-mirror API + 卡片 YAML                                  |

## 五、当前接入：C-ReD DeepSeek Q&A 子集

### 5.1 为什么选 C-ReD

- **中文真实社区问答**：question / DeepSeek-V3 / DeepSeek-R1 / 同题人类回答，贴近「用户提问 — AI 回答 — 人类回答」的场景；
- **生成方明确**：每条 AI 文本带 `generator` 与 `original_id`，可与同题人类回答配对；
- **可控抽样**：只取 `question answer` 领域前 100 组 V3 + 100 组 R1，共 200 组 / 400 行，仓库体积小；
- **可复现**：固定按 CSV 顺序抽样，不调用模型；只做字段重命名与 id 生成，不改写原文；
- **许可证**：C-ReD 仓库没有显式 LICENSE；仓库只保留抽样、引用与 NOTICE，再分发遵守原仓库条款。

### 5.2 抽样与文件

- 来源：<https://github.com/HeraldofLight/C-ReD> 的 `benchmark data/question answer/` 下
  `CReD_question_answer_deepseek-v3.csv`、`CReD_question_answer_deepseek-r1.csv`、`CReD_question_answer_human.csv`；
- 论文：<https://arxiv.org/abs/2604.11796>（ACL 2026 Findings）；
- 抽样：V3 / R1 各取前 100 条可配对的 DeepSeek 回答，human 按 `original_id = human.id` 匹配；无法配对的跳过；
- 文件（`tests/fixtures/corpus/external/cred/`）：
  - `deepseek-qa-triples.jsonl`：200 组三元组（question / deepseek_answer / human_answer）；
  - `deepseek-qa-benchmark.jsonl`：400 行扁平语料（AI / human 各 200）；
  - `CRED-NOTICE.md`：来源、抽样、许可证与引用。
- 三元组字段：`id / pair_id / question / question_title / deepseek_answer / human_answer / generator / language / source / original_id`；
- benchmark 字段：`id / text / label / provider / language / scene / note`。

### 5.3 结构统计

| 项目                        | 数值                                                             |
| --------------------------- | ---------------------------------------------------------------- |
| 三元组                      | 200 组（DeepSeek-V3 100 + DeepSeek-R1 100）                      |
| benchmark 行                | 400（AI 200 + human 200）                                        |
| 同题组                      | 100（V3 / R1 共用同一条 human 回答）                             |
| provider / language / scene | `deepseek` / `zh` / `reply`                                      |
| id                          | 三元组 `cred-qa-<pair_id>`；行 `cred-qa-<pair_id>-ai` / `-human` |

### 5.4 检测自查结果（report-only）

| 指标                | 结果   | 说明                           |
| ------------------- | ------ | ------------------------------ |
| 准确率              | 49.50% | AI / human 各 200 行           |
| 精确率 / F1         | 0 / 0  | 检出样本中无真正 AI 样本       |
| AI 检出率（recall） | 0.00%  | 200 条 DeepSeek 回答不命中规则 |
| human 误报率（FPR） | 1.00%  | 2 条人类回答被判 mild          |
| 平均 AI 腔分        | 2.88   | AI 行                          |
| 平均人类文本分      | 3.72   | human 行                       |

该数据集在 `eval/benchmark.config.json` 中为 `gate: false`，不参与总体判定与退出码；结果由 `pnpm benchmark` 重新生成。

### 5.5 局限

- **单一领域**：只覆盖 `question answer`，短文本为主（86–300 字符），不能代表长文、对话与社媒；
- **provider 语义**：human 行 `provider=deepseek` 只表示评测画像，不是 DeepSeek 生成；
- **human 复用**：同题 human 回答在 benchmark 中出现两次，200 行 human 对应 100 段不同文本；
- **许可证**：C-ReD 无显式 LICENSE，再分发 / 商用前需核对原仓库与论文作者要求；
- **检测能力**：规则检测器在真实数据上 recall 为 0，只作 AI 腔表面特征自查，不是通用 AIGC 检测器。

## 六、未纳入 / 未核实

| 候选                         | 状态       | 说明                                                                                                                                                                                                         |
| ---------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| HART                         | 未核实     | hf-mirror 检索 `HART` 仅返回无关数据集，GitHub 检索无对应官方仓库；`web_search` 不可用（HTTP 402），无法确认其数据规模、许可证与获取方式，未纳入                                                             |
| DeFakeTextDetect             | 未核实     | hf-mirror 与 GitHub 均未检索到可核对条目，未纳入                                                                                                                                                             |
| HF `acmc/cheat`（30,790 行） | 未确认身份 | 字段为 title / keyword / text / model / generated / results，行数与 CHEAT 论文口径（4,514 摘要 × 4 版本）不符，无法确认是 CHEAT，未使用；`acmc/ghostbuster_*` 等同组织数据集同样缺少数据集卡与许可证，未纳入 |
| MGTBench 数据                | 未验证下载 | 数据托管在 Google Drive，本环境未访问；仅核实代码仓库 MIT                                                                                                                                                    |
| M4 数据文件                  | 未验证下载 | GitHub API 可见 38 个 JSONL（约 1.0GB），但文件需 `raw.githubusercontent.com`（不可达），未实际下载                                                                                                          |
| SemEval-2024 Task 8 官方数据 | 不可达     | 官方 GitHub 仓库 HTTP 451 DMCA；HF 上的镜像为非官方上传，许可证与完整性未核实                                                                                                                                |

## 七、参考链接

- C-ReD（当前接入）：<https://github.com/HeraldofLight/C-ReD>；论文 <https://arxiv.org/abs/2604.11796>
- HC3（中文版）：<https://huggingface.co/datasets/Hello-SimpleAI/HC3-Chinese>
- HC3（英文版）：<https://huggingface.co/datasets/Hello-SimpleAI/HC3>
- HC3 论文：<https://arxiv.org/abs/2301.07597>
- HC3 代码 / 检测器：<https://github.com/Hello-SimpleAI/chatgpt-comparison-detection>
- CHEAT 第三方重建（用于核实论文信息）：<https://github.com/Ihshana05/CHEAT-HIRS-Dataset-Splits>
- M4：<https://github.com/mbzuai-nlp/M4>；论文 <https://aclanthology.org/2024.eacl-long.83/>
- MGTBench：<https://github.com/xinleihe/MGTBench>；论文 <https://arxiv.org/abs/2303.14822>
- TuringBench：<https://huggingface.co/datasets/turingbench/TuringBench>
- GPT-wiki-intro：<https://huggingface.co/datasets/aadityaubhat/GPT-wiki-intro>
- RAID：<https://huggingface.co/datasets/liamdugan/raid>；<https://github.com/liamdugan/raid>
- SemEval-2024 Task 8 非官方镜像：<https://huggingface.co/datasets/d0rj/SemEval2024-task8>
- ArguGPT：<https://huggingface.co/datasets/SJTU-CL/ArguGPT>；<https://github.com/huhailinguist/ArguGPT>
- OpenLLMText：<https://huggingface.co/datasets/TheItCrOw/OpenLLMText>
- 本次镜像 API 入口：<https://hf-mirror.com/api/datasets/Hello-SimpleAI/HC3-Chinese>

## 八、局限与后续建议

- **未核实项**：论文级数字（如各数据集的精确样本数、生成器数量、官方语种清单）多数未能通过允许的网络渠道核对；文档中已逐项标注「未核实」，使用前建议在可访问官方论文 / 数据页的环境复核。
- **语言覆盖**：可核实的中文 AI 文本检测公开数据中，HC3-Chinese 覆盖问答但逐子集许可证不同；C-ReD 提供中文多领域 DeepSeek 生成文本与人类对照，是本仓库当前唯一评测数据（只取 `question answer` 子集）。
- **接入建议**：外部数据集只作为候选，接入前记录 Decision 并确认许可证与分层归属；当前 README 与评测统一使用 C-ReD DeepSeek Q&A 子集（decision-010），不再使用人工构造或项目自采样数据。若未来仓库体积预算放宽，优先评估 SemEval-2024 Task 8（任务设计最接近）与 M4（多语多域）。
