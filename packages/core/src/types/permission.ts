/**
 * 权限相关类型
 *
 * 实现权限矩阵：
 *   - 秘书：全局读写
 *   - 架构师：workspace/ 只读，.aiworkspace/ 读写，项目工作区 只读
 *   - HR：workspace/ 读写，.aiworkspace/ 只读，项目工作区 只读
 *   - 评审官：全局只读
 *   - Work agents：workspace/ 只读，.aiworkspace/ 只读，项目工作区 读写+执行
 */

import type { AgentRole } from './agent.js';

/** 操作类型 */
export type OperationType = 'read' | 'write' | 'execute';

/** 路径区域 */
export type PathZone = 'workspace' | 'aiworkspace' | 'project';

/** 权限检查请求 */
export interface PermissionCheckRequest {
  /** 发起操作的 Agent 角色 */
  readonly role: AgentRole;

  /** Agent ID */
  readonly agentId: string;

  /** 操作类型 */
  readonly operation: OperationType;

  /** 目标路径 */
  readonly targetPath: string;

  /** 工具名称 */
  readonly toolName: string;
}

/** 权限检查结果 */
export interface PermissionCheckResult {
  /** 是否允许 */
  readonly allowed: boolean;

  /** 拒绝原因（不允许时） */
  readonly reason?: string;

  /** 匹配的权限规则描述 */
  readonly matchedRule?: string;
}

/** 审计日志条目 */
export interface AuditLogEntry {
  /** 时间戳（ms） */
  readonly timestamp: number;

  /** Agent 角色 */
  readonly role: AgentRole;

  /** Agent ID */
  readonly agentId: string;

  /** 工具名称 */
  readonly toolName: string;

  /** 操作参数（已脱敏） */
  readonly sanitizedArgs: Record<string, unknown>;

  /** 是否被允许 */
  readonly allowed: boolean;

  /** 拒绝原因 */
  readonly reason?: string;
}

/** 单条权限规则 */
export interface PermissionRule {
  /** 适用的角色 */
  readonly role: AgentRole;

  /** 路径区域 */
  readonly zone: PathZone;

  /** 允许的操作 */
  readonly operations: ReadonlyArray<OperationType>;
}

/** 权限矩阵配置 */
export interface PermissionMatrix {
  /** 按角色配置的权限规则 */
  readonly rules: ReadonlyArray<PermissionRule>;
}

/**
 * 默认权限矩阵
 *
 * 对应架构设计中的六行权限表：
 *
 * ```
 *             workspace/    .aiworkspace/   项目工作区
 * 秘书         读写          读写            读写+执行
 * 架构师       只读          读写            只读
 * HR          读写          只读            只读
 * 评审官       只读          只读            只读
 * Work Agents  只读          只读            读写+执行
 * ```
 */
export const DEFAULT_PERMISSION_MATRIX: PermissionMatrix = {
  rules: [
    // 秘书：全局读写 + 执行
    { role: 'secretary', zone: 'workspace',    operations: ['read', 'write'] },
    { role: 'secretary', zone: 'aiworkspace',  operations: ['read', 'write'] },
    { role: 'secretary', zone: 'project',      operations: ['read', 'write', 'execute'] },

    // 架构师：workspace 只读，aiworkspace 读写，project 只读
    { role: 'architect', zone: 'workspace',    operations: ['read'] },
    { role: 'architect', zone: 'aiworkspace',  operations: ['read', 'write'] },
    { role: 'architect', zone: 'project',      operations: ['read'] },

    // HR：workspace 读写，aiworkspace 只读，project 只读
    { role: 'hr',        zone: 'workspace',    operations: ['read', 'write'] },
    { role: 'hr',        zone: 'aiworkspace',  operations: ['read'] },
    { role: 'hr',        zone: 'project',      operations: ['read'] },

    // 评审官：全局只读
    { role: 'auditor',   zone: 'workspace',    operations: ['read'] },
    { role: 'auditor',   zone: 'aiworkspace',  operations: ['read'] },
    { role: 'auditor',   zone: 'project',      operations: ['read'] },

    // Work Agents：workspace/aiworkspace 只读，project 读写+执行
    { role: 'worker',    zone: 'workspace',    operations: ['read'] },
    { role: 'worker',    zone: 'aiworkspace',  operations: ['read'] },
    { role: 'worker',    zone: 'project',      operations: ['read', 'write', 'execute'] },
  ],
};
