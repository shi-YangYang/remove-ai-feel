import { describe, expect, it } from 'vitest';
import { MODEL_SPECS, getModelSpec, listModelFamilies, listModelSpecs } from './registry.ts';
import { buildModelPrompt } from './shared.ts';

describe('多模型版本工程', () => {
  it('覆盖 glm / deepseek / qwen / minimax / chatgpt 五个家族', () => {
    expect([...listModelFamilies()].sort()).toEqual([
      'chatgpt',
      'deepseek',
      'glm',
      'minimax',
      'qwen',
    ]);
  });

  it('每个型号 id 唯一，目录 id 与 apiModel 一致', () => {
    expect(new Set(MODEL_SPECS.map((spec) => spec.id)).size).toBe(MODEL_SPECS.length);
    for (const spec of MODEL_SPECS) expect(spec.id).toBe(spec.apiModel);
  });

  it('至少包含用户举例的 GLM 型号', () => {
    for (const id of ['glm-5.4', 'glm-5.3', 'glm-5.3-flash']) {
      expect(getModelSpec(id).family).toBe('glm');
    }
  });

  it('构建的 prompt 包含型号、最小编辑与事实约束', () => {
    const spec = getModelSpec('glm-5.4');
    const built = buildModelPrompt(spec, { text: '这是一段测试文本。', question: '测试问题' });
    expect(built.model).toBe('glm-5.4');
    expect(built.system).toContain('glm-5.4');
    expect(built.system).toContain('至少保留原文 70%');
    expect(built.system).toContain('不新增事实');
    expect(built.user).toContain('用户问题：测试问题');
  });

  it('型号对应的 provider 是 ali 或 opencode-go', () => {
    for (const spec of listModelSpecs()) {
      expect(['ali', 'opencode-go', 'codex']).toContain(spec.provider);
    }
    expect(getModelSpec('minimax-m3').provider).toBe('opencode-go');
    expect(getModelSpec('deepseek-v4.1-flash-1214').provider).toBe('ali');
  });
});
