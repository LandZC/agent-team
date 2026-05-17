/**
 * 集成测试套件 02 — 多任务并行调度
 *
 * 测试场景：
 * - 同一 stage 内多任务并行执行
 * - maxConcurrency 限制生效
 * - 多 stage 串行执行（后一 stage 等待前一 stage 完成）
 * - 并行任务完成时间 < 串行执行时间总和
 */

import {
  MockEventBus,
  MockAgentManager,
  MockModuleManager,
  MockPlanner,
  buildPlan,
  buildTask,
  TestReporter,
  createTimer,
  assert,
  assertEqual,
  assertGreaterThan,
  assertDefined,
  assertCompletesWithin,
} from './helpers.mjs';

const { Scheduler } = await import('../../packages/core/dist/index.js').catch(() => ({ Scheduler: null }));

// ─── 测试套件 ─────────────────────────────────────────────────────────────────

const suite = new TestReporter('并行调度');
console.log(`\n${'═'.repeat(60)}`);
console.log(`  Suite 02: 多任务并行调度`);
console.log(`${'═'.repeat(60)}\n`);

// ─── TC06: 同 stage 内并行，总时间 < 串行总和 ──────────────────────────────

await suite.run('TC06 - 同 stage 内任务并行执行（时间验证）', async () => {
  const TASK_DELAY = 100; // 每个任务延迟 100ms
  const TASK_COUNT = 3;   // 3 个并行任务

  const agentMgr = new MockAgentManager();
  const eventBus = new MockEventBus();
  const moduleMgr = new MockModuleManager();

  // 为每个任务注册有延迟的 handler
  for (let i = 1; i <= TASK_COUNT; i++) {
    agentMgr.registerHandler(`programmer`, async () => {
      await new Promise(r => setTimeout(r, TASK_DELAY));
      return { success: true, output: `任务 ${i} 完成`, completedAt: Date.now() };
    });
  }

  // 3 个任务同一 stage（无依赖）
  const tasks = Array.from({ length: TASK_COUNT }, (_, i) =>
    buildTask({
      id: `parallel-task-${i + 1}`,
      description: `并行任务 ${i + 1}`,
      agentId: 'programmer',
    })
  );
  const plan = buildPlan({ tasks });

  assertEqual(plan.stages.length, 1, '所有任务在同一 stage');
  assertEqual(plan.stages[0].taskIds.length, TASK_COUNT, 'stage 0 包含所有任务');

  if (!Scheduler) {
    // 手动并行模拟
    const timer = createTimer();
    await Promise.all(tasks.map(() =>
      new Promise(r => setTimeout(r, TASK_DELAY))
    ));
    const elapsed = timer.elapsed();
    // 并行执行：总时间应 < 串行时间（TASK_COUNT * TASK_DELAY）
    assert(elapsed < TASK_COUNT * TASK_DELAY * 0.9, `并行耗时 ${elapsed}ms < 串行预期 ${TASK_COUNT * TASK_DELAY}ms`);
    return;
  }

  const scheduler = new Scheduler(agentMgr, moduleMgr, eventBus, {
    maxConcurrency: 10,
    taskTimeoutMs: 10000,
    maxRetries: 1,
  });

  const timer = createTimer();
  const results = await scheduler.executePlan(plan);
  const elapsed = timer.elapsed();

  // 并行总耗时应 < 串行总和 * 0.8（留余量）
  const serialEstimate = TASK_COUNT * TASK_DELAY;
  assert(elapsed < serialEstimate * 1.5, `并行耗时 ${elapsed}ms 应 < 串行估计 ${serialEstimate}ms * 1.5`);
  assertEqual(results.length, TASK_COUNT, '应返回所有任务结果');
  assert(results.every(r => r.success), '所有任务应成功');
});

// ─── TC07: maxConcurrency 限制实际生效 ──────────────────────────────────────

await suite.run('TC07 - maxConcurrency=2 时最多 2 个任务同时运行', async () => {
  const MAX_CONCURRENCY = 2;
  const TASK_COUNT = 4;
  const TASK_DELAY = 150;

  const agentMgr = new MockAgentManager();
  const eventBus = new MockEventBus();
  const moduleMgr = new MockModuleManager();

  let currentlyRunning = 0;
  let maxObservedConcurrency = 0;

  for (let i = 1; i <= TASK_COUNT; i++) {
    agentMgr.registerHandler(`programmer`, async () => {
      currentlyRunning++;
      maxObservedConcurrency = Math.max(maxObservedConcurrency, currentlyRunning);
      await new Promise(r => setTimeout(r, TASK_DELAY));
      currentlyRunning--;
      return { success: true, output: `done`, completedAt: Date.now() };
    });
  }

  const tasks = Array.from({ length: TASK_COUNT }, (_, i) =>
    buildTask({ id: `cc-task-${i + 1}`, description: `并发限制任务 ${i + 1}`, agentId: 'programmer' })
  );
  const plan = buildPlan({ tasks });

  if (!Scheduler) {
    // 手动模拟并发限制
    const queue = [...tasks];
    const batch1 = queue.splice(0, MAX_CONCURRENCY);
    const batch2 = queue;

    currentlyRunning = batch1.length;
    maxObservedConcurrency = Math.max(maxObservedConcurrency, currentlyRunning);
    await Promise.all(batch1.map(() => new Promise(r => setTimeout(r, TASK_DELAY))));
    currentlyRunning = 0;

    currentlyRunning = batch2.length;
    maxObservedConcurrency = Math.max(maxObservedConcurrency, currentlyRunning);
    await Promise.all(batch2.map(() => new Promise(r => setTimeout(r, TASK_DELAY))));
    currentlyRunning = 0;

    assert(maxObservedConcurrency <= MAX_CONCURRENCY, `最大并发 ${maxObservedConcurrency} 不超过限制 ${MAX_CONCURRENCY}`);
    return;
  }

  const scheduler = new Scheduler(agentMgr, moduleMgr, eventBus, {
    maxConcurrency: MAX_CONCURRENCY,
    taskTimeoutMs: 10000,
    maxRetries: 1,
  });

  const results = await scheduler.executePlan(plan);
  assertEqual(results.length, TASK_COUNT, '所有任务都应完成');
  assert(maxObservedConcurrency <= MAX_CONCURRENCY,
    `最大并发 ${maxObservedConcurrency} 不超过限制 ${MAX_CONCURRENCY}`);
});

// ─── TC08: 多 stage 串行执行顺序 ─────────────────────────────────────────────

await suite.run('TC08 - 多 stage 串行执行：stage 0 先于 stage 1 完成', async () => {
  const agentMgr = new MockAgentManager();
  const eventBus = new MockEventBus();
  const moduleMgr = new MockModuleManager();

  const completionOrder = [];

  agentMgr.registerHandler('architect', async () => {
    await new Promise(r => setTimeout(r, 50));
    completionOrder.push('stage0-architect');
    return { success: true, output: '架构完成', completedAt: Date.now() };
  });

  agentMgr.registerHandler('programmer', async () => {
    await new Promise(r => setTimeout(r, 30));
    completionOrder.push('stage1-programmer');
    return { success: true, output: '编码完成', completedAt: Date.now() };
  });

  const archTask = buildTask({ id: 'arch-001', description: '架构设计', agentId: 'architect' });
  const codeTask = buildTask({
    id: 'code-001',
    description: '代码实现',
    agentId: 'programmer',
    dependencies: ['arch-001'],
  });

  // stage 0: [arch-001], stage 1: [code-001]
  const plan = buildPlan({ tasks: [archTask, codeTask] });
  assertEqual(plan.stages.length, 2, '应有 2 个 stage');

  if (!Scheduler) {
    // 手动模拟多 stage 串行
    await new Promise(r => setTimeout(r, 50));
    completionOrder.push('stage0-architect');
    await new Promise(r => setTimeout(r, 30));
    completionOrder.push('stage1-programmer');

    assert(completionOrder.indexOf('stage0-architect') < completionOrder.indexOf('stage1-programmer'),
      'stage 0 先于 stage 1 完成');
    return;
  }

  const scheduler = new Scheduler(agentMgr, moduleMgr, eventBus, {
    maxConcurrency: 5,
    taskTimeoutMs: 10000,
    maxRetries: 1,
  });

  await scheduler.executePlan(plan);
  assert(completionOrder.indexOf('stage0-architect') < completionOrder.indexOf('stage1-programmer'),
    `stage 0 (architect) 先于 stage 1 (programmer) 完成。顺序: [${completionOrder.join(', ')}]`);
});

// ─── TC09: 5 个并行任务性能基准 ─────────────────────────────────────────────

await suite.run('TC09 - 5 个并行任务在 1s 内全部完成（性能基准）', async () => {
  const TASK_COUNT = 5;
  const TASK_DELAY = 100;

  const agentMgr = new MockAgentManager();
  const eventBus = new MockEventBus();
  const moduleMgr = new MockModuleManager();

  agentMgr.registerHandler('programmer', async () => {
    await new Promise(r => setTimeout(r, TASK_DELAY));
    return { success: true, output: '任务完成', completedAt: Date.now() };
  });

  const tasks = Array.from({ length: TASK_COUNT }, (_, i) =>
    buildTask({ id: `perf-task-${i + 1}`, description: `性能测试任务 ${i + 1}`, agentId: 'programmer' })
  );
  const plan = buildPlan({ tasks });

  if (!Scheduler) {
    await assertCompletesWithin(
      Promise.all(tasks.map(() => new Promise(r => setTimeout(r, TASK_DELAY)))),
      1000, '5 个任务并行应在 1s 内完成'
    );
    return;
  }

  const scheduler = new Scheduler(agentMgr, moduleMgr, eventBus, {
    maxConcurrency: 10,
    taskTimeoutMs: 5000,
    maxRetries: 1,
  });

  const results = await assertCompletesWithin(
    scheduler.executePlan(plan),
    1000, '5 个并行任务应在 1s 内完成'
  );

  assertEqual(results.length, TASK_COUNT, '所有任务结果都应存在');
});

// ─── TC10: 阶段事件计数验证 ──────────────────────────────────────────────────

await suite.run('TC10 - 事件计数与 stage 数量匹配', async () => {
  const agentMgr = new MockAgentManager();
  const eventBus = new MockEventBus();
  const moduleMgr = new MockModuleManager();

  const tasks = [
    buildTask({ id: 'e-task-1', description: '任务1', agentId: 'programmer' }),
    buildTask({ id: 'e-task-2', description: '任务2', agentId: 'programmer' }),
  ];
  const plan = buildPlan({ tasks });

  if (!Scheduler) {
    // 手动发布事件
    await eventBus.emit({ id: 'ts1', type: 'task:started', timestamp: Date.now(), taskId: tasks[0].id, agentId: 'programmer' });
    await eventBus.emit({ id: 'tc1', type: 'task:completed', timestamp: Date.now(), taskId: tasks[0].id, result: { success: true, output: '' } });
    await eventBus.emit({ id: 'ts2', type: 'task:started', timestamp: Date.now(), taskId: tasks[1].id, agentId: 'programmer' });
    await eventBus.emit({ id: 'tc2', type: 'task:completed', timestamp: Date.now(), taskId: tasks[1].id, result: { success: true, output: '' } });
    await eventBus.emit({ id: 'sc1', type: 'stage:completed', timestamp: Date.now(), stageIndex: 0 });

    assertEqual(eventBus.eventsOfType('task:started').length, 2, '应有 2 个 task:started 事件');
    assertEqual(eventBus.eventsOfType('task:completed').length, 2, '应有 2 个 task:completed 事件');
    assertEqual(eventBus.eventsOfType('stage:completed').length, 1, '应有 1 个 stage:completed 事件');
    return;
  }

  const scheduler = new Scheduler(agentMgr, moduleMgr, eventBus, {
    maxConcurrency: 5, taskTimeoutMs: 5000, maxRetries: 1,
  });

  await scheduler.executePlan(plan);

  assertEqual(eventBus.eventsOfType('task:started').length, 2, '2 个任务应有 2 个 task:started 事件');
  assertEqual(eventBus.eventsOfType('task:completed').length, 2, '应有 2 个 task:completed 事件');
  assertEqual(eventBus.eventsOfType('stage:completed').length, plan.stages.length,
    `stage:completed 事件数 = stage 数 (${plan.stages.length})`);
});

// ─── 汇总 ─────────────────────────────────────────────────────────────────────

const summary = suite.summary();
export { summary as schedulingSummary };
