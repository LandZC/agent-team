/**
 * 错误处理器 & 恢复策略（P1-3: 错误处理和恢复机制）
 *
 * 提供：
 * 1. RetryPolicy       — 控制重试行为（次数、延迟、指数退避）
 * 2. FallbackPolicy    — 控制 fallback agent 切换行为
 * 3. RecoveryStrategy  — 组合策略：根据错误类型决定下一步行动
 * 4. ErrorHandler      — 高层入口，记录错误并执行恢复策略
 */

import {
  TaskErrorType,
  classifyError,
  isRetryableErrorType,
  shouldUseFallback,
  toTaskError,
  type TaskError,
} from '../types/error.js';
import { createLogger } from '../utils/logger.js';

const logger = createLogger('ErrorHandler');

// ─── 重试策略 ─────────────────────────────────────────────────────────────────

/** 重试策略配置 */
export interface RetryPolicy {
  /** 最大重试次数（默认 2） */
  maxRetries: number;

  /** 基础重试延迟（ms，默认 1000） */
  delayMs: number;

  /** 是否启用指数退避（默认 true） */
  exponentialBackoff: boolean;

  /** 延迟上限（ms，默认 10000） */
  maxDelayMs: number;

  /** 可重试的错误类型（默认：除 PERMISSION_DENIED / INVALID_INPUT 外均可重试） */
  retryableErrors?: TaskErrorType[];
}

/** 默认重试策略 */
export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  maxRetries: 2,
  delayMs: 1000,
  exponentialBackoff: true,
  maxDelayMs: 10_000,
};

/**
 * 计算第 attempt 次重试应等待的时间（ms）
 *
 * @param policy 重试策略
 * @param attempt 重试次数（从 1 开始）
 */
export function computeRetryDelay(policy: RetryPolicy, attempt: number): number {
  if (!policy.exponentialBackoff) {
    return policy.delayMs;
  }
  // 指数退避：delayMs * 2^(attempt-1)，上限 maxDelayMs
  const delay = policy.delayMs * Math.pow(2, attempt - 1);
  return Math.min(delay, policy.maxDelayMs);
}

/**
 * 判断某个错误在给定策略下是否可重试
 *
 * @param errorType 错误类型
 * @param policy    重试策略
 */
export function isRetryable(errorType: TaskErrorType, policy: RetryPolicy): boolean {
  if (policy.retryableErrors !== undefined) {
    return policy.retryableErrors.includes(errorType);
  }
  return isRetryableErrorType(errorType);
}

// ─── Fallback 策略 ─────────────────────────────────────────────────────────────

/** Fallback 策略配置 */
export interface FallbackPolicy {
  /** 主 Agent ID */
  primary: string;

  /** Fallback Agent ID 列表（优先级顺序） */
  fallbacks: string[];
}

// ─── 恢复动作 ─────────────────────────────────────────────────────────────────

/** 恢复动作类型 */
export type RecoveryAction =
  | { kind: 'retry'; delayMs: number }
  | { kind: 'fallback'; agentId: string }
  | { kind: 'fail'; reason: string };

// ─── 恢复策略 ─────────────────────────────────────────────────────────────────

/**
 * 恢复策略
 *
 * 根据错误类型和当前状态，决定下一步的恢复动作：
 * - retry   — 原地重试（指定延迟）
 * - fallback — 切换到另一个 Agent
 * - fail    — 放弃（不可恢复或已耗尽所有选项）
 */
export class RecoveryStrategy {
  private readonly retryPolicy: RetryPolicy;
  private readonly fallbackPolicy?: FallbackPolicy;

  constructor(
    retryPolicy: RetryPolicy = DEFAULT_RETRY_POLICY,
    fallbackPolicy?: FallbackPolicy,
  ) {
    this.retryPolicy = retryPolicy;
    this.fallbackPolicy = fallbackPolicy;
  }

  /**
   * 根据错误和当前重试状态决定恢复动作
   *
   * @param error       任务错误
   * @param attempt     已执行的尝试次数（0 = 第一次尝试失败）
   * @param triedAgents 已尝试过的 Agent ID 列表
   */
  decide(
    error: TaskError,
    attempt: number,
    triedAgents: string[],
  ): RecoveryAction {
    const { type } = error;
    const { maxRetries } = this.retryPolicy;

    // 不可重试的错误：直接 fail
    if (!isRetryable(type, this.retryPolicy)) {
      return { kind: 'fail', reason: `Error type ${type} is not retryable` };
    }

    // 优先尝试 fallback agent（对 AGENT_CRASH / TOOL_FAILED）
    if (shouldUseFallback(type) && this.fallbackPolicy !== undefined) {
      const nextAgent = this.fallbackPolicy.fallbacks.find(
        (agentId) => !triedAgents.includes(agentId),
      );
      if (nextAgent !== undefined) {
        return { kind: 'fallback', agentId: nextAgent };
      }
    }

    // 还有重试机会
    if (attempt < maxRetries) {
      const delayMs = computeRetryDelay(this.retryPolicy, attempt + 1);
      return { kind: 'retry', delayMs };
    }

    // 所有重试 + fallback 都耗尽
    return {
      kind: 'fail',
      reason: `Exhausted ${maxRetries} retries and all fallback agents`,
    };
  }
}

// ─── 错误处理器 ───────────────────────────────────────────────────────────────

/** 错误处理器选项 */
export interface ErrorHandlerOptions {
  /** 任务 ID（用于日志） */
  taskId: string;

  /** Agent ID（用于日志） */
  agentId: string;

  /** 重试策略 */
  retryPolicy?: RetryPolicy;

  /** Fallback 策略 */
  fallbackPolicy?: FallbackPolicy;

  /** 失败回调（每次尝试失败时调用） */
  onFailed?: (taskId: string, attempt: number, error: TaskError) => void;
}

/**
 * 错误处理器
 *
 * 提供统一的错误处理入口：
 * 1. 将原始错误分类为 TaskError
 * 2. 记录结构化日志（含错误类型、尝试次数、下一步动作）
 * 3. 调用失败回调（用于 Desktop 重试按钮）
 * 4. 通过 RecoveryStrategy 决定下一步动作
 */
export class ErrorHandler {
  private readonly options: Required<
    Pick<ErrorHandlerOptions, 'taskId' | 'agentId'>
  > &
    ErrorHandlerOptions;
  private readonly strategy: RecoveryStrategy;

  constructor(options: ErrorHandlerOptions) {
    this.options = options;
    this.strategy = new RecoveryStrategy(
      options.retryPolicy ?? DEFAULT_RETRY_POLICY,
      options.fallbackPolicy,
    );
  }

  /**
   * 处理一次失败
   *
   * @param rawError    原始错误（Error 对象或字符串）
   * @param attempt     已尝试次数（0 = 第一次失败）
   * @param triedAgents 已尝试过的 Agent ID 列表
   * @returns           恢复动作
   */
  handle(
    rawError: unknown,
    attempt: number,
    triedAgents: string[],
  ): RecoveryAction {
    const { taskId, agentId, onFailed } = this.options;

    // 1. 分类错误
    const taskError = toTaskError(rawError, { taskId, agentId, attempt });
    const maxRetries = (this.options.retryPolicy ?? DEFAULT_RETRY_POLICY).maxRetries;

    // 2. 记录结构化日志
    const action = this.strategy.decide(taskError, attempt, triedAgents);
    const nextActionStr =
      action.kind === 'retry'
        ? `Retrying in ${action.delayMs}ms`
        : action.kind === 'fallback'
        ? `Switching to agent: ${action.agentId}`
        : `Giving up: ${action.reason}`;

    logger.error(
      `Task ${taskId} failed`,
      {
        agent: agentId,
        errorType: taskError.type,
        message: taskError.message,
        attempt: `${attempt + 1}/${maxRetries + 1}`,
        nextAction: nextActionStr,
      },
    );

    // 3. 失败回调
    onFailed?.(taskId, attempt, taskError);

    return action;
  }

  /**
   * 仅分类错误（不触发回调，用于查询用途）
   */
  classify(rawError: unknown): TaskError {
    return toTaskError(rawError, {
      taskId: this.options.taskId,
      agentId: this.options.agentId,
    });
  }
}

// ─── 工厂函数 ──────────────────────────────────────────────────────────────────

/**
 * 创建默认错误处理器
 *
 * @param taskId  任务 ID
 * @param agentId 当前 Agent ID
 * @param options 可选的重试/fallback 策略
 */
export function createErrorHandler(
  taskId: string,
  agentId: string,
  options?: Pick<ErrorHandlerOptions, 'retryPolicy' | 'fallbackPolicy' | 'onFailed'>,
): ErrorHandler {
  return new ErrorHandler({ taskId, agentId, ...options });
}

// ─── 重新导出 error 类型（便于消费者只从此文件导入） ─────────────────────────

export {
  TaskErrorType,
  classifyError,
  isRetryableErrorType,
  shouldUseFallback,
  toTaskError,
  type TaskError,
} from '../types/error.js';
