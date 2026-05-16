/**
 * 日志工具
 *
 * 统一的日志接口，支持分级日志输出、结构化参数、子 logger。
 * 格式：[ISO时间戳] [LEVEL] [前缀] 消息 {...参数}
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

/** 日志配置 */
export interface LoggerConfig {
  /** 最低日志级别（低于此级别的日志不输出） */
  readonly level: LogLevel;

  /** 日志前缀（显示在级别后面，用于区分来源） */
  readonly prefix?: string;
}

// ─── Logger 类 ────────────────────────────────────────────────

/**
 * 日志器
 *
 * 通过 `createLogger(name)` 创建实例，通过 `.child(subName)` 创建子日志器。
 *
 * @example
 * ```ts
 * const log = createLogger('orchestrator');
 * log.info('plan created', { planId: '123' });
 * // [2026-05-16T10:00:00.000Z] INFO [orchestrator] plan created {"planId":"123"}
 *
 * const taskLog = log.child('task-runner');
 * taskLog.debug('task started');
 * // [2026-05-16T10:00:00.001Z] DEBUG [orchestrator:task-runner] task started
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
  child(prefix: string): Logger {
    const parentPrefix = this.config.prefix ? `${this.config.prefix}:` : '';
    return new Logger({
      ...this.config,
      prefix: `${parentPrefix}${prefix}`,
    });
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

    const timestamp = new Date().toISOString();
    const levelLabel = level.toUpperCase().padEnd(5); // 'DEBUG' / 'INFO ' / 'WARN ' / 'ERROR'
    const prefix = this.config.prefix ? ` [${this.config.prefix}]` : '';
    const argsStr = formatArgs(args);

    const line = `[${timestamp}] ${levelLabel}${prefix} ${message}${argsStr}`;

    // 将 warn/error 输出到 stderr，其余输出到 stdout
    if (level === 'warn' || level === 'error') {
      console.error(line);
    } else {
      console.log(line);
    }
  }
}

// ─── 工厂函数 ─────────────────────────────────────────────────

/**
 * 创建 Logger 实例
 *
 * @param name  日志器名称（显示为前缀）
 * @param level 最低日志级别（默认 'info'）
 */
export function createLogger(name?: string, level: LogLevel = 'info'): Logger {
  return new Logger({ level, prefix: name });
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
