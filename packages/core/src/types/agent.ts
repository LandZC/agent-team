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

// ─── P1-6: Agent 能力展示 ───────────────────────────────────────────────────

/** 单个技能（含使用统计） */
export interface Skill {
  /** 技能名称 */
  name: string;

  /** 技能描述 */
  description: string;

  /** 标签：如 "code", "analysis", "review" */
  tags: string[];

  /** 使用次数 */
  usageCount: number;
}

/** 工具可用性描述 */
export interface Tool {
  /** 工具名称：read、write、bash 等 */
  name: string;

  /** 工具描述 */
  description: string;

  /** 是否可用 */
  available: boolean;
}

/** 权限项 */
export interface Permission {
  /** 权限标识，如 file:read */
  key: string;

  /** 权限描述 */
  label: string;

  /** 是否授权 */
  granted: boolean;
}

/** 历史任务条目（用于统计） */
export interface AgentTaskRecord {
  /** 任务摘要 */
  summary: string;

  /** 状态 */
  status: 'success' | 'failure';

  /** 耗时（毫秒） */
  durationMs: number;

  /** 完成时间戳（ms） */
  completedAt: number;
}

/** Agent 统计数据 */
export interface AgentStats {
  /** 执行过的总任务数 */
  totalTasks: number;

  /** 成功率（0–100） */
  successRate: number;

  /** 平均耗时（毫秒） */
  avgDurationMs: number;

  /** 最近的任务（最多 10 条，时间倒序） */
  recentTasks: AgentTaskRecord[];

  /** 最近 7 天每天的任务数（索引 0 = 7 天前，6 = 今天） */
  dailyTaskCounts: number[];

  /** 最近 7 天每天成功数 */
  dailySuccessCounts: number[];
}

/** Agent 能力评分 */
export interface AgentScore {
  /** 总体评分（0–100） */
  overallScore: number;

  /** 可靠性（基于成功率，0–100） */
  reliability: number;

  /** 性能（基于平均耗时，0–100，耗时越短分越高） */
  performance: number;

  /** 覆盖面（基于技能数量，0–100） */
  coverage: number;

  /** 推荐建议 */
  recommendation: string;
}

/** Agent 完整能力信息（P1-6 核心数据结构） */
export interface AgentCapabilities {
  /** Agent 唯一标识 */
  agentId: string;

  /** 角色：architect、programmer 等 */
  role: string;

  /** 显示名称 */
  displayName: string;

  /** 角色描述 */
  description: string;

  /** 具体技能列表 */
  skills: Skill[];

  /** 可用工具列表 */
  tools: Tool[];

  /** 权限列表 */
  permissions: Permission[];

  /** 统计数据 */
  stats: AgentStats;

  /** 能力评分 */
  score: AgentScore;
}

/**
 * 计算 Agent 能力评分
 * overallScore = reliability * 0.4 + performance * 0.3 + coverage * 0.3
 */
export function calcAgentScore(
  stats: AgentStats,
  skillCount: number,
  maxSkillCount = 10,
): AgentScore {
  const reliability = Math.round(stats.successRate);

  // 性能分：以 2000ms 为基准，耗时越短分越高（最高 100，最低 0）
  const avgMs = stats.avgDurationMs;
  const performanceRaw = avgMs === 0 ? 100 : Math.max(0, 100 - (avgMs / 2000) * 50);
  const performance = Math.round(Math.min(100, performanceRaw));

  // 覆盖面分：技能数量 / 最大技能数 * 100
  const coverage = Math.round(Math.min(100, (skillCount / Math.max(1, maxSkillCount)) * 100));

  const overallScore = Math.round(reliability * 0.4 + performance * 0.3 + coverage * 0.3);

  let recommendation = '';
  if (reliability >= 90) {
    recommendation = '高可靠性，适合关键任务';
  } else if (reliability >= 70) {
    recommendation = '良好可靠性，适合常规任务';
  } else {
    recommendation = '需关注，建议检查失败原因';
  }

  return { overallScore, reliability, performance, coverage, recommendation };
}
