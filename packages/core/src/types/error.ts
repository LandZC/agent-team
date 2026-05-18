/**
 * 错误类型定义（P1-3: 错误处理和恢复机制）
 *
 * 定义系统内所有可能出现的任务错误类型，
 * 用于驱动不同的重试/恢复策略。
 */

// ─── 错误枚举 ─────────────────────────────────────────────────────────────────

/** 任务错误类型 */
export enum TaskErrorType {
  /** Agent 进程崩溃 */
  AGENT_CRASH = 'AGENT_CRASH',

  /** 工具调用失败 */
  TOOL_FAILED = 'TOOL_FAILED',

  /** 执行超时 */
  TIMEOUT = 'TIMEOUT',

  /** 权限不足 */
  PERMISSION_DENIED = 'PERMISSION_DENIED',

  /** 输入无效 */
  INVALID_INPUT = 'INVALID_INPUT',

  /** 网络错误 */
  NETWORK_ERROR = 'NETWORK_ERROR',

  /** 未知错误 */
  UNKNOWN = 'UNKNOWN',
}

// ─── 错误接口 ─────────────────────────────────────────────────────────────────

/** 任务错误结构 */
export interface TaskError {
  /** 错误类型 */
  type: TaskErrorType;

  /** 错误消息 */
  message: string;

  /** 错误堆栈（可选） */
  stack?: string;

  /** 错误发生时间戳（ms） */
  timestamp: number;

  /** 附加上下文 */
  context?: Record<string, unknown>;
}

// ─── 错误工厂 ─────────────────────────────────────────────────────────────────

/**
 * 从原生 Error 或字符串构造 TaskError
 *
 * @param error  原始错误对象或字符串
 * @param context 附加上下文
 */
export function toTaskError(
  error: unknown,
  context?: Record<string, unknown>,
): TaskError {
  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? error.stack : undefined;
  const type = classifyError(message);

  return {
    type,
    message,
    stack,
    timestamp: Date.now(),
    context,
  };
}

/**
 * 根据错误消息文本推断错误类型
 *
 * 优先匹配最具体的模式。
 *
 * @param message 错误消息
 * @returns 推断出的 TaskErrorType
 */
export function classifyError(message: string): TaskErrorType {
  const lower = message.toLowerCase();

  if (
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('exceeded') ||
    lower.includes('deadline')
  ) {
    return TaskErrorType.TIMEOUT;
  }

  if (
    lower.includes('permission') ||
    lower.includes('forbidden') ||
    lower.includes('unauthorized') ||
    lower.includes('access denied') ||
    lower.includes('not allowed')
  ) {
    return TaskErrorType.PERMISSION_DENIED;
  }

  if (
    lower.includes('network') ||
    lower.includes('econnreset') ||
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('fetch failed') ||
    lower.includes('socket hang up') ||
    lower.includes('etimedout')
  ) {
    return TaskErrorType.NETWORK_ERROR;
  }

  if (
    lower.includes('invalid') ||
    lower.includes('malformed') ||
    lower.includes('bad input') ||
    lower.includes('validation') ||
    lower.includes('schema')
  ) {
    return TaskErrorType.INVALID_INPUT;
  }

  if (
    lower.includes('tool') ||
    lower.includes('function call') ||
    lower.includes('tool_use') ||
    lower.includes('tool failed')
  ) {
    return TaskErrorType.TOOL_FAILED;
  }

  if (
    lower.includes('crash') ||
    lower.includes('process exited') ||
    lower.includes('spawn') ||
    lower.includes('agent failed') ||
    lower.includes('agent error')
  ) {
    return TaskErrorType.AGENT_CRASH;
  }

  return TaskErrorType.UNKNOWN;
}

// ─── 可重试性判断 ──────────────────────────────────────────────────────────────

/**
 * 判断某种错误类型是否默认可以重试
 *
 * 不可重试的错误类型（需要人工干预）：
 * - PERMISSION_DENIED：权限问题重试无意义
 * - INVALID_INPUT：输入有问题重试无意义
 *
 * 可重试的错误类型：
 * - TIMEOUT：可以增加超时时间重试
 * - NETWORK_ERROR：网络抖动，指数退避重试
 * - AGENT_CRASH：尝试 fallback agent
 * - TOOL_FAILED：工具瞬时失败，可重试
 * - UNKNOWN：不确定，保守重试一次
 */
export function isRetryableErrorType(type: TaskErrorType): boolean {
  return type !== TaskErrorType.PERMISSION_DENIED && type !== TaskErrorType.INVALID_INPUT;
}

/**
 * 判断某种错误是否应该尝试 fallback agent
 *
 * 以下情况优先切换 fallback agent 而不是原地重试：
 * - AGENT_CRASH：原 agent 崩溃
 * - TOOL_FAILED：工具在该 agent 上失败（可能换个 agent 有不同实现）
 */
export function shouldUseFallback(type: TaskErrorType): boolean {
  return type === TaskErrorType.AGENT_CRASH || type === TaskErrorType.TOOL_FAILED;
}
