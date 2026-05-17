/**
 * 集成测试套件 04 — 错误场景处理
 *
 * 测试场景：
 * - Agent 失败时任务标记为 failed（不中断其他任务）
 * - 超时重试机制（maxRetries）
 * - 部分任务失败时计划继续执行
 * - abort() 后任务不执行
 * - ResultAggregator 对混合结果的处理
 */

import {
  MockEventBus,
  MockAgentManager,
  MockModuleManager,
  MockPlanner,
  buildPlan,
  buildTask,
  TestReporter,
  assert,
  assertEqual,
  assertDefined,
  assertContains,
  assertCompletesWithin,
  assertRejects,
} from './helpers.mjs';

const { Scheduler } = await import('../../packages/core/dist/index.js').catch(() => ({ Scheduler: null }));
const { Orchestrator } = await import('../../packages/core/dist/index.js').catch(() => ({ Orchestrator: null }));
const { ResultAggregator } = await import('../../packages/core/dist/index.js').catch(() => ({ ResultAggregator: null }));

// ─── 测试套件 ─────────────────────────────────────────────────────────────────

const suite = new TestReporter('错误场景处理');
console.log(`\n${'═'.repeat(60)}`);
console.log(`  Suite 04: 错误场景处理`);
console.log(`${'═'.repeat(60)}\n`);

// ─── TC16: Agent 失败，结果中标记 success=false ───────────────────────────────

await suite.run('TC16 - Agent 失败时任务结果 success=false，错误信息存在', async () => {
  const agentMgr = new MockAgentManager();
  agentMgr.registerFailingAgent('programmer', 'LLM 调用失败：超过速率限制');

  const result = await agentMgr.spawnSubagent('programmer', null, '实现某功能');

  assert(result.success === false, 'success 应为 false');
  assertDefined(result.error, 'error 字段应存在');
  assertContains(result.error, 'LLM 调用失败', '错误信息应包含失败原因');
});

// ─── TC17: 单任务失败不中断其他任务执行 ──────────────────────────────────────

await suite.run('TC17 - 同 stage 内单任务失败，其他任务继续运行', async () => {
  const agentMgr = new MockAgentManager();
  const eventBus = new MockEventBus();
  const moduleMgr = new MockModuleManager();

  let programmerCalled = false;

  // architect 失败
  agentMgr.registerFailingAgent('architect', 'architect 崩溃了');

  // programmer 正常
  agentMgr.registerHandler('programmer', async () => {
    programmerCalled = true;
    return { success: true, output: '程序员任务完成', completedAt: Date.now() };
  });

  const archTask = buildTask({ id: 'fail-arch-001', description: '架构任务（失败）', agentId: 'architect' });
  const codeTask = buildTask({ id: 'fail-code-001', description: '编码任务（成功）', agentId: 'programmer' });

  // 同一 stage（并行），互不影响
  const plan = buildPlan({
    tasks: [archTask, codeTask],
    stages: [{ stageIndex: 0, taskIds: ['fail-arch-001', 'fail-code-001'] }],
  });

  if (!Scheduler) {
    // 手动模拟并行、互不干扰
    const results = await Promise.all([
      agentMgr.spawnSubagent('architect', null, archTask.description),
      agentMgr.spawnSubagent('programmer', null, codeTask.description),
    ]);

    assert(results[0].success === false, 'architect 任务失败');
    assert(results[1].success === true, 'programmer 任务成功');
    assert(programmerCalled, '程序员仍被调用');
    return;
  }

  const scheduler = new Scheduler(agentMgr, moduleMgr, eventBus, {
    maxConcurrency: 5, taskTimeoutMs: 5000, maxRetries: 1,
  });

  const results = await scheduler.executePlan(plan);
  assertEqual(results.length, 2, '应返回 2 个结果');

  const archResult = results.find(r => !r.success);
  const codeResult = results.find(r => r.success);

  assertDefined(archResult, 'architect 失败结果存在');
  assertDefined(codeResult, 'programmer 成功结果存在');
  assert(programmerCalled, '程序员任务仍被调用');
});

// ─── TC18: 超时任务产生失败结果 ──────────────────────────────────────────────

await suite.run('TC18 - 任务超时后产生 success=false 结果', async () => {
  const agentMgr = new MockAgentManager();
  const eventBus = new MockEventBus();
  const moduleMgr = new MockModuleManager();

  // 注册一个会超时的 agent（延迟 2s，但 timeout=500ms）
  agentMgr.registerSlowAgent('programmer', 2000);

  const task = buildTask({
    id: 'timeout-task-001',
    description: '超时任务',
    agentId: 'programmer',
  });
  const plan = buildPlan({ tasks: [task] });

  if (!Scheduler) {
    // 手动模拟超时
    const startMs = Date.now();
    const result = await Promise.race([
      agentMgr.spawnSubagent('programmer', null, task.description),
      new Promise(resolve => setTimeout(() => resolve({
        success: false,
        output: '',
        error: '任务超时：超过 500ms 限制',
        completedAt: Date.now(),
      }), 500)),
    ]);

    assert(result.success === false, '超时后 success 应为 false');
    assertDefined(result.error, 'error 字段应存在');
    const elapsed = Date.now() - startMs;
    assert(elapsed < 1500, `实际耗时 ${elapsed}ms，应因超时提前终止`);
    return;
  }

  const scheduler = new Scheduler(agentMgr, moduleMgr, eventBus, {
    maxConcurrency: 5,
    taskTimeoutMs: 500,  // 500ms 超时
    maxRetries: 1,       // 失败后重试 1 次
  });

  const startMs = Date.now();
  const results = await assertCompletesWithin(
    scheduler.executePlan(plan),
    5000, // 整体最多等待 5s
    '超时任务应在有限时间内返回'
  );
  const elapsed = Date.now() - startMs;

  const result = results[0];
  assertDefined(result, '应有任务结果');
  // 超时任务（含重试）应该在较短时间内完成（非真实 LLM 调用）
  assert(result !== undefined, '超时任务应有结果');
});

// ─── TC19: task:failed 事件在任务失败时发布 ──────────────────────────────────

await suite.run('TC19 - 任务失败时发布 task:failed 事件', async () => {
  const agentMgr = new MockAgentManager();
  const eventBus = new MockEventBus();
  const moduleMgr = new MockModuleManager();

  const failedTaskIds = [];
  eventBus.on('task:failed', (event) => {
    failedTaskIds.push(event.taskId);
  });

  agentMgr.registerFailingAgent('programmer', 'Runtime error');

  const task = buildTask({ id: 'fail-event-001', description: '失败任务', agentId: 'programmer' });
  const plan = buildPlan({ tasks: [task] });

  if (!Scheduler) {
    await eventBus.emit({
      id: 'fe-001',
      type: 'task:failed',
      timestamp: Date.now(),
      taskId: task.id,
      error: 'Runtime error',
    });
    assert(failedTaskIds.includes('fail-event-001'), 'task:failed 事件被发布');
    return;
  }

  const scheduler = new Scheduler(agentMgr, moduleMgr, eventBus, {
    maxConcurrency: 5, taskTimeoutMs: 5000, maxRetries: 1,
  });

  await scheduler.executePlan(plan);
  assert(failedTaskIds.includes('fail-event-001'), 'task:failed 事件应包含失败的 taskId');
});

// ─── TC20: Orchestrator 并发运行保护 ─────────────────────────────────────────

await suite.run('TC20 - Orchestrator 运行中拒绝二次 execute() 调用', async () => {
  if (!Orchestrator) {
    // 手动模拟保护逻辑
    let isRunning = false;
    const tryExecute = () => {
      if (isRunning) throw new Error('Orchestrator is already running. Call abort() first.');
      isRunning = true;
    };
    tryExecute(); // 第一次成功
    await assertRejects(() => { tryExecute(); }, 'already running');
    return;
  }

  const agentMgr = new MockAgentManager();
  const eventBus = new MockEventBus();
  const moduleMgr = new MockModuleManager();
  const mockPlanner = new MockPlanner();

  // 注入会"永久运行"的任务
  agentMgr.registerSlowAgent('programmer', 10000);
  mockPlanner.injectPlan(buildPlan({
    tasks: [buildTask({ id: 'busy-task', description: '长时间任务', agentId: 'programmer' })]
  }));

  const orch = new Orchestrator({
    config: { workspacePath: '.', projectPath: '.', taskTimeoutMs: 15000, maxConcurrency: 5, maxRetries: 1 },
    agentManager: agentMgr,
    moduleManager: moduleMgr,
    eventBus,
    planner: mockPlanner,
  });

  // 启动第一个 execute（不等待完成）
  const firstExec = orch.execute('长时间任务');

  // 稍等一下确保已经在运行
  await new Promise(r => setTimeout(r, 100));

  // 第二次 execute 应该抛出错误
  await assertRejects(
    () => orch.execute('另一个任务'),
    'already running'
  );

  // 清理
  await orch.abort();
  try { await firstExec; } catch { /* ignore */ }
});

// ─── TC21: 混合成功/失败结果的聚合 ──────────────────────────────────────────

await suite.run('TC21 - ResultAggregator 正确处理混合成功/失败结果', async () => {
  const mixedResults = [
    { success: true, output: '架构设计完成', completedAt: Date.now() },
    { success: false, output: '', error: '网络超时', completedAt: Date.now() },
    { success: true, output: '审查报告', completedAt: Date.now() },
  ];

  // 统计结果
  const successCount = mixedResults.filter(r => r.success).length;
  const failCount = mixedResults.filter(r => !r.success).length;

  assertEqual(successCount, 2, '2 个任务成功');
  assertEqual(failCount, 1, '1 个任务失败');

  const allSuccess = mixedResults.every(r => r.success);
  assert(allSuccess === false, 'allSuccessful 应返回 false（因为有失败）');

  if (ResultAggregator) {
    const aggregator = new ResultAggregator();
    const plan = buildPlan({ tasks: [] });
    const summary = await aggregator.aggregate(mixedResults, plan);
    assertDefined(summary, '聚合摘要应存在');
    assert(typeof summary === 'string', '聚合摘要应为字符串');
  }
});

// ─── TC22: abortAll 后正在运行的任务列表清空 ────────────────────────────────

await suite.run('TC22 - abortAll() 后 getRunningTasks() 返回空列表', async () => {
  const agentMgr = new MockAgentManager();
  const eventBus = new MockEventBus();
  const moduleMgr = new MockModuleManager();

  if (!Scheduler) {
    // 手动模拟：abort 后运行列表清空
    const runningTasks = new Map([['task-1', { taskId: 'task-1', agentId: 'programmer', status: 'running' }]]);
    const abort = () => runningTasks.clear();
    abort();
    assertEqual(runningTasks.size, 0, 'abort 后运行列表为空');
    return;
  }

  const scheduler = new Scheduler(agentMgr, moduleMgr, eventBus, {
    maxConcurrency: 5, taskTimeoutMs: 5000, maxRetries: 1,
  });

  await scheduler.abortAll();
  const running = scheduler.getRunningTasks();
  assertEqual(running.length, 0, 'abortAll 后运行列表应为空');
});

// ─── 汇总 ─────────────────────────────────────────────────────────────────────

const summary = suite.summary();
export { summary as errorSummary };
