/**
 * Agent 生命周期管理
 *
 * 管理 Agent 的注册、加载、查询、状态变更，以及 subagent 的派发执行。
 * 维护运行时的 Agent 注册表（内存缓存 + 文件系统懒加载）。
 */

import type { AgentDefinition, AgentRole, AgentStatus } from '../types/agent.js';
import type { AgentInstance } from './agent-factory.js';
import type { ModuleKnowledge } from '../types/module.js';
import type { TaskResult } from '../types/task.js';
import { AgentLoader } from './agent-loader.js';
import { AgentFactory } from './agent-factory.js';
import type { AgentFactoryConfig } from './agent-factory.js';
import { AgentRegistry } from './agent-registry.js';
import { createLogger } from '../utils/logger.js';

/** Agent Manager 配置 */
export interface AgentManagerConfig {
  /** agents 根目录路径（workspace 目录） */
  readonly workspacePath: string;

  /** 核心 Agent ID 列表（secretary、architect、hr 等，不受 HR 管辖） */
  readonly coreAgentIds: ReadonlyArray<string>;

  /** Agent 工厂配置（LLM 提供商/模型） */
  readonly factoryConfig: AgentFactoryConfig;
}

/** 运行中的 Agent 会话记录 */
export interface RunningSessionRecord {
  /** session 唯一 ID */
  readonly sessionId: string;

  /** Agent ID */
  readonly agentId: string;

  /** Pi Agent 实例句柄 */
  readonly instance: AgentInstance;

  /** 启动时间戳 */
  readonly startedAt: number;

  /** 关联任务描述（前 80 字符） */
  readonly taskSummary: string;
}

/**
 * Agent 生命周期管理器
 *
 * 职责：
 * - 按需从文件系统加载 Agent 定义（懒加载 + 内存缓存）
 * - 注册/注销 Agent（手动注册或自动扫描）
 * - 按 ID 或角色查询 Agent
 * - 管理 Agent 状态变更
 * - 派发（spawn）subagent，跟踪运行中的会话
 */
export class AgentManager {
  /** 内存注册表：agentId → AgentDefinition */
  private readonly agents: Map<string, AgentDefinition> = new Map();

  /** 运行中的会话：sessionId → RunningSessionRecord */
  private readonly runningSessions: Map<string, RunningSessionRecord> = new Map();

  private readonly config: AgentManagerConfig;
  private readonly loader: AgentLoader;
  private readonly factory: AgentFactory;
  private readonly registry: AgentRegistry;
  private readonly logger = createLogger('AgentManager');

  constructor(config: AgentManagerConfig) {
    this.config = config;
    this.loader = new AgentLoader(config.workspacePath);
    this.factory = new AgentFactory(config.factoryConfig);
    this.registry = new AgentRegistry(config.workspacePath);
  }

  /**
   * 初始化：扫描 agents 目录并注册所有 Agent
   *
   * 应在系统启动时 Orchestrator 初始化前调用。
   */
  async initialize(): Promise<void> {
    await this.registry.scanAndRegister();
    // 将注册表中的 Agent 定义同步到内存注册表
    for (const entry of this.registry.listAll()) {
      this.agents.set(entry.id, entry.definition);
    }
    this.logger.info(`AgentManager initialized with ${this.agents.size} agent(s)`);
  }

  /**
   * 获取底层 AgentRegistry 实例
   */
  getRegistry(): AgentRegistry {
    return this.registry;
  }

  // ─── Agent 注册表 ────────────────────────────────────────────────────────────

  /**
   * 注册一个 Agent 到内存注册表（已存在则覆盖）
   */
  async register(agent: AgentDefinition): Promise<void> {
    this.agents.set(agent.id, agent);
    this.logger.info(`Agent registered: ${agent.id} (role=${agent.role})`);
  }

  /**
   * 注销一个 Agent（不会终止正在运行的 subagent 实例）
   */
  async unregister(agentId: string): Promise<void> {
    const had = this.agents.delete(agentId);
    if (had) {
      this.logger.info(`Agent unregistered: ${agentId}`);
    } else {
      this.logger.warn(`Agent not found to unregister: ${agentId}`);
    }
  }

  /**
   * 按 ID 获取 Agent 定义（仅查内存注册表）
   */
  get(agentId: string): AgentDefinition | undefined {
    return this.agents.get(agentId);
  }

  /**
   * 按 ID 获取 Agent 定义，内存不存在则从文件系统加载并缓存
   *
   * @throws 如果文件系统中也不存在则抛出错误
   */
  async getDefinition(agentId: string): Promise<AgentDefinition> {
    const cached = this.agents.get(agentId);
    if (cached !== undefined) return cached;

    this.logger.debug(`Loading agent from filesystem: ${agentId}`);
    const definition = await this.loader.load(agentId, { loadSkills: true });
    this.agents.set(agentId, definition);
    return definition;
  }

  /**
   * 按角色获取 Agent 列表（仅查内存注册表）
   */
  getByRole(role: AgentRole): AgentDefinition[] {
    return Array.from(this.agents.values()).filter((a) => a.role === role);
  }

  /**
   * 获取所有已注册 Agent（仅内存注册表）
   */
  listAll(): AgentDefinition[] {
    return Array.from(this.agents.values());
  }

  /**
   * 列出所有 Agent 定义（扫描文件系统 + 内存合并）
   *
   * 适用于需要遍历全部 agent 的场景（HR 日采等）。
   */
  async listAgents(): Promise<AgentDefinition[]> {
    const allIds = await this.loader.listAgentIds();

    // 加载未在内存中的 agent
    for (const agentId of allIds) {
      if (!this.agents.has(agentId)) {
        try {
          const definition = await this.loader.load(agentId, { loadSkills: true });
          this.agents.set(agentId, definition);
        } catch (err) {
          this.logger.warn(
            `Failed to load agent ${agentId}: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }

    return Array.from(this.agents.values());
  }

  /**
   * 更新 Agent 状态
   */
  async updateStatus(agentId: string, status: AgentStatus): Promise<void> {
    const agent = this.agents.get(agentId);
    if (!agent) {
      this.logger.warn(`updateStatus: agent not found in registry: ${agentId}`);
      return;
    }
    agent.status = status;
    this.logger.info(`Agent status updated: ${agentId} → ${status}`);
  }

  /**
   * 判断是否为核心 Agent（secretary、architect、hr 等）
   */
  isCoreAgent(agentId: string): boolean {
    return this.config.coreAgentIds.includes(agentId);
  }

  // ─── Subagent 派发 ───────────────────────────────────────────────────────────

  /**
   * 创建并运行一个 subagent（核心调度方法）
   *
   * 执行流程：
   * 1. 加载 agent 定义（懒加载）
   * 2. 创建 Pi Agent 实例（注入能力上下文 + 内容上下文）
   * 3. 等待 agent 执行完成
   * 4. 返回 TaskResult
   *
   * @param agentId - 目标 Agent ID
   * @param moduleKnowledge - 模块知识三件套（内容上下文），null 表示无
   * @param task - 任务描述
   * @param modelOverride - 可选：Task 指定的模型 (qualified: provider/model-id)，优先级最高
   */
  async spawnSubagent(
    agentId: string,
    moduleKnowledge: ModuleKnowledge | null,
    task: string,
    modelOverride?: string,
  ): Promise<TaskResult> {
    // 1. 获取 agent 定义（懒加载）
    let definition: AgentDefinition;
    try {
      definition = await this.getDefinition(agentId);
    } catch (err) {
      const error = `Agent not found: ${agentId} — ${err instanceof Error ? err.message : String(err)}`;
      this.logger.error(error);
      return { success: false, output: '', error, completedAt: Date.now() };
    }

    const startedAt = Date.now();
    const taskSummary = task.slice(0, 80).replace(/\n/g, ' ');
    this.logger.info(`Spawning subagent: ${agentId} — "${taskSummary}..."`);

    // 2. 解析最终模型（优先级：Task 指定 > Agent 默认 > 系统当前）
    //    modelOverride = Task 级别， definition.defaultModel = Agent 默认
    const resolvedModelOverride = modelOverride ?? definition.defaultModel;

    // 3. 委托工厂运行（内部处理 Pi SDK 创建 + 等待 idle）
    //    使用 runSubagent 直接获取 TaskResult，减少中间状态复杂度
    const result = await this.factory.runSubagent(definition, moduleKnowledge, task, resolvedModelOverride);

    this.logger.info(
      `Subagent ${agentId} finished (success=${result.success}, session=${result.sessionId})`,
    );

    return {
      ...result,
      durationMs: Date.now() - startedAt,
      completedAt: Date.now(),
    };
  }

  // ─── 运行时会话管理 ───────────────────────────────────────────────────────────

  /**
   * 获取所有运行中的会话快照
   */
  getRunningInstances(): RunningSessionRecord[] {
    return Array.from(this.runningSessions.values());
  }

  /**
   * 中止指定 session（如果正在跟踪）
   *
   * 注意：spawnSubagent 使用同步阻塞方式运行，不会主动将会话加入 runningSessions。
   * 本方法供并发/异步派发场景使用，调用方需手动通过 registerRunningSession 注册。
   *
   * @param sessionId - 要中止的实例 sessionId
   */
  async abortInstance(sessionId: string): Promise<void> {
    const record = this.runningSessions.get(sessionId);
    if (!record) {
      this.logger.warn(`abortInstance: session not found: ${sessionId}`);
      return;
    }

    this.logger.info(`Aborting session: ${sessionId} (agent=${record.agentId})`);
    this.runningSessions.delete(sessionId);
  }

  /**
   * 注册一个运行中的会话（供并发派发场景使用）
   */
  registerRunningSession(record: RunningSessionRecord): void {
    this.runningSessions.set(record.sessionId, record);
    this.logger.debug(`Registered running session: ${record.sessionId}`);
  }

  /**
   * 取消注册一个会话（完成或中止后清理）
   */
  unregisterRunningSession(sessionId: string): void {
    this.runningSessions.delete(sessionId);
    this.logger.debug(`Unregistered running session: ${sessionId}`);
  }
}
