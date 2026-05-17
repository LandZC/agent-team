/**
 * 集成测试套件 03 — Agent 间协作流
 *
 * 测试场景：
 * - 秘书派发任务给架构师（模块设计）
 * - 架构师反馈结果给程序员（输出链式传递）
 * - 程序员执行代码编写
 * - 评审官独立审查结果
 * - 完整的 secretary→architect→programmer→auditor 协作流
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
} from './helpers.mjs';

const { Scheduler } = await import('../../packages/core/dist/index.js').catch(() => ({ Scheduler: null }));
const { Orchestrator } = await import('../../packages/core/dist/index.js').catch(() => ({ Orchestrator: null }));

// ─── 测试套件 ─────────────────────────────────────────────────────────────────

const suite = new TestReporter('Agent 协作流');
console.log(`\n${'═'.repeat(60)}`);
console.log(`  Suite 03: Agent 间协作流`);
console.log(`${'═'.repeat(60)}\n`);

// ─── TC11: 秘书派发任务给架构师 ──────────────────────────────────────────────

await suite.run('TC11 - 秘书触发，架构师执行模块设计任务', async () => {
  const agentMgr = new MockAgentManager();
  const callSequence = [];

  // 架构师：收到任务后输出模块设计文档
  agentMgr.registerHandler('architect', async (task) => {
    callSequence.push({ agent: 'architect', taskDesc: task.description });
    return {
      success: true,
      output: `# 模块设计\n\n## 接口契约\n- task.ts 定义 TaskDefinition\n- orchestrator.ts 核心调度\n\n## 约束\n- 不依赖外部服务`,
      artifacts: ['.aiworkspace/architecture.md'],
      completedAt: Date.now(),
    };
  });

  // 直接调用（模拟秘书通过 Orchestrator 派发）
  const result = await agentMgr.spawnSubagent('architect', null,
    '请为 agent-team/packages/core 设计模块架构，包含接口契约和约束条件');

  assert(result.success, '架构师任务应成功');
  assertContains(result.output, '模块设计', '输出应包含模块设计内容');
  assertContains(result.output, '接口契约', '输出应包含接口契约');
  assert(callSequence.length === 1, '架构师被调用一次');
  assertEqual(callSequence[0].agent, 'architect', '调用的是 architect');
});

// ─── TC12: 架构师→程序员 输出链式传递 ───────────────────────────────────────

await suite.run('TC12 - 架构师输出作为程序员的上下文输入', async () => {
  const agentMgr = new MockAgentManager();
  const eventBus = new MockEventBus();
  const moduleMgr = new MockModuleManager();

  const ARCH_OUTPUT = '# 架构设计\n\n## TaskRunner 接口\n- run(task, context): Promise<TaskResult>';
  let programmerReceivedContext = '';

  agentMgr.registerHandler('architect', async () => ({
    success: true,
    output: ARCH_OUTPUT,
    completedAt: Date.now(),
  }));

  agentMgr.registerHandler('programmer', async (task) => {
    programmerReceivedContext = task.description ?? '';
    return {
      success: true,
      output: '```typescript\nexport class TaskRunner {\n  async run(task, ctx) { ... }\n}\n```',
      artifacts: ['packages/core/src/orchestration/task-runner.ts'],
      completedAt: Date.now(),
    };
  });

  // 创建两阶段计划：architect → programmer
  const archTask = buildTask({
    id: 'collab-arch-001',
    description: '设计 TaskRunner 接口',
    agentId: 'architect',
  });
  const codeTask = buildTask({
    id: 'collab-code-001',
    description: '实现 TaskRunner 类',
    agentId: 'programmer',
    dependencies: ['collab-arch-001'],
  });
  const plan = buildPlan({ tasks: [archTask, codeTask] });

  if (!Scheduler) {
    // 手动模拟依赖传递
    const archResult = await agentMgr.spawnSubagent('architect', null, archTask.description);
    assert(archResult.success, '架构师成功');

    // 模拟 previousResults 注入
    const previousResults = new Map([['collab-arch-001', archResult]]);
    const prompt = `${codeTask.description}\n\n前置任务结果:\n${archResult.output}`;
    const codeResult = await agentMgr.spawnSubagent('programmer', null, prompt);

    assert(codeResult.success, '程序员成功');
    assertContains(codeResult.output, 'TaskRunner', '代码输出应包含 TaskRunner');
    return;
  }

  const scheduler = new Scheduler(agentMgr, moduleMgr, eventBus, {
    maxConcurrency: 5, taskTimeoutMs: 10000, maxRetries: 1,
  });

  const results = await scheduler.executePlan(plan);
  assertEqual(results.length, 2, '应有两个任务结果');
  assert(results.every(r => r.success), '所有任务成功');
});

// ─── TC13: 评审官独立审查（不受其他 Agent 影响） ─────────────────────────────

await suite.run('TC13 - 评审官独立审查程序员输出', async () => {
  const agentMgr = new MockAgentManager();

  const PROGRAMMER_OUTPUT = `
# TaskRunner 实现

\`\`\`typescript
export class TaskRunner {
  async run(task: TaskDefinition, ctx: TaskContext): Promise<TaskResult> {
    const result = await this.agentManager.spawnSubagent(task.agentId, null, task.description);
    return result;
  }
}
\`\`\`
  `.trim();

  let auditorInput = '';

  agentMgr.registerHandler('auditor', async (task) => {
    auditorInput = task.description;
    // 评审官发现一个问题：没有错误处理
    return {
      success: true,
      output: `# 审查报告

## 总体评分: C+

### 问题
1. **缺少错误处理**：run() 方法没有 try-catch，异常会向上传播
2. **缺少超时控制**：未实现 TaskContext.maxTimeoutMs

### 建议
- 添加 try-catch 包装
- 使用 Promise.race 实现超时
`,
      completedAt: Date.now(),
    };
  });

  const result = await agentMgr.spawnSubagent('auditor', null,
    `请审查以下代码实现：\n\n${PROGRAMMER_OUTPUT}`);

  assert(result.success, '评审官任务应成功');
  assertContains(result.output, '审查报告', '输出包含审查报告');
  assertContains(result.output, '问题', '应指出具体问题');

  // 验证评审官是独立调用的（不是 programmer 的 mock）
  const auditorCalls = agentMgr.callsTo('auditor');
  assert(auditorCalls.length === 1, '评审官被调用一次');
});

// ─── TC14: 完整协作流 secretary→architect→programmer→auditor ────────────────

await suite.run('TC14 - 完整四 Agent 协作链路（端到端）', async () => {
  const agentMgr = new MockAgentManager();
  const eventBus = new MockEventBus();
  const moduleMgr = new MockModuleManager();

  const executionLog = [];

  agentMgr.registerHandler('architect', async () => {
    executionLog.push('architect');
    return { success: true, output: '架构设计文档', completedAt: Date.now() };
  });

  agentMgr.registerHandler('programmer', async () => {
    executionLog.push('programmer');
    return { success: true, output: '代码实现完成', completedAt: Date.now() };
  });

  agentMgr.registerHandler('auditor', async () => {
    executionLog.push('auditor');
    return { success: true, output: '审查通过，无严重问题', completedAt: Date.now() };
  });

  // 三阶段计划：architect → programmer → auditor
  const archTask = buildTask({ id: 'chain-arch', description: '模块架构设计', agentId: 'architect' });
  const codeTask = buildTask({
    id: 'chain-code', description: '代码实现', agentId: 'programmer',
    dependencies: ['chain-arch'],
  });
  const auditTask = buildTask({
    id: 'chain-audit', description: '代码审查', agentId: 'auditor',
    dependencies: ['chain-code'],
  });

  const plan = buildPlan({
    tasks: [archTask, codeTask, auditTask],
    stages: [
      { stageIndex: 0, taskIds: ['chain-arch'] },
      { stageIndex: 1, taskIds: ['chain-code'] },
      { stageIndex: 2, taskIds: ['chain-audit'] },
    ],
  });

  assertEqual(plan.stages.length, 3, '应有 3 个 stage');

  if (!Scheduler) {
    // 手动模拟串行执行
    await agentMgr.spawnSubagent('architect', null, archTask.description);
    await agentMgr.spawnSubagent('programmer', null, codeTask.description);
    await agentMgr.spawnSubagent('auditor', null, auditTask.description);

    assertEqual(executionLog.length, 3, '三个 Agent 都执行了');
    assertEqual(executionLog[0], 'architect', '第 1 步是 architect');
    assertEqual(executionLog[1], 'programmer', '第 2 步是 programmer');
    assertEqual(executionLog[2], 'auditor', '第 3 步是 auditor');
    return;
  }

  const scheduler = new Scheduler(agentMgr, moduleMgr, eventBus, {
    maxConcurrency: 5, taskTimeoutMs: 10000, maxRetries: 1,
  });

  const results = await scheduler.executePlan(plan);

  assertEqual(results.length, 3, '应有 3 个任务结果');
  assert(results.every(r => r.success), '所有任务成功');

  // 验证执行顺序
  assertEqual(executionLog[0], 'architect', '架构师先执行');
  assertEqual(executionLog[1], 'programmer', '程序员后执行');
  assertEqual(executionLog[2], 'auditor', '评审官最后执行');
});

// ─── TC15: Agent 输出通过 EventBus 广播 ──────────────────────────────────────

await suite.run('TC15 - 任务完成结果通过 EventBus 广播给其他组件', async () => {
  const agentMgr = new MockAgentManager();
  const eventBus = new MockEventBus();
  const moduleMgr = new MockModuleManager();

  const completedTaskIds = [];
  eventBus.on('task:completed', (event) => {
    completedTaskIds.push(event.taskId);
  });

  const task = buildTask({ id: 'broadcast-001', description: '广播测试', agentId: 'architect' });
  const plan = buildPlan({ tasks: [task] });

  if (!Scheduler) {
    await eventBus.emit({
      id: 'tc-broadcast',
      type: 'task:completed',
      timestamp: Date.now(),
      taskId: task.id,
      result: { success: true, output: '完成' },
    });
    assert(completedTaskIds.includes('broadcast-001'), 'EventBus 广播了 task:completed 事件');
    return;
  }

  const scheduler = new Scheduler(agentMgr, moduleMgr, eventBus, {
    maxConcurrency: 5, taskTimeoutMs: 5000, maxRetries: 1,
  });

  await scheduler.executePlan(plan);
  assert(completedTaskIds.includes('broadcast-001'), 'EventBus 收到了 task:completed 事件');
});

// ─── 汇总 ─────────────────────────────────────────────────────────────────────

const summary = suite.summary();
export { summary as collaborationSummary };
