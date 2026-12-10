# Decision-005：评测基准采用配置驱动 + 静态产物（JSON / Markdown / SVG 提交仓库）

## Context

用户要求建立 evaluation 机制与入口：可一键配置、用本项目代码对测试集批量测试，并产出一张可信的结果图放进 README；ChatGPT 尚未实测，README 暂不展示其测试结果，但代码能力先支持。

现有 `eval` 命令只支持单语料、控制台 / JSON 输出，不生成文件与图，也不适合作为 README 的长期证据；评测数据（语料）与结果无法一键复现。

## Decision

1. **配置驱动**：新增 `eval/benchmark.config.json`，声明 datasets（id / name / corpus / provider / chart / thresholds）与 outputs（json / markdown）；相对路径以配置文件目录解析。
2. **一键入口**：CLI 新增 `benchmark` 命令，根脚本 `pnpm benchmark`；无第三方依赖，纯 Node。
3. **静态产物提交仓库**：`reports/benchmark.json`、`reports/benchmark.md`、`docs/assets/eval-deepseek.svg` 由真实运行生成并纳入版本控制，README 直接引用 SVG；产物确定性（无时间戳 / 随机数），同输入可重复生成完全一致的内容。
4. **本次只展示 DeepSeek 实测**：配置只包含 DeepSeek 中文标注测试集；ChatGPT 的 provider 路径与配置能力实现并测试，但 README 不展示其未实测结果，明确标注「未实测」。
5. **结果图内容**：五项指标（accuracy / precision / recall / FPR / F1）、2×3 混淆矩阵、AI vs human 分数分布、数据集规模与生成命令脚注；手写 SVG，不引入图表库。

## Reason

- 配置 + 一键命令让外部使用者能用同一机制跑自己的测试集，评测机制可复用而非一次性脚本。
- 静态产物提交后，README 图与数字可被任何人复验（运行同一命令即可重现），比口头结论可信。
- 仅展示实际运行结果、不展示未实测提供方，符合诚实沟通原则，避免过度承诺。
- 手写 SVG 与零依赖符合项目技术约束；确定性产物便于 diff 与 CI 检查。

## Alternatives

- **只在 CI 中生成图、不提交**：README 无法直接显示图，且外部无法离线查看；不采纳。
- **引入图表库（echarts / chart.js）**：需要浏览器或额外依赖，违背零运行时依赖；不采纳。
- **使用外部评测平台 / 数据库**：增加服务依赖，当前阶段不需要；不采纳。
- **本次同时评测 ChatGPT 数据集**：用户明确未实测不展示；代码路径保留即可。

## Consequences

- 每次语料或规则更新后需运行 `pnpm benchmark` 并提交产物，否则 README 数字会过期；文档与验收需检查二者一致。
- 评测结果依赖标注语料质量与规模；README 必须说明数据集为标注测试集而非大规模真实语料，避免误导。
- 产物确定性要求禁止在生成内容中加入时间戳 / 随机数；如需记录版本可后续增加显式版本字段。
- 语料扩充到 ≥60 条后，既有 corpus 测试门槛（recall ≥0.8 / FPR ≤0.2）继续作为回归保护；若真实结果不达标，按实际结果决定改进方向，不修改测试阈值掩盖问题。
- README 不展示任何未实测提供方的目标或结果：Providers 表移除原 `Style baseline` 行（其中 ChatGPT 列为未标定目标值），评测节只展示 DeepSeek 实测结果并注明数据集与局限。
