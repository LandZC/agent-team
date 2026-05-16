/**
 * 任务调度器（Scheduler）
 *
 * 按执行计划（ExecutionPlan）的 stage 顺序调度任务执行：
 * - 同一 stage 内的任务并行执行（Promise.all）
 * - 不同 stage 之间串行执行（前序 stage 全部完成后才开始下一 stage）
 * - 每个任务通过 TaskRunner.run() 执行（含超时和重试）
 * - 任务完成/失败事件通过 EventBus 分发
 */

import type { ExecutionPlan, TaskDefinition, TaskResult, TaskStage, TaskAssignment } from '../types/task.js';
import type { EventBus } from '../types/events.js';
import type { AgentManager } from '../agent/agent-manager.js';
import type { ModuleManager } from '../module/module-manager.js';
import { TaskRunner, type TaskContext } from './task-runner.js';
import { createLogger } from '../utils/logger.js';

const logger = createLogger('Scheduler');

/** 调度器配置 */
export interface SchedulerConfig {
  /** 最大并行任务数（同一 stage 内，超出则排队） */
  readonly maxConcurrency: number;

  /** 单任务超时时间（毫秒） */
  readonly taskTimeoutMs: number;

  /** 任务最大重试次数 */
  readonly maxRetries: number;
}

/** 调度计划（兼容旧接口） */
export interface SchedulePlan {
  /** 执行阶段列表（每个阶段内的任务可并行） */
  readonly stages: ReadonlyArray<ReadonlyArray<TaskDefinition>>;
}

/** 默认调度配置 */
const DEFAULT_SCHEDULER_CONFIG: SchedulerConfig = {
  maxConcurrency: 5,
  taskTimeoutMs: 5 * 60 * 1000, // 5 分钟
  maxRetries: 1,
};

/**
 * 任务调度器
 *
 * 调度算法：
 * ```
 * 按 stage 顺序执行：
 *   stage 0: [task_a, task_b]  → 并行执行
 *   stage 1: [task_c]          → 等 stage 0 完成后执行
 *   stage 2: [task_d, task_e]  → 等 stage 1 完成后并行执行
 * ```
 */
export class Scheduler {
  private readonly config: SchedulerConfig;
  private readonly taskRunner: TaskRunner;
  private readonly eventBus: EventBus;

  /** 当前正在运行的任务分配记录（taskId → TaskAssignment） */
  private readonly runningTasks: Map<string, TaskAssignment> = new Map();

  /** 是否已发出中止信号 */
  private aborted = false;

  constructor(
    agentManager: AgentManager,
    moduleManager: ModuleManager,
    eventBus: EventBus,
    config: Partial<SchedulerConfig> = {},
  ) {
    this.config = { ...DEFAULT_SCHEDULER_CONFIG, ...config };
    this.taskRunner = new TaskRunner(agentManager, moduleManager);
    this.eventBus = eventBus;
  }

  // ─── 核心方法 ──────────────────────────────────────────────────────────────

  /**
   * 执行完整的执行计划
   *
   * 按 stage 顺序执行，同一 stage 内并行。
   * 任何 stage 中的任务失败不中断后续阶段（失败结果记录在返回列表中）。
   *
   * @param plan 执行计划
   * @returns 所有任务的执行结果列表
   */
  async executePlan(plan: ExecutionPlan): Promise<TaskResult[]> {
    this.aborted = false;
    logger.info(
      `Executing plan: id=${plan.id}, stages=${plan.stages.length}, tasks=${plan.tasks.length}`,
    );

    // 构建 taskId → TaskDefinition 映射
    const taskMap = new Map<string, TaskDefinition>();
    for (const task of plan.tasks) {
      taskMap.set(task.id, task);
    }

    // 累积所有结果（按任务完成顺序追加）
    const allResults: TaskResult[] = [];
    // 已完成任务的结果映射（用于注入到后续任务的 prompt）
    const completedResults = new Map<string, TaskResult>();

    // 按 stage 顺序执行
    for (const stage of plan.stages) {
      if (this.aborted) {
        logger.warn(`Plan ${plan.id} aborted before stage ${stage.stageIndex}`);
        break;
      }

      logger.info(
        `Executing stage ${stage.stageIndex}: tasks=[${stage.taskIds.join(', ')}]`,
      );

      // 发出阶段开始（可扩展）
      const stageResults = await this.executeStage(stage, taskMap, completedResults);

      // 合并结果
      for (const [taskId, result] of stageResults) {
        completedResults.set(taskId, result);
        allResults.push(result);
      }

      // 发出阶段完成事件
      await this.eventBus.emit({
        id: `stage-completed-${stage.stageIndex}-${Date.now()}`,
        type: 'stage:completed',
        timestamp: Date.now(),
        stageIndex: stage.stageIndex,
      });

      logger.info(`Stage ${stage.stageIndex} completed`);
    }

    return allResults;
  }

  /**
   * 中止所有当前运行的任务
   */
  async abortAll(): Promise<void> {
    this.aborted = true;
    await this.taskRunner.abortAll();
    this.runningTasks.clear();
    logger.info('All running tasks aborted');
  }

  /**
   * 获取当前运行中的任务列表快照
   */
  getRunningTasks(): TaskAssignment[] {
    return Array.from(this.runningTasks.values());
  }

  // ─── 兼容旧接口 ────────────────────────────────────────────────────────────

  /**
   * 旧接口兼容：buildSchedule()
   * 将任务列表组织为 SchedulePlan（依据任务的 dependencies 字段）
   */
  buildSchedule(tasks: ReadonlyArray<TaskDefinition>): SchedulePlan {
    if (tasks.length === 0) return { stages: [] };

    // 按依赖关系分组（简化版：无依赖 → stage 0，有依赖 → 后续 stage）
    const noDeps = tasks.filter((t) => t.dependencies.length === 0);
    const hasDeps = tasks.filter((t) => t.dependencies.length > 0);

    const stages: TaskDefinition[][] = [];
    if (noDeps.length > 0) stages.push([...noDeps]);
    if (hasDeps.length > 0) stages.push([...hasDeps]);

    return { stages };
  }

  /**
   * 旧接口兼容：execute()
   */
  async execute(plan: SchedulePlan): Promise<TaskResult[]> {
    const allResults: TaskResult[] = [];
    const completedResults = new Map<string, TaskResult>();

    for (let stageIndex = 0; stageIndex < plan.stages.length; stageIndex++) {
      const stageTasks = plan.stages[stageIndex]!;
      const stage: TaskStage = {
        stageIndex,
        taskIds: stageTasks.map((t) => t.id),
      };

      // 构建任务映射
      const taskMap = new Map<string, TaskDefinition>();
      for (const task of stageTasks) {
        taskMap.set(task.id, task);
      }

      const stageResults = await this.executeStage(stage, taskMap, completedResults);
      for (const [taskId, result] of stageResults) {
        completedResults.set(taskId, result);
        allResults.push(result);
      }
    }

    return allResults;
  }

  /**
   * 旧接口兼容：cancelAll()
   */
  async cancelAll(): Promise<void> {
    await this.abortAll();
  }

  // ─── 内部方法 ──────────────────────────────────────────────────────────────

  /**
   * 执行单个阶段（同阶段内的任务并行）
   *
   * @param stage 阶段定义（包含 taskId 列表）
   * @param taskMap taskId → TaskDefinition 映射
   * @param previousResults 前序阶段的结果映射（用于 prompt 注入）
   * @returns 本阶段所有任务的结果映射（taskId → result）
   */
  private async executeStage(
    stage: TaskStage,
    taskMap: Map<string, TaskDefinition>,
    previousResults: Map<string, TaskResult>,
  ): Promise<Map<string, TaskResult>> {
    const stageResults = new Map<string, TaskResult>();

    // 过滤出本阶段有定义的任务
    const stageTasks = stage.taskIds
      .map((id) => taskMap.get(id))
      .filter((t): t is TaskDefinition => t !== undefined);

    if (stageTasks.length === 0) {
      logger.warn(`Stage ${stage.stageIndex} has no tasks to execute`);
      return stageResults;
    }

    // 并行执行（受 maxConcurrency 限制）
    const results = await this.executeWithConcurrencyLimit(
      stageTasks,
      previousResults,
    );

    for (const { taskId, result } of results) {
      stageResults.set(taskId, result);
    }

    return stageResults;
  }

  /**
   * 并发限制执行多个任务
   *
   * 当任务数超过 maxConcurrency 时，分批执行。
   *
   * @param tasks 任务列表
   * @param previousResults 前序结果
   */
  private async executeWithConcurrencyLimit(
    tasks: TaskDefinition[],
    previousResults: Map<string, TaskResult>,
  ): Promise<Array<{ taskId: string; result: TaskResult }>> {
    const { maxConcurrency } = this.config;

    // 如果任务数量在并发限制内，直接全部并行
    if (tasks.length <= maxConcurrency) {
      return Promise.all(
        tasks.map(async (task) => ({
          taskId: task.id,
          result: await this.executeSingleTask(task, previousResults),
        })),
      );
    }

    // 超过并发限制：分批执行
    const results: Array<{ taskId: string; result: TaskResult }> = [];
    for (let i = 0; i < tasks.length; i += maxConcurrency) {
      const batch = tasks.slice(i, i + maxConcurrency);
      const batchResults = await Promise.all(
        batch.map(async (task) => ({
          taskId: task.id,
          result: await this.executeSingleTask(task, previousResults),
        })),
      );
      results.push(...batchResults);
    }

    return results;
  }

  /**
   * 执行单个任务（含事件发布）
   *
   * @param task 任务定义
   * @param previousResults 前序结果（注入 prompt）
   */
  private async executeSingleTask(
    task: TaskDefinition,
    previousResults: Map<string, TaskResult>,
  ): Promise<TaskResult> {
    if (this.aborted) {
      return {
        success: false,
        output: '',
        error: 'Task aborted before execution',
        completedAt: Date.now(),
      };
    }

    // 注册运行中任务
    const assignment: TaskAssignment = {
      task,
      agentId: task.agentId,
      status: 'running',
      assignedAt: Date.now(),
    };
    this.runningTasks.set(task.id, assignment);

    // 发出任务开始事件
    await this.eventBus.emit({
      id: `task-started-${task.id}-${Date.now()}`,
      type: 'task:started',
      timestamp: Date.now(),
      taskId: task.id,
      agentId: task.agentId,
    });

    const taskContext: TaskContext = {
      previousResults,
      maxTimeoutMs: this.config.taskTimeoutMs,
      maxRetries: this.config.maxRetries,
    };

    let result: TaskResult;

    try {
      result = await this.taskRunner.run(task, taskContext);
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      result = {
        success: false,
        output: '',
        error,
        completedAt: Date.now(),
      };
    }

    // 清除运行中记录
    this.runningTasks.delete(task.id);

    // 发出任务完成/失败事件
    if (result.success) {
      await this.eventBus.emit({
        id: `task-completed-${task.id}-${Date.now()}`,
        type: 'task:completed',
        timestamp: Date.now(),
        taskId: task.id,
        result,
      });
    } else {
      await this.eventBus.emit({
        id: `task-failed-${task.id}-${Date.now()}`,
        type: 'task:failed',
        timestamp: Date.now(),
        taskId: task.id,
        error: result.error ?? 'Unknown error',
      });
    }

    return result;
  }
}
