/**
 * 编排引擎主类（Orchestrator）
 *
 * agentic-os 的核心组件，端到端串联任务的完整生命周期：
 *
 * 1. 接收用户需求（execute）
 * 2. Planner 拆解为执行计划（plan）
 * 3. Scheduler 按阶段调度执行（runPlan）
 * 4. ResultAggregator 聚合结果（aggregate）
 *
 * 支持中止（abort）和状态查询（getStatus）。
 */

import type { ExecutionPlan, TaskAssignment, TaskResult } from '../types/task.js';
import type { EventBus } from '../types/events.js';
import type { AgentManager } from '../agent/agent-manager.js';
import type { ModuleManager } from '../module/module-manager.js';
import { Planner } from './planner.js';
import { Scheduler, type SchedulerConfig } from './scheduler.js';
import { ResultAggregator } from './result-aggregator.js';
import { createLogger } from '../utils/logger.js';

const logger = createLogger('Orchestrator');

// ─── 配置类型 ─────────────────────────────────────────────────────────────────

/** 编排引擎配置 */
export interface OrchestratorConfig {
  /** workspace 根目录路径 */
  readonly workspacePath: string;

  /** 项目根目录路径 */
  readonly projectPath: string;

  /** 单任务超时时间（毫秒，默认 5 分钟） */
  readonly taskTimeoutMs: number;

  /** 最大并行任务数（默认 5） */
  readonly maxConcurrency?: number;

  /** 任务最大重试次数（默认 1） */
  readonly maxRetries?: number;

  /** LLM Planner 配置（可选，不传则使用规则引擎） */
  readonly llmPlanner?: {
    /** LLM provider，如 'deepseek' */
    readonly provider: string;
    /** LLM model，如 'deepseek-v3' */
    readonly model: string;
  };
}

// ─── 请求/结果类型 ────────────────────────────────────────────────────────────

/** 编排请求 */
export interface OrchestrationRequest {
  /** 用户原始请求 */
  readonly userRequest: string;

  /** 目标项目路径（可选，覆盖 config.projectPath） */
  readonly projectPath?: string;

  /** 目标模块路径（可选，提示 Planner 优先使用此模块） */
  readonly modulePath?: string;
}

/** 编排结果 */
export interface OrchestrationResult {
  /** 最终汇总输出 */
  readonly output: string;

  /** 各子任务结果 */
  readonly taskResults: ReadonlyArray<TaskResult>;

  /** 总耗时（毫秒） */
  readonly totalDurationMs: number;
}

/** execute() 方法的完整结果（含计划信息） */
export interface OrchestratorResult {
  /** 是否全部成功 */
  readonly success: boolean;

  /** 聚合后的结果摘要 */
  readonly summary: string;

  /** 各子任务结果 */
  readonly taskResults: TaskResult[];

  /** 执行计划 */
  readonly plan: ExecutionPlan;

  /** 总耗时（ms） */
  readonly duration: number;
}

/** 当前编排状态 */
export interface OrchestratorStatus {
  /** 是否正在运行 */
  readonly isRunning: boolean;

  /** 当前执行计划（运行时存在） */
  readonly currentPlan?: ExecutionPlan;

  /** 已完成任务数 */
  readonly completedTasks: number;

  /** 总任务数 */
  readonly totalTasks: number;

  /** 正在运行的任务列表 */
  readonly runningTasks: TaskAssignment[];
}

// ─── Orchestrator 类 ──────────────────────────────────────────────────────────

/**
 * 编排引擎
 *
 * 使用示例：
 * ```typescript
 * const orchestrator = new Orchestrator({
 *   config,
 *   agentManager,
 *   moduleManager,
 *   eventBus,
 * });
 *
 * const result = await orchestrator.execute({
 *   userRequest: '请帮我分析 combat 模块的性能问题并给出优化建议',
 * });
 *
 * console.log(result.summary);
 * ```
 */
export class Orchestrator {
  private readonly config: OrchestratorConfig;
  private readonly agentManager: AgentManager;
  private readonly moduleManager: ModuleManager;
  private readonly planner: Planner;
  private readonly scheduler: Scheduler;
  private readonly aggregator: ResultAggregator;
  private readonly eventBus: EventBus;

  /** 运行时状态 */
  private _isRunning = false;
  private _currentPlan: ExecutionPlan | undefined;
  private _completedTasks = 0;
  private _totalTasks = 0;

  constructor(options: {
    config: OrchestratorConfig;
    agentManager: AgentManager;
    moduleManager: ModuleManager;
    eventBus: EventBus;
    /** 可选：自定义 Planner（测试注入用） */
    planner?: Planner;
    /** 可选：自定义 Scheduler（测试注入用） */
    scheduler?: Scheduler;
    /** 可选：自定义 ResultAggregator（测试注入用） */
    aggregator?: ResultAggregator;
  }) {
    const { config, agentManager, moduleManager, eventBus } = options;
    this.config = config;
    this.agentManager = agentManager;
    this.moduleManager = moduleManager;
    this.eventBus = eventBus;

    const schedulerConfig: Partial<SchedulerConfig> = {
      taskTimeoutMs: config.taskTimeoutMs,
      maxConcurrency: config.maxConcurrency ?? 5,
      maxRetries: config.maxRetries ?? 1,
    };

    // 注入或创建默认组件
    // 如果有 llmPlanner 配置且 registry 可用，使用 LLM 驱动的 Planner
    const registry = agentManager.getRegistry?.();
    const llmPlannerConfig = config.llmPlanner;
    const defaultPlanner =
      registry && llmPlannerConfig
        ? new Planner({ registry, provider: llmPlannerConfig.provider, model: llmPlannerConfig.model }, moduleManager)
        : new Planner(agentManager, moduleManager);
    this.planner = options.planner ?? defaultPlanner;
    this.scheduler =
      options.scheduler ??
      new Scheduler(agentManager, moduleManager, eventBus, schedulerConfig);
    this.aggregator = options.aggregator ?? new ResultAggregator();
  }

  // ─── 核心公共方法 ──────────────────────────────────────────────────────────

  /**
   * 端到端执行用户需求
   *
   * 流程：plan → runPlan → aggregate
   *
   * @param userRequest 用户需求文本
   * @returns 完整编排结果
   */
  async execute(userRequest: string): Promise<OrchestratorResult>;

  /**
   * 端到端执行用户需求（支持 OrchestrationRequest 对象）
   *
   * @param request 编排请求对象
   * @returns 完整编排结果（OrchestrationResult 格式）
   */
  async execute(request: OrchestrationRequest): Promise<OrchestrationResult>;

  async execute(
    requestOrString: string | OrchestrationRequest,
  ): Promise<OrchestratorResult | OrchestrationResult> {
    const startedAt = Date.now();

    // 解析请求
    const userRequest =
      typeof requestOrString === 'string'
        ? requestOrString
        : requestOrString.userRequest;

    logger.info(`Orchestrator.execute: "${userRequest.slice(0, 80)}..."`);

    if (this._isRunning) {
      throw new Error('Orchestrator is already running. Call abort() first.');
    }

    this._isRunning = true;
    this._completedTasks = 0;
    this._totalTasks = 0;
    this._currentPlan = undefined;

    try {
      // 步骤 1：规划
      const plan = await this.plan(userRequest);
      this._currentPlan = plan;
      this._totalTasks = plan.tasks.length;

      // 发出 plan:created 事件
      await this.eventBus.emit({
        id: `plan-created-${plan.id}`,
        type: 'plan:created',
        timestamp: Date.now(),
        plan,
      });

      // 步骤 2：执行
      const taskResults = await this.runPlan(plan);
      this._completedTasks = taskResults.length;

      // 步骤 3：聚合
      const summary = await this.aggregate(taskResults, plan);

      const duration = Date.now() - startedAt;
      logger.info(`Orchestrator.execute done: duration=${duration}ms`);

      // 发出 plan:completed 事件
      await this.eventBus.emit({
        id: `plan-completed-${plan.id}`,
        type: 'plan:completed',
        timestamp: Date.now(),
        planId: plan.id,
        results: taskResults,
      });

      // 兼容两种返回类型
      if (typeof requestOrString === 'string') {
        // 返回 OrchestratorResult
        return {
          success: this.aggregator.allSuccessful(taskResults),
          summary,
          taskResults,
          plan,
          duration,
        } satisfies OrchestratorResult;
      } else {
        // 返回 OrchestrationResult
        return {
          output: summary,
          taskResults,
          totalDurationMs: duration,
        } satisfies OrchestrationResult;
      }
    } finally {
      this._isRunning = false;
      this._currentPlan = undefined;
    }
  }

  /**
   * 步骤 1：将用户需求拆解为执行计划
   *
   * @param userRequest 用户需求文本
   */
  async plan(userRequest: string): Promise<ExecutionPlan> {
    logger.debug('plan: delegating to Planner');
    return this.planner.createPlan(userRequest, this.config.projectPath);
  }

  /**
   * 步骤 2：按执行计划调度运行所有任务
   *
   * @param plan 执行计划
   */
  async runPlan(plan: ExecutionPlan): Promise<TaskResult[]> {
    logger.debug(`runPlan: executing plan ${plan.id}`);
    return this.scheduler.executePlan(plan);
  }

  /**
   * 步骤 3：将多个任务结果聚合为最终输出
   *
   * @param results 任务结果列表
   * @param plan 对应的执行计划（用于任务描述回溯）
   */
  async aggregate(results: TaskResult[], plan?: ExecutionPlan): Promise<string> {
    logger.debug(`aggregate: aggregating ${results.length} results`);

    // 构造一个空计划作为降级（如果没有传 plan）
    const effectivePlan: ExecutionPlan = plan ?? {
      id: 'unknown',
      tasks: [],
      stages: [],
      createdAt: Date.now(),
    };

    return this.aggregator.aggregate(results, effectivePlan);
  }

  /**
   * 中止当前正在运行的所有任务
   */
  async abort(): Promise<void> {
    if (!this._isRunning) {
      logger.warn('abort: orchestrator is not running');
      return;
    }
    logger.info('Aborting all running tasks...');
    await this.scheduler.abortAll();
    this._isRunning = false;
  }

  /**
   * 获取当前编排状态快照
   */
  getStatus(): OrchestratorStatus {
    return {
      isRunning: this._isRunning,
      currentPlan: this._currentPlan,
      completedTasks: this._completedTasks,
      totalTasks: this._totalTasks,
      runningTasks: this.scheduler.getRunningTasks(),
    };
  }

  // ─── 旧接口兼容 ────────────────────────────────────────────────────────────

  /**
   * 获取可用 Agent 列表（旧接口兼容）
   */
  getAvailableAgents() {
    return this.agentManager.listAll();
  }

  /**
   * 获取当前任务状态（旧接口兼容，仅返回运行状态）
   */
  getTaskStatus(_taskId: string): TaskResult | undefined {
    // 运行完成后结果已不在内存中，需要通过 SessionStore 查询
    // 初版：返回 undefined，调用方应订阅 EventBus 获取实时结果
    return undefined;
  }
}
