/**
 * 任务拆解器（Planner）
 *
 * 将用户的自然语言需求拆解为结构化的执行计划（ExecutionPlan）。
 * 主路径：使用 LLM 理解用户意图，拆解为多子任务并分配给不同 Agent。
 * 降级路径：LLM 失败时回退到规则引擎。
 */

import { getModel, registerBuiltInApiProviders, completeSimple } from '@earendil-works/pi-ai';
import type { ExecutionPlan, TaskDefinition, TaskStage } from '../types/task.js';
import type { AgentManager } from '../agent/agent-manager.js';
import type { ModuleManager } from '../module/module-manager.js';
import type { AgentRegistry } from '../agent/agent-registry.js';
import { createLogger } from '../utils/logger.js';

// 注册内置 API providers（deepseek、anthropic 等）
registerBuiltInApiProviders();

const logger = createLogger('Planner');

// ─── LLM Planner 配置 ────────────────────────────────────────────────────────

/** Planner 构造函数配置（新接口） */
export interface PlannerConfig {
  /** AgentRegistry，用于列出可用 agent */
  registry: AgentRegistry;
  /** LLM provider，如 'deepseek' */
  provider: string;
  /** LLM model，如 'deepseek-v3' */
  model: string;
}

/** 拆解结果（兼容旧接口） */
export interface PlanResult {
  /** 拆解后的任务列表 */
  readonly tasks: ReadonlyArray<TaskDefinition>;

  /** 执行计划说明 */
  readonly planDescription: string;

  /** 是否需要用户确认 */
  readonly needsConfirmation: boolean;
}

// ─── LLM 输出 JSON 结构 ──────────────────────────────────────────────────────

interface LLMTaskItem {
  id: string;
  description: string;
  agentId: string;
  reason: string;
  dependsOn: string[];
}

interface LLMPlanResult {
  tasks: LLMTaskItem[];
  executionMode: 'parallel' | 'serial' | 'mixed';
}

// ─── 规则引擎（降级用） ───────────────────────────────────────────────────────

/** 识别串行意图的关键词 */
const SERIAL_KEYWORDS = [
  '先', '然后', '再', '之后', '接着', '最后',
  'then', 'after', 'next', 'finally', 'subsequently',
];

/**
 * 任务匹配规则：根据用户请求识别所需能力
 */
const CAPABILITY_RULES: ReadonlyArray<{
  readonly keywords: ReadonlyArray<string>;
  readonly capability: string;
  readonly description: string;
}> = [
  {
    keywords: ['code', '代码', '写', 'write', 'implement', '实现', 'develop', '开发', 'fix', '修复', 'bug'],
    capability: 'coding',
    description: '代码编写/修复',
  },
  {
    keywords: ['architect', '架构', 'design', '设计', 'module', '模块', 'structure', '结构'],
    capability: 'architecture',
    description: '架构设计/模块管理',
  },
  {
    keywords: ['hr', '招募', 'recruit', 'agent', '能力治理', 'hire'],
    capability: 'hr',
    description: 'Agent 管理/招募',
  },
  {
    keywords: ['audit', '审查', 'review', '评审', 'quality', '质量', 'check', '检查'],
    capability: 'audit',
    description: '代码审查/质量检查',
  },
];

// ─── LLM System Prompt ────────────────────────────────────────────────────────

function buildSystemPrompt(agentsText: string): string {
  return `你是一个任务拆解引擎。分析用户的请求，拆解为子任务并分配给合适的 Agent。

可用的 Agent：
${agentsText}

规则：
1. 简单任务直接分配一个 agent，不要过度拆解
2. 复杂任务才需要拆解为多个子任务
3. 代码编写任务分配给 programmer
4. 架构设计/模块管理分配给 architect
5. 代码审查分配给 auditor
6. Agent 管理分配给 hr
7. 无依赖的任务可以并行执行
8. 有依赖关系的任务必须串行

返回严格的 JSON 格式，不要包含其他文本。格式如下：
{
  "tasks": [
    {
      "id": "task-1",
      "description": "具体子任务描述",
      "agentId": "programmer",
      "reason": "为什么选这个 agent",
      "dependsOn": []
    }
  ],
  "executionMode": "parallel"
}

executionMode 可为 "parallel"（全部并行）、"serial"（全部串行）或 "mixed"（混合，通过 dependsOn 字段控制）。`;
}

// ─── Planner 类 ──────────────────────────────────────────────────────────────

/**
 * 任务拆解器
 *
 * 职责：
 * - LLM 分析用户请求，理解意图
 * - 拆解为原子子任务，分配给合适 Agent
 * - 确定任务间的依赖关系（串行/并行）
 * - 构建依赖图，输出 ExecutionPlan
 * - LLM 失败时降级为规则引擎
 */
export class Planner {
  private readonly agentManager: AgentManager;
  private readonly moduleManager: ModuleManager;
  private readonly registry: AgentRegistry | undefined;
  private readonly llmProvider: string | undefined;
  private readonly llmModel: string | undefined;

  /**
   * 兼容旧接口（agentManager + moduleManager）
   */
  constructor(agentManager: AgentManager, moduleManager: ModuleManager);

  /**
   * 新接口：支持 LLM 驱动
   */
  constructor(config: PlannerConfig, moduleManager: ModuleManager);

  constructor(
    agentManagerOrConfig: AgentManager | PlannerConfig,
    moduleManager: ModuleManager,
  ) {
    this.moduleManager = moduleManager;

    if ('registry' in agentManagerOrConfig && 'provider' in agentManagerOrConfig) {
      // 新接口：PlannerConfig
      const config = agentManagerOrConfig as PlannerConfig;
      this.registry = config.registry;
      this.llmProvider = config.provider;
      this.llmModel = config.model;
      // 创建一个兼容旧接口的空 agentManager 引用（通过 registry 代替）
      this.agentManager = null as unknown as AgentManager;
    } else {
      // 旧接口：AgentManager
      const agentManager = agentManagerOrConfig as AgentManager;
      this.agentManager = agentManager;
      this.registry = agentManager.getRegistry?.();
      this.llmProvider = undefined;
      this.llmModel = undefined;
    }
  }

  // ─── 核心方法 ──────────────────────────────────────────────────────────────

  /**
   * 将自然语言需求拆解为执行计划（ExecutionPlan）
   *
   * 主路径：LLM 驱动
   * 降级路径：规则引擎
   *
   * @param userRequest 用户需求文本
   * @param projectPath 目标项目路径（可选）
   */
  async createPlan(userRequest: string, projectPath?: string): Promise<ExecutionPlan> {
    logger.info(`Creating plan for request: "${userRequest.slice(0, 80)}..."`);

    // 1. 尝试 LLM 驱动拆解
    if (this.registry && this.llmProvider && this.llmModel) {
      try {
        const plan = await this.createPlanWithLLM(userRequest);
        if (plan) {
          logger.info(`[Planner] LLM analysis: ${plan.tasks.length} task(s), mode=${plan.stages.length} stage(s)`);
          return plan;
        }
      } catch (err) {
        logger.warn(
          `[Planner] LLM planning failed, falling back to rule engine: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    // 2. 降级：规则引擎
    logger.info('[Planner] Using rule-based planning');
    return this.createPlanWithRules(userRequest, projectPath);
  }

  // ─── LLM 驱动拆解 ─────────────────────────────────────────────────────────

  /**
   * 使用 LLM 拆解任务，返回 ExecutionPlan 或 null（失败时）
   */
  private async createPlanWithLLM(userRequest: string): Promise<ExecutionPlan | null> {
    if (!this.registry || !this.llmProvider || !this.llmModel) {
      return null;
    }

    const allAgents = this.registry.listAll();
    if (allAgents.length === 0) {
      logger.warn('[Planner] No agents in registry, skipping LLM planning');
      return null;
    }

    // 构建 Agent 描述文本
    const agentsText = allAgents
      .map((a) => `- id: ${a.id}, name: ${a.name}, role: ${a.role}, capabilities: [${a.capabilities.slice(0, 5).join(', ')}]`)
      .join('\n');

    const systemPrompt = buildSystemPrompt(agentsText);

    // 调用 LLM
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const model = (getModel as any)(this.llmProvider, this.llmModel);
    if (!model) {
      logger.warn(`[Planner] Model not found: ${this.llmProvider}/${this.llmModel}`);
      return null;
    }

    logger.info(`[Planner] Calling LLM: ${this.llmProvider}/${this.llmModel}`);

    const response = await completeSimple(model, {
      systemPrompt,
      messages: [
        {
          role: 'user' as const,
          content: [{ type: 'text' as const, text: userRequest }],
          timestamp: Date.now(),
        },
      ],
    });

    // 提取文本内容
    const textContent = response.content.find((c) => c.type === 'text');
    if (!textContent || textContent.type !== 'text') {
      logger.warn('[Planner] LLM returned no text content');
      return null;
    }

    const rawText = textContent.text.trim();
    logger.debug(`[Planner] LLM raw response: ${rawText.slice(0, 200)}`);

    // 解析 JSON
    let llmResult: LLMPlanResult;
    try {
      // 提取 JSON（防止 LLM 在 JSON 前后输出多余文本）
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('No JSON found in LLM response');
      }
      llmResult = JSON.parse(jsonMatch[0]) as LLMPlanResult;
    } catch (err) {
      logger.warn(`[Planner] Failed to parse LLM JSON: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }

    if (!Array.isArray(llmResult.tasks) || llmResult.tasks.length === 0) {
      logger.warn('[Planner] LLM returned empty tasks array');
      return null;
    }

    // 验证所有 agentId 在 registry 中存在；不存在则降级到规则引擎
    const agentIds = new Set(allAgents.map((a) => a.id));
    for (const t of llmResult.tasks) {
      if (!agentIds.has(t.agentId)) {
        logger.warn(`[Planner] LLM assigned unknown agentId: ${t.agentId}, falling back`);
        return null;
      }
    }

    // 构建 TaskDefinition 列表
    const now = Date.now();
    const taskIdMap = new Map<string, string>(); // llm task id → real task id
    const tasks: TaskDefinition[] = llmResult.tasks.map((item) => {
      const realId = this.generateTaskId();
      taskIdMap.set(item.id, realId);
      return {
        id: realId,
        description: item.description,
        agentId: item.agentId,
        moduleContext: [],
        dependencies: [], // 先放空，下一步填充
        priority: 'normal',
        createdAt: now,
      };
    });

    // 填充 dependencies（将 LLM task id 转换为 real task id）
    const tasksWithDeps: TaskDefinition[] = tasks.map((task, i) => {
      const llmItem = llmResult.tasks[i]!;
      const realDeps = (llmItem.dependsOn ?? [])
        .map((depId) => taskIdMap.get(depId))
        .filter((id): id is string => id !== undefined);
      return { ...task, dependencies: realDeps };
    });

    // 构建依赖图
    const stages = this.buildDependencyGraph(tasksWithDeps);

    // 日志输出
    const agentNames = [...new Set(tasksWithDeps.map((t) => t.agentId))];
    if (tasksWithDeps.length === 1) {
      logger.info(`[Planner] LLM analysis: 1 task, assigned to ${agentNames[0]}`);
    } else {
      const modeLabel = llmResult.executionMode === 'parallel' ? 'parallel'
        : llmResult.executionMode === 'serial' ? 'serial'
        : 'mixed';
      logger.info(
        `[Planner] LLM analysis: ${tasksWithDeps.length} tasks, agents: [${agentNames.join(', ')}], mode: ${modeLabel}`,
      );
    }

    const plan: ExecutionPlan = {
      id: this.generatePlanId(),
      tasks: tasksWithDeps,
      stages,
      createdAt: now,
    };

    return plan;
  }

  // ─── 规则引擎（降级） ─────────────────────────────────────────────────────

  /**
   * 使用规则引擎创建计划（降级路径）
   */
  private async createPlanWithRules(userRequest: string, projectPath?: string): Promise<ExecutionPlan> {
    // 1. 识别涉及的模块
    const moduleIds = await this.identifyModules(userRequest);
    logger.info(`Identified modules: [${moduleIds.join(', ')}]`);

    // 2. 识别需要的 agent
    const agentIds = await this.identifyRequiredAgents(userRequest);
    logger.info(`Identified agents: [${agentIds.join(', ')}]`);

    // 3. 判断串行还是并行
    const isSerial = this.detectSerialIntent(userRequest);
    logger.info(`Execution mode: ${isSerial ? 'serial' : 'parallel'}`);

    // 4. 构建任务列表
    const tasks = this.buildTasks(userRequest, moduleIds, agentIds, isSerial);

    // 5. 构建依赖图和阶段划分
    const stages = this.buildDependencyGraph(tasks);

    const plan: ExecutionPlan = {
      id: this.generatePlanId(),
      tasks,
      stages,
      createdAt: Date.now(),
    };

    logger.info(
      `Plan created: id=${plan.id}, tasks=${tasks.length}, stages=${stages.length}`,
    );

    return plan;
  }

  /**
   * 分析需求，识别涉及的模块（规则版：从已注册模块名关键词匹配）
   *
   * 当没有已注册模块时，返回空数组（单任务退化场景）。
   *
   * @param request 用户需求文本
   */
  async identifyModules(request: string): Promise<string[]> {
    const allModules = this.moduleManager.listModules();
    if (allModules.length === 0) {
      logger.debug('No modules registered, skipping module identification');
      return [];
    }

    const lowerRequest = request.toLowerCase();
    const matched: string[] = [];

    for (const entry of allModules) {
      // 按模块名或关键词匹配
      const name = entry.name.toLowerCase();
      const desc = entry.description.toLowerCase();

      if (lowerRequest.includes(name) || lowerRequest.includes(desc)) {
        matched.push(entry.relativePath);
      }
    }

    // 如果没有明确匹配到模块，默认使用根模块（.）
    if (matched.length === 0 && allModules.length > 0) {
      const root = allModules.find((m) => m.relativePath === '.');
      if (root !== undefined) {
        matched.push('.');
      }
    }

    return matched;
  }

  /**
   * 分析需求，识别需要的 agent（基于能力匹配）
   *
   * 匹配逻辑：
   * 1. 检查请求关键词，匹配能力规则
   * 2. 从注册表找到匹配的 Agent
   * 3. 降级：默认使用 programmer
   *
   * @param request 用户需求文本
   */
  async identifyRequiredAgents(request: string): Promise<string[]> {
    if (!this.registry || this.registry.size === 0) {
      logger.warn('No agents registered, tasks will use placeholder agentId "worker"');
      return ['worker'];
    }

    const lowerRequest = request.toLowerCase();

    // 按能力规则匹配
    for (const rule of CAPABILITY_RULES) {
      const matched = rule.keywords.some((kw) => lowerRequest.includes(kw));
      if (matched) {
        const agents = this.registry.findByCapability(rule.capability);
        if (agents.length > 0) {
          const agentId = agents[0]!.id;
          logger.info(`Assigned agent: ${agentId} (matched by capability: ${rule.capability})`);
          return [agentId];
        }
      }
    }

    // 默认：使用 programmer
    const programmers = this.registry.findByRole('programmer');
    if (programmers.length > 0) {
      const agentId = programmers[0]!.id;
      logger.info(`Assigned agent: ${agentId} (default fallback to programmer)`);
      return [agentId];
    }

    // 最终降级：使用任意已注册的 active agent
    const all = this.registry.listAll();
    if (all.length > 0) {
      logger.info(`Assigned agent: ${all[0]!.id} (last-resort fallback)`);
      return [all[0]!.id];
    }

    return ['worker'];
  }

  /**
   * 构建任务依赖图，输出 TaskStage 列表
   *
   * 算法：
   * - 并行模式：所有任务在同一 stage
   * - 串行模式：每个任务独占一个 stage，前后依赖
   *
   * @param tasks 任务定义列表
   */
  buildDependencyGraph(tasks: ReadonlyArray<TaskDefinition>): TaskStage[] {
    if (tasks.length === 0) return [];

    // 检查任务是否有显式依赖
    const hasExplicitDeps = tasks.some((t) => t.dependencies.length > 0);

    if (!hasExplicitDeps) {
      // 所有任务无依赖 → 全部并行（单 stage）
      return [
        {
          stageIndex: 0,
          taskIds: tasks.map((t) => t.id),
        },
      ];
    }

    // 有显式依赖 → 拓扑排序分组
    return this.topologicalSort(tasks);
  }

  /**
   * 旧接口兼容：plan() → createPlan() 的别名
   */
  async plan(userRequest: string, projectPath?: string): Promise<PlanResult> {
    const executionPlan = await this.createPlan(userRequest, projectPath);
    return {
      tasks: executionPlan.tasks,
      planDescription: `执行计划 ${executionPlan.id}：共 ${executionPlan.tasks.length} 个任务，${executionPlan.stages.length} 个阶段`,
      needsConfirmation: executionPlan.tasks.length > 3,
    };
  }

  /**
   * 匹配最合适的 Agent（按能力描述匹配）
   *
   * @param requiredCapability 所需能力描述
   */
  async matchAgent(requiredCapability: string): Promise<string | undefined> {
    const agents = await this.identifyRequiredAgents(requiredCapability);
    return agents[0];
  }

  // ─── 内部方法 ──────────────────────────────────────────────────────────────

  /**
   * 构建任务列表
   *
   * @param userRequest 用户需求
   * @param moduleIds 涉及的模块路径列表
   * @param agentIds 可用 agent ID 列表
   * @param isSerial 是否串行执行
   */
  private buildTasks(
    userRequest: string,
    moduleIds: string[],
    agentIds: string[],
    isSerial: boolean,
  ): TaskDefinition[] {
    const now = Date.now();

    // 无模块 → 生成单个任务
    if (moduleIds.length === 0) {
      const agentId = agentIds[0] ?? 'worker';
      return [
        {
          id: this.generateTaskId(),
          description: userRequest,
          agentId,
          moduleContext: [],
          dependencies: [],
          priority: 'normal',
          createdAt: now,
        },
      ];
    }

    // 有模块 → 每个模块对应一个任务
    const tasks: TaskDefinition[] = [];
    for (let i = 0; i < moduleIds.length; i++) {
      const modulePath = moduleIds[i]!;
      // 轮询分配 agent
      const agentId = agentIds[i % agentIds.length] ?? 'worker';

      const taskId = this.generateTaskId();
      // 串行：第 i 个任务依赖第 i-1 个
      const dependencies: string[] =
        isSerial && i > 0 ? [tasks[i - 1]!.id] : [];

      tasks.push({
        id: taskId,
        description: this.buildTaskDescription(userRequest, modulePath, i, moduleIds.length),
        agentId,
        modulePath,
        moduleContext: [modulePath],
        dependencies,
        priority: 'normal',
        createdAt: now,
      });
    }

    return tasks;
  }

  /**
   * 为单个任务生成描述文本
   */
  private buildTaskDescription(
    userRequest: string,
    modulePath: string,
    index: number,
    total: number,
  ): string {
    if (total === 1) {
      return userRequest;
    }
    return `[子任务 ${index + 1}/${total}] 针对模块 "${modulePath}"：${userRequest}`;
  }

  /**
   * 检测用户需求中是否含有串行执行的意图
   *
   * @param request 用户需求文本
   */
  private detectSerialIntent(request: string): boolean {
    const lower = request.toLowerCase();
    return SERIAL_KEYWORDS.some((kw) => lower.includes(kw));
  }

  /**
   * 对有依赖的任务列表进行拓扑排序，输出分阶段的 TaskStage
   *
   * 使用 Kahn 算法（BFS 拓扑排序），同一层的任务放入同一 stage。
   */
  private topologicalSort(tasks: ReadonlyArray<TaskDefinition>): TaskStage[] {
    // 构建 id → task 映射
    const taskMap = new Map<string, TaskDefinition>();
    for (const task of tasks) {
      taskMap.set(task.id, task);
    }

    // 计算每个任务的入度（有多少前置依赖）
    const inDegree = new Map<string, number>();
    for (const task of tasks) {
      if (!inDegree.has(task.id)) {
        inDegree.set(task.id, 0);
      }
      for (const depId of task.dependencies) {
        inDegree.set(task.id, (inDegree.get(task.id) ?? 0) + 1);
        // 确保依赖任务也在图中
        if (!inDegree.has(depId)) {
          inDegree.set(depId, 0);
        }
      }
    }

    const stages: TaskStage[] = [];
    let stageIndex = 0;
    const completed = new Set<string>();

    // BFS 按层次处理
    while (completed.size < tasks.length) {
      // 找出当前所有入度为 0（且未完成）的任务
      const currentStage: string[] = [];
      for (const task of tasks) {
        if (completed.has(task.id)) continue;
        const remainingDeps = task.dependencies.filter((d) => !completed.has(d));
        if (remainingDeps.length === 0) {
          currentStage.push(task.id);
        }
      }

      if (currentStage.length === 0) {
        // 存在循环依赖，强制加入所有剩余任务到当前阶段
        logger.warn('Circular dependency detected, forcing remaining tasks into one stage');
        const remaining = tasks
          .filter((t) => !completed.has(t.id))
          .map((t) => t.id);
        stages.push({ stageIndex, taskIds: remaining });
        break;
      }

      stages.push({ stageIndex, taskIds: currentStage });

      for (const id of currentStage) {
        completed.add(id);
      }
      stageIndex++;
    }

    return stages;
  }

  /**
   * 生成唯一的执行计划 ID
   */
  private generatePlanId(): string {
    return `plan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  /**
   * 生成唯一的任务 ID
   */
  private generateTaskId(): string {
    return `task-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
}
