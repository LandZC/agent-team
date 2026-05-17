/**
 * Agent 定义接口
 *
 * Agent 是能力维度的基本单元，由 SOUL.md + IDENTITY.md + Skills + Memory 组成。
 * 每个 Agent 拥有独立的专业能力，可跨项目复用。
 */

import type { TaskAssignment } from './task.js';

/** Agent 角色类型 */
export type AgentRole = 'secretary' | 'architect' | 'hr' | 'auditor' | 'programmer' | 'worker';

/** Agent 状态 */
export type AgentStatus = 'active' | 'archived' | 'suspended';

/** Skill 定义（对应 skills/ 目录下的单个技能文件） */
export interface SkillDefinition {
  /** 技能名称 */
  readonly name: string;

  /** 技能描述 */
  readonly description: string;

  /** SKILL.md 内容 */
  readonly content: string;
}

/**
 * Agent 技能（扩展版，包含文件路径，适用于运行时加载）
 * @deprecated 请使用 SkillDefinition，此接口仅为向后兼容保留
 */
export interface AgentSkill extends SkillDefinition {
  /** 技能文件路径 */
  readonly path: string;
}

/** Agent 能力定义（从文件系统加载） */
export interface AgentDefinition {
  /** Agent 唯一标识 */
  readonly id: string;

  /** Agent 角色类型 */
  readonly role: AgentRole;

  /** Agent 显示名称 */
  readonly name: string;

  /** SOUL.md 内容（角色人设、工作规范） */
  readonly soul: string;

  /** IDENTITY.md 内容（具体约束、权限范围） */
  readonly identity: string;

  /** 技能列表 */
  readonly skills: ReadonlyArray<SkillDefinition>;

  /** memory/ 目录绝对路径 */
  readonly memoryDir: string;

  /** 当前状态 */
  status: AgentStatus;

  /**
   * Agent 的默认模型（来自 config.yaml 的 model 字段，qualified ID 格式: provider/model-id）
   * 优先级：Task 指定 > Agent 默认 > 系统默认
   */
  readonly defaultModel?: string;
}

/** Agent 运行时实例（对应一次 session 的生命周期） */
export interface AgentInstance {
  /** Agent 定义 */
  readonly definition: AgentDefinition;

  /** 关联的 session ID */
  readonly sessionId: string;

  /** 当前状态 */
  status: 'idle' | 'running' | 'done' | 'error';

  /** 当前正在执行的任务（如有） */
  currentTask?: TaskAssignment;

  /** 启动时间戳（ms） */
  readonly startedAt: number;

  /** 结束时间戳（ms，完成后设置） */
  endedAt?: number;
}

/** Agent 配置（控制 LLM 行为） */
export interface AgentConfig {
  /** LLM 模型名，如 "claude-sonnet-4-5" */
  readonly model: string;

  /** LLM 提供商，如 "anthropic" / "openai" */
  readonly provider: string;

  /** 最大轮次（防止无限循环） */
  readonly maxTurns: number;

  /** 采样温度（0.0 - 1.0） */
  readonly temperature: number;

  /** 思考深度 */
  readonly thinkingLevel: 'off' | 'minimal' | 'low' | 'medium' | 'high';
}

/** Agent 记忆条目 */
export interface AgentMemory {
  /** 日期（YYYY-MM-DD） */
  readonly date: string;

  /** 记忆内容 */
  readonly content: string;

  /** 来源 session ID */
  readonly sourceSessionId?: string;
}

/** Agent 权限配置 */
export interface AgentPermissions {
  /** 可读路径模式 */
  readonly readPaths: ReadonlyArray<string>;

  /** 可写路径模式 */
  readonly writePaths: ReadonlyArray<string>;

  /** 可执行的工具列表 */
  readonly allowedTools: ReadonlyArray<string>;
}
