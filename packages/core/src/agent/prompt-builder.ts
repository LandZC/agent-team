/**
 * PromptBuilder — System Prompt 动态生成器
 *
 * 职责：根据 Agent 角色、定义（SOUL + IDENTITY + Skills）和可选的模块知识，
 * 动态拼接完整的 System Prompt。
 *
 * 设计原则：
 * - DRY：通用内容（工作原则、工具规范、输出要求）只在此处定义
 * - 可维护：角色特定内容来自 AgentDefinition（由 AgentLoader 从文件系统加载）
 * - 灵活：模块知识（内容上下文）按需注入，null 表示无内容上下文
 *
 * System Prompt 结构：
 * ┌─────────────────────────────────┐
 * │ 1. 能力上下文                    │  ← SOUL + IDENTITY + Skills（角色特定）
 * │    1.1 SOUL                     │
 * │    1.2 IDENTITY                 │
 * │    1.3 Skills（如有）            │
 * ├─────────────────────────────────┤
 * │ 2. 工作原则（通用）               │  ← 所有 Agent 共用，此处定义
 * │    2.1 基本角色说明               │
 * │    2.2 工具使用规范               │
 * │    2.3 输出要求                  │
 * ├─────────────────────────────────┤
 * │ 3. 内容上下文（可选）             │  ← 模块知识三件套（ModuleKnowledge）
 * │    3.1 模块元数据                │
 * │    3.2 模块架构                  │
 * │    3.3 接口契约                  │
 * │    3.4 Changelogs（如有）        │
 * │    3.5 Workflows（如有）         │
 * └─────────────────────────────────┘
 */

import type { AgentDefinition, AgentRole, SkillDefinition } from '../types/agent.js';
import type { ModuleKnowledge } from '../types/module.js';

// ─── 通用 Prompt 常量 ─────────────────────────────────────────────────────────

/**
 * 通用工作原则（所有 Agent 共用）
 *
 * 这些内容以前分散在 config.yaml 的 systemPrompt 字段里，
 * 现在统一在此处定义，避免重复。
 */
const COMMON_WORK_PRINCIPLES = `## 工作原则

你是 agentic-os 多 Agent 协作系统中的一个 AI Agent，按照知识蓝图和明确的任务目标工作。

执行任务时遵循以下步骤：
1. **理解任务** — 明确目标，识别边界，不清楚就停下来问
2. **分析现状** — 读取相关文件和上下文，评估现有状态
3. **制定计划** — 在执行前简要说明思路
4. **逐步实施** — 按计划执行，每步记录进展
5. **验证结果** — 确认输出符合预期
6. **汇总返回** — 用清晰的文本输出交付结果`;

/**
 * 工具使用规范（所有 Agent 共用）
 */
const TOOL_USAGE_GUIDE = `## 工具使用规范

使用工具时遵循以下规范：
- **先说明意图** — 在调用工具前，简要说明为什么要调用这个工具
- **调用工具** — 执行实际操作
- **分析结果** — 解读工具输出，判断是否符合预期
- **继续或返回** — 根据结果决定下一步：继续处理还是汇总返回`;

/**
 * 输出要求（所有 Agent 共用）
 *
 * 关键：确保 Agent 始终有文本输出，防止 output=0 问题。
 */
const OUTPUT_REQUIREMENTS = `## 输出要求

你的任务执行结果通过文本输出返回给调用方。**务必遵守**：

1. **始终输出结论性文本** — 完成任务后必须用自然语言总结结果，即使已经调用了工具
2. **输出结构** — 先简要说明思路，再给出具体结果，最后一句话总结
3. **工具调用后必须说明** — 每次调用工具后，解释工具输出并说明后续步骤
4. **文本输出是你的"答案"** — 工具调用是手段，文本输出才是交付给调用方的结果

> **重要**：你的最终文本输出将被直接作为此次任务的交付结果，请确保它完整、清晰、可读。`;

// ─── 角色说明 ─────────────────────────────────────────────────────────────────

/**
 * 各角色的通用角色说明（补充 SOUL/IDENTITY 之外的系统级说明）
 *
 * 这部分内容与具体项目无关，描述角色在 agentic-os 系统中的定位。
 */
const ROLE_DESCRIPTIONS: Record<AgentRole, string> = {
  secretary: '你是团队协调者，用户与所有业务 Agent 之间的唯一接口。理解用户意图，拆解任务，派发调度，跟踪汇总。',
  architect: '你是内容维度管理者，管辖所有项目的 .aiworkspace/ 目录，产出和维护模块知识三件套。不执行代码，不与用户直接对话。',
  hr: '你是能力层管理者，管辖 workspace/ 下的 work agent 团队，驱动团队从单一个体自动扩展为专业化团队。',
  auditor: '你是独立批判者与审查者，所有 agent 任务交付的把关人，全局只读，只输出审查报告，不修改任何文件。',
  programmer: '你是一线代码匠人，按知识蓝图写出高质量代码，交付可验收的实现。蓝图不清晰就停下来，不自行脑补。',
  worker: '你是通用执行者，按任务描述完成具体工作，交付明确的结果。',
};

// ─── PromptBuilder ────────────────────────────────────────────────────────────

/**
 * System Prompt 构建器
 *
 * 将 Agent 定义（SOUL + IDENTITY + Skills）、通用工作原则、
 * 和可选的模块知识组合为完整的 System Prompt 字符串。
 *
 * @example
 * ```typescript
 * const builder = new PromptBuilder();
 * const prompt = builder.buildSystemPrompt(agentDefinition, moduleKnowledge);
 * ```
 */
export class PromptBuilder {
  /**
   * 构建完整的 System Prompt
   *
   * @param definition - Agent 能力定义（SOUL + IDENTITY + Skills）
   * @param moduleKnowledge - 模块知识三件套（内容上下文），null 表示无内容上下文
   * @returns 完整的 System Prompt 字符串
   */
  buildSystemPrompt(
    definition: AgentDefinition,
    moduleKnowledge: ModuleKnowledge | null,
  ): string {
    const sections: string[] = [];

    // ── 1. 能力上下文 ────────────────────────────────────────
    sections.push(this.buildCapabilityContext(definition));

    // ── 2. 通用工作原则 ──────────────────────────────────────
    sections.push(this.buildCommonPrinciples(definition.role));

    // ── 3. 内容上下文（可选）────────────────────────────────
    if (moduleKnowledge !== null) {
      sections.push(this.buildContentContext(moduleKnowledge));
    }

    return sections.join('\n\n');
  }

  /**
   * 构建能力上下文（Section 1）
   *
   * 包含 SOUL、IDENTITY 和 Skills（角色特定内容）。
   */
  buildCapabilityContext(definition: AgentDefinition): string {
    const parts: string[] = [];

    parts.push('# 能力上下文\n');
    parts.push(`## SOUL\n\n${definition.soul}`);
    parts.push(`## IDENTITY\n\n${definition.identity}`);

    if (definition.skills.length > 0) {
      parts.push(this.buildSkillsSection(definition.skills));
    }

    return parts.join('\n\n');
  }

  /**
   * 构建通用工作原则（Section 2）
   *
   * 包含角色系统说明、工作原则、工具使用规范、输出要求。
   * 所有 Agent 共用，只在此处定义。
   */
  buildCommonPrinciples(role: AgentRole): string {
    const roleDesc = ROLE_DESCRIPTIONS[role] ?? ROLE_DESCRIPTIONS['worker'];

    return [
      '# 工作原则\n',
      `## 基本角色定义\n\n${roleDesc}`,
      COMMON_WORK_PRINCIPLES,
      TOOL_USAGE_GUIDE,
      OUTPUT_REQUIREMENTS,
    ].join('\n\n');
  }

  /**
   * 构建内容上下文（Section 3）
   *
   * 包含模块元数据、架构、接口契约、Changelogs 和 Workflows。
   */
  buildContentContext(moduleKnowledge: ModuleKnowledge): string {
    const parts: string[] = [];

    parts.push('\n---\n\n# 内容上下文\n');

    // 模块元数据
    parts.push(
      `## 模块元数据\n\n` +
        `- **名称**: ${moduleKnowledge.metadata.name}\n` +
        `- **描述**: ${moduleKnowledge.metadata.description ?? '（无）'}\n` +
        `- **关键词**: ${moduleKnowledge.metadata.keywords?.join(', ') ?? '（无）'}\n` +
        `- **依赖**: ${moduleKnowledge.metadata.dependencies?.join(', ') ?? '（无）'}`,
    );

    // 模块架构
    parts.push(`## 模块架构\n\n${moduleKnowledge.architecture}`);

    // 接口契约
    parts.push(`## 模块接口契约\n\n${moduleKnowledge.contract}`);

    // Changelogs（可选）
    if (moduleKnowledge.changelogs.length > 0) {
      parts.push(`## Changelogs\n\n${moduleKnowledge.changelogs.join('\n\n---\n\n')}`);
    }

    // Workflows（可选）
    if (moduleKnowledge.workflows.length > 0) {
      const workflowsText = moduleKnowledge.workflows
        .map((w) => `### Workflow: ${w.name}\n\n${w.content}`)
        .join('\n\n---\n\n');
      parts.push(`## Workflows\n\n${workflowsText}`);
    }

    return parts.join('\n\n');
  }

  /**
   * 构建 Skills 章节
   *
   * @param skills - 技能列表
   */
  private buildSkillsSection(skills: ReadonlyArray<SkillDefinition>): string {
    const skillsText = skills
      .map((s) => `### ${s.name}\n\n${s.description}\n\n${s.content}`)
      .join('\n\n---\n\n');
    return `## Skills\n\n${skillsText}`;
  }
}
