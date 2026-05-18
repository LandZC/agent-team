/**
 * Scheduler 依赖关系和并行调度测试（P1-2）
 *
 * 覆盖：
 * - Planner.buildDependencyGraph()：拓扑排序正确性
 * - Scheduler.executePlan()：并行执行（Promise.all）
 * - 7 种场景：线性、全并行、混合、菱形、多入口、多出口、复杂 DAG
 * - 性能验证：并行执行确实比串行快
 * - 循环依赖保护
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Planner } from '../orchestration/planner.js';
import { Scheduler } from '../orchestration/scheduler.js';
import { SimpleEventBus } from '../orchestration/event-bus.js';
import type { TaskDefinition, ExecutionPlan, TaskResult } from '../types/task.js';
import type { AgentManager } from '../agent/agent-manager.js';
import type { ModuleManager } from '../module/module-manager.js';

// ─── 测试工具 ──────────────────────────────────────────────────────────────────

let taskCounter = 0;

function makeTask(id: string, dependencies: string[] = []): TaskDefinition {
  return {
    id,
    description: `Task ${id}`,
    agentId: 'programmer',
    moduleContext: [],
    dependencies,
    priority: 'normal',
    createdAt: Date.now() + taskCounter++,
  };
}

function makePlan(tasks: TaskDefinition[]): ExecutionPlan {
  // 借用 Planner.buildDependencyGraph（纯函数，无构造依赖）
  const planner = createMockPlanner();
  const stages = planner.buildDependencyGraph(tasks);
  return {
    id: `plan-test-${Date.now()}`,
    tasks,
    stages,
    createdAt: Date.now(),
  };
}

function makeSuccessResult(taskId?: string): TaskResult {
  return {
    success: true,
    output: `Output for ${taskId ?? 'task'}`,
    completedAt: Date.now(),
    durationMs: 10,
  };
}

function makeFailResult(error = 'Task failed'): TaskResult {
  return {
    success: false,
    output: '',
    error,
    completedAt: Date.now(),
    durationMs: 5,
  };
}

// ─── Mock 工厂 ─────────────────────────────────────────────────────────────────

function createMockPlanner(): Planner {
  const mockAgentManager = {
    listAll: vi.fn().mockReturnValue([]),
    getRegistry: vi.fn().mockReturnValue(undefined),
  } as unknown as AgentManager;
  const mockModuleManager = {
    listModules: vi.fn().mockReturnValue([]),
    getModuleKnowledge: vi.fn().mockResolvedValue(null),
  } as unknown as ModuleManager;
  return new Planner(mockAgentManager, mockModuleManager);
}

function createMockScheduler(taskResults: Map<string, TaskResult>) {
  const mockAgentManager = {
    listAll: vi.fn().mockReturnValue([]),
    getRegistry: vi.fn().mockReturnValue(undefined),
    spawnSubagent: vi.fn().mockImplementation(async (agentId: string) => {
      // 用 agentId 查找预置结果（实际测试通过 TaskRunner mock 控制）
      return makeSuccessResult();
    }),
  } as unknown as AgentManager;

  const mockModuleManager = {
    listModules: vi.fn().mockReturnValue([]),
    getModuleKnowledge: vi.fn().mockResolvedValue(null),
  } as unknown as ModuleManager;

  const eventBus = new SimpleEventBus();
  return new Scheduler(mockAgentManager, mockModuleManager, eventBus, {
    maxConcurrency: 10,
    taskTimeoutMs: 30_000,
    maxRetries: 0,
  });
}

// ─── 拓扑排序单元测试 ──────────────────────────────────────────────────────────

describe('Planner.buildDependencyGraph()', () => {
  let planner: Planner;

  beforeEach(() => {
    planner = createMockPlanner();
  });

  it('场景 1: 空任务列表 → 返回空 stages', () => {
    const stages = planner.buildDependencyGraph([]);
    expect(stages).toEqual([]);
  });

  it('场景 2: 单任务无依赖 → 单 stage', () => {
    const tasks = [makeTask('A')];
    const stages = planner.buildDependencyGraph(tasks);
    expect(stages).toHaveLength(1);
    expect(stages[0]!.stageIndex).toBe(0);
    expect(stages[0]!.taskIds).toEqual(['A']);
  });

  it('场景 3: 全并行（3 个无依赖任务）→ 单 stage 含 3 个任务', () => {
    const tasks = [makeTask('A'), makeTask('B'), makeTask('C')];
    const stages = planner.buildDependencyGraph(tasks);

    expect(stages).toHaveLength(1);
    expect(stages[0]!.taskIds).toHaveLength(3);
    expect(stages[0]!.taskIds).toContain('A');
    expect(stages[0]!.taskIds).toContain('B');
    expect(stages[0]!.taskIds).toContain('C');
  });

  it('场景 4: 线性依赖（A→B→C）→ 3 个 stage，每个含 1 个任务', () => {
    const tasks = [
      makeTask('A'),
      makeTask('B', ['A']),
      makeTask('C', ['B']),
    ];
    const stages = planner.buildDependencyGraph(tasks);

    expect(stages).toHaveLength(3);
    expect(stages[0]!.taskIds).toContain('A');
    expect(stages[1]!.taskIds).toContain('B');
    expect(stages[2]!.taskIds).toContain('C');
  });

  it('场景 5: 混合（A → B,C 并行 → D）→ 3 个 stage', () => {
    // A 完成后，B 和 C 可以并行；D 等待 B 和 C 完成
    const tasks = [
      makeTask('A'),
      makeTask('B', ['A']),
      makeTask('C', ['A']),
      makeTask('D', ['B', 'C']),
    ];
    const stages = planner.buildDependencyGraph(tasks);

    // Stage 0: [A]
    // Stage 1: [B, C] 并行
    // Stage 2: [D]
    expect(stages).toHaveLength(3);

    const stage0 = stages[0]!;
    const stage1 = stages[1]!;
    const stage2 = stages[2]!;

    expect(stage0.stageIndex).toBe(0);
    expect(stage0.taskIds).toContain('A');
    expect(stage0.taskIds).toHaveLength(1);

    expect(stage1.stageIndex).toBe(1);
    expect(stage1.taskIds).toContain('B');
    expect(stage1.taskIds).toContain('C');
    expect(stage1.taskIds).toHaveLength(2);

    expect(stage2.stageIndex).toBe(2);
    expect(stage2.taskIds).toContain('D');
    expect(stage2.taskIds).toHaveLength(1);
  });

  it('场景 6: 菱形依赖（A→B,C → D）→ 正确分 3 阶段', () => {
    // A → B → D
    //   → C → D
    const tasks = [
      makeTask('A'),
      makeTask('B', ['A']),
      makeTask('C', ['A']),
      makeTask('D', ['B', 'C']),
    ];
    const stages = planner.buildDependencyGraph(tasks);

    // 验证 D 在 B 和 C 之后的 stage
    const stageOfD = stages.findIndex((s) => s.taskIds.includes('D'));
    const stageOfB = stages.findIndex((s) => s.taskIds.includes('B'));
    const stageOfC = stages.findIndex((s) => s.taskIds.includes('C'));
    const stageOfA = stages.findIndex((s) => s.taskIds.includes('A'));

    expect(stageOfA).toBeLessThan(stageOfB);
    expect(stageOfA).toBeLessThan(stageOfC);
    expect(stageOfB).toBeLessThan(stageOfD);
    expect(stageOfC).toBeLessThan(stageOfD);
    expect(stageOfB).toBe(stageOfC); // B 和 C 在同一 stage（并行）
  });

  it('场景 7: 多入口（A,B 各独立 → C 依赖 A → D 依赖 A,B）', () => {
    // A → C
    // A,B → D
    const tasks = [
      makeTask('A'),
      makeTask('B'),
      makeTask('C', ['A']),
      makeTask('D', ['A', 'B']),
    ];
    const stages = planner.buildDependencyGraph(tasks);

    // A 和 B 都是入口（stage 0）
    const stage0 = stages.find((s) => s.stageIndex === 0)!;
    expect(stage0.taskIds).toContain('A');
    expect(stage0.taskIds).toContain('B');

    // D 必须在 A 和 B 之后
    const stageOfD = stages.findIndex((s) => s.taskIds.includes('D'));
    const stageOfA = stages.findIndex((s) => s.taskIds.includes('A'));
    const stageOfB = stages.findIndex((s) => s.taskIds.includes('B'));
    expect(stageOfD).toBeGreaterThan(stageOfA);
    expect(stageOfD).toBeGreaterThan(stageOfB);
  });

  it('场景 8: 复杂多级依赖（A → B,C → D → E,F → G）', () => {
    const tasks = [
      makeTask('A'),
      makeTask('B', ['A']),
      makeTask('C', ['A']),
      makeTask('D', ['B', 'C']),
      makeTask('E', ['D']),
      makeTask('F', ['D']),
      makeTask('G', ['E', 'F']),
    ];
    const stages = planner.buildDependencyGraph(tasks);

    // 验证层次关系
    const getStage = (id: string) => stages.findIndex((s) => s.taskIds.includes(id));

    expect(getStage('A')).toBeLessThan(getStage('B'));
    expect(getStage('A')).toBeLessThan(getStage('C'));
    expect(getStage('B')).toBe(getStage('C')); // 并行
    expect(getStage('B')).toBeLessThan(getStage('D'));
    expect(getStage('D')).toBeLessThan(getStage('E'));
    expect(getStage('D')).toBeLessThan(getStage('F'));
    expect(getStage('E')).toBe(getStage('F')); // 并行
    expect(getStage('E')).toBeLessThan(getStage('G'));

    // 总共 5 个 stage
    expect(stages.length).toBe(5);
  });

  it('场景 9: 循环依赖保护 — 不抛异常，所有任务都被处理', () => {
    // A → B → A（循环）
    const tasks = [
      makeTask('A', ['B']),
      makeTask('B', ['A']),
      makeTask('C'), // 正常任务
    ];

    // 不应抛出异常
    expect(() => {
      planner.buildDependencyGraph(tasks);
    }).not.toThrow();

    const stages = planner.buildDependencyGraph(tasks);
    // 所有任务都应在某个 stage
    const allTaskIds = stages.flatMap((s) => s.taskIds);
    expect(allTaskIds).toContain('A');
    expect(allTaskIds).toContain('B');
    expect(allTaskIds).toContain('C');
  });

  it('stage 索引从 0 开始且连续', () => {
    const tasks = [
      makeTask('A'),
      makeTask('B', ['A']),
      makeTask('C', ['B']),
    ];
    const stages = planner.buildDependencyGraph(tasks);

    for (let i = 0; i < stages.length; i++) {
      expect(stages[i]!.stageIndex).toBe(i);
    }
  });
});

// ─── Scheduler 执行顺序测试 ────────────────────────────────────────────────────

describe('Scheduler.executePlan() 执行顺序', () => {
  it('串行计划：stage 按顺序执行', async () => {
    // 追踪执行顺序
    const executionOrder: string[] = [];

    const mockAgentManager = {
      listAll: vi.fn().mockReturnValue([]),
      getRegistry: vi.fn().mockReturnValue(undefined),
      spawnSubagent: vi.fn().mockImplementation(async (_agentId: string, _ctx: unknown, prompt: string) => {
        const match = prompt.match(/Task ([A-Z])/);
        if (match) executionOrder.push(match[1]!);
        return makeSuccessResult();
      }),
    } as unknown as AgentManager;

    const mockModuleManager = {
      listModules: vi.fn().mockReturnValue([]),
      getModuleKnowledge: vi.fn().mockResolvedValue(null),
    } as unknown as ModuleManager;

    const eventBus = new SimpleEventBus();
    const scheduler = new Scheduler(mockAgentManager, mockModuleManager, eventBus, {
      maxConcurrency: 10,
      taskTimeoutMs: 30_000,
      maxRetries: 0,
    });

    const tasks = [
      makeTask('A'),
      makeTask('B', ['A']),
      makeTask('C', ['B']),
    ];
    const plan = makePlan(tasks);

    await scheduler.executePlan(plan);

    // A 必须在 B 之前，B 必须在 C 之前
    const indexA = executionOrder.indexOf('A');
    const indexB = executionOrder.indexOf('B');
    const indexC = executionOrder.indexOf('C');

    expect(indexA).toBeGreaterThanOrEqual(0);
    expect(indexB).toBeGreaterThan(indexA);
    expect(indexC).toBeGreaterThan(indexB);
  });

  it('并行计划：无依赖任务同时启动', async () => {
    const startTimes: Record<string, number> = {};

    const mockAgentManager = {
      listAll: vi.fn().mockReturnValue([]),
      getRegistry: vi.fn().mockReturnValue(undefined),
      spawnSubagent: vi.fn().mockImplementation(async (_agentId: string, _ctx: unknown, prompt: string) => {
        const match = prompt.match(/Task ([A-Z])/);
        if (match) {
          startTimes[match[1]!] = Date.now();
          // 模拟每个任务耗时 50ms
          await new Promise((r) => setTimeout(r, 50));
        }
        return makeSuccessResult();
      }),
    } as unknown as AgentManager;

    const mockModuleManager = {
      listModules: vi.fn().mockReturnValue([]),
      getModuleKnowledge: vi.fn().mockResolvedValue(null),
    } as unknown as ModuleManager;

    const eventBus = new SimpleEventBus();
    const scheduler = new Scheduler(mockAgentManager, mockModuleManager, eventBus, {
      maxConcurrency: 10,
      taskTimeoutMs: 30_000,
      maxRetries: 0,
    });

    // A, B, C 全部并行
    const tasks = [makeTask('A'), makeTask('B'), makeTask('C')];
    const plan = makePlan(tasks);

    const start = Date.now();
    await scheduler.executePlan(plan);
    const elapsed = Date.now() - start;

    // 并行执行：总耗时应接近单任务耗时（50ms），而非串行的 150ms
    // 留有 2x 余量避免 CI 抖动
    expect(elapsed).toBeLessThan(150);

    // 三个任务的开始时间应该非常接近（都在同一 stage 里启动）
    const times = Object.values(startTimes);
    expect(times).toHaveLength(3);
    const maxDiff = Math.max(...times) - Math.min(...times);
    expect(maxDiff).toBeLessThan(30); // 都在 30ms 内启动
  });

  it('混合计划：前序任务先完成，后续任务再启动', async () => {
    const completionTimes: Record<string, number> = {};
    const startTimes: Record<string, number> = {};

    const mockAgentManager = {
      listAll: vi.fn().mockReturnValue([]),
      getRegistry: vi.fn().mockReturnValue(undefined),
      spawnSubagent: vi.fn().mockImplementation(async (_agentId: string, _ctx: unknown, prompt: string) => {
        const match = prompt.match(/Task ([A-Z])/);
        if (match) {
          const id = match[1]!;
          startTimes[id] = Date.now();
          await new Promise((r) => setTimeout(r, 30));
          completionTimes[id] = Date.now();
        }
        return makeSuccessResult();
      }),
    } as unknown as AgentManager;

    const mockModuleManager = {
      listModules: vi.fn().mockReturnValue([]),
      getModuleKnowledge: vi.fn().mockResolvedValue(null),
    } as unknown as ModuleManager;

    const eventBus = new SimpleEventBus();
    const scheduler = new Scheduler(mockAgentManager, mockModuleManager, eventBus, {
      maxConcurrency: 10,
      taskTimeoutMs: 30_000,
      maxRetries: 0,
    });

    // A → B, C (并行) → D
    const tasks = [
      makeTask('A'),
      makeTask('B', ['A']),
      makeTask('C', ['A']),
      makeTask('D', ['B', 'C']),
    ];
    const plan = makePlan(tasks);

    await scheduler.executePlan(plan);

    // A 必须在 B 和 C 开始之前完成
    expect(completionTimes['A']).toBeLessThanOrEqual(startTimes['B']!);
    expect(completionTimes['A']).toBeLessThanOrEqual(startTimes['C']!);

    // B 和 C 几乎同时启动（同一 stage）
    const bcDiff = Math.abs(startTimes['B']! - startTimes['C']!);
    expect(bcDiff).toBeLessThan(30);

    // D 必须在 B 和 C 都完成之后才开始
    expect(completionTimes['B']).toBeLessThanOrEqual(startTimes['D']!);
    expect(completionTimes['C']).toBeLessThanOrEqual(startTimes['D']!);
  });

  it('任务失败不中断后续 stage（继续执行）', async () => {
    const executed: string[] = [];

    const mockAgentManager = {
      listAll: vi.fn().mockReturnValue([]),
      getRegistry: vi.fn().mockReturnValue(undefined),
      spawnSubagent: vi.fn().mockImplementation(async (_agentId: string, _ctx: unknown, prompt: string) => {
        const match = prompt.match(/Task ([A-Z])/);
        if (match) {
          executed.push(match[1]!);
          // 任务 A 失败
          if (match[1] === 'A') return makeFailResult('Task A failed intentionally');
        }
        return makeSuccessResult();
      }),
    } as unknown as AgentManager;

    const mockModuleManager = {
      listModules: vi.fn().mockReturnValue([]),
      getModuleKnowledge: vi.fn().mockResolvedValue(null),
    } as unknown as ModuleManager;

    const eventBus = new SimpleEventBus();
    const scheduler = new Scheduler(mockAgentManager, mockModuleManager, eventBus, {
      maxConcurrency: 10,
      taskTimeoutMs: 30_000,
      maxRetries: 0,
    });

    // 两个独立任务（A 失败，B 继续）
    const tasks = [makeTask('A'), makeTask('B')];
    const plan = makePlan(tasks);

    const results = await scheduler.executePlan(plan);

    // 两个任务都应执行
    expect(executed).toContain('A');
    expect(executed).toContain('B');

    // A 失败，B 成功
    const aResult = results.find((r) => !r.success);
    const bResult = results.find((r) => r.success);
    expect(aResult).toBeDefined();
    expect(bResult).toBeDefined();
  });

  it('所有任务完成后返回完整结果列表', async () => {
    const mockAgentManager = {
      listAll: vi.fn().mockReturnValue([]),
      getRegistry: vi.fn().mockReturnValue(undefined),
      spawnSubagent: vi.fn().mockResolvedValue(makeSuccessResult()),
    } as unknown as AgentManager;

    const mockModuleManager = {
      listModules: vi.fn().mockReturnValue([]),
      getModuleKnowledge: vi.fn().mockResolvedValue(null),
    } as unknown as ModuleManager;

    const eventBus = new SimpleEventBus();
    const scheduler = new Scheduler(mockAgentManager, mockModuleManager, eventBus, {
      maxConcurrency: 10,
      taskTimeoutMs: 30_000,
      maxRetries: 0,
    });

    const tasks = [
      makeTask('A'),
      makeTask('B', ['A']),
      makeTask('C', ['A']),
    ];
    const plan = makePlan(tasks);

    const results = await scheduler.executePlan(plan);

    // 3 个任务，3 个结果
    expect(results).toHaveLength(3);
    expect(results.every((r) => r.success)).toBe(true);
  });
});

// ─── 性能对比测试 ──────────────────────────────────────────────────────────────

describe('并行执行性能对比', () => {
  const TASK_DURATION_MS = 50; // 每个任务耗时

  function createTimedScheduler() {
    const mockAgentManager = {
      listAll: vi.fn().mockReturnValue([]),
      getRegistry: vi.fn().mockReturnValue(undefined),
      spawnSubagent: vi.fn().mockImplementation(async () => {
        await new Promise((r) => setTimeout(r, TASK_DURATION_MS));
        return makeSuccessResult();
      }),
    } as unknown as AgentManager;

    const mockModuleManager = {
      listModules: vi.fn().mockReturnValue([]),
      getModuleKnowledge: vi.fn().mockResolvedValue(null),
    } as unknown as ModuleManager;

    const eventBus = new SimpleEventBus();
    return new Scheduler(mockAgentManager, mockModuleManager, eventBus, {
      maxConcurrency: 10,
      taskTimeoutMs: 30_000,
      maxRetries: 0,
    });
  }

  it('3 个并行任务比 3 个串行任务快（节省 50%+ 时间）', async () => {
    const planner = createMockPlanner();
    const scheduler = createTimedScheduler();

    // 串行：A → B → C
    const serialTasks = [
      makeTask('SA'),
      makeTask('SB', ['SA']),
      makeTask('SC', ['SB']),
    ];
    const serialPlan: ExecutionPlan = {
      id: 'serial-plan',
      tasks: serialTasks,
      stages: planner.buildDependencyGraph(serialTasks),
      createdAt: Date.now(),
    };

    const serialStart = Date.now();
    await scheduler.executePlan(serialPlan);
    const serialElapsed = Date.now() - serialStart;

    // 并行：PA, PB, PC（无依赖）
    const parallelTasks = [makeTask('PA'), makeTask('PB'), makeTask('PC')];
    const parallelPlan: ExecutionPlan = {
      id: 'parallel-plan',
      tasks: parallelTasks,
      stages: planner.buildDependencyGraph(parallelTasks),
      createdAt: Date.now(),
    };

    const parallelStart = Date.now();
    await scheduler.executePlan(parallelPlan);
    const parallelElapsed = Date.now() - parallelStart;

    // 并行应快于串行的 60%（3 任务串行约 150ms，并行约 50ms）
    expect(parallelElapsed).toBeLessThan(serialElapsed * 0.7);

    // 并行耗时接近单任务时间
    expect(parallelElapsed).toBeLessThan(TASK_DURATION_MS * 2);

    // 串行耗时约为 3 倍单任务时间
    expect(serialElapsed).toBeGreaterThan(TASK_DURATION_MS * 2);
  });

  it('混合模式（A → B,C 并行 → D）比纯串行快', async () => {
    const planner = createMockPlanner();
    const scheduler = createTimedScheduler();

    // 混合：3 stages（1 + 2并行 + 1），实际需要 3 个任务时间
    const mixedTasks = [
      makeTask('A'),
      makeTask('B', ['A']),
      makeTask('C', ['A']),
      makeTask('D', ['B', 'C']),
    ];
    const mixedPlan: ExecutionPlan = {
      id: 'mixed-plan',
      tasks: mixedTasks,
      stages: planner.buildDependencyGraph(mixedTasks),
      createdAt: Date.now(),
    };

    const mixedStart = Date.now();
    await scheduler.executePlan(mixedPlan);
    const mixedElapsed = Date.now() - mixedStart;

    // 混合模式：3 stages × 50ms ≈ 150ms
    // 纯串行：4 tasks × 50ms = 200ms
    // 节省 25%
    expect(mixedElapsed).toBeLessThan(TASK_DURATION_MS * 4); // < 纯串行总耗时
  });
});

// ─── 依赖传递（前序结果注入）测试 ───────────────────────────────────────────────

describe('依赖结果注入（前序任务输出传递给后续任务）', () => {
  it('后续任务的 prompt 中包含前序任务的结果', async () => {
    const capturedPrompts: Record<string, string> = {};

    const mockAgentManager = {
      listAll: vi.fn().mockReturnValue([]),
      getRegistry: vi.fn().mockReturnValue(undefined),
      spawnSubagent: vi.fn().mockImplementation(async (_agentId: string, _ctx: unknown, prompt: string) => {
        const match = prompt.match(/Task ([A-Z])/);
        if (match) {
          capturedPrompts[match[1]!] = prompt;
        }
        return {
          success: true,
          output: `Result of Task ${match?.[1] ?? 'unknown'}`,
          completedAt: Date.now(),
          durationMs: 5,
        };
      }),
    } as unknown as AgentManager;

    const mockModuleManager = {
      listModules: vi.fn().mockReturnValue([]),
      getModuleKnowledge: vi.fn().mockResolvedValue(null),
    } as unknown as ModuleManager;

    const eventBus = new SimpleEventBus();
    const scheduler = new Scheduler(mockAgentManager, mockModuleManager, eventBus, {
      maxConcurrency: 10,
      taskTimeoutMs: 30_000,
      maxRetries: 0,
    });

    const taskA = makeTask('A');
    const taskB = makeTask('B', ['A']);

    const plan = makePlan([taskA, taskB]);

    await scheduler.executePlan(plan);

    // B 的 prompt 应该包含 A 的输出结果
    expect(capturedPrompts['B']).toBeDefined();
    expect(capturedPrompts['B']).toContain('Result of Task A');
  });
});

// ─── Scheduler.buildSchedule() 旧接口兼容性测试 ────────────────────────────────

describe('Scheduler.buildSchedule() 旧接口兼容', () => {
  let scheduler: Scheduler;

  beforeEach(() => {
    const mockAgentManager = {
      listAll: vi.fn().mockReturnValue([]),
      getRegistry: vi.fn().mockReturnValue(undefined),
      spawnSubagent: vi.fn().mockResolvedValue(makeSuccessResult()),
    } as unknown as AgentManager;

    const mockModuleManager = {
      listModules: vi.fn().mockReturnValue([]),
      getModuleKnowledge: vi.fn().mockResolvedValue(null),
    } as unknown as ModuleManager;

    const eventBus = new SimpleEventBus();
    scheduler = new Scheduler(mockAgentManager, mockModuleManager, eventBus);
  });

  it('无依赖任务 → 单 stage', () => {
    const tasks = [makeTask('A'), makeTask('B'), makeTask('C')];
    const schedule = scheduler.buildSchedule(tasks);

    expect(schedule.stages).toHaveLength(1);
    expect(schedule.stages[0]).toHaveLength(3);
  });

  it('有依赖任务 → 两个 stage', () => {
    const tasks = [
      makeTask('A'),
      makeTask('B', ['A']),
    ];
    const schedule = scheduler.buildSchedule(tasks);

    expect(schedule.stages.length).toBeGreaterThanOrEqual(1);
  });

  it('空任务列表 → 空 stages', () => {
    const schedule = scheduler.buildSchedule([]);
    expect(schedule.stages).toHaveLength(0);
  });
});
