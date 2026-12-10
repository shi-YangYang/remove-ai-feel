# Examples

可直接用 Node.js 24 运行（原生 TypeScript，不需要构建、不需要 API 密钥）：

```bash
node examples/detect-and-clean.ts   # 离线检测 + lint + 清洗 + 结构指标
node examples/prompt-preview.ts     # 查看 DeepSeek / ChatGPT 的提示词与参数差异
node examples/rewrite-fake-client.ts # 用假客户端演示「最多一次重写」管线
```

真实模型改写需要密钥（会产生 API 费用）：

```bash
cp .env.example .env                # 填入 DEEPSEEK_API_KEY 或 OPENAI_API_KEY
pnpm raf -- rewrite examples/detect-and-clean.ts --provider deepseek --scene long-form
```
