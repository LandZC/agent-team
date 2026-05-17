/**
 * 日志工具（增强版）
 *
 * 统一的日志接口，支持：
 * - 分级日志输出（debug、info、warn、error）
 * - 结构化参数
 * - 子 logger（前缀追加）
 * - 执行链路标签（Orchestrator → Planner → Agent → Tool）
 * - 全局日志收集器（用于 Desktop Logs 面板和日志导出）
 * - 按 level / agent / 时间 过滤
 * - 导出（JSON、CSV、Markdown）
 */

// ─── 类型 ─────────────────────────────────────────────────────

/** 日志级别（字符串形式，便于配置文件使用） */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

/** 日志级别优先级（越大越严重） */
const LOG_LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 0,
  info:  1,
  warn:  2,
  error: 3,
};

/** 结构化日志条目 */
export interface LogEntry {
  /** 时间戳（ms） */
  timestamp: number;
  /** 日志级别 */
  level: LogLevel;
  /** 前缀/来源（组件名） */
  prefix: string;
  /** 消息文本 */
  message: string;
  /** 附加数据 */
  args?: unknown[];
  /** 关联 Agent ID（可选） */
  agentId?: string;
  /** 关联 Task ID（可选） */
  taskId?: string;
  /** 执行链路（Orchestrator → Planner → TaskRunner 等） */
  chain?: string;
}

/** 日志过滤条件 */
export interface LogFilter {
  /** 最低级别 */
  level?: LogLevel;
  /** Agent ID 过滤 */
  agentId?: string;
  /** 前缀/组件名过滤（包含匹配） */
  prefix?: string;
  /** 开始时间（ms） */
  from?: number;
  /** 结束时间（ms） */
  to?: number;
  /** 消息关键词搜索 */
  keyword?: string;
}

/** 日志配置 */
export interface LoggerConfig {
  /** 最低日志级别（低于此级别的日志不输出） */
  readonly level: LogLevel;

  /** 日志前缀（显示在级别后面，用于区分来源） */
  readonly prefix?: string;

  /** 关联的 Agent ID（可选，用于过滤） */
  readonly agentId?: string;

  /** 执行链路（可选） */
  readonly chain?: string;
}

// ─── 全局日志收集器 ───────────────────────────────────────────

/**
 * 全局日志收集器
 *
 * 所有 Logger 实例都会将日志条目写入此收集器。
 * 用于 Desktop Logs 面板展示、日志过滤和导出。
 */
export class LogCollector {
  private entries: LogEntry[] = [];
  private maxEntries = 5000;
  private listeners: Array<(entry: LogEntry) => void> = [];

  /**
   * 添加日志条目
   */
  add(entry: LogEntry): void {
    this.entries.push(entry);
    // 超出限制时，移除最老的条目（保留最新的）
    if (this.entries.length > this.maxEntries) {
      this.entries = this.entries.slice(-this.maxEntries);
    }
    // 通知监听器
    for (const listener of this.listeners) {
      try { listener(entry); } catch { /* ignore */ }
    }
  }

  /**
   * 获取所有日志条目（过滤版）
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

    if (filter.prefix !== undefined) {
      const p = filter.prefix.toLowerCase();
      result = result.filter((e) => e.prefix.toLowerCase().includes(p));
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
          (e.prefix && e.prefix.toLowerCase().includes(kw)),
      );
    }

    return result;
  }

  /**
   * 注册实时监听器（新日志产生时回调）
   */
  subscribe(listener: (entry: LogEntry) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  /**
   * 清空日志
   */
  clear(): void {
    this.entries = [];
  }

  /**
   * 获取日志条目数量
   */
  size(): number {
    return this.entries.length;
  }

  /**
   * 导出为 JSON 字符串
   */
  exportJSON(filter?: LogFilter): string {
    return JSON.stringify(this.query(filter), null, 2);
  }

  /**
   * 导出为 CSV 字符串
   */
  exportCSV(filter?: LogFilter): string {
    const entries = this.query(filter);
    const header = 'timestamp,level,prefix,agentId,taskId,chain,message';
    const rows = entries.map((e) => {
      const ts = new Date(e.timestamp).toISOString();
      const msg = (e.message || '').replace(/"/g, '""');
      return `"${ts}","${e.level}","${e.prefix || ''}","${e.agentId || ''}","${e.taskId || ''}","${e.chain || ''}","${msg}"`;
    });
    return [header, ...rows].join('\n');
  }

  /**
   * 导出为 Markdown 字符串
   */
  exportMarkdown(filter?: LogFilter): string {
    const entries = this.query(filter);
    const lines: string[] = [
      '# Log Export',
      '',
      `**Total entries:** ${entries.length}`,
      `**Exported at:** ${new Date().toISOString()}`,
      '',
      '| Time | Level | Source | Message |',
      '|------|-------|--------|---------|',
    ];

    for (const e of entries) {
      const ts = new Date(e.timestamp).toISOString().slice(11, 23);
      const levelEmoji = e.level === 'error' ? '❌' : e.level === 'warn' ? '⚠️' : e.level === 'info' ? 'ℹ️' : '🔍';
      const msg = e.message.replace(/\|/g, '\\|').slice(0, 120);
      lines.push(`| ${ts} | ${levelEmoji} ${e.level} | ${e.prefix || ''} | ${msg} |`);
    }

    return lines.join('\n');
  }

  /**
   * 设置最大条目数
   */
  setMaxEntries(max: number): void {
    this.maxEntries = max;
  }
}

// 全局单例收集器
let globalCollector: LogCollector | null = null;

/**
 * 获取全局日志收集器（惰性初始化）
 */
export function getLogCollector(): LogCollector {
  if (!globalCollector) {
    globalCollector = new LogCollector();
  }
  return globalCollector;
}

/**
 * 重置全局收集器（测试用）
 */
export function resetLogCollector(): void {
  globalCollector = null;
}

// ─── Logger 类 ────────────────────────────────────────────────

/**
 * 日志器（增强版）
 *
 * 通过 `createLogger(name)` 创建实例，通过 `.child(subName)` 创建子日志器。
 *
 * @example
 * ```ts
 * const log = createLogger('orchestrator');
 * log.info('plan created', { planId: '123' });
 * // [2026-05-17T10:00:00.000Z] INFO  [orchestrator] plan created {"planId":"123"}
 *
 * const taskLog = log.child('task-runner');
 * taskLog.debug('task started');
 * // [2026-05-17T10:00:00.001Z] DEBUG [orchestrator:task-runner] task started
 *
 * // 带 Agent 上下文的 logger
 * const agentLog = createLogger('AgentFactory', 'info', { agentId: 'programmer' });
 * agentLog.info('executing task');
 * ```
 */
export class Logger {
  private readonly config: LoggerConfig;

  constructor(config: LoggerConfig) {
    this.config = config;
  }

  /**
   * 创建子日志器（继承当前配置，前缀追加 :<subName>）
   *
   * @param prefix 子前缀名
   */
  child(prefix: string, extra?: { agentId?: string; taskId?: string; chain?: string }): Logger {
    const parentPrefix = this.config.prefix ? `${this.config.prefix}:` : '';
    return new Logger({
      ...this.config,
      prefix: `${parentPrefix}${prefix}`,
      ...(extra ?? {}),
    });
  }

  /**
   * 创建带执行链路的 logger
   * @example log.withChain('Orchestrator → Planner → TaskRunner')
   */
  withChain(chain: string): Logger {
    return new Logger({ ...this.config, chain });
  }

  /**
   * 创建带 Agent ID 的 logger
   */
  withAgent(agentId: string): Logger {
    return new Logger({ ...this.config, agentId });
  }

  /** Debug 级别日志 */
  debug(message: string, ...args: unknown[]): void {
    this.log('debug', message, args);
  }

  /** Info 级别日志 */
  info(message: string, ...args: unknown[]): void {
    this.log('info', message, args);
  }

  /** Warn 级别日志 */
  warn(message: string, ...args: unknown[]): void {
    this.log('warn', message, args);
  }

  /** Error 级别日志 */
  error(message: string, ...args: unknown[]): void {
    this.log('error', message, args);
  }

  // ─── 内部 ──────────────────────────────────────────────────

  private log(level: LogLevel, message: string, args: unknown[]): void {
    if (LOG_LEVEL_PRIORITY[level] < LOG_LEVEL_PRIORITY[this.config.level]) return;

    const timestamp = Date.now();
    const timestampStr = new Date(timestamp).toISOString();
    const levelLabel = level.toUpperCase().padEnd(5); // 'DEBUG' / 'INFO ' / 'WARN ' / 'ERROR'
    const prefix = this.config.prefix ? ` [${this.config.prefix}]` : '';
    const chainLabel = this.config.chain ? ` {${this.config.chain}}` : '';
    const agentLabel = this.config.agentId ? ` <${this.config.agentId}>` : '';
    const argsStr = formatArgs(args);

    const line = `[${timestampStr}] ${levelLabel}${prefix}${agentLabel}${chainLabel} ${message}${argsStr}`;

    // 将 warn/error 输出到 stderr，其余输出到 stdout
    if (level === 'warn' || level === 'error') {
      console.error(line);
    } else {
      console.log(line);
    }

    // 写入全局收集器
    const entry: LogEntry = {
      timestamp,
      level,
      prefix: this.config.prefix ?? '',
      message,
      args: args.length > 0 ? args : undefined,
      agentId: this.config.agentId,
      chain: this.config.chain,
    };
    getLogCollector().add(entry);
  }
}

// ─── 工厂函数 ─────────────────────────────────────────────────

/**
 * 创建 Logger 实例
 *
 * @param name  日志器名称（显示为前缀）
 * @param level 最低日志级别（默认 'info'）
 * @param extra 可选的额外上下文（agentId、chain 等）
 */
export function createLogger(
  name?: string,
  level: LogLevel = 'info',
  extra?: { agentId?: string; chain?: string },
): Logger {
  return new Logger({ level, prefix: name, ...extra });
}

// ─── 内部工具 ─────────────────────────────────────────────────

/**
 * 格式化额外参数
 * - 无参数：返回空字符串
 * - 单个对象：JSON 序列化追加到消息后
 * - 多个参数：逐个格式化后追加
 */
function formatArgs(args: unknown[]): string {
  if (args.length === 0) return '';

  const parts = args.map((arg) => {
    if (arg === null || arg === undefined) return String(arg);
    if (arg instanceof Error) return `${arg.name}: ${arg.message}`;
    if (typeof arg === 'object') {
      try {
        return JSON.stringify(arg);
      } catch {
        return String(arg);
      }
    }
    return String(arg);
  });

  return ' ' + parts.join(' ');
}
