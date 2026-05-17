/**
 * PromptBuilder 单元测试
 *
 * 覆盖：
 * - buildSystemPrompt：完整 prompt 结构验证
 * - buildCapabilityContext：能力上下文章节
 * - buildCommonPrinciples：通用工作原则（DRY — 只在 PromptBuilder 定义）
 * - buildContentContext：内容上下文章节
 * - 各角色的 roleDescription 是否正确注入
 */

import { describe, it, expect } from 'vitest';
import { PromptBuilder } from '../agent/prompt-builder.js';
import type { AgentDefinition } from '../types/agent.js';
import type { ModuleKnowledge } from '../types/module.js';

// ── 测试数据 ──────────────────────────────────────────────────────────────────

function makeDefinition(overrides: Partial<AgentDefinition> = {}): AgentDefinition {
  return {
    id: 'programmer',
    role: 'programmer',
    name: '程序员',
    soul: '我是程序员的 soul。',
    identity: '我是程序员的 identity。',
    skills: [],
    memoryDir: '/agents/programmer/memory',
    status: 'active',
    ...overrides,
  };
}

function makeModuleKnowledge(overrides: Partial<ModuleKnowledge> = {}): ModuleKnowledge {
  return {
    metadata: {
      name: 'combat',
      owner: 'architect',
      description: '战斗模块',
      keywords: ['battle', 'physics'],
      dependencies: ['core'],
    },
    architecture: '# Combat Architecture\n架构内容...',
    contract: '# Contract\n契约内容...',
    changelogs: ['## v1.0\n初始版本'],
    workflows: [{ name: 'battle-flow', content: '战斗流程描述' }],
    ...overrides,
  };
}

// ── 测试套件 ──────────────────────────────────────────────────────────────────

describe('PromptBuilder', () => {
  const builder = new PromptBuilder();

  // ─── buildSystemPrompt ────────────────────────────────────────────────────

  describe('buildSystemPrompt()', () => {
    it('无模块知识时包含能力上下文和通用原则，不含内容上下文', () => {
      const def = makeDefinition();
      const prompt = builder.buildSystemPrompt(def, null);

      // 能力上下文
      expect(prompt).toContain('# 能力上下文');
      expect(prompt).toContain('## SOUL');
      expect(prompt).toContain(def.soul);
      expect(prompt).toContain('## IDENTITY');
      expect(prompt).toContain(def.identity);

      // 通用工作原则
      expect(prompt).toContain('# 工作原则');
      expect(prompt).toContain('## 工具使用规范');
      expect(prompt).toContain('## 输出要求');

      // 无内容上下文
      expect(prompt).not.toContain('# 内容上下文');
    });

    it('有模块知识时包含三个主要章节', () => {
      const def = makeDefinition();
      const mk = makeModuleKnowledge();
      const prompt = builder.buildSystemPrompt(def, mk);

      expect(prompt).toContain('# 能力上下文');
      expect(prompt).toContain('# 工作原则');
      expect(prompt).toContain('# 内容上下文');
    });

    it('prompt 结构顺序正确：能力上下文 → 工作原则 → 内容上下文', () => {
      const def = makeDefinition();
      const mk = makeModuleKnowledge();
      const prompt = builder.buildSystemPrompt(def, mk);

      const capIdx = prompt.indexOf('# 能力上下文');
      const prinIdx = prompt.indexOf('# 工作原则');
      const contIdx = prompt.indexOf('# 内容上下文');

      expect(capIdx).toBeGreaterThanOrEqual(0);
      expect(prinIdx).toBeGreaterThan(capIdx);
      expect(contIdx).toBeGreaterThan(prinIdx);
    });
  });

  // ─── buildCapabilityContext ───────────────────────────────────────────────

  describe('buildCapabilityContext()', () => {
    it('包含 SOUL 和 IDENTITY 章节', () => {
      const def = makeDefinition();
      const ctx = builder.buildCapabilityContext(def);

      expect(ctx).toContain('# 能力上下文');
      expect(ctx).toContain('## SOUL');
      expect(ctx).toContain('我是程序员的 soul。');
      expect(ctx).toContain('## IDENTITY');
      expect(ctx).toContain('我是程序员的 identity。');
    });

    it('无技能时不包含 Skills 章节', () => {
      const def = makeDefinition({ skills: [] });
      const ctx = builder.buildCapabilityContext(def);

      expect(ctx).not.toContain('## Skills');
    });

    it('有技能时包含 Skills 章节及技能内容', () => {
      const def = makeDefinition({
        skills: [
          { name: 'debug-skill', description: '调试技能描述', content: '调试技能内容' },
          { name: 'refactor-skill', description: '重构技能描述', content: '重构技能内容' },
        ],
      });
      const ctx = builder.buildCapabilityContext(def);

      expect(ctx).toContain('## Skills');
      expect(ctx).toContain('debug-skill');
      expect(ctx).toContain('调试技能内容');
      expect(ctx).toContain('refactor-skill');
      expect(ctx).toContain('重构技能内容');
    });

    it('多个技能之间有分隔符', () => {
      const def = makeDefinition({
        skills: [
          { name: 'skill-a', description: '', content: 'content-a' },
          { name: 'skill-b', description: '', content: 'content-b' },
        ],
      });
      const ctx = builder.buildCapabilityContext(def);
      expect(ctx).toContain('---');
    });
  });

  // ─── buildCommonPrinciples ────────────────────────────────────────────────

  describe('buildCommonPrinciples()', () => {
    it('包含工作原则标题和基本角色定义', () => {
      const principles = builder.buildCommonPrinciples('programmer');

      expect(principles).toContain('# 工作原则');
      expect(principles).toContain('## 基本角色定义');
    });

    it('包含工具使用规范', () => {
      const principles = builder.buildCommonPrinciples('programmer');

      expect(principles).toContain('## 工具使用规范');
      expect(principles).toContain('先说明意图');
    });

    it('包含输出要求', () => {
      const principles = builder.buildCommonPrinciples('programmer');

      expect(principles).toContain('## 输出要求');
      expect(principles).toContain('始终输出结论性文本');
    });

    it('包含 agentic-os 系统说明', () => {
      const principles = builder.buildCommonPrinciples('programmer');

      expect(principles).toContain('agentic-os');
    });

    it('各角色的 roleDescription 不同', () => {
      const progPrinciples = builder.buildCommonPrinciples('programmer');
      const archPrinciples = builder.buildCommonPrinciples('architect');
      const secPrinciples = builder.buildCommonPrinciples('secretary');
      const audPrinciples = builder.buildCommonPrinciples('auditor');
      const hrPrinciples = builder.buildCommonPrinciples('hr');

      // 每个角色有特定关键词
      expect(progPrinciples).toContain('代码');
      expect(archPrinciples).toContain('.aiworkspace');
      expect(secPrinciples).toContain('协调');
      expect(audPrinciples).toContain('批判');
      expect(hrPrinciples).toContain('能力');
    });

    it('通用内容（工作步骤）在所有角色中一致', () => {
      const progPrinciples = builder.buildCommonPrinciples('programmer');
      const archPrinciples = builder.buildCommonPrinciples('architect');

      // 工作步骤是通用的
      expect(progPrinciples).toContain('理解任务');
      expect(archPrinciples).toContain('理解任务');
    });
  });

  // ─── buildContentContext ──────────────────────────────────────────────────

  describe('buildContentContext()', () => {
    it('包含模块元数据', () => {
      const mk = makeModuleKnowledge();
      const ctx = builder.buildContentContext(mk);

      expect(ctx).toContain('# 内容上下文');
      expect(ctx).toContain('## 模块元数据');
      expect(ctx).toContain('combat');
      expect(ctx).toContain('战斗模块');
      expect(ctx).toContain('battle');
      expect(ctx).toContain('core');
    });

    it('包含模块架构和接口契约', () => {
      const mk = makeModuleKnowledge();
      const ctx = builder.buildContentContext(mk);

      expect(ctx).toContain('## 模块架构');
      expect(ctx).toContain('架构内容');
      expect(ctx).toContain('## 模块接口契约');
      expect(ctx).toContain('契约内容');
    });

    it('有 changelogs 时包含 Changelogs 章节', () => {
      const mk = makeModuleKnowledge({ changelogs: ['## v1.0\n初始版本', '## v1.1\n修复'] });
      const ctx = builder.buildContentContext(mk);

      expect(ctx).toContain('## Changelogs');
      expect(ctx).toContain('v1.0');
      expect(ctx).toContain('v1.1');
    });

    it('空 changelogs 时不包含 Changelogs 章节', () => {
      const mk = makeModuleKnowledge({ changelogs: [] });
      const ctx = builder.buildContentContext(mk);

      expect(ctx).not.toContain('## Changelogs');
    });

    it('有 workflows 时包含 Workflows 章节', () => {
      const mk = makeModuleKnowledge({
        workflows: [
          { name: 'battle-flow', content: '战斗流程' },
          { name: 'loot-flow', content: '战利品流程' },
        ],
      });
      const ctx = builder.buildContentContext(mk);

      expect(ctx).toContain('## Workflows');
      expect(ctx).toContain('battle-flow');
      expect(ctx).toContain('loot-flow');
    });

    it('空 workflows 时不包含 Workflows 章节', () => {
      const mk = makeModuleKnowledge({ workflows: [] });
      const ctx = builder.buildContentContext(mk);

      expect(ctx).not.toContain('## Workflows');
    });

    it('description 为 undefined 时显示（无）', () => {
      const mk = makeModuleKnowledge();
      const modifiedMk = { ...mk, metadata: { ...mk.metadata, description: undefined } };
      const ctx = builder.buildContentContext(modifiedMk);

      expect(ctx).toContain('（无）');
    });

    it('keywords 为 undefined 时显示（无）', () => {
      const mk = makeModuleKnowledge();
      const modifiedMk = { ...mk, metadata: { ...mk.metadata, keywords: undefined } };
      const ctx = builder.buildContentContext(modifiedMk);

      expect(ctx).toContain('（无）');
    });
  });

  // ─── DRY 验证 ─────────────────────────────────────────────────────────────

  describe('DRY 原则验证', () => {
    it('输出要求只在 buildCommonPrinciples 中定义，buildCapabilityContext 不重复', () => {
      const def = makeDefinition();
      const capCtx = builder.buildCapabilityContext(def);
      const principles = builder.buildCommonPrinciples(def.role);

      // 能力上下文不应包含输出要求
      expect(capCtx).not.toContain('## 输出要求');
      // 工作原则包含输出要求
      expect(principles).toContain('## 输出要求');
    });

    it('工具使用规范只在 buildCommonPrinciples 中定义', () => {
      const def = makeDefinition();
      const capCtx = builder.buildCapabilityContext(def);
      const principles = builder.buildCommonPrinciples(def.role);

      expect(capCtx).not.toContain('## 工具使用规范');
      expect(principles).toContain('## 工具使用规范');
    });

    it('模块知识只在 buildContentContext 中定义', () => {
      const def = makeDefinition();
      const capCtx = builder.buildCapabilityContext(def);
      const principles = builder.buildCommonPrinciples(def.role);

      expect(capCtx).not.toContain('## 模块元数据');
      expect(principles).not.toContain('## 模块元数据');
    });
  });
});
