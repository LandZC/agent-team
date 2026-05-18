/**
 * agentic-os 应用工厂
 *
 * 提供 createAgenticOs() 工厂函数，组装核心组件并返回统一的应用实例。
 * CLI 和其他入口通过此函数初始化系统。
 */

import { AgentManager } from './agent/agent-manager.js';
import { ModuleManager } from './module/module-manager.js';
import { Orchestrator } from './orchestration/orchestrator.js';
import { SessionStore } from './session/session-store.js';
import { SimpleEventBus } from './orchestration/event-bus.js';
import { AuthManager } from './auth/auth-manager.js';
import { join } from 'node:path';
import { createLogger } from './utils/logger.js';
import type { AgentManagerConfig } from './agent/agent-manager.js';
import type { OrchestratorConfig } from './orchestration/orchestrator.js';

// ─── API Key 自动配置 ────────────────────────────────────────────────────────
// 将 CLAW_DEEPSEEK_API_KEY 映射到 DEEPSEEK_API_KEY（如果后者未设置）
if (!process.env['DEEPSEEK_API_KEY'] && process.env['CLAW_DEEPSEEK_API_KEY']) {
  process.env['DEEPSEEK_API_KEY'] = process.env['CLAW_DEEPSEEK_API_KEY'];
}

const logger = createLogger('agentic-os');

// ─── 配置类型 ────────────────────────────────────────────────────────────────

/** createAgenticOs 的配置选项 */
export interface AgenticOsOptions {
  /** 项目根目录（工作区目录） */
  projectRoot: string;

  /** agents 目录路径（含 AGENTS.md / agent 子目录） */
  agentsDir: string;

  /** sessions 持久化目录路径 */
  sessionsDir: string;

  /** Agent 工厂配置（LLM 提供商、模型等） */
  agentConfig: {
    model: string;
    provider: string;
    maxTurns?: number;
    temperature?: number;
    thinkingLevel?: string;
  };

  /** 可选：核心 Agent ID 列表（默认：['secretary', 'architect', 'hr']） */
  coreAgentIds?: string[];

  /** 可选：单任务超时时间（毫秒，默认：300000 = 5 分钟） */
  taskTimeoutMs?: number;

  /** 可选：最大并发任务数（默认：5） */
  maxConcurrency?: number;

  /** 可选：用于 Planner 任务拆解的 LLM 配置（默认使用 agentConfig 的 provider + model） */
  llmPlanner?: {
    provider: string;
    model: string;
  };
}

/** createAgenticOs 返回的应用实例 */
export interface AgenticOsInstance {
  /** 编排引擎：接受用户请求，分解并执行 */
  orchestrator: Orchestrator;

  /** Agent 生命周期管理 */
  agentManager: AgentManager;

  /** Module 知识库管理 */
  moduleManager: ModuleManager;

  /** Session 持久化存储 */
  sessionStore: SessionStore;

  /** 外部服务认证管理 */
  authManager: AuthManager;
}

// ─── 工厂函数 ────────────────────────────────────────────────────────────────

/**
 * 初始化并返回 agentic-os 应用实例
 *
 * 示例：
 * ```typescript
 * const agenticOs = await createAgenticOs({
 *   projectRoot: process.cwd(),
 *   agentsDir: path.join(os.homedir(), '.agentic-os', 'agents'),
 *   sessionsDir: path.join(os.homedir(), '.agentic-os', 'sessions'),
 *   agentConfig: {
 *     model: 'gpt-4o-mini',
 *     provider: 'openai',
 *     maxTurns: 10,
 *   },
 * });
 *
 * const result = await agenticOs.orchestrator.execute('帮我分析 combat 模块的性能');
 * console.log(result.summary);
 * ```
 */
export async function createAgenticOs(options: AgenticOsOptions): Promise<AgenticOsInstance> {
  logger.info('Initializing agentic-os...');

  const {
    projectRoot,
    agentsDir,
    sessionsDir,
    agentConfig,
    coreAgentIds = ['secretary', 'architect', 'hr'],
    taskTimeoutMs = 300_000,
    maxConcurrency = 5,
  } = options;

  // 1. 构建 AgentManager 配置
  const agentManagerConfig: AgentManagerConfig = {
    workspacePath: agentsDir,
    coreAgentIds,
    factoryConfig: {
      defaultProvider: agentConfig.provider,
      defaultModel: agentConfig.model,
      projectPath: projectRoot,
      workspacePath: agentsDir,
      workingDirectory: projectRoot,
    },
  };

  // 2. 构建 Orchestrator 配置
  // LLM Planner 配置：优先用显式传入的 llmPlanner，否则用 agentConfig 中的 provider + model
  const resolvedLlmPlanner = options.llmPlanner ?? {
    provider: agentConfig.provider,
    model: agentConfig.model,
  };

  const orchestratorConfig: OrchestratorConfig = {
    workspacePath: agentsDir,
    projectPath: projectRoot,
    taskTimeoutMs,
    maxConcurrency,
    maxRetries: 1,
    llmPlanner: resolvedLlmPlanner,
  };

  // 3. 初始化各组件
  const agentManager = new AgentManager(agentManagerConfig);
  const moduleManager = new ModuleManager(projectRoot);
  const sessionStore = new SessionStore(sessionsDir);
  const eventBus = new SimpleEventBus();

  // 4a. 初始化 AgentRegistry（必须在 Orchestrator 之前完成）
  try {
    await agentManager.initialize();
    logger.info('Agent registry loaded');
  } catch (err) {
    logger.warn('Agent registry initialization skipped', {
      reason: err instanceof Error ? err.message : String(err),
    });
  }

  // 4b. 初始化 Module 索引（必须在 Orchestrator 使用之前完成）
  try {
    await moduleManager.initialize();
    logger.info('Module index loaded');
  } catch (err) {
    // 模块索引可能尚不存在（新项目），降级处理
    logger.warn('Module index initialization skipped', {
      reason: err instanceof Error ? err.message : String(err),
    });
  }

  // 5. 构建 AuthManager
  const authManager = new AuthManager({
    storePath: join(projectRoot, '.agentic-os', 'auth', 'credentials'),
    auditPath: join(projectRoot, '.agentic-os', 'auth', 'audit'),
  });

  // 6. 构建 Orchestrator
  const orchestrator = new Orchestrator({
    config: orchestratorConfig,
    agentManager,
    moduleManager,
    eventBus,
  });

  logger.info('agentic-os initialized successfully');

  return {
    orchestrator,
    agentManager,
    moduleManager,
    sessionStore,
    authManager,
  };
}
