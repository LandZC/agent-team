/**
 * 日志系统类型定义
 *
 * 统一的结构化日志格式，支持过滤、链路追踪和导出。
 */

// ─── 枚举与常量 ────────────────────────────────────────────────────────────────

/** 日志级别 */
export enum LogLevel {
  DEBUG = 'debug',
  INFO  = 'info',
  WARN  = 'warn',
  ERROR = 'error',
}

/** 日志级别优先级（越大越严重） */
export const LOG_LEVEL_PRIORITY: Record<LogLevel, number> = {
  [LogLevel.DEBUG]: 0,
  [LogLevel.INFO]:  1,
  [LogLevel.WARN]:  2,
  [LogLevel.ERROR]: 3,
};

// ─── 核心数据结构 ──────────────────────────────────────────────────────────────

/** 结构化日志条目 */
export interface LogEntry {
  /** 毫秒时间戳 */
  timestamp: number;

  /** 日志级别 */
  level: LogLevel;

  /** 模块名（e.g., "Orchestrator", "Agent", "Tool"） */
  module: string;

  /** 简短消息 */
  message: string;

  /** 附加上下文数据 */
  context?: Record<string, unknown>;

  /** 相关的 Agent ID */
  agentId?: string;

  /** 相关的 Task ID */
  taskId?: string;

  /** 相关的 Session ID */
  sessionId?: string;

  /** 耗时（毫秒） */
  duration?: number;

  /** 错误详情 */
  error?: {
    type: string;
    message: string;
    stack?: string;
  };

  /** 执行链路（Orchestrator → Planner → TaskRunner 等） */
  chain?: string;
}

/** 日志过滤条件 */
export interface LogFilter {
  /** 最低日志级别 */
  level?: LogLevel;

  /** 按 module 名过滤（包含匹配） */
  module?: string;

  /** 按 Agent ID 过滤 */
  agentId?: string;

  /** 按 Task ID 过滤 */
  taskId?: string;

  /** 按 Session ID 过滤 */
  sessionId?: string;

  /** 开始时间戳（ms） */
  from?: number;

  /** 结束时间戳（ms） */
  to?: number;

  /** 消息关键词（全文搜索） */
  keyword?: string;

  /** 返回最近 N 条（在排序和过滤后应用） */
  last?: number;
}

/** 日志导出格式 */
export type LogExportFormat = 'json' | 'csv' | 'markdown';
