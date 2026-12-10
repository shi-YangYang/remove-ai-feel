# Decision-003：DeepSeek / ChatGPT 提示词包按提供方拆目录，共享接口不共享内容

## Context

用户明确要求目录结构符合行业规范，并指出「chatgpt 和 deepseek 的提示词可能略有不同」。两类模型的实际差异：

- **DeepSeek**：官方 web/app 不设 system prompt；V4.1-Flash-1017 thinking 默认开（口语 / 文风场景应关闭）；非 thinking 下 temperature 有效、top_p 固定 1.0、frequency/presence_penalty 已废弃（agent-town 调研与实测结论）；中文 AI 腔以「结构 / 节奏」为主（句长均匀、逗号链、总结升华、客服腔、镜像复述）。
- **ChatGPT**：英文输出有独立高频套话（`delve`、`tapestry`、`it's not just X, it's Y`、`In conclusion`、`Certainly!`、`I hope this helps`、`Let me know if...`），偏好列表 / 加粗 / 三段式；推理模型不支持 temperature，需用 `reasoning_effort`、`verbosity` 控制。

若共用一份「万能去 AI 味提示词」，会遇到：模型专属参数无法表达、反模式清单互相稀释、中文数值约束对英文输出语义不匹配、升级一个提供方会破坏另一个的效果。

## Decision

1. **按提供方拆目录**：`packages/prompts/src/providers/deepseek/` 与 `providers/chatgpt/` 各自持有 `contract.ts`、`anti-patterns.ts`、`parameters.ts`、`prompts.ts`、`index.ts`，内容独立演进；`src/shared/` 只放与提供方无关的拼装工具、场景默认值、约束解析。
2. **共享接口**：两个包都实现 `PromptPack` 接口（`meta / parametersFor / build / buildRewrite`），对外通过注册表 `buildHumanizePrompt` / `buildRewritePrompt` 统一分发；调用方不感知内部结构。
3. **双语支持**：每个 provider 的契约与反模式都提供中文与英文版本（`getContract(language)`），默认语言分别为 `zh`（DeepSeek）与 `en`（ChatGPT），但两者都可服务中英输出。
4. **参数差异化**：DeepSeek 包给出 thinking disabled 与分场景 temperature（chat 1.1 / post 1.0 / reply 0.95 / long-form 0.9 / thought 0.85），不设置 top_p / penalty；ChatGPT 包给出 `reasoningEffort`（默认 minimal）、`verbosity`（默认 low）与 `maxOutputTokens`，不设置 temperature，并在 notes 说明推理模型的参数限制。
5. **版本化**：每个包 `meta.version` 从 `0.1.0` 起，提示词内容变化递增；`BuiltPrompt.packVersion` 进入 CLI 与评测输出，便于 A/B 对比。

## Reason

- 提供方差异是真实且持续变化的，目录级隔离让每个模型可以独立迭代、独立评测、独立回滚。
- 统一接口保证 CLI / rewriter 不需要为每个 provider 写分支逻辑；新增提供方只需实现 `PromptPack`。
- 双语支持必要的：DeepSeek 用户以中文为主，但也会写英文；ChatGPT 用户既可能用英文也可能用中文。
- 版本化是提示词工程可回归的前提，否则无法判断效果变化来自提示词还是模型。

## Alternatives

- **单文件共享提示词 + 少量 provider 参数**：最省事，但反模式与数值约束无法同时最优；不采纳。
- **只做中文提示词**：ChatGPT 英文场景是明确目标之一；不采纳。
- **按语言拆目录（zh / en）**：用户关注的是提供方差异，且中英契约共享大量结构约束；按提供方拆、语言作为内部维度更贴合演进方向。
- **prompt 模板引擎 / 外部 prompt 管理服务**：当前规模不需要，纯 TS 常量 + 函数更易测试与审查；不采纳。

## Consequences

- 提示词内容存在重复（中英两版、两 provider 的相似结构），需要同步维护；通过「共享拼装工具 + 每包独立契约」控制重复范围。
- 新增 provider 需要实现完整 `PromptPack`（契约 / 反模式 / 参数 / 测试），成本明确且可预期。
- `meta.version` 与文档需同步维护；验收会检查两包差异真实存在而非复制粘贴改名。
