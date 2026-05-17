/**
 * Orchestrator 单元测试
 *
 * 覆盖：
 * - execute()：正常流程（plan → runPlan → aggregate）
 * - execute()：重入检查（已在运行时拒绝）
 * - plan() / runPlan() / aggregate() 委托调用
 * - abort()：中止运行中的任务
 * - getStatus()：状态快照
 * - EventBus 事件分发（plan:created / plan:completed）
 * - Planner / Scheduler / ResultAggregator 注入（依赖注入测试）
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { Orchestrator } from '../orchestration/orchestrator.js';
import type { OrchestratorConfig } from '../orchestration/orchestrator.js';
import type { ExecutionPlan, TaskResult, TaskDefinition } from '../types/task.js';
import type { AgentManager } from '../agent/agent-manager.js';
import type { ModuleManager } from '../module/module-manager.js';
import type { EventBus } from '../types/events.js';
import { SimpleEventBus } from '../orchestration/event-bus.js';

// ── 辅助：构造测试数据 ────────────────────────────────────────────────────────

function makeTask(id: string): TaskDefinition {
  return {
    id,
    description: `Task ${id}`,
    agentId: 'programmer',
    moduleContext: [],
    dependencies: [],
    priority: 'normal',
    createdAt: Date.now(),
  };
}

function makePlan(taskIds: string[] = ['t1']): ExecutionPlan {
  return {
    id: 'plan-test',
    tasks: taskIds.map(makeTask),
    stages: [{ stageIndex: 0, taskIds }],
    createdAt: Date.now(),
  };
}

function makeResult(success = true): TaskResult {
  return {
    success,
    output: success ? 'done' : '',
    error: success ? undefined : 'failed',
    completedAt: Date.now(),
    durationMs: 10,
  };
}

// ── 打桩辅助 ──────────────────────────────────────────────────────────────────

function makeMockPlanner(plan: ExecutionPlan) {
  return {
    createPlan: vi.fn().mockResolvedValue(plan),
  };
}

function makeMockScheduler(results: TaskResult[]) {
  return {
    executePlan: vi.fn().mockResolvedValue(results),
    abortAll: vi.fn().mockResolvedValue(undefined),
    getRunningTasks: vi.fn().mockReturnValue([]),
  };
}

function makeMockAggregator(summary: string, allSuccess: boolean) {
  return {
    aggregate: vi.fn().mockResolvedValue(summary),
    allSuccessful: vi.fn().mockReturnValue(allSuccess),
  };
}

function makeMockAgentManager() {
  return {
    listAll: vi.fn().mockReturnValue([]),
    getRegistry: vi.fn().mockReturnValue(undefined),
  } as unknown as AgentManager;
}

function makeMockModuleManager() {
  return {} as unknown as ModuleManager;
}

const BASE_CONFIG: OrchestratorConfig = {
  workspacePath: '/workspace',
  projectPath: '/project',
  taskTimeoutMs: 30000,
  maxConcurrency: 3,
  maxRetries: 1,
};

// ── 测试套件 ──────────────────────────────────────────────────────────────────

describe('Orchestrator', () => {
  let eventBus: SimpleEventBus;
  let agentManager: AgentManager;
  let moduleManager: ModuleManager;

  beforeEach(() => {
    eventBus = new SimpleEventBus();
    agentManager = makeMockAgentManager();
    moduleManager = makeMockModuleManager();
  });

  afterEach(() => {
    vi.clearAllMocks();
    eventBus.removeAll();
  });

  // ─── 构造 ─────────────────────────────────────────────────────────────────

  describe('constructor', () => {
    it('注入 planner/scheduler/aggregator 后应使用注入版本', async () => {
      const plan = makePlan(['t1']);
      const results = [makeResult()];
      const planner = makeMockPlanner(plan);
      const scheduler = makeMockScheduler(results);
      const aggregator = makeMockAggregator('summary', true);

      const orch = new Orchestrator({
        config: BASE_CONFIG,
        agentManager,
        moduleManager,
        eventBus,
        planner: planner as any,
        scheduler: scheduler as any,
        aggregator: aggregator as any,
      });

      await orch.execute('测试需求');

      expect(planner.createPlan).toHaveBeenCalledOnce();
      expect(scheduler.executePlan).toHaveBeenCalledOnce();
      expect(aggregator.aggregate).toHaveBeenCalledOnce();
    });
  });

  // ─── execute() 正常流程 ───────────────────────────────────────────────────

  describe('execute(string)', () => {
    it('返回 OrchestratorResult 格式', async () => {
      const plan = makePlan(['t1']);
      const results = [makeResult(true)];

      const orch = new Orchestrator({
        config: BASE_CONFIG,
        agentManager,
        moduleManager,
        eventBus,
        planner: makeMockPlanner(plan) as any,
        scheduler: makeMockScheduler(results) as any,
        aggregator: makeMockAggregator('ok', true) as any,
      });

      const result = await orch.execute('需求') as any;
      expect(result.success).toBe(true);
      expect(result.summary).toBe('ok');
      expect(result.taskResults).toEqual(results);
      expect(result.plan).toEqual(plan);
      expect(result.duration).toBeGreaterThanOrEqual(0);
    });

    it('子任务失败时 success 为 false', async () => {
      const plan = makePlan(['t1']);
      const results = [makeResult(false)];

      const orch = new Orchestrator({
        config: BASE_CONFIG,
        agentManager,
        moduleManager,
        eventBus,
        planner: makeMockPlanner(plan) as any,
        scheduler: makeMockScheduler(results) as any,
        aggregator: makeMockAggregator('failed', false) as any,
      });

      const result = await orch.execute('需求') as any;
      expect(result.success).toBe(false);
    });
  });

  // ─── execute(OrchestrationRequest) ───────────────────────────────────────

  describe('execute(OrchestrationRequest)', () => {
    it('返回 OrchestrationResult 格式（含 output/taskResults/totalDurationMs）', async () => {
      const plan = makePlan(['t1']);
      const results = [makeResult(true)];

      const orch = new Orchestrator({
        config: BASE_CONFIG,
        agentManager,
        moduleManager,
        eventBus,
        planner: makeMockPlanner(plan) as any,
        scheduler: makeMockScheduler(results) as any,
        aggregator: makeMockAggregator('output-summary', true) as any,
      });

      const result = await orch.execute({ userRequest: '需求' }) as any;
      expect(result.output).toBe('output-summary');
      expect(result.taskResults).toEqual(results);
      expect(result.totalDurationMs).toBeGreaterThanOrEqual(0);
    });
  });

  // ─── 重入检查 ─────────────────────────────────────────────────────────────

  describe('重入保护', () => {
    it('正在运行时再次 execute 抛出错误', async () => {
      let resolvePlan!: (v: ExecutionPlan) => void;
      const pendingPlan = new Promise<ExecutionPlan>((r) => { resolvePlan = r; });

      const planner = { createPlan: vi.fn().mockReturnValue(pendingPlan) };
      const scheduler = makeMockScheduler([makeResult()]);
      const aggregator = makeMockAggregator('ok', true);

      const orch = new Orchestrator({
        config: BASE_CONFIG,
        agentManager,
        moduleManager,
        eventBus,
        planner: planner as any,
        scheduler: scheduler as any,
        aggregator: aggregator as any,
      });

      // 开始第一次 execute（会卡在 plan 阶段）
      const firstExec = orch.execute('需求 1');

      // 第二次 execute 应立刻 reject
      await expect(orch.execute('需求 2')).rejects.toThrow(/already running/);

      // 清理
      resolvePlan(makePlan());
      await firstExec;
    });
  });

  // ─── abort() ─────────────────────────────────────────────────────────────

  describe('abort()', () => {
    it('未运行时 abort 不抛异常', async () => {
      const orch = new Orchestrator({
        config: BASE_CONFIG,
        agentManager,
        moduleManager,
        eventBus,
        planner: makeMockPlanner(makePlan()) as any,
        scheduler: makeMockScheduler([makeResult()]) as any,
        aggregator: makeMockAggregator('ok', true) as any,
      });

      await expect(orch.abort()).resolves.not.toThrow();
    });

    it('运行中 abort 调用 scheduler.abortAll', async () => {
      let resolvePlan!: (v: ExecutionPlan) => void;
      const pendingPlan = new Promise<ExecutionPlan>((r) => { resolvePlan = r; });

      const scheduler = makeMockScheduler([makeResult()]);
      const orch = new Orchestrator({
        config: BASE_CONFIG,
        agentManager,
        moduleManager,
        eventBus,
        planner: { createPlan: vi.fn().mockReturnValue(pendingPlan) } as any,
        scheduler: scheduler as any,
        aggregator: makeMockAggregator('ok', true) as any,
      });

      const exec = orch.execute('需求');

      // 中止
      await orch.abort();

      // 让 plan resolve，让 execute 能完成
      resolvePlan(makePlan());
      await exec.catch(() => {}); // 可能因 abort 而 reject，忽略

      expect(scheduler.abortAll).toHaveBeenCalledOnce();
    });
  });

  // ─── getStatus() ─────────────────────────────────────────────────────────

  describe('getStatus()', () => {
    it('初始状态：isRunning=false，completedTasks=0', () => {
      const orch = new Orchestrator({
        config: BASE_CONFIG,
        agentManager,
        moduleManager,
        eventBus,
        planner: makeMockPlanner(makePlan()) as any,
        scheduler: makeMockScheduler([makeResult()]) as any,
        aggregator: makeMockAggregator('ok', true) as any,
      });

      const status = orch.getStatus();
      expect(status.isRunning).toBe(false);
      expect(status.completedTasks).toBe(0);
      expect(status.totalTasks).toBe(0);
      expect(status.runningTasks).toEqual([]);
    });

    it('执行完成后 isRunning=false', async () => {
      const orch = new Orchestrator({
        config: BASE_CONFIG,
        agentManager,
        moduleManager,
        eventBus,
        planner: makeMockPlanner(makePlan(['t1'])) as any,
        scheduler: makeMockScheduler([makeResult()]) as any,
        aggregator: makeMockAggregator('ok', true) as any,
      });

      await orch.execute('需求');

      expect(orch.getStatus().isRunning).toBe(false);
    });
  });

  // ─── EventBus 集成 ────────────────────────────────────────────────────────

  describe('EventBus 事件分发', () => {
    it('execute 完成时分发 plan:created 和 plan:completed', async () => {
      const plan = makePlan(['t1']);
      const results = [makeResult()];

      const planCreatedListener = vi.fn();
      const planCompletedListener = vi.fn();
      eventBus.on('plan:created', planCreatedListener);
      eventBus.on('plan:completed', planCompletedListener);

      const orch = new Orchestrator({
        config: BASE_CONFIG,
        agentManager,
        moduleManager,
        eventBus,
        planner: makeMockPlanner(plan) as any,
        scheduler: makeMockScheduler(results) as any,
        aggregator: makeMockAggregator('ok', true) as any,
      });

      await orch.execute('需求');

      expect(planCreatedListener).toHaveBeenCalledOnce();
      expect(planCompletedListener).toHaveBeenCalledOnce();

      const createdEvent = planCreatedListener.mock.calls[0][0];
      expect(createdEvent.type).toBe('plan:created');
      expect(createdEvent.plan.id).toBe(plan.id);

      const completedEvent = planCompletedListener.mock.calls[0][0];
      expect(completedEvent.type).toBe('plan:completed');
      expect(completedEvent.planId).toBe(plan.id);
    });
  });

  // ─── 旧接口兼容 ───────────────────────────────────────────────────────────

  describe('getAvailableAgents() / getTaskStatus()', () => {
    it('getAvailableAgents 返回列表', () => {
      const orch = new Orchestrator({
        config: BASE_CONFIG,
        agentManager,
        moduleManager,
        eventBus,
        planner: makeMockPlanner(makePlan()) as any,
        scheduler: makeMockScheduler([makeResult()]) as any,
        aggregator: makeMockAggregator('ok', true) as any,
      });

      expect(Array.isArray(orch.getAvailableAgents())).toBe(true);
    });

    it('getTaskStatus 返回 undefined（需订阅 EventBus）', () => {
      const orch = new Orchestrator({
        config: BASE_CONFIG,
        agentManager,
        moduleManager,
        eventBus,
        planner: makeMockPlanner(makePlan()) as any,
        scheduler: makeMockScheduler([makeResult()]) as any,
        aggregator: makeMockAggregator('ok', true) as any,
      });

      expect(orch.getTaskStatus('nonexistent')).toBeUndefined();
    });
  });
});
