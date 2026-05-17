/**
 * 多 Agent 演示脚本 — 完整工作流演示（步骤 2）
 *
 * 场景：用户要求"为 agent-team 项目设计一个新的模块结构"
 *
 * 流程：
 *   秘书 → Planner 拆解 → 架构师分析 → 程序员设计 → 评审官审查 → 结果汇总
 *
 * 特点：
 *   - 使用 mock 数据，无需真实 LLM API
 *   - 完整事件流展示（task:started / task:completed / stage:completed / plan:completed）
 *   - 详细性能指标
 *   - 演示串行依赖（架构师 → 程序员 → 评审官）
 *
 * 运行方式：
 *   node packages/core/test/demo.mjs
 */

import { Orchestrator } from '../dist/index.js';
import { SimpleEventBus } from '../dist/index.js';

// ─── ANSI 颜色工具 ─────────────────────────────────────────────────────────────

const C = {
  reset:  '\x1b[0m',
  bold:   '\x1b[1m',
  dim:    '\x1b[2m',
  green:  '\x1b[32m',
  red:    '\x1b[31m',
  yellow: '\x1b[33m',
  blue:   '\x1b[34m',
  cyan:   '\x1b[36m',
  magenta:'\x1b[35m',
  gray:   '\x1b[90m',
  white:  '\x1b[97m',
};

function c(color, text) {
  return `${C[color] ?? ''}${text}${C.reset}`;
}

function hr(char = '─', width = 60) {
  return char.repeat(width);
}

function box(title, lines) {
  const width = Math.max(title.length + 4, ...lines.map(l => l.length + 4));
  const top    = `┌${'─'.repeat(width)}┐`;
  const bottom = `└${'─'.repeat(width)}┘`;
  const pad    = (s) => `│ ${s}${' '.repeat(width - s.length - 1)}│`;

  console.log(c('cyan', top));
  console.log(c('cyan', pad(c('bold', title))));
  console.log(c('cyan', pad('')));
  for (const line of lines) {
    console.log(c('cyan', pad(line)));
  }
  console.log(c('cyan', bottom));
}

// ─── 时间格式化 ────────────────────────────────────────────────────────────────

function fmtMs(ms) {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

function timestamp() {
  return new Date().toISOString().replace('T', ' ').replace(/\.\d+Z$/, '');
}

// ─── Mock 组件 ─────────────────────────────────────────────────────────────────

/**
 * MockAgentManager
 *
 * 拦截所有 spawnSubagent 调用，注入预设的 Agent 响应。
 * 模拟真实 Agent 的决策过程（用 mock 数据）。
 */
class MockAgentManager {
  constructor(agentResponses) {
    this.agentResponses = agentResponses;
    this.callLog = [];
    this._registry = new MockAgentRegistry();
  }

  listAll() {
    return this._registry.listAll();
  }

  getRegistry() {
    return this._registry;
  }

  async spawnSubagent(agentId, moduleKnowledge, taskPrompt) {
    const startMs = Date.now();
    const handler = this.agentResponses[agentId];

    let result;
    if (handler) {
      result = await handler(taskPrompt);
    } else {
      result = {
        success: true,
        output: `[${agentId}] 默认响应：任务已完成\n任务：${taskPrompt.slice(0, 100)}`,
        completedAt: Date.now(),
        durationMs: 30,
      };
    }

    this.callLog.push({
      agentId,
      taskPromptPreview: taskPrompt.slice(0, 80),
      result,
      durationMs: Date.now() - startMs,
    });

    return {
      ...result,
      durationMs: Date.now() - startMs,
      completedAt: Date.now(),
    };
  }
}

/**
 * MockAgentRegistry — 提供 Agent 列表给 Planner
 */
class MockAgentRegistry {
  constructor() {
    this.agents = [
      { id: 'secretary', name: '秘书', role: 'coordinator',  capabilities: ['coordination', 'delegation', 'planning'] },
      { id: 'architect', name: '架构师', role: 'architect',  capabilities: ['architecture', 'design', 'module', 'structure'] },
      { id: 'programmer', name: '程序员', role: 'programmer', capabilities: ['coding', 'implement', 'develop'] },
      { id: 'auditor',   name: '评审官', role: 'auditor',    capabilities: ['audit', 'review', 'quality', 'check'] },
      { id: 'hr',        name: 'HR',    role: 'hr',         capabilities: ['hr', 'recruit', 'agent'] },
    ];
  }

  listAll() {
    return this.agents;
  }

  findByCapability(cap) {
    return this.agents.filter(a => a.capabilities.includes(cap));
  }

  findByRole(role) {
    return this.agents.filter(a => a.role === role);
  }

  get size() {
    return this.agents.length;
  }
}

/**
 * MockModuleManager — 不加载真实模块知识
 */
class MockModuleManager {
  listModules() { return []; }
  async getModuleKnowledge() { return null; }
}

/**
 * MockPlanner — 直接注入预设执行计划（演示专用）
 *
 * 直接构造三任务串行计划：
 *   stage 0: 架构师分析当前架构
 *   stage 1: 程序员提出新的模块设计（依赖架构师）
 *   stage 2: 评审官审查设计合理性（依赖程序员）
 */
class MockPlanner {
  async createPlan(userRequest) {
    const now = Date.now();

    const taskArchitect = {
      id: 'task-arch-001',
      description: '[子任务 1/3] 架构师：分析 agent-team 当前架构，输出现有模块结构报告',
      agentId: 'architect',
      moduleContext: [],
      dependencies: [],
      priority: 'high',
      createdAt: now,
    };

    const taskProgrammer = {
      id: 'task-prog-001',
      description: '[子任务 2/3] 程序员：基于架构师分析结果，提出新的模块设计方案（接口定义 + 目录结构）',
      agentId: 'programmer',
      moduleContext: [],
      dependencies: ['task-arch-001'],
      priority: 'high',
      createdAt: now,
    };

    const taskAuditor = {
      id: 'task-audit-001',
      description: '[子任务 3/3] 评审官：审查模块设计方案的合理性，输出评审报告和改进建议',
      agentId: 'auditor',
      moduleContext: [],
      dependencies: ['task-prog-001'],
      priority: 'high',
      createdAt: now,
    };

    return {
      id: `plan-demo-${Date.now()}`,
      tasks: [taskArchitect, taskProgrammer, taskAuditor],
      stages: [
        { stageIndex: 0, taskIds: ['task-arch-001'] },
        { stageIndex: 1, taskIds: ['task-prog-001'] },
        { stageIndex: 2, taskIds: ['task-audit-001'] },
      ],
      createdAt: now,
    };
  }
}

// ─── Agent 响应 Mock 数据 ────────────────────────────────────────────────────────

/**
 * 构建演示用的 Agent 响应
 *
 * 每个 Agent 返回符合角色职责的结构化输出，模拟真实 LLM 决策。
 */
function buildAgentResponses() {
  return {
    architect: async (taskPrompt) => {
      // 模拟架构师分析耗时
      await delay(120);
      return {
        success: true,
        output: `# 架构师分析报告：agent-team 当前模块结构

## 现有模块概览

经过对 \`packages/core\` 的分析，当前架构如下：

### 核心模块（packages/core/src）
\`\`\`
src/
├── agent/           # Agent 生命周期管理
│   ├── agent-manager.ts     # 生命周期管理器
│   ├── agent-factory.ts     # Pi 实例创建工厂
│   ├── agent-loader.ts      # 文件系统懒加载
│   └── agent-registry.ts   # 内存注册表
├── orchestration/   # 编排引擎（核心）
│   ├── orchestrator.ts      # 主编排器
│   ├── planner.ts           # 任务拆解 (LLM + 规则引擎)
│   ├── scheduler.ts         # 多阶段调度
│   ├── task-runner.ts       # 单任务执行
│   ├── result-aggregator.ts # 结果聚合
│   └── event-bus.ts         # 事件总线
├── module/          # 模块知识管理
├── session/         # 会话管理
├── auth/            # 鉴权
├── governance/      # 权限治理
├── user-auth/       # 用户认证
└── types/           # 共享类型定义
\`\`\`

## 架构评估

**优点：**
1. 职责划分清晰（agent、orchestration、module 各司其职）
2. EventBus 解耦事件通知，支持可观测性扩展
3. Planner 支持 LLM + 规则引擎双路径（降级健壮）

**潜在问题：**
1. \`orchestration/\` 模块承担过多职责（5个文件，近 1500 行）
2. Agent 间通信机制缺失（目前只有 spawn + 等待，无法双向对话）
3. 缺少专门的 \`communication/\` 层处理 Agent 间消息路由
4. \`session/\` 与 \`agent/\` 耦合度偏高

## 建议重构方向

将 \`orchestration/\` 拆分为：
- \`planning/\`：任务拆解（Planner）
- \`scheduling/\`：调度执行（Scheduler + TaskRunner）
- \`communication/\`：Agent 间通信（新增）
- \`reporting/\`：结果聚合与报告（ResultAggregator）

_分析耗时：${120}ms_`,
        completedAt: Date.now(),
        durationMs: 120,
        sessionId: 'architect-session-demo-001',
      };
    },

    programmer: async (taskPrompt) => {
      // 模拟程序员设计耗时（略长，因为需要思考）
      await delay(180);
      return {
        success: true,
        output: `# 程序员模块设计方案

> 基于架构师分析报告，提出以下新模块结构设计

## 1. 目录结构调整

### 当前结构问题
\`orchestration/\` 混杂了规划、调度、执行、通信、聚合五大职责，
违背了单一职责原则（SRP），建议按职责边界重新划分。

### 新目录结构
\`\`\`
src/
├── agent/                    # 不变：Agent 生命周期
├── planning/                 # 【新】任务规划层
│   ├── planner.ts            # 保留现有 Planner 逻辑
│   ├── plan-validator.ts     # 【新】计划合法性校验
│   └── index.ts
├── scheduling/               # 【新】调度执行层
│   ├── scheduler.ts          # 保留现有 Scheduler 逻辑
│   ├── task-runner.ts        # 保留现有 TaskRunner 逻辑
│   ├── concurrency-pool.ts   # 【新】并发池（抽离自 Scheduler）
│   └── index.ts
├── communication/            # 【新】Agent 间通信层
│   ├── agent-channel.ts      # Agent 消息通道
│   ├── delegate-tool.ts      # delegate_to_agent 工具实现
│   ├── message-queue.ts      # 消息队列（内存 → 可换 Redis）
│   └── index.ts
├── reporting/                # 【新】结果汇报层
│   ├── result-aggregator.ts  # 保留现有 ResultAggregator 逻辑
│   ├── report-formatter.ts   # 【新】格式化工具（md/json/text）
│   └── index.ts
├── orchestration/            # 保留：仅保留 Orchestrator 主类
│   ├── orchestrator.ts       # 简化：只做编排入口（plan→schedule→report）
│   └── event-bus.ts          # 保留：事件总线
├── module/                   # 不变：模块知识管理
├── session/                  # 不变：会话管理
├── types/                    # 不变：类型定义
│   └── communication.ts      # 【新】通信相关类型
└── index.ts                  # 更新导出
\`\`\`

## 2. 核心接口定义

### AgentChannel（communication/agent-channel.ts）
\`\`\`typescript
export interface AgentChannel {
  /** 向指定 Agent 发送任务 */
  delegate(targetAgentId: string, task: string, context?: DelegateContext): Promise<DelegateResult>;

  /** 广播消息给所有 Agent */
  broadcast(message: string, filter?: AgentFilter): Promise<void>;
}

export interface DelegateContext {
  /** 调用方 Agent ID */
  readonly sourceAgentId: string;
  /** 关联的任务 ID */
  readonly taskId?: string;
  /** 超时时间（ms） */
  readonly timeoutMs?: number;
}

export interface DelegateResult {
  readonly success: boolean;
  readonly output: string;
  readonly agentId: string;
  readonly durationMs: number;
}
\`\`\`

### PlanValidator（planning/plan-validator.ts）
\`\`\`typescript
export interface PlanValidationResult {
  readonly valid: boolean;
  readonly errors: string[];
  readonly warnings: string[];
}

export class PlanValidator {
  validate(plan: ExecutionPlan): PlanValidationResult {
    // 检查循环依赖、Agent 存在性、任务完整性
  }
}
\`\`\`

## 3. 迁移策略

**阶段一**（向后兼容，不破坏现有 API）：
1. 创建新目录结构，将现有文件复制过去
2. 在 \`orchestration/\` 保留原文件为 re-export（兼容旧 import 路径）
3. 新增 \`communication/\` 层

**阶段二**（可选，下个版本）：
1. 更新所有内部 import 路径指向新目录
2. 移除 \`orchestration/\` 中的 re-export 兼容层
3. 更新文档

_设计耗时：${180}ms_`,
        completedAt: Date.now(),
        durationMs: 180,
        sessionId: 'programmer-session-demo-001',
      };
    },

    auditor: async (taskPrompt) => {
      // 模拟评审官审查耗时
      await delay(90);
      return {
        success: true,
        output: `# 评审官审查报告

## 审查对象
程序员提交的"新模块结构设计方案"

## 总体评价

**评级：✅ 通过（建议采纳）**

设计方案符合以下工程原则：
- ✅ 单一职责原则（SRP）：每个模块职责明确
- ✅ 开闭原则（OCP）：通信层接口化，便于扩展
- ✅ 迪米特法则：通过 AgentChannel 隔离 Agent 间直接依赖
- ✅ YAGNI：未过度设计，只新增必要的 communication 层

## 详细审查意见

### 亮点
1. **communication 层独立** — 将 Agent 间通信从编排层分离，允许未来无缝替换消息队列实现（内存 → Redis → NATS）
2. **plan-validator 的引入** — 在执行前校验计划合法性，能提前发现循环依赖等问题
3. **向后兼容迁移策略** — 分两阶段迁移，不破坏现有 API

### 改进建议

#### 高优先级
1. **DelegateResult 缺少错误详情**
   - 当前：\`{ success, output, agentId, durationMs }\`
   - 建议：追加 \`error?: string\` 字段，与 TaskResult 保持一致

2. **MessageQueue 接口需要幂等性**
   - 建议在 \`message-queue.ts\` 接口上加 \`messageId\` 字段，防止重复消费

#### 低优先级
3. \`reporting/report-formatter.ts\` 功能已由 \`result-aggregator.ts\` 部分覆盖，
   建议确认职责边界，避免功能重叠

4. \`concurrency-pool.ts\` 抽离有意义，但内容较少，
   可以先以私有方法实现，等规模增大后再提取为独立文件

### 风险提示
- \`orchestration/\` 保留 re-export 兼容层会产生维护负担，建议设定明确的废弃时间节点（如 v0.2.0 移除）

## 结论

**建议采纳方案，优先落地高优先级改进建议（DelegateResult 补充 error 字段 + MessageQueue 幂等性）。**

_审查耗时：${90}ms_`,
        completedAt: Date.now(),
        durationMs: 90,
        sessionId: 'auditor-session-demo-001',
      };
    },
  };
}

// ─── 辅助工具 ───────────────────────────────────────────────────────────────────

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ─── 事件日志收集器 ────────────────────────────────────────────────────────────

class EventLogger {
  constructor() {
    this.events = [];
    this.timings = {};
    this.stageTimings = {};
    this._planStart = null;
  }

  /** 绑定到 EventBus */
  attach(eventBus) {
    eventBus.on('plan:created', (e) => {
      this._planStart = Date.now();
      this.events.push({ type: 'plan:created', at: Date.now(), planId: e.plan.id, taskCount: e.plan.tasks.length });
      console.log(`\n${c('cyan', '📋')} 计划创建：${c('bold', e.plan.id)} | 任务数: ${e.plan.tasks.length} | 阶段数: ${e.plan.stages.length}`);
    });

    eventBus.on('task:started', (e) => {
      this.timings[e.taskId] = { start: Date.now() };
      const agentLabel = this._agentLabel(e.agentId);
      console.log(`  ${c('yellow', '▶')} [${timestamp()}] 任务开始 ${c('dim', e.taskId)} → ${agentLabel}`);
      this.events.push({ type: 'task:started', at: Date.now(), taskId: e.taskId, agentId: e.agentId });
    });

    eventBus.on('task:completed', (e) => {
      const timing = this.timings[e.taskId];
      const elapsed = timing ? Date.now() - timing.start : 0;
      console.log(`  ${c('green', '✓')} [${timestamp()}] 任务完成 ${c('dim', e.taskId)} | 耗时: ${c('bold', fmtMs(elapsed))}`);
      this.events.push({ type: 'task:completed', at: Date.now(), taskId: e.taskId, durationMs: elapsed });
    });

    eventBus.on('task:failed', (e) => {
      console.log(`  ${c('red', '✗')} [${timestamp()}] 任务失败 ${c('dim', e.taskId)} | 错误: ${e.error}`);
      this.events.push({ type: 'task:failed', at: Date.now(), taskId: e.taskId, error: e.error });
    });

    eventBus.on('stage:completed', (e) => {
      if (!this.stageTimings[e.stageIndex]) {
        this.stageTimings[e.stageIndex] = { completedAt: Date.now() };
      }
      console.log(`  ${c('blue', '⬛')} [${timestamp()}] Stage ${e.stageIndex} 完成`);
      this.events.push({ type: 'stage:completed', at: Date.now(), stageIndex: e.stageIndex });
    });

    eventBus.on('plan:completed', (e) => {
      const totalMs = this._planStart ? Date.now() - this._planStart : 0;
      console.log(`\n${c('green', '🎉')} 计划执行完成！总耗时: ${c('bold', fmtMs(totalMs))}`);
      this.events.push({ type: 'plan:completed', at: Date.now(), planId: e.planId, totalMs });
    });
  }

  _agentLabel(agentId) {
    const labels = {
      architect:  c('magenta', '🏗  架构师'),
      programmer: c('blue',    '💻 程序员'),
      auditor:    c('yellow',  '🔍 评审官'),
      secretary:  c('cyan',    '📋 秘书'),
      hr:         c('gray',    '👤 HR'),
    };
    return labels[agentId] ?? c('white', agentId);
  }

  /** 生成性能摘要 */
  getMetrics() {
    const taskEvents = this.events.filter(e => e.type === 'task:completed');
    const stageEvents = this.events.filter(e => e.type === 'stage:completed');
    const planDone = this.events.find(e => e.type === 'plan:completed');

    return {
      totalDurationMs: planDone?.totalMs ?? 0,
      taskCount: taskEvents.length,
      stageCount: stageEvents.length,
      taskDurations: Object.fromEntries(
        taskEvents.map(e => [e.taskId, e.durationMs])
      ),
      eventCount: this.events.length,
    };
  }
}

// ─── 主演示逻辑 ────────────────────────────────────────────────────────────────

async function runDemo() {
  console.log('\n');
  box('多 Agent 工作流演示', [
    '场景：为 agent-team 项目设计新的模块结构',
    '',
    '流程：秘书接收需求 → Planner 拆解',
    '  → 架构师分析 → 程序员设计 → 评审官审查',
    '  → ResultAggregator 汇总 → 输出最终方案',
    '',
    '模式：串行三阶段（依赖关系驱动）',
    '技术：Mock 数据（无需真实 LLM API）',
  ]);
  console.log('');

  // ── 1. 初始化组件 ──────────────────────────────────────────────────────────

  console.log(c('bold', hr('═')));
  console.log(c('bold', ' 步骤 1：初始化 Orchestrator 组件'));
  console.log(c('bold', hr('═')));

  const eventBus = new SimpleEventBus();
  const agentManager = new MockAgentManager(buildAgentResponses());
  const moduleManager = new MockModuleManager();
  const eventLogger = new EventLogger();

  // 绑定事件日志
  eventLogger.attach(eventBus);

  // 构建 Orchestrator 配置
  const config = {
    workspacePath: 'C:/Users/User/.openclaw/projects/agent-team',
    projectPath:   'C:/Users/User/.openclaw/projects/agent-team',
    taskTimeoutMs: 30000,
    maxConcurrency: 3,
    maxRetries: 0,
  };

  // 注入 MockPlanner（演示用固定计划）
  const mockPlanner = new MockPlanner();

  const orchestrator = new Orchestrator({
    config,
    agentManager,
    moduleManager,
    eventBus,
    planner: mockPlanner,
    // Scheduler 和 ResultAggregator 使用真实实现
  });

  console.log(`  ${c('green', '✓')} EventBus 初始化完成`);
  console.log(`  ${c('green', '✓')} AgentManager (Mock) 初始化完成 — 5 个 Agent 就绪`);
  console.log(`  ${c('green', '✓')} Orchestrator 初始化完成`);
  console.log(`  ${c('green', '✓')} 事件日志收集器已绑定`);

  // ── 2. 秘书接收需求，发起编排 ─────────────────────────────────────────────

  console.log('');
  console.log(c('bold', hr('═')));
  console.log(c('bold', ' 步骤 2：秘书接收用户需求'));
  console.log(c('bold', hr('═')));

  const userRequest = '为 agent-team 项目设计一个新的模块结构，需要考虑当前架构问题并提出改进方案，最后进行设计评审';

  console.log('');
  console.log(`  ${c('cyan', '📨')} 用户需求：`);
  console.log(`  ${c('dim', '"')}${c('white', userRequest)}${c('dim', '"')}`);
  console.log('');
  console.log(`  ${c('cyan', '📋')} 秘书将请求转交 Planner 进行任务拆解...`);

  // ── 3. 执行完整工作流 ──────────────────────────────────────────────────────

  console.log('');
  console.log(c('bold', hr('═')));
  console.log(c('bold', ' 步骤 3：Orchestrator 执行完整工作流'));
  console.log(c('bold', hr('═')));

  const globalStart = Date.now();
  let result;

  try {
    result = await orchestrator.execute(userRequest);
  } catch (err) {
    console.error(`\n${c('red', '❌ 执行失败：')} ${err.message}`);
    console.error(err.stack);
    process.exit(1);
  }

  const totalDurationMs = Date.now() - globalStart;

  // ── 4. 输出执行结果 ────────────────────────────────────────────────────────

  console.log('');
  console.log(c('bold', hr('═')));
  console.log(c('bold', ' 步骤 4：ResultAggregator 汇总结果'));
  console.log(c('bold', hr('═')));
  console.log('');

  // 显示聚合摘要
  if (result.summary) {
    console.log(c('cyan', '📊 执行摘要：'));
    console.log(`  ${result.summary}`);
    console.log('');
  }

  // 显示各任务结果详情
  const agentNames = {
    'task-arch-001':  '🏗  架构师',
    'task-prog-001':  '💻 程序员',
    'task-audit-001': '🔍 评审官',
  };

  if (result.taskResults && result.taskResults.length > 0) {
    console.log(c('cyan', '📝 各 Agent 输出摘要：'));
    console.log('');

    // 从计划中获取任务信息
    const taskMap = new Map(result.plan.tasks.map(t => [t.id, t]));

    result.taskResults.forEach((taskResult, idx) => {
      const task = result.plan.tasks[idx];
      const agentLabel = task ? agentNames[task.id] ?? task.agentId : `任务 ${idx + 1}`;
      const status = taskResult.success ? c('green', '✓') : c('red', '✗');

      console.log(`  ${status} ${c('bold', agentLabel)}`);
      if (taskResult.durationMs !== undefined) {
        console.log(`     耗时: ${fmtMs(taskResult.durationMs)}`);
      }

      // 只显示输出的前 3 行
      if (taskResult.output) {
        const lines = taskResult.output.split('\n').filter(l => l.trim()).slice(0, 3);
        lines.forEach(line => {
          console.log(`     ${c('dim', line.slice(0, 80))}`);
        });
        if (taskResult.output.split('\n').length > 3) {
          console.log(`     ${c('gray', '... (更多内容见完整输出)')}`);
        }
      }

      if (!taskResult.success && taskResult.error) {
        console.log(`     ${c('red', '错误：')}${taskResult.error}`);
      }

      console.log('');
    });
  }

  // ── 5. 性能指标 ────────────────────────────────────────────────────────────

  console.log(c('bold', hr('═')));
  console.log(c('bold', ' 步骤 5：性能指标报告'));
  console.log(c('bold', hr('═')));
  console.log('');

  const metrics = eventLogger.getMetrics();

  // 总体指标
  console.log(c('cyan', '⏱  总体性能：'));
  console.log(`  总耗时（含初始化）：    ${c('bold', fmtMs(totalDurationMs))}`);
  console.log(`  编排执行耗时：          ${c('bold', fmtMs(result.duration ?? metrics.totalDurationMs))}`);
  console.log(`  执行成功：              ${result.success ? c('green', '是') : c('red', '否')}`);
  console.log(`  任务总数：              ${metrics.taskCount}`);
  console.log(`  执行阶段数：            ${metrics.stageCount}`);
  console.log(`  总事件数：              ${metrics.eventCount}`);
  console.log('');

  // 各任务耗时
  if (result.taskResults && result.taskResults.length > 0) {
    console.log(c('cyan', '📊 各任务耗时：'));

    const taskLabels = ['架构师分析', '程序员设计', '评审官审查'];
    result.taskResults.forEach((tr, idx) => {
      const label = taskLabels[idx] ?? `任务 ${idx + 1}`;
      const ms = tr.durationMs ?? 0;
      const bar = '█'.repeat(Math.round(ms / 20)).padEnd(12, '░');
      const statusMark = tr.success ? c('green', '✓') : c('red', '✗');
      console.log(`  ${statusMark} ${label.padEnd(10)} ${c('dim', bar)} ${c('bold', fmtMs(ms))}`);
    });
    console.log('');
  }

  // 事件时间线
  console.log(c('cyan', '🕐 事件时间线：'));
  const refTime = eventLogger.events[0]?.at ?? Date.now();
  for (const evt of eventLogger.events) {
    const relMs = evt.at - refTime;
    const prefix = `  +${String(relMs).padStart(4, ' ')}ms`;
    const typeLabel = {
      'plan:created':    c('cyan',    '计划创建'),
      'task:started':    c('yellow',  '任务开始'),
      'task:completed':  c('green',   '任务完成'),
      'task:failed':     c('red',     '任务失败'),
      'stage:completed': c('blue',    '阶段完成'),
      'plan:completed':  c('green',   '计划完成'),
    }[evt.type] ?? evt.type;

    let detail = '';
    if (evt.taskId) detail = ` [${evt.taskId}]`;
    if (evt.agentId) detail += ` → ${evt.agentId}`;
    if (evt.stageIndex !== undefined) detail = ` [stage ${evt.stageIndex}]`;
    if (evt.planId) detail = ` [${evt.planId}]`;

    console.log(`${c('gray', prefix)}  ${typeLabel}${c('dim', detail)}`);
  }

  // ── 6. 最终方案输出 ────────────────────────────────────────────────────────

  console.log('');
  console.log(c('bold', hr('═')));
  console.log(c('bold', ' 步骤 6：秘书汇总最终方案'));
  console.log(c('bold', hr('═')));
  console.log('');
  console.log(c('cyan', '🗂  最终工作成果：'));
  console.log('');
  console.log(`  根据三位 Agent 的协作输出，最终方案如下：`);
  console.log('');
  console.log(`  ${c('magenta', '1. 架构师')} 完成了对 agent-team 当前模块结构的深度分析`);
  console.log(`     → 识别出 orchestration/ 职责过重、缺少通信层等核心问题`);
  console.log('');
  console.log(`  ${c('blue', '2. 程序员')} 提出了新的模块重构方案`);
  console.log(`     → 将 orchestration/ 拆分为 planning/ scheduling/ communication/ reporting/`);
  console.log(`     → 设计了 AgentChannel 接口 + 两阶段迁移策略（向后兼容）`);
  console.log('');
  console.log(`  ${c('yellow', '3. 评审官')} 审查并验证了设计方案的合理性`);
  console.log(`     → 评级：✅ 通过（建议采纳）`);
  console.log(`     → 提出 DelegateResult 补充 error 字段等两项高优先级改进`);
  console.log('');

  // ── 7. 最终状态 ────────────────────────────────────────────────────────────

  console.log(hr('─'));
  console.log('');

  if (result.success) {
    console.log(c('green', c('bold', '✅ 演示完成！多 Agent 工作流全程跑通。')));
  } else {
    console.log(c('yellow', c('bold', '⚠️  演示完成，但有任务失败。')));
  }

  console.log('');
  console.log(c('dim', `  总耗时：${fmtMs(totalDurationMs)}  |  任务：${result.taskResults?.length ?? 0} 个  |  成功：${result.success ? '是' : '否'}`));
  console.log('');

  return {
    success: result.success,
    totalDurationMs,
    taskCount: result.taskResults?.length ?? 0,
    result,
    metrics,
  };
}

// ─── 入口 ───────────────────────────────────────────────────────────────────────

runDemo()
  .then((summary) => {
    // 退出码：0 = 成功，1 = 失败
    process.exit(summary.success ? 0 : 1);
  })
  .catch((err) => {
    console.error('\n');
    console.error(c('red', c('bold', '💥 演示脚本未捕获错误：')));
    console.error(err.message);
    console.error('');
    console.error(c('dim', err.stack));
    process.exit(2);
  });
