# Public Q&A dataset — questions + human replies

- Source: **HC3 (Human ChatGPT Comparison Corpus)**, `Hello-SimpleAI/HC3` on Hugging Face.
- Source file: `all.jsonl` (24,322 rows).
- License: **CC BY-SA 4.0** (see HC3 dataset card / repository).
- Paper: _How Close is ChatGPT to Human Experts? Comparison Corpus, Evaluation, and Detection_ (Guo et al., 2023), <https://arxiv.org/abs/2301.07597>.
- Construction: stratified by HC3 `source` (finance, medicine, open_qa, reddit_eli5, wiki_csai), 240 rows per source; unique questions; `human_reply` is the longest human answer of that question; `language` is `zh` only when the question contains Han characters (this HC3 file is English).
- Rows: **1,200** (`hc3-<source>-0001` …).
- Schema: `id`, `question`, `human_reply`, `source`, `language`, `license`.
- This file contains **no model-generated answers**; every model version uses the same questions.

## Reproduce

```bash
curl -L -o /tmp/hc3-all.jsonl \
  https://huggingface.co/datasets/Hello-SimpleAI/HC3/resolve/main/all.jsonl
node scripts/build-public-qa.ts /tmp/hc3-all.jsonl datasets/public-qa/questions-human.jsonl 240
```
