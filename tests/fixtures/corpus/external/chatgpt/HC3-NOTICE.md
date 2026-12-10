# HC3 中文样本归属与使用说明（HC3-NOTICE）

本目录（`tests/fixtures/corpus/external/chatgpt/`）中的 `hc3-zh-sample.jsonl` 来自公开数据集 **HC3（Human ChatGPT Comparison Corpus）中文版** 的抽样衍生作品。

> 提供方隔离（decision-007）：本目录只用于 **ChatGPT 外部测试集**（benchmark `chatgpt-hc3`，report-only）。其中 human 回答是 HC3 数据集的一部分，**不拆给 DeepSeek 真实评测集**；DeepSeek 真实评测集使用 `tests/fixtures/corpus/generic/human.jsonl` 的通用人类文本。

## 版权与许可

- 原始数据集：`Hello-SimpleAI/HC3-Chinese`（作者：Biyang Guo 等，2023）
- 数据集主页：<https://huggingface.co/datasets/Hello-SimpleAI/HC3-Chinese>
- 论文：How Close is ChatGPT to Human Experts? Comparison Corpus, Evaluation, and Detection（<https://arxiv.org/abs/2301.07597>）
- 数据集整体许可：**CC BY-SA 4.0**（Creative Commons Attribution-ShareAlike 4.0 International，<https://creativecommons.org/licenses/by-sa/4.0/>）
- HC3 数据集声明：若所用源数据集的许可证比 CC BY-SA 更严格，则以更严格的许可证为准。

- 各子集源数据与适用许可：
  - medicine：源数据 Chinese Medical Dialogue（中文医疗对话）；源许可 CC BY-NC 4.0（比 CC BY-SA 更严格） → 本样本适用 CC BY-NC 4.0
  - open_qa：源数据 WebTextQA & BaikeQA；源许可 MIT → 本样本适用 CC BY-SA 4.0

> 其中 **medicine** 子集派生自 CC BY-NC 4.0 的 Chinese Medical Dialogue 数据，
> 按 HC3「更严格源许可优先」的声明，本文件中的 medicine 样本按 **CC BY-NC 4.0** 使用；
> 其余子集（源数据 MIT / CC0 / CC BY 等）按 **CC BY-SA 4.0** 提供。

## 来源与获取方式

- 下载镜像：`https://hf-mirror.com`（HuggingFace 镜像；本环境无法直连 huggingface.co）
- 下载文件：`Hello-SimpleAI/HC3-Chinese` 的 `medicine.jsonl`、`open_qa.jsonl`
- 转换脚本：`scripts/fetch-hc3.ts`
- 生成命令：`node scripts/fetch-hc3.ts --dataset Hello-SimpleAI/HC3-Chinese --categories medicine,open_qa --limit 30 --output tests/fixtures/corpus/external/chatgpt/hc3-zh-sample.jsonl --notice tests/fixtures/corpus/external/chatgpt/HC3-NOTICE.md --mirror https://hf-mirror.com`
- 生成日期：2026-12-10

## 修改说明（衍生作品）

1. **仅抽样**：每个子集读取前 30 行，每行取第 1 条 human 回答与第 1 条 ChatGPT 回答，不下载全量数据；
2. **格式转换**：由 HC3 原始 JSONL（`question` / `human_answers` / `chatgpt_answers`）转换为本项目语料格式（`id` / `text` / `label` / `provider` / `language` / `scene` / `note`）；
3. **内容未改写**：回答正文未做改写、清洗或截断；仅跳过空、过短（< 10 字）与重复文本；
4. **体积受控**：样本数量与文件体积受控（输出上限 500KB），作为交叉验证用的小样本使用；
5. **未纳入全量**：HC3 的 `all.jsonl` 等大文件（LFS）未被下载或包含。

## 样本统计

- medicine：读取 30 行 → 输出 human 30 条、ai 30 条；跳过 空 0 / 过短 0 / 重复 0
- open_qa：读取 30 行 → 输出 human 30 条、ai 30 条；跳过 空 0 / 过短 0 / 重复 0

合计输出 **120** 条样本，JSONL 体积 81.9 KB。

## 使用范围与免责声明

- 本样本仅用于 remove-ai-feel 项目的检测器交叉验证与评测，可整体或部分按上述许可证再分发，须保留本归属文件。
- 本样本是原始数据集的抽样衍生作品，不代表原数据集的完整性或原始分布；原作版权归原作者所有。
- 本项目不对样本的适用性、准确性或完整性提供任何担保；使用前请遵守上述许可证条款。
