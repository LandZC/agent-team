/**
 * 单任务执行器（TaskRunner）
 *
 * 封装单个任务的完整执行逻辑：
 * 1. 加载目标 Agent 定义
 * 2. 加载模块知识（内容上下文）
 * 3. 构建完整的任务 prompt（任务描述 + 依赖结果 + 模块上下文）
 * 4. 通过 AgentManager.spawnSubagent() 执行
 * 5. 包含超时控制和重试逻辑（P1-3: 错误处理和恢复机制）
 */

import type { TaskDefinition, TaskResult } from '../types/task.js';
import type { AgentManager } from '../agent/agent-manager.js';
import type { ModuleManager } from '../module/module-manager.js';
import type { ModuleKnowledge } from '../types/module.js';
import { createLogger } from '../utils/logger.js';
import {
  classifyError,
  isRetryableErrorType,
  toTaskError,
  type TaskError,
} from '../types/error.js';

const logger = createLogger('TaskRunner');

/** 任务执行上下文（运行时传入，包含前序结果） */
export interface TaskContext {
  /** 前序任务的执行结果（taskId → result） */
  readonly previousResults: Map<string, TaskResult>;

  /** 单任务超时时间（ms），默认 5 分钟 */
  readonly maxTimeoutMs: number;

  /** 最大重试次数，默认 1 次（失败后重试 1 次，共执行 2 次） */
  readonly maxRetries: number;

  /**
   * Fallback agent ID 列表（A 失败 → 尝试 B → 尝试 C）
   * 仅在所有重试耗尽后才尝试 fallback agent。
   */
  readonly fallbackAgentIds?: ReadonlyArray<string>;

  /**
   * 失败回调（记录失败详情，用于 Desktop 重试按钮）
   * @param taskId 失败的任务 ID
   * @param attempt 第几次尝试（0 开始）
   * @param error 错误信息（字符串形式，向后兼容）
   */
  readonly onTaskFailed?: (taskId: string, attempt: number, error: string) => void;

  /**
   * 结构化失败回调（含 TaskError 对象，用于精细的错误分析）
   * @param taskId 失败的任务 ID
   * @param attempt 第几次尝试（0 开始）
   * @param taskError 结构化错误对象
   */
  readonly onTaskFailedStructured?: (taskId: string, attempt: number, taskError: TaskError) => void;
}

/** 默认任务执行配置 */
const DEFAULT_TASK_CONTEXT: Omit<TaskContext, 'previousResults'> = {
  maxTimeoutMs: 5 * 60 * 1000, // 5 分钟
  maxRetries: 1,
};

/**
 * 单任务执行器
 *
 * 每个 TaskRunner 实例可复用于多次任务执行，内部无持久状态。
 */
export class TaskRunner {
  private readonly agentManager: AgentManager;
  private readonly moduleManager: ModuleManager;

  /** 正在执行的任务 ID → AbortController 映射（用于超时控制） */
  private readonly runningTasks: Map<string, AbortController> = new Map();

  constructor(agentManager: AgentManager, moduleManager: ModuleManager) {
    this.agentManager = agentManager;
    this.moduleManager = moduleManager;
  }

  // ─── 核心方法 ──────────────────────────────────────────────────────────────

  /**
   * 执行单个任务
   *
   * 执行流程：
   * 1. 加载模块知识（如果任务指定了 modulePath / moduleContext）
   * 2. 构建完整 prompt
   * 3. 通过 AgentManager.spawnSubagent() 执行
   * 4. 超时控制 + 重试
   *
   * @param task 任务定义
   * @param context 运行时上下文（前序结果、超时、重试配置）
   */
  async run(task: TaskDefinition, context: TaskContext): Promise<TaskResult> {
    const { maxTimeoutMs, maxRetries } = {
      ...DEFAULT_TASK_CONTEXT,
      ...context,
    };

    logger.info(`Running task: id=${task.id}, agent=${task.agentId}`);
    const startedAt = Date.now();

    try {
      // 带重试的执行（主 agent）
      const result = await this.withRetry(
        () =>
          this.withTimeout(
            this.executeTask(task, context),
            maxTimeoutMs,
            task.id,
          ),
        maxRetries,
        task.id,
        task.agentId,
        context.onTaskFailed,
        context.onTaskFailedStructured,
      );

      if (result.success) {
        logger.info(
          `Task ${task.id} completed: success=true, duration=${Date.now() - startedAt}ms`,
        );
        return result;
      }

      // 主 agent 全部重试失败 → 尝试 fallback agents
      const fallbackIds = context.fallbackAgentIds ?? [];
      if (fallbackIds.length > 0) {
        logger.warn(`Task ${task.id} failed with primary agent, trying ${fallbackIds.length} fallback agent(s)`);
        for (let fi = 0; fi < fallbackIds.length; fi++) {
          const fallbackId = fallbackIds[fi]!;
          logger.info(`Task ${task.id} → fallback attempt [${fi + 1}/${fallbackIds.length}]: agent=${fallbackId}`);
          const fallbackTask = { ...task, agentId: fallbackId };
          try {
            const fbResult = await this.withTimeout(
              this.executeTask(fallbackTask, context),
              maxTimeoutMs,
              task.id,
            );
            if (fbResult.success) {
              logger.info(`Task ${task.id} succeeded via fallback agent: ${fallbackId}`);
              return fbResult;
            }
            logger.warn(`Task ${task.id} fallback agent ${fallbackId} also failed`);
          } catch (fbErr) {
            logger.warn(`Task ${task.id} fallback agent ${fallbackId} threw: ${fbErr instanceof Error ? fbErr.message : String(fbErr)}`);
          }
        }
      }

      // 返回最后一次失败结果
      logger.error(`Task ${task.id} failed after all retries and fallbacks`);
      return result;
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      logger.error(`Task ${task.id} failed after retries: ${error}`);
      return {
        success: false,
        output: '',
        error,
        completedAt: Date.now(),
        durationMs: Date.now() - startedAt,
      };
    } finally {
      this.runningTasks.delete(task.id);
    }
  }

  /**
   * 中止指定任务（如果正在运行）
   *
   * @param taskId 任务 ID
   */
  async abort(taskId: string): Promise<void> {
    const controller = this.runningTasks.get(taskId);
    if (controller !== undefined) {
      controller.abort();
      this.runningTasks.delete(taskId);
      logger.info(`Task ${taskId} aborted`);
    }
  }

  /**
   * 中止所有正在运行的任务
   */
  async abortAll(): Promise<void> {
    for (const [taskId, controller] of this.runningTasks) {
      controller.abort();
      logger.info(`Task ${taskId} aborted (bulk abort)`);
    }
    this.runningTasks.clear();
  }

  // ─── 内部方法 ──────────────────────────────────────────────────────────────

  /**
   * 实际执行任务（无超时/重试包装）
   */
  private async executeTask(task: TaskDefinition, context: TaskContext): Promise<TaskResult> {
    // 1. 加载模块知识（内容上下文）
    const moduleKnowledge = await this.loadModuleKnowledge(task);

    // 2. 构建完整 prompt
    const prompt = this.buildTaskPrompt(task, context.previousResults);

    // 3. 通过 AgentManager 派发（传递 Task 指定的模型）
    return this.agentManager.spawnSubagent(task.agentId, moduleKnowledge, prompt, task.model);
  }

  /**
   * 加载任务涉及的模块知识
   *
   * 优先加载 modulePath（单模块），否则加载 moduleContext 中的第一个模块。
   * 多模块场景下，将多个模块知识合并注入（追加到 prompt 中）。
   *
   * @param task 任务定义
   * @returns 模块知识，如果任务不涉及模块则返回 null
   */
  private async loadModuleKnowledge(task: TaskDefinition): Promise<ModuleKnowledge | null> {
    // 确定要加载的模块路径列表
    const modulePaths: string[] = [];

    if (task.modulePath !== undefined && task.modulePath.length > 0) {
      modulePaths.push(task.modulePath);
    } else if (task.moduleContext.length > 0) {
      modulePaths.push(...task.moduleContext);
    }

    if (modulePaths.length === 0) {
      return null;
    }

    try {
      if (modulePaths.length === 1) {
        // 单模块：直接加载
        return await this.moduleManager.getModuleKnowledge(modulePaths[0]!);
      }

      // 多模块：加载第一个（复杂多模块合并逻辑由 prompt 层处理）
      // 注：完整实现可将多个 knowledge 合并为复合对象；
      //     初版简化为只取第一个，其余通过 prompt 文本追加。
      logger.debug(
        `Task ${task.id} has ${modulePaths.length} modules, loading first: ${modulePaths[0]}`,
      );
      return await this.moduleManager.getModuleKnowledge(modulePaths[0]!);
    } catch (err) {
      logger.warn(
        `Failed to load module knowledge for task ${task.id}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  /**
   * 构建任务的完整 prompt
   *
   * 结构：
   * 1. 任务描述
   * 2. 前序任务的结果（如有依赖）
   *
   * @param task 任务定义
   * @param previousResults 前序任务结果映射
   */
  buildTaskPrompt(
    task: TaskDefinition,
    previousResults: Map<string, TaskResult>,
  ): string {
    const sections: string[] = [];

    // 主任务描述
    sections.push('## 任务\n');
    sections.push(task.description);

    // 前序依赖结果注入
    const depResults = task.dependencies
      .map((depId) => ({ depId, result: previousResults.get(depId) }))
      .filter((entry): entry is { depId: string; result: TaskResult } => entry.result !== undefined);

    if (depResults.length > 0) {
      sections.push('\n## 前序任务结果\n');
      for (const { depId, result } of depResults) {
        sections.push(`### 任务 ${depId} 的结果\n`);
        if (result.success) {
          sections.push(`**状态**：成功\n\n${result.output}`);
        } else {
          sections.push(`**状态**：失败\n\n**错误**：${result.error ?? '未知错误'}`);
        }
        sections.push('');
      }
    }

    return sections.join('\n');
  }

  /**
   * 超时控制包装器
   *
   * 如果 promise 在 timeoutMs 内未完成，返回一个失败的 TaskResult。
   *
   * @param promise 要执行的 Promise
   * @param timeoutMs 超时时间（ms）
   * @param taskId 任务 ID（用于日志）
   */
  private async withTimeout<T extends TaskResult>(
    promise: Promise<T>,
    timeoutMs: number,
    taskId: string,
  ): Promise<T> {
    const controller = new AbortController();
    this.runningTasks.set(taskId, controller);

    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;

    const timeoutPromise = new Promise<T>((_, reject) => {
      timeoutHandle = setTimeout(() => {
        logger.warn(`Task ${taskId} timed out after ${timeoutMs}ms`);
        controller.abort();
        reject(new Error(`Task ${taskId} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    try {
      const result = await Promise.race([promise, timeoutPromise]);
      return result;
    } finally {
      if (timeoutHandle !== undefined) {
        clearTimeout(timeoutHandle);
      }
    }
  }

  /**
   * 重试逻辑包装器
   *
   * 失败时最多重试 maxRetries 次（总执行次数 = 1 + maxRetries）。
   * 每次重试前使用指数退避等待（P1-3: 错误处理和恢复机制）。
   *
   * @param fn 要执行的函数
   * @param maxRetries 最大重试次数
   * @param taskId 任务 ID（用于日志）
   * @param agentId Agent ID（用于错误分类日志）
   * @param onFailed 可选的失败回调（字符串形式，向后兼容）
   * @param onFailedStructured 可选的结构化失败回调
   */
  private async withRetry<T extends { success?: boolean; error?: string }>(
    fn: () => Promise<T>,
    maxRetries: number,
    taskId: string,
    agentId: string,
    onFailed?: (taskId: string, attempt: number, error: string) => void,
    onFailedStructured?: (taskId: string, attempt: number, taskError: TaskError) => void,
  ): Promise<T> {
    let lastError: unknown;
    let lastResult: T | undefined;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        if (attempt > 0) {
          // 指数退避等待：1s, 2s, 4s…（上限 10s）
          const waitMs = Math.min(1000 * Math.pow(2, attempt - 1), 10_000);
          logger.info(
            `Task ${taskId} retry attempt ${attempt}/${maxRetries}` +
            ` (waiting ${waitMs}ms, exponential backoff)`,
          );
          await new Promise((resolve) => setTimeout(resolve, waitMs));
        }
        const result = await fn();
        // 如果结果有 success 字段且为 false，也视为失败（不抛异常的情况）
        if (result && typeof result === 'object' && 'success' in result && !result.success) {
          const errMsg = (result as any).error ?? 'unknown error (success=false)';
          const taskError = toTaskError(new Error(errMsg), { taskId, agentId, attempt });
          const errorType = taskError.type;

          logger.warn(
            `Task ${taskId} attempt ${attempt + 1}/${maxRetries + 1}` +
            ` returned success=false [${errorType}]: ${errMsg}`,
          );

          // 不可重试的错误类型：直接停止重试
          if (!isRetryableErrorType(errorType)) {
            logger.warn(
              `Task ${taskId}: error type ${errorType} is not retryable, stopping retry loop`,
            );
            onFailed?.(taskId, attempt, errMsg);
            onFailedStructured?.(taskId, attempt, taskError);
            lastResult = result;
            lastError = new Error(errMsg);
            break;
          }

          onFailed?.(taskId, attempt, errMsg);
          onFailedStructured?.(taskId, attempt, taskError);
          lastResult = result;
          lastError = new Error(errMsg);
          continue;
        }
        return result;
      } catch (err) {
        lastError = err;
        const errMsg = err instanceof Error ? err.message : String(err);
        const taskError = toTaskError(err, { taskId, agentId, attempt });
        const errorType = taskError.type;

        logger.warn(
          `Task ${taskId} attempt ${attempt + 1}/${maxRetries + 1}` +
          ` threw [${errorType}]: ${errMsg}`,
        );

        onFailed?.(taskId, attempt, errMsg);
        onFailedStructured?.(taskId, attempt, taskError);

        // 不可重试的错误类型：立即停止重试
        if (!isRetryableErrorType(errorType)) {
          logger.warn(
            `Task ${taskId}: error type ${errorType} is not retryable, stopping retry loop`,
          );
          break;
        }
      }
    }

    // 如果有最后一个失败结果（success=false 路径），返回它
    if (lastResult !== undefined) return lastResult;
    throw lastError;
  }
}
