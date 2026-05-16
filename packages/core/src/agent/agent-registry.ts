/**
 * Agent 注册表（AgentRegistry）
 *
 * 启动时扫描 agents/ 目录，自动注册所有 Agent。
 * 提供按 ID、角色、能力关键词查询的接口。
 */

import type { AgentDefinition, AgentRole } from '../types/agent.js';
import { AgentLoader } from './agent-loader.js';
import { createLogger } from '../utils/logger.js';

/** 注册表中每个 Agent 的精简信息 */
export interface AgentRegistryEntry {
  /** Agent 唯一标识 */
  readonly id: string;

  /** Agent 显示名称 */
  readonly name: string;

  /** Agent 角色 */
  readonly role: AgentRole;

  /** Agent 能力关键词列表（从 SOUL.md / IDENTITY.md 提取） */
  readonly capabilities: ReadonlyArray<string>;

  /** 完整 Agent 定义（懒加载后填充） */
  readonly definition: AgentDefinition;
}

/**
 * 从 SOUL.md 和 IDENTITY.md 内容提取能力关键词
 *
 * 提取规则：
 * - 角色固有关键词（按 role 映射）
 * - 文件内容中出现的领域词汇
 */
function extractCapabilities(id: string, role: AgentRole, soul: string, identity: string): string[] {
  const capabilities: string[] = [];
  const combined = (soul + '\n' + identity).toLowerCase();

  // 角色固有能力
  const roleCapabilities: Record<AgentRole, string[]> = {
    programmer: ['coding', 'implementation', 'code', '编程', '代码', '实现', '开发'],
    architect: ['architecture', 'design', 'module', '架构', '设计', '模块'],
    hr: ['hr', 'recruit', 'agent-management', '招募', 'agent管理', '能力治理'],
    auditor: ['audit', 'review', 'quality', '审查', '代码审查', '质量'],
    secretary: ['scheduling', 'coordination', '调度', '协调', '秘书'],
    worker: ['general', '通用'],
  };

  const fixedCaps = roleCapabilities[role] ?? ['general'];
  capabilities.push(...fixedCaps);

  // 额外从内容中提取特征词
  const domainKeywords = [
    'testing', '测试',
    'performance', '性能',
    'refactor', '重构',
    'bug', 'fix', '修复',
    'deploy', '部署',
    'api',
    'database', '数据库',
    'frontend', '前端',
    'backend', '后端',
  ];

  for (const kw of domainKeywords) {
    if (combined.includes(kw) && !capabilities.includes(kw)) {
      capabilities.push(kw);
    }
  }

  return capabilities;
}

/**
 * Agent 注册表
 *
 * 职责：
 * - 启动时扫描 agents/ 目录，加载并注册所有有效 Agent
 * - 按 ID、角色、能力关键词查询
 * - 暴露注册表列表
 */
export class AgentRegistry {
  /** 内存注册表：agentId → AgentRegistryEntry */
  private readonly entries: Map<string, AgentRegistryEntry> = new Map();

  private readonly loader: AgentLoader;
  private readonly agentsDir: string;
  private readonly logger = createLogger('AgentRegistry');

  constructor(agentsDir: string) {
    this.agentsDir = agentsDir;
    this.loader = new AgentLoader(agentsDir);
  }

  /**
   * 扫描 agents/ 目录，自动注册所有有效 Agent
   *
   * 每个包含 SOUL.md 和 IDENTITY.md 的子目录视为一个有效 Agent。
   * 此方法应在系统启动时调用一次。
   */
  async scanAndRegister(): Promise<void> {
    const agentIds = await this.loader.listAgentIds();

    if (agentIds.length === 0) {
      this.logger.warn('No agents found in agents directory: ' + this.agentsDir);
      return;
    }

    const registered: string[] = [];

    for (const id of agentIds) {
      try {
        const definition = await this.loader.load(id, { loadSkills: false });
        const capabilities = extractCapabilities(id, definition.role, definition.soul, definition.identity);

        const entry: AgentRegistryEntry = {
          id,
          name: definition.name,
          role: definition.role,
          capabilities,
          definition,
        };

        this.entries.set(id, entry);
        registered.push(id);
        this.logger.debug(`Registered agent: ${id} (role=${definition.role}, capabilities=[${capabilities.slice(0, 3).join(', ')}...])`);
      } catch (err) {
        this.logger.warn(
          `Failed to register agent "${id}": ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    this.logger.info(`Registered agents: [${registered.join(', ')}]`);
  }

  /**
   * 按 ID 获取 Agent 注册信息
   */
  getAgent(id: string): AgentRegistryEntry | undefined {
    return this.entries.get(id);
  }

  /**
   * 按角色获取所有匹配的 Agent 注册信息
   */
  findByRole(role: AgentRole): AgentRegistryEntry[] {
    return Array.from(this.entries.values()).filter((e) => e.role === role);
  }

  /**
   * 按能力关键词查找 Agent（模糊匹配）
   *
   * @param keyword 能力关键词（不区分大小写）
   */
  findByCapability(keyword: string): AgentRegistryEntry[] {
    const lowerKw = keyword.toLowerCase();
    return Array.from(this.entries.values()).filter((e) =>
      e.capabilities.some((cap) => cap.toLowerCase().includes(lowerKw)),
    );
  }

  /**
   * 获取所有已注册 Agent 的列表
   */
  listAll(): AgentRegistryEntry[] {
    return Array.from(this.entries.values());
  }

  /**
   * 获取已注册的 Agent 数量
   */
  get size(): number {
    return this.entries.size;
  }
}
