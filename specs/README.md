# Specs — 规格管理说明

本目录保存 remove-ai-feel 的 SDD 规格。每个 Spec 对应一次有明确边界的交付，按编号递增。

## 命名与目录

```text
specs/spec-XXX-short-name/
├── spec.md           # 必需：实现什么、怎样算正确完成
├── plan.md           # 必需：如何实施（模块、数据流、测试计划、风险）
├── acceptance.md     # 实施后必需：独立验收结果（PASS / FAIL）
├── implementation.md # 可选：实施报告
└── rework.md         # 可选：验收失败后的返工目标与记录
```

命名使用小写英文短名（kebab-case），编号三位递增，不使用中文与空格。

## 文件职责

- **`spec.md`**：背景、目标、非目标、当前行为、目标行为、功能需求、边界条件、技术约束、兼容性要求、可逐项检查的验收标准、待确认问题。Spec 定义"正确"的边界，不替代实现细节。
- **`plan.md`**：实施方式与顺序、涉及模块与文件、数据流、接口变化、测试计划、风险与回滚。可在实施中完善，但不得绕过 Spec 改变需求。
- **`acceptance.md`**：由独立验收 Agent 填写，只允许 `PASS` 或 `FAIL`，记录 Spec 覆盖、实际执行的验证与证据、问题与回归风险、必要返工项。

## 生命周期

1. **Draft**：起草 Spec，澄清关键问题；未确认前不得进入实施。
2. **Ready**：需求、范围、关键决策、验收标准足以实施。
3. **Implementation**：实施 Agent 按 Spec + Plan 实施，返回 Implementation Report。
4. **Acceptance**：新的独立验收 Agent 检查并给出 PASS / FAIL。
5. **Rework**：FAIL 时由协调 Agent 整理返工目标写入 `rework.md`，创建新的实施 Agent 返工，再由新的验收 Agent 重验，直到 PASS。
6. **Done**：PASS 后交付，相关文档（README、`docs/`、`constitution/`、`.ai/decisions/`）同步更新。

## 规则

- 实施与验收必须独立：实施 Agent 不做最终验收，验收 Agent 不修改业务代码。
- 验收标准必须可逐项检查，禁止"体验良好"等不可判定表述。
- 功能行为或重要决策变化时，先更新 Spec / Decision，再改代码。
- 每个 Spec 的重要决策记录在 `.ai/decisions/`。
