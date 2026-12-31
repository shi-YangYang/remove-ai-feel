# 多模型版本工程

所有模型提示词工程放在 `packages/prompts/src/models/`，按 **模型家族 / 型号** 两级目录组织：

```text
packages/prompts/src/models/
├── glm/
│   ├── glm-5.4/prompt.ts
│   ├── glm-5.3/prompt.ts
│   └── glm-5.3-flash/prompt.ts
├── deepseek/
│   ├── deepseek-v4.1-flash-1214/prompt.ts
│   ├── deepseek-v4.1-flash-1017/prompt.ts
│   └── deepseek-v4-pro/prompt.ts
├── qwen/
│   ├── qwen4-max/prompt.ts
│   ├── qwen3.8-max/prompt.ts
│   ├── qwen3.8-flash/prompt.ts
│   └── qwen3.7-plus/prompt.ts
├── minimax/minimax-m3/prompt.ts
└── chatgpt/
    ├── gpt-6-luna/prompt.ts
    └── gpt-5.6-luna/prompt.ts
```

## 约定

- 家族目录：`glm`、`deepseek`、`qwen`、`minimax`、`chatgpt`；
- 型号目录就是 `model id`，例如 `glm-5.4`；
- 每个型号的 `prompt.ts` 包含该型号专属编辑规则、API 模型 id、订阅入口和参数；
- 共享编辑契约在 `models/shared.ts`：最小编辑、保留 70% 表达、长度 90–110%、不新增事实、非空返回；
- 注册表：`MODEL_SPECS` / `getModelSpec` / `listModelSpecs`；
- API 入口：`ali`（Ali 订阅）、`opencode-go`（OpenCode Go 订阅）。

## 公共数据集

`datasets/public-qa/questions-human.jsonl`：1,200 条真实 `question + human_reply`，五个来源各 240 条；所有模型型号共用同一份问题，不混入模型回答。详见 `datasets/public-qa/NOTICE.md`。

## 真实调用

```bash
export ALI_API_KEY=...
export OPENCODE_GO_API_KEY=...
node scripts/model-matrix.ts --limit 2 --output result/reports/model-matrix.json
```

矩阵对每个型号调用真实 API，记录 ok / empty / 延迟 / 原文与输出。

## 列表

```bash
node packages/cli/src/index.ts models
node packages/cli/src/index.ts models --json
```

## Codex GPT-6.3 Astra 批量跑分

`node scripts/codex-batch-score.ts --limit 100 --batch-size 10 --output result/reports/gpt-6.3-batch.json`

使用本机 Codex CLI `gpt-6.3-astra` low；一个请求发 10 道题。
