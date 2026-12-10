# 提供方接入 — DeepSeek 与 ChatGPT

本项目通过 OpenAI 兼容的 `POST {baseUrl}/chat/completions` 调用模型，因此 DeepSeek 与 ChatGPT 共用一套 HTTP 客户端实现，只在**参数映射**与**提示词包**上区分。所有参数事实以提供方官方文档为准；本项目在 `packages/rewriter/src/clients/` 集中映射，便于模型升级时调整。

## 环境变量

| 变量                | 提供方   | 默认                        | 说明                                                                     |
| ------------------- | -------- | --------------------------- | ------------------------------------------------------------------------ |
| `DEEPSEEK_API_KEY`  | DeepSeek | 空                          | 缺失时 `rewrite --provider deepseek` 报配置错误（退出码 2），不联网      |
| `DEEPSEEK_BASE_URL` | DeepSeek | `https://api.deepseek.com`  | API 基地址（不含 `/v1`，客户端会拼 `/chat/completions`；以官方文档为准） |
| `DEEPSEEK_MODEL`    | DeepSeek | `deepseek-flash`            | 模型名，可用 `--model` 覆盖                                              |
| `OPENAI_API_KEY`    | ChatGPT  | 空                          | 缺失时 `rewrite --provider chatgpt` 报配置错误（退出码 2），不联网       |
| `OPENAI_BASE_URL`   | ChatGPT  | `https://api.openai.com/v1` | OpenAI API 基地址                                                        |
| `OPENAI_MODEL`      | ChatGPT  | `gpt-5-mini`                | 模型名，可用 `--model` 覆盖                                              |

读取方式：

- CLI 通过 Node 的 `--env-file-if-exists=.env` 加载仓库根 `.env`（见根 `package.json` 的 `raf` 脚本），也支持直接导出环境变量。
- `.env` 已在 `.gitignore` 中；`.env.example` 提供模板，**禁止提交真实密钥**。
- 密钥只用于请求头 `Authorization: Bearer <key>`，不打印、不写入错误信息、不进入 JSON 输出。

## 自定义请求头

部分 OpenAI 兼容端点在网关层要求额外的归属头（例如 OpenCode Go / DSH 需要 `x-opencode-session`、`x-deepseek-harness-session-id`、`User-Agent` 才能路由）。`HttpClientOptions` 提供可选 `headers` 字段：

```ts
import { createDeepSeekClient } from '@remove-ai-feel/rewriter';

const client = createDeepSeekClient({
  headers: {
    'x-opencode-session': '<会话 uuid>',
    'x-deepseek-harness-session-id': '<会话 uuid>',
    'User-Agent': 'deepseek-harness/<version> (+https://github.com/deepseek-ai/deepseek-harness)',
  },
});
```

合并规则（spec-003 FR-1）：

- 默认先设置 `Content-Type: application/json` 与 `Authorization: Bearer <key>`，再合并自定义头；
- 头名大小写不敏感：自定义头可覆盖同名默认头（包括 `Authorization` / `Content-Type` / `User-Agent`），不会重复发送同名头；
- 未传 `headers` 时行为与之前一致；自定义头不参与日志、错误信息、JSON 输出或语料。

真实采样脚本通过重复的 `--header "名称: 值"` 传入归属头，值只进请求，不打印、不写盘（根 `package.json` 提供等价的 `pnpm sample:real` 脚本）：

```bash
DEEPSEEK_API_KEY=<本机环境变量> node scripts/sample-real.ts --provider deepseek --count 30 \
  --output tests/fixtures/corpus/real/deepseek/deepseek-sampled.jsonl \
  --header "x-opencode-session: <uuid>" \
  --header "x-deepseek-harness-session-id: <uuid>" \
  --header "User-Agent: deepseek-harness/<version> (+https://github.com/deepseek-ai/deepseek-harness)"
```

`--dry-run` 只显示请求头**名称**，不显示值；`--header` 名称必须是合法 HTTP token，值不能为空或含换行（防请求头注入）。

**安全注意**：

- API 密钥仍走 `apiKey` / 环境变量，不要塞进 `headers`；`headers` 只放不敏感的归属信息；
- 归属头 / 会话 id 可能被网关视作凭证，不要提交到仓库、不要贴在日志或 issue；
- 自定义 `Authorization` 会覆盖默认 Bearer 鉴权，除非确有需要，否则不要覆盖。

## 参数映射

### DeepSeek

| 场景      | temperature | thinking | maxOutputTokens（建议） | 说明                       |
| --------- | ----------- | -------- | ----------------------- | -------------------------- |
| chat      | 1.1         | disabled | 160                     | 日常对话，允许更碎、更口语 |
| post      | 1.0         | disabled | 160                     | 社区动态 / 短帖            |
| reply     | 0.95        | disabled | 160                     | 回复他人，需接住上下文     |
| long-form | 0.9         | disabled | 1600                    | 长文需结构稳定，温度略低   |
| thought   | 0.85        | disabled | 120                     | 第一人称碎念，最短         |

- 非 thinking 模式下 `top_p` 固定 1.0，传值无效；`frequency_penalty` / `presence_penalty` 已废弃，因此本项目**不发送**这些字段。
- thinking 模式在文风场景保持关闭；如需开启，属调用方自行覆盖（当前提示词包默认 `disabled`）。
- 参数事实来源：`.ai/decisions/decision-003-provider-prompt-packs.md`、`docs/research/deepseek.md`；以官方文档为准。

### ChatGPT

| 场景      | reasoningEffort | verbosity | maxOutputTokens（建议） | 说明                   |
| --------- | --------------- | --------- | ----------------------- | ---------------------- |
| chat      | minimal         | low       | 200                     | 闲聊 / 对话，最小推理  |
| post      | minimal         | low       | 200                     | 短帖                   |
| reply     | minimal         | low       | 200                     | 回复                   |
| long-form | low             | low       | 2000                    | 长文需要更多推理与长度 |
| thought   | minimal         | low       | 150                     | 内心碎念               |

- 新一代推理模型通常**不支持 / 忽略 `temperature`**，因此 ChatGPT 包不设置温度，改用 `reasoning_effort` 与 `verbosity` 控制风格与长度；具体支持情况以官方文档与所用模型为准。
- 参数通过请求体 `reasoning_effort` / `verbosity` 发送（OpenAI 兼容实现按需忽略未知字段）。

## 请求体示例

DeepSeek：

```json
{
  "model": "deepseek-flash",
  "messages": [
    { "role": "system", "content": "<DeepSeek 提示词包 system>" },
    { "role": "user", "content": "<话题 / 待改写文本>" }
  ],
  "stream": false,
  "temperature": 1.1,
  "max_tokens": 160
}
```

ChatGPT：

```json
{
  "model": "gpt-5-mini",
  "messages": [
    { "role": "system", "content": "<ChatGPT 提示词包 system>" },
    { "role": "user", "content": "<topic / text>" }
  ],
  "stream": false,
  "reasoning_effort": "minimal",
  "verbosity": "low",
  "max_tokens": 200
}
```

预览实际请求体（不联网、不需要密钥）：

```bash
pnpm raf -- rewrite --provider deepseek --dry-run
pnpm raf -- prompt --provider chatgpt --scene chat --json
```

`--dry-run` 打印当前提示词包的提示词与参数映射结果；客户端实现变化时可据此核对，不会真正发起请求。

## 错误处理与退出码

| 情况                  | 异常类型（rewriter）                       | CLI 行为                                     |
| --------------------- | ------------------------------------------ | -------------------------------------------- |
| 缺少 API key          | `ProviderConfigError`                      | stderr 提示缺少的环境变量，退出码 2          |
| HTTP 非 2xx           | `LlmRequestError`（含 status，响应体截断） | stderr 输出状态与截断响应，退出码 3          |
| 请求超时（默认 30s）  | `LlmTimeoutError`                          | stderr 提示超时，退出码 3                    |
| 网络错误 / fetch 失败 | 原始异常包装为请求错误                     | 退出码 3                                     |
| 生成文本不达标        | 不抛错，返回最后一次结果                   | 退出码 0，元数据中包含 issues / styleRetries |

所有错误信息不包含密钥；响应体只保留前 500 字符用于诊断。

## 超时与重试

- 单次 HTTP 请求超时默认 30000ms，可通过客户端选项覆盖。
- **不对网络错误自动重试**（避免掩盖问题、避免费用失控）；文风不达标时的「重写一次」由管线负责，和网络重试是两件事。
- 是否对限流 / 5xx 做重试属于 roadmap Phase 2 的客户端能力。

## 安全

- 不在仓库、测试、日志、CLI 输出中写入真实密钥；测试通过 `fetchImpl` 注入假响应，不读真实环境。
- `.env` 被 Git 忽略；`.env.example` 只有空值。
- CLI `--json` 输出不包含 Authorization 头或密钥。
- 生产使用建议通过环境变量 / 密钥管理服务注入，不要把密钥写进代码或提交历史。

## 新增提供方

1. 在 `packages/prompts/src/providers/<provider>/` 实现 `PromptPack`（契约、反模式、参数、build / buildRewrite），在 `packages/prompts/src/registry.ts` 登记。
2. 在 `packages/rewriter/src/clients/` 增加客户端工厂（或复用 OpenAI 兼容客户端 + 参数映射），在 `createClient` 登记。
3. 在 core 的 `STYLE_PROFILES` 增加画像（阈值、目标、基线、notes），如需专属规则在规则表加 `providers` 限定。
4. 补测试（提示词差异、参数映射、假 fetch）、更新 `docs/providers.md` / `docs/prompt-packs.md`，记录 Decision。
