/**
 * 集成测试辅助工具
 *
 * 提供 Mock 组件、断言工具、性能追踪等测试基础设施
 * 注意：所有 Agent 调用均使用 mock，不真实调用 LLM API
 */

// ─── 颜色输出 ─────────────────────────────────────────────────────────────────

const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  gray: '\x1b[90m',
  bold: '\x1b[1m',
};

function c(color, text) {
  return `${colors[color]}${text}${colors.reset}`;
}

// ─── 计时器 ───────────────────────────────────────────────────────────────────

export function createTimer() {
  const start = Date.now();
  return {
    elapsed() {
      return Date.now() - start;
    },
    elapsedStr() {
      return `${Date.now() - start}ms`;
    },
  };
}

// ─── Mock EventBus ────────────────────────────────────────────────────────────

export class MockEventBus {
  constructor() {
    /** @type {Map<string, Set<Function>>} */
    this.listenerMap = new Map();
    /** @type {Array<{type: string, event: object, timestamp: number}>} */
    this.emittedEvents = [];
  }

  async emit(event) {
    this.emittedEvents.push({ type: event.type, event, timestamp: Date.now() });
    const listeners = this.listenerMap.get(event.type);
    if (!listeners) return;
    await Promise.all([...listeners].map(async (fn) => {
      try { await fn(event); } catch (e) { /* 隔离错误 */ }
    }));
  }

  on(type, listener) {
    if (!this.listenerMap.has(type)) this.listenerMap.set(type, new Set());
    this.listenerMap.get(type).add(listener);
    return () => this.off(type, listener);
  }

  off(type, listener) {
    this.listenerMap.get(type)?.delete(listener);
  }

  removeAll() {
    this.listenerMap.clear();
    this.emittedEvents = [];
  }

  /** 获取指定类型的事件列表 */
  eventsOfType(type) {
    return this.emittedEvents.filter(e => e.type === type).map(e => e.event);
  }

  /** 等待指定类型的事件出现 */
  async waitForEvent(type, timeoutMs = 5000) {
    return new Promise((resolve, reject) => {
      const existing = this.eventsOfType(type);
      if (existing.length > 0) { resolve(existing[existing.length - 1]); return; }

      const timer = setTimeout(() => reject(new Error(`Timeout waiting for event: ${type}`)), timeoutMs);
      const unsub = this.on(type, (event) => {
        clearTimeout(timer);
        unsub();
        resolve(event);
      });
    });
  }
}

// ─── Mock AgentManager ────────────────────────────────────────────────────────

/**
 * Mock AgentManager — 拦截所有 spawnSubagent 调用，返回预设响应
 *
 * 允许按 agentId 注册自定义响应函数，模拟不同场景（成功、失败、超时等）
 */
export class MockAgentManager {
  constructor() {
    /** @type {Map<string, AgentDefinition>} */
    this.agents = new Map([
      ['secretary', this._makeAgent('secretary', 'coordinator', '协调')],
      ['architect', this._makeAgent('architect', 'architect', '架构设计')],
      ['hr', this._makeAgent('hr', 'hr', 'Agent管理')],
      ['programmer', this._makeAgent('programmer', 'worker', '代码编写')],
      ['auditor', this._makeAgent('auditor', 'auditor', '独立审查')],
    ]);

    /** @type {Map<string, (task: object, context: object) => Promise<TaskResult>>} */
    this.responseHandlers = new Map();

    /** @type {Array<{agentId: string, task: object, result: object, durationMs: number}>} */
    this.callLog = [];

    /** 默认成功响应 */
    this._defaultHandler = async (task) => ({
      success: true,
      output: `[MockAgent:${task.agentId}] 任务完成: ${task.description?.slice(0, 50) ?? ''}`,
      completedAt: Date.now(),
      durationMs: 50,
    });
  }

  _makeAgent(id, role, desc) {
    return {
      id, role, name: id,
      soul: `你是 ${desc} Agent`,
      identity: `## ${id}\n\n${desc}`,
      skills: [],
      status: 'idle',
      version: '0.1.0',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
  }

  /** 为指定 agentId 注册响应处理器 */
  registerHandler(agentId, handler) {
    this.responseHandlers.set(agentId, handler);
  }

  /** 注册一个会失败的 agent */
  registerFailingAgent(agentId, errorMsg = 'Agent execution failed') {
    this.registerHandler(agentId, async () => ({
      success: false,
      output: '',
      error: errorMsg,
      completedAt: Date.now(),
      durationMs: 10,
    }));
  }

  /** 注册一个会超时的 agent（延迟大于超时时间） */
  registerSlowAgent(agentId, delayMs = 10000) {
    this.registerHandler(agentId, async () => {
      await new Promise(r => setTimeout(r, delayMs));
      return { success: true, output: 'slow result', completedAt: Date.now() };
    });
  }

  /** 模拟 AgentManager.spawnSubagent() */
  async spawnSubagent(agentId, moduleKnowledge, taskPrompt, _options) {
    const startMs = Date.now();
    const task = { agentId, description: taskPrompt?.slice(0, 100) };

    const handler = this.responseHandlers.get(agentId) ?? this._defaultHandler;
    const result = await handler(task);

    this.callLog.push({
      agentId,
      task,
      result,
      durationMs: Date.now() - startMs,
    });

    return result;
  }

  /** 模拟 AgentManager.getById() */
  getById(id) {
    return this.agents.get(id);
  }

  /** 模拟 AgentManager.listAll() */
  listAll() {
    return [...this.agents.values()];
  }

  /** 模拟 AgentManager.getRegistry() */
  getRegistry() {
    return {
      listAll: () => [...this.agents.entries()].map(([id, def]) => ({ id, definition: def })),
    };
  }

  /** 获取对特定 agent 的所有调用 */
  callsTo(agentId) {
    return this.callLog.filter(c => c.agentId === agentId);
  }

  /** 清空调用日志 */
  clearLog() {
    this.callLog = [];
  }
}

// ─── Mock ModuleManager ───────────────────────────────────────────────────────

export class MockModuleManager {
  constructor() {
    this.modules = new Map();
  }

  /** 注册一个测试模块 */
  registerModule(path, knowledge) {
    this.modules.set(path, knowledge);
  }

  async getModuleKnowledge(modulePath) {
    return this.modules.get(modulePath) ?? {
      architecture: '# 测试架构\n简单的模块结构',
      contract: '# 接口契约\n无特殊约束',
      constraints: [],
    };
  }

  async listModules() {
    return [...this.modules.keys()];
  }
}

// ─── Mock Planner ─────────────────────────────────────────────────────────────

/**
 * Mock Planner — 根据用户请求关键词生成静态测试计划
 */
export class MockPlanner {
  /** 注入自定义计划（下次 createPlan 调用时使用）*/
  constructor() {
    this._customPlan = null;
  }

  injectPlan(plan) {
    this._customPlan = plan;
  }

  async createPlan(userRequest) {
    if (this._customPlan) {
      const plan = this._customPlan;
      this._customPlan = null;
      return plan;
    }
    return buildDefaultPlan(userRequest);
  }
}

// ─── Plan 构造工具 ────────────────────────────────────────────────────────────

/** 构建测试计划 */
export function buildPlan({ planId = null, tasks = [], stages = null } = {}) {
  const id = planId ?? `test-plan-${Date.now()}`;
  const autoStages = stages ?? buildAutoStages(tasks);
  return {
    id,
    tasks,
    stages: autoStages,
    createdAt: Date.now(),
  };
}

/** 构建任务定义 */
export function buildTask({
  id = null,
  description = '测试任务',
  agentId = 'programmer',
  dependencies = [],
  priority = 'normal',
  moduleContext = [],
} = {}) {
  return {
    id: id ?? `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    description,
    agentId,
    dependencies,
    priority,
    moduleContext,
    createdAt: Date.now(),
  };
}

/** 自动按依赖关系分 stage */
function buildAutoStages(tasks) {
  if (tasks.length === 0) return [];

  const noDeps = tasks.filter(t => t.dependencies.length === 0);
  const hasDeps = tasks.filter(t => t.dependencies.length > 0);

  const stages = [];
  if (noDeps.length > 0) {
    stages.push({
      stageIndex: 0,
      taskIds: noDeps.map(t => t.id),
    });
  }
  if (hasDeps.length > 0) {
    stages.push({
      stageIndex: stages.length,
      taskIds: hasDeps.map(t => t.id),
    });
  }
  return stages;
}

/** 构建默认测试计划（根据请求关键词） */
function buildDefaultPlan(userRequest) {
  const req = userRequest.toLowerCase();
  const tasks = [];

  if (req.includes('架构') || req.includes('设计') || req.includes('architect')) {
    const t = buildTask({ id: 'task-arch-1', description: '模块架构设计', agentId: 'architect', dependencies: [] });
    tasks.push(t);
  }
  if (req.includes('代码') || req.includes('实现') || req.includes('code')) {
    const deps = tasks.length > 0 ? [tasks[0].id] : [];
    const t = buildTask({ id: 'task-code-1', description: '代码实现', agentId: 'programmer', dependencies: deps });
    tasks.push(t);
  }
  if (req.includes('审查') || req.includes('review') || req.includes('audit')) {
    const deps = tasks.length > 0 ? [tasks[tasks.length - 1].id] : [];
    const t = buildTask({ id: 'task-audit-1', description: '独立审查', agentId: 'auditor', dependencies: deps });
    tasks.push(t);
  }

  // 默认：单任务 secretary
  if (tasks.length === 0) {
    tasks.push(buildTask({ id: 'task-default-1', description: userRequest.slice(0, 100), agentId: 'secretary' }));
  }

  return buildPlan({ tasks });
}

// ─── 测试报告收集器 ───────────────────────────────────────────────────────────

export class TestReporter {
  constructor(suiteName) {
    this.suiteName = suiteName;
    /** @type {Array<{name: string, status: 'pass'|'fail'|'skip', durationMs: number, error?: string}>} */
    this.results = [];
    this._startTime = Date.now();
  }

  /** 运行单个测试用例 */
  async run(name, fn) {
    const timer = createTimer();
    try {
      await fn();
      const durationMs = timer.elapsed();
      this.results.push({ name, status: 'pass', durationMs });
      console.log(`  ${c('green', '✓')} ${name} ${c('gray', `(${durationMs}ms)`)}`);
    } catch (err) {
      const durationMs = timer.elapsed();
      const error = err instanceof Error ? err.message : String(err);
      this.results.push({ name, status: 'fail', durationMs, error });
      console.log(`  ${c('red', '✗')} ${name} ${c('gray', `(${durationMs}ms)`)}`);
      console.log(`    ${c('red', error)}`);
      if (err.stack) {
        const stackLines = err.stack.split('\n').slice(1, 4);
        stackLines.forEach(line => console.log(`    ${c('gray', line.trim())}`));
      }
    }
  }

  /** 跳过测试 */
  skip(name, reason = '') {
    this.results.push({ name, status: 'skip', durationMs: 0 });
    console.log(`  ${c('yellow', '○')} ${name} ${c('gray', reason ? `(跳过: ${reason})` : '(跳过)')}`);
  }

  /** 打印汇总 */
  summary() {
    const total = this.results.length;
    const passed = this.results.filter(r => r.status === 'pass').length;
    const failed = this.results.filter(r => r.status === 'fail').length;
    const skipped = this.results.filter(r => r.status === 'skip').length;
    const totalMs = Date.now() - this._startTime;
    const avgMs = total > 0 ? Math.round(totalMs / total) : 0;

    console.log('');
    console.log(`  ${c('bold', this.suiteName)} 测试套件汇总`);
    console.log(`  ${'─'.repeat(40)}`);
    console.log(`  通过: ${c('green', passed)} / ${total}  失败: ${c('red', failed)}  跳过: ${c('yellow', skipped)}`);
    console.log(`  总耗时: ${totalMs}ms  平均: ${avgMs}ms/用例`);

    if (failed > 0) {
      console.log('');
      console.log(`  ${c('red', '失败详情:')}`);
      this.results.filter(r => r.status === 'fail').forEach(r => {
        console.log(`    ${c('red', '✗')} ${r.name}`);
        console.log(`      ${c('gray', r.error ?? '未知错误')}`);
      });
    }

    return { total, passed, failed, skipped, totalMs, avgMs };
  }

  toJSON() {
    return {
      suite: this.suiteName,
      results: this.results,
      summary: this.summary(),
    };
  }
}

// ─── 断言工具 ─────────────────────────────────────────────────────────────────

/** 简单断言，失败时抛出错误 */
export function assert(condition, message) {
  if (!condition) {
    throw new Error(`断言失败: ${message}`);
  }
}

export function assertEqual(actual, expected, message = '') {
  if (actual !== expected) {
    throw new Error(`${message ? message + ': ' : ''}期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}`);
  }
}

export function assertGreaterThan(actual, min, message = '') {
  if (actual <= min) {
    throw new Error(`${message ? message + ': ' : ''}期望 > ${min}，实际 ${actual}`);
  }
}

export function assertContains(str, substring, message = '') {
  if (typeof str !== 'string' || !str.includes(substring)) {
    throw new Error(`${message ? message + ': ' : ''}"${str}" 不包含 "${substring}"`);
  }
}

export function assertDefined(val, message = '') {
  if (val === undefined || val === null) {
    throw new Error(`${message ? message + ': ' : ''}值应当存在，实际为 ${val}`);
  }
}

/** 断言 Promise 在指定时间内完成 */
export async function assertCompletesWithin(promise, timeoutMs, message = '') {
  const timer = createTimer();
  let timeoutHandle;
  const result = await Promise.race([
    promise.then(r => { clearTimeout(timeoutHandle); return { ok: true, result: r }; }),
    new Promise(resolve => {
      timeoutHandle = setTimeout(() => resolve({ ok: false }), timeoutMs);
    }),
  ]);
  if (!result.ok) {
    throw new Error(`${message ? message + ': ' : ''}操作未在 ${timeoutMs}ms 内完成（实际已过 ${timer.elapsed()}ms）`);
  }
  return result.result;
}

/** 断言 Promise 会被 reject */
export async function assertRejects(fn, expectedMsg = '') {
  try {
    await fn();
    throw new Error('期望抛出错误，但正常完成了');
  } catch (err) {
    if (err.message === '期望抛出错误，但正常完成了') throw err;
    if (expectedMsg && !err.message.includes(expectedMsg)) {
      throw new Error(`错误消息不匹配：期望包含 "${expectedMsg}"，实际 "${err.message}"`);
    }
  }
}
