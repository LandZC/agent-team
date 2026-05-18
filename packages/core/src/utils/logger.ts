/**
 * 日志工具（结构化增强版）
 *
 * 统一的日志接口，支持：
 * - 分级日志输出（debug、info、warn、error）
 * - 结构化日志条目（module、agentId、taskId、sessionId、duration、error）
 * - 子 logger（前缀追加）
 * - 执行链路标签（Orchestrator → Planner → Agent → Tool）
 * - 全局日志收集器（用于 Desktop Logs 面板和日志导出）
 * - 按 level / module / agentId / taskId / 关键词 过滤
 * - 导出（JSON、CSV、Markdown）
 * - 保存到文件（日志持久化）
 */

import { writeFile, mkdir, readdir, stat, unlink } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';

// ─── 重新导出类型（从 types/log.ts 统一定义） ─────────────────────────────────

export {
  LogLevel,
  LOG_LEVEL_PRIORITY,
} from '../types/log.js';

export type {
  LogEntry,
  LogFilter,
  LogExportFormat,
} from '../types/log.js';

// 内部引用
import {
  LogLevel,
  LOG_LEVEL_PRIORITY,
  type LogEntry,
  type LogFilter,
  type LogExportFormat,
} from '../types/log.js';

// ─── 兼容性类型（旧代码迁移用） ───────────────────────────────────────────────

/** @deprecated 使用 LogLevel 枚举代替字符串字面量类型 */
export type LogLevelString = 'debug' | 'info' | 'warn' | 'error';

// ─── Logger 配置 ──────────────────────────────────────────────────────────────

/** 日志器配置 */
export interface LoggerConfig {
  /** 最低日志级别（低于此级别的日志不输出） */
  readonly level: LogLevel | LogLevelString;

  /** 模块名（显示为来源标识，如 "Orchestrator"） */
  readonly module?: string;

  /**
   * @deprecated 使用 module 代替
   * 兼容旧版 prefix 字段
   */
  readonly prefix?: string;

  /** 关联的 Agent ID（可选，用于过滤） */
  readonly agentId?: string;

  /** 关联的 Task ID（可选） */
  readonly taskId?: string;

  /** 关联的 Session ID（可选） */
  readonly sessionId?: string;

  /** 执行链路（可选） */
  readonly chain?: string;
}

// ─── 全局日志收集器 ───────────────────────────────────────────────────────────

/**
 * 全局日志收集器
 *
 * 所有 Logger 实例都会将日志条目写入此收集器。
 * 用于 Desktop Logs 面板展示、日志过滤和导出。
 */
export class LogCollector {
  private entries: LogEntry[] = [];
  private maxEntries = 10_000;
  private listeners: Array<(entry: LogEntry) => void> = [];

  /** 添加日志条目 */
  add(entry: LogEntry): void {
    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries = this.entries.slice(-this.maxEntries);
    }
    for (const listener of this.listeners) {
      try { listener(entry); } catch { /* ignore */ }
    }
  }

  /**
   * 按条件查询日志条目
   */
  query(filter?: LogFilter): LogEntry[] {
    let result = [...this.entries];

    if (!filter) return result;

    if (filter.level !== undefined) {
      const minPriority = LOG_LEVEL_PRIORITY[filter.level];
      result = result.filter((e) => LOG_LEVEL_PRIORITY[e.level] >= minPriority);
    }

    if (filter.agentId !== undefined) {
      result = result.filter((e) => e.agentId === filter.agentId);
    }

    if (filter.taskId !== undefined) {
      result = result.filter((e) => e.taskId === filter.taskId);
    }

    if (filter.sessionId !== undefined) {
      result = result.filter((e) => e.sessionId === filter.sessionId);
    }

    if (filter.module !== undefined) {
      const m = filter.module.toLowerCase();
      result = result.filter((e) => e.module.toLowerCase().includes(m));
    }

    if (filter.from !== undefined) {
      result = result.filter((e) => e.timestamp >= filter.from!);
    }

    if (filter.to !== undefined) {
      result = result.filter((e) => e.timestamp <= filter.to!);
    }

    if (filter.keyword !== undefined) {
      const kw = filter.keyword.toLowerCase();
      result = result.filter(
        (e) =>
          e.message.toLowerCase().includes(kw) ||
          e.module.toLowerCase().includes(kw) ||
          (e.agentId && e.agentId.toLowerCase().includes(kw)) ||
          (e.taskId && e.taskId.toLowerCase().includes(kw)) ||
          JSON.stringify(e.context ?? {}).toLowerCase().includes(kw),
      );
    }

    if (filter.last !== undefined && filter.last > 0) {
      result = result.slice(-filter.last);
    }

    return result;
  }

  /**
   * 注册实时监听器（新日志产生时回调）
   * @returns 取消监听的函数
   */
  subscribe(listener: (entry: LogEntry) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  /** 清空日志 */
  clear(): void {
    this.entries = [];
  }

  /** 获取日志条目数量 */
  size(): number {
    return this.entries.length;
  }

  /** 设置最大条目数 */
  setMaxEntries(max: number): void {
    this.maxEntries = max;
  }

  // ─── 导出 ────────────────────────────────────────────────────────────────

  /**
   * 导出日志
   * @param filter  过滤条件（可选）
   * @param format  导出格式：json | csv | markdown（默认 json）
   */
  export(filter?: LogFilter, format: LogExportFormat = 'json'): string {
    switch (format) {
      case 'json':     return this.exportJSON(filter);
      case 'csv':      return this.exportCSV(filter);
      case 'markdown': return this.exportMarkdown(filter);
    }
  }

  /** 导出为 JSON 字符串 */
  exportJSON(filter?: LogFilter): string {
    return JSON.stringify(this.query(filter), null, 2);
  }

  /** 导出为 CSV 字符串 */
  exportCSV(filter?: LogFilter): string {
    const entries = this.query(filter);
    const header = 'timestamp,level,module,agentId,taskId,sessionId,duration,message,error';
    const rows = entries.map((e) => {
      const ts = new Date(e.timestamp).toISOString();
      const msg = (e.message || '').replace(/"/g, '""');
      const errorMsg = e.error ? `${e.error.type}: ${e.error.message}`.replace(/"/g, '""') : '';
      return [
        `"${ts}"`,
        `"${e.level}"`,
        `"${e.module}"`,
        `"${e.agentId ?? ''}"`,
        `"${e.taskId ?? ''}"`,
        `"${e.sessionId ?? ''}"`,
        `"${e.duration ?? ''}"`,
        `"${msg}"`,
        `"${errorMsg}"`,
      ].join(',');
    });
    return [header, ...rows].join('\n');
  }

  /** 导出为 Markdown 字符串 */
  exportMarkdown(filter?: LogFilter): string {
    const entries = this.query(filter);
    const lines: string[] = [
      '# Log Export',
      '',
      `**Total entries:** ${entries.length}`,
      `**Exported at:** ${new Date().toISOString()}`,
      '',
      '| Time | Level | Module | Agent | Task | Message |',
      '|------|-------|--------|-------|------|---------|',
    ];

    for (const e of entries) {
      const ts = new Date(e.timestamp).toISOString().slice(11, 23);
      const levelEmoji =
        e.level === LogLevel.ERROR ? '❌' :
        e.level === LogLevel.WARN  ? '⚠️' :
        e.level === LogLevel.INFO  ? 'ℹ️' : '🔍';
      const msg = e.message.replace(/\|/g, '\\|').slice(0, 120);
      const errorNote = e.error ? ` *(${e.error.type}: ${e.error.message.slice(0, 60)})*` : '';
      lines.push(
        `| ${ts} | ${levelEmoji} ${e.level} | ${e.module} | ${e.agentId ?? ''} | ${e.taskId?.slice(0, 8) ?? ''} | ${msg}${errorNote} |`,
      );
    }

    return lines.join('\n');
  }

  /**
   * 保存日志到文件
   *
   * @param filePath 目标文件路径（绝对路径；若为相对路径则相对于 ~/.agentic-os/logs/）
   * @param filter   过滤条件（可选）
   * @param format   导出格式（默认 json）
   */
  async saveToFile(
    filePath: string,
    filter?: LogFilter,
    format: LogExportFormat = 'json',
  ): Promise<void> {
    const content = this.export(filter, format);
    const resolvedPath = filePath.startsWith('/')
      ? filePath
      : join(homedir(), '.agentic-os', 'logs', filePath);

    await mkdir(dirname(resolvedPath), { recursive: true });
    await writeFile(resolvedPath, content, 'utf-8');
  }
}

// ─── 全局单例 ─────────────────────────────────────────────────────────────────

let globalCollector: LogCollector | null = null;

/** 获取全局日志收集器（惰性初始化） */
export function getLogCollector(): LogCollector {
  if (!globalCollector) {
    globalCollector = new LogCollector();
  }
  return globalCollector;
}

/** 重置全局收集器（测试用） */
export function resetLogCollector(): void {
  globalCollector = null;
}

// ─── 日志持久化 ───────────────────────────────────────────────────────────────

/** 日志持久化配置 */
export interface LogPersistenceConfig {
  /** 日志目录（默认 ~/.agentic-os/logs） */
  logDir?: string;
  /** 日志保留天数（超过此天数的日志会被清理，默认 90 天） */
  retentionDays?: number;
}

/**
 * 将当天日志保存到文件
 * 文件名格式：{logDir}/{YYYY-MM-DD}.jsonl
 */
export async function persistDailyLogs(
  collector: LogCollector,
  config: LogPersistenceConfig = {},
): Promise<string> {
  const logDir = config.logDir ?? join(homedir(), '.agentic-os', 'logs');
  const date = new Date().toISOString().slice(0, 10);
  const filePath = join(logDir, `${date}.jsonl`);

  await mkdir(logDir, { recursive: true });

  // 按天过滤
  const dayStart = new Date(date).getTime();
  const dayEnd = dayStart + 86_400_000;
  const entries = collector.query({ from: dayStart, to: dayEnd });

  const jsonl = entries.map((e) => JSON.stringify(e)).join('\n') + (entries.length > 0 ? '\n' : '');
  await writeFile(filePath, jsonl, 'utf-8');

  return filePath;
}

/**
 * 清理过期日志文件（超过 retentionDays 天的文件）
 */
export async function cleanupOldLogs(config: LogPersistenceConfig = {}): Promise<number> {
  const logDir = config.logDir ?? join(homedir(), '.agentic-os', 'logs');
  const retentionMs = (config.retentionDays ?? 90) * 86_400_000;
  const cutoff = Date.now() - retentionMs;

  let removed = 0;
  try {
    const files = await readdir(logDir);
    for (const file of files) {
      if (!file.endsWith('.jsonl') && !file.endsWith('.json') && !file.endsWith('.md') && !file.endsWith('.csv')) continue;
      const filePath = join(logDir, file);
      const info = await stat(filePath);
      if (info.mtimeMs < cutoff) {
        await unlink(filePath);
        removed++;
      }
    }
  } catch {
    // logDir 不存在时静默跳过
  }
  return removed;
}

// ─── Logger 类 ────────────────────────────────────────────────────────────────

/**
 * 结构化日志器
 *
 * 通过 `createLogger(name)` 创建实例，通过 `.child(subName)` 创建子日志器。
 *
 * @example
 * ```ts
 * const log = createLogger('Orchestrator');
 * log.info('plan created', { planId: '123' });
 *
 * const agentLog = log.withAgent('programmer').withTask('task-001');
 * agentLog.info('executing task');
 *
 * // 记录错误
 * try { ... } catch (err) {
 *   log.error('Tool execution failed', err as Error, { tool: 'bash' });
 * }
 * ```
 */
export class Logger {
  private readonly config: Required<Pick<LoggerConfig, 'level'>> & Omit<LoggerConfig, 'level' | 'prefix'> & { module: string };

  constructor(config: LoggerConfig) {
    this.config = {
      level: config.level,
      // Support legacy 'prefix' field
      module: config.module ?? config.prefix ?? '',
      agentId: config.agentId,
      taskId: config.taskId,
      sessionId: config.sessionId,
      chain: config.chain,
    };
  }

  // ─── 子日志器工厂 ─────────────────────────────────────────────────────────

  /**
   * 创建子日志器（继承当前配置，模块名追加 :<subName>）
   */
  child(name: string, extra?: Partial<Pick<LoggerConfig, 'agentId' | 'taskId' | 'sessionId' | 'chain'>>): Logger {
    const parentModule = this.config.module ? `${this.config.module}:` : '';
    return new Logger({
      ...this.config,
      module: `${parentModule}${name}`,
      ...(extra ?? {}),
    });
  }

  /** 创建带执行链路的 logger */
  withChain(chain: string): Logger {
    return new Logger({ ...this.config, chain });
  }

  /** 创建带 Agent ID 的 logger */
  withAgent(agentId: string): Logger {
    return new Logger({ ...this.config, agentId });
  }

  /** 创建带 Task ID 的 logger */
  withTask(taskId: string): Logger {
    return new Logger({ ...this.config, taskId });
  }

  /** 创建带 Session ID 的 logger */
  withSession(sessionId: string): Logger {
    return new Logger({ ...this.config, sessionId });
  }

  // ─── 日志方法 ─────────────────────────────────────────────────────────────

  /** Debug 级别日志 */
  debug(message: string, context?: Record<string, unknown> | unknown): void {
    this.log(LogLevel.DEBUG, message, toContext(context));
  }

  /** Info 级别日志 */
  info(message: string, context?: Record<string, unknown> | unknown): void {
    this.log(LogLevel.INFO, message, toContext(context));
  }

  /** Warn 级别日志 */
  warn(message: string, context?: Record<string, unknown> | unknown): void {
    this.log(LogLevel.WARN, message, toContext(context));
  }

  /**
   * Error 级别日志
   * @param message  消息文本
   * @param error    原始 Error 对象，或附加上下文（可选）
   * @param context  附加上下文（可选）
   */
  error(message: string, error?: Error | unknown, context?: Record<string, unknown> | unknown): void {
    let errorDetail: LogEntry['error'] | undefined;
    let ctx = toContext(context);

    if (error instanceof Error) {
      errorDetail = { type: error.name || 'Error', message: error.message, stack: error.stack };
    } else if (error !== undefined) {
      // 旧版调用：error 参数可能是字符串或其他值
      ctx = ctx ?? {};
      ctx['_extra'] = error;
    }

    this.log(LogLevel.ERROR, message, ctx, errorDetail);
  }

  // ─── 内部 ──────────────────────────────────────────────────────────────────

  private levelPriority(level: LogLevel | LogLevelString): number {
    return LOG_LEVEL_PRIORITY[level as LogLevel] ?? 0;
  }

  private log(
    level: LogLevel,
    message: string,
    context?: Record<string, unknown>,
    errorDetail?: LogEntry['error'],
  ): void {
    if (this.levelPriority(level) < this.levelPriority(this.config.level)) return;

    const timestamp = Date.now();

    // ── Console 输出 ──
    const timestampStr = new Date(timestamp).toISOString();
    const levelLabel = level.toUpperCase().padEnd(5);
    const moduleLabel = this.config.module ? ` [${this.config.module}]` : '';
    const chainLabel = this.config.chain ? ` {${this.config.chain}}` : '';
    const agentLabel = this.config.agentId ? ` <${this.config.agentId}>` : '';
    const taskLabel = this.config.taskId ? ` (task:${this.config.taskId.slice(0, 8)})` : '';
    const contextStr = context ? ' ' + JSON.stringify(context) : '';
    const errorStr = errorDetail ? ` [${errorDetail.type}: ${errorDetail.message}]` : '';

    const line = `[${timestampStr}] ${levelLabel}${moduleLabel}${agentLabel}${taskLabel}${chainLabel} ${message}${errorStr}${contextStr}`;

    // 将所有日志输出到 stderr，保持 stdout 清洁专用于结果 JSON
    console.error(line);

    // ── 写入全局收集器 ──
    const entry: LogEntry = {
      timestamp,
      level,
      module: this.config.module,
      message,
      ...(context ? { context } : {}),
      ...(this.config.agentId ? { agentId: this.config.agentId } : {}),
      ...(this.config.taskId ? { taskId: this.config.taskId } : {}),
      ...(this.config.sessionId ? { sessionId: this.config.sessionId } : {}),
      ...(this.config.chain ? { chain: this.config.chain } : {}),
      ...(errorDetail ? { error: errorDetail } : {}),
    };
    getLogCollector().add(entry);
  }
}

// ─── 内部工具 ─────────────────────────────────────────────────────────────────

/**
 * 将任意值规范化为 Record<string, unknown> | undefined
 * 兼容旧版传字符串或任意值作为 context 参数的调用方式。
 */
function toContext(value: unknown): Record<string, unknown> | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  // 旧版传字符串等值，包装成对象
  return { value };
}

// ─── 工厂函数 ─────────────────────────────────────────────────────────────────

/**
 * 创建 Logger 实例
 *
 * @param name  模块名（显示为来源标识，如 "Orchestrator"）
 * @param level 最低日志级别（默认 'info'）
 * @param extra 可选的额外上下文
 */
export function createLogger(
  name?: string,
  level: LogLevel | LogLevelString = LogLevel.INFO,
  extra?: Partial<Pick<LoggerConfig, 'agentId' | 'taskId' | 'sessionId' | 'chain'>>,
): Logger {
  return new Logger({ level, module: name, ...extra });
}
