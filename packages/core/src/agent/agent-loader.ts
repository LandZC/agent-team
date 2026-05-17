/**
 * Agent 定义加载器
 *
 * 从文件系统加载 Agent 定义（SOUL.md / IDENTITY.md / skills / memory）。
 * 将文件系统结构映射为 AgentDefinition 对象。
 */

import { join } from 'node:path';
import type { AgentDefinition, AgentMemory, AgentRole, SkillDefinition } from '../types/agent.js';
import {
  readTextFile,
  fileExists,
  listDirectories,
  listFiles,
} from '../utils/file-utils.js';
import { createLogger } from '../utils/logger.js';
import { toQualifiedId } from '../utils/model-manager.js';

/** Agent 加载选项 */
export interface AgentLoadOptions {
  /** 是否加载技能（默认 true） */
  readonly loadSkills?: boolean;

  /** 是否加载记忆 */
  readonly loadMemory?: boolean;

  /** 记忆加载天数限制 */
  readonly memoryDaysLimit?: number;
}

/** 日期格式 YYYY-MM-DD.md 的正则 */
const DATE_FILE_REGEX = /^\d{4}-\d{2}-\d{2}\.md$/;

/**
 * 根据 agentId 和 IDENTITY.md 内容推断 agent 角色类型。
 * 按关键字匹配，可扩展为更精确的解析。
 */
function inferRole(agentId: string, identityContent: string): AgentRole {
  // 优先用 agentId 直接匹配，避免 IDENTITY.md 泥沙已有其他角色名称导致误匹
  const lId = agentId.toLowerCase();
  if (lId === 'secretary' || lId === '秘书') return 'secretary';
  if (lId === 'architect' || lId === '架构师') return 'architect';
  if (lId === 'hr') return 'hr';
  if (lId === 'auditor' || lId === '评审官') return 'auditor';
  if (lId === 'programmer' || lId === '程序员') return 'programmer';

  // 回退：从 IDENTITY.md 首行标题中提取角色（H1 heading 即定位）
  const headingLine = identityContent.split('\n').find((l) => l.startsWith('# ')) ?? '';
  const lower = headingLine.toLowerCase();
  if (lower.includes('secretary') || lower.includes('秘书')) return 'secretary';
  if (lower.includes('architect') || lower.includes('架构师')) return 'architect';
  if (lower.match(/\bhr\b/) || lower.includes('人力')) return 'hr';
  if (lower.includes('auditor') || lower.includes('评审')) return 'auditor';
  if (lower.includes('programmer') || lower.includes('程序员')) return 'programmer';

  return 'worker';
}

/**
 * 从 SOUL.md 首行 heading 提取 agent 显示名称。
 * 例如 "# SOUL.md — 秘书" → "秘书"
 */
function inferName(agentId: string, soulContent: string): string {
  // 匹配 "# xxx — <name>" 形式
  const dashMatch = soulContent.match(/^#\s+.+?[—\-]\s*(.+)$/m);
  if (dashMatch?.[1]) return dashMatch[1].trim();
  // 回退：去掉 "SOUL.md" 的首行标题
  const headingMatch = soulContent.match(/^#\s+(.+)$/m);
  if (headingMatch?.[1]) {
    return headingMatch[1].replace(/SOUL\.md\s*/i, '').replace(/^[-—\s]+/, '').trim() || agentId;
  }
  return agentId;
}

/**
 * Agent 定义加载器
 *
 * 从 <agentsDir>/<agent-id>/ 目录结构加载 Agent 定义：
 * - SOUL.md      → soul 字段
 * - IDENTITY.md  → identity 字段
 * - skills/      → skills 数组（可选）
 * - memory/      → memoryDir 字段（路径），按需加载内容
 */
export class AgentLoader {
  /** agents 根目录路径（workspace 目录，每个子目录是一个 agent） */
  private readonly agentsDir: string;
  private readonly logger = createLogger('AgentLoader');

  constructor(agentsDir: string) {
    this.agentsDir = agentsDir;
  }

  /**
   * 加载指定 Agent 的完整定义
   *
   * @param agentId - Agent 目录名（即 agent 的唯一 ID）
   * @param options - 加载选项
   * @throws 如果 SOUL.md 或 IDENTITY.md 不存在则抛出错误
   */
  async load(agentId: string, options?: AgentLoadOptions): Promise<AgentDefinition> {
    const agentDir = join(this.agentsDir, agentId);

    this.logger.debug(`Loading agent definition: ${agentId} from ${agentDir}`);

    // 1. 读取 SOUL.md（必须存在）
    const soulPath = join(agentDir, 'SOUL.md');
    if (!(await fileExists(soulPath))) {
      throw new Error(`SOUL.md not found for agent "${agentId}" at ${soulPath}`);
    }
    const soul = await readTextFile(soulPath);

    // 2. 读取 IDENTITY.md（必须存在）
    const identityPath = join(agentDir, 'IDENTITY.md');
    if (!(await fileExists(identityPath))) {
      throw new Error(`IDENTITY.md not found for agent "${agentId}" at ${identityPath}`);
    }
    const identity = await readTextFile(identityPath);

    // 3. 可选：加载技能列表（默认加载）
    const skills: SkillDefinition[] =
      options?.loadSkills !== false ? await this.loadSkills(agentId) : [];

    // 4. 推断元数据
    const role = inferRole(agentId, identity);
    const name = inferName(agentId, soul);

    // 5. memory 目录路径（不一定存在，但 AgentDefinition 需要这个字段）
    const memoryDir = join(agentDir, 'memory');

    // 6. 可选：读取 config.yaml 中的默认模型配置
    const defaultModel = await this.loadDefaultModel(agentId, agentDir);

    this.logger.info(`Agent loaded: ${agentId} (role=${role}, name=${name}, skills=${skills.length}${defaultModel ? `, model=${defaultModel}` : ''})`);

    return {
      id: agentId,
      role,
      name,
      soul,
      identity,
      skills,
      memoryDir,
      status: 'active',
      defaultModel,
    };
  }

  /**
   * 加载 Agent 的技能列表
   *
   * 扫描 <agentsDir>/<agentId>/skills/ 目录，读取每个子目录中的 SKILL.md 文件。
   * 如果 skills/ 目录不存在，返回空数组（不报错）。
   */
  async loadSkills(agentId: string): Promise<SkillDefinition[]> {
    const skillsDir = join(this.agentsDir, agentId, 'skills');

    if (!(await fileExists(skillsDir))) {
      this.logger.debug(`No skills directory for agent ${agentId}`);
      return [];
    }

    const skills: SkillDefinition[] = [];

    let skillDirNames: string[];
    try {
      skillDirNames = await listDirectories(skillsDir);
    } catch {
      this.logger.warn(`Failed to list skills directory for agent ${agentId}`);
      return [];
    }

    for (const skillDirName of skillDirNames) {
      const skillMdPath = join(skillsDir, skillDirName, 'SKILL.md');
      if (!(await fileExists(skillMdPath))) {
        this.logger.debug(`Skipping skill dir without SKILL.md: ${skillDirName}`);
        continue;
      }

      const content = await readTextFile(skillMdPath);

      // 从首行 heading 提取技能名称和描述
      const firstHeading = content.match(/^#\s+(.+)$/m);
      const rawTitle = firstHeading?.[1]?.trim() ?? skillDirName;
      const dashIdx = rawTitle.indexOf('—');
      const skillName = dashIdx > -1 ? rawTitle.slice(0, dashIdx).trim() : rawTitle;
      const description = dashIdx > -1 ? rawTitle.slice(dashIdx + 1).trim() : '';

      skills.push({ name: skillName, description, content });
    }

    this.logger.debug(`Loaded ${skills.length} skill(s) for agent ${agentId}`);
    return skills;
  }

  /**
   * 加载 Agent 的记忆（按日期文件）
   *
   * 读取 <agentsDir>/<agentId>/memory/ 下的 YYYY-MM-DD.md 文件，
   * 按日期降序排列（最新在前），可选限制天数。
   * 如果 memory/ 目录不存在，返回空数组。
   */
  async loadMemory(agentId: string, daysLimit?: number): Promise<AgentMemory[]> {
    const memoryDir = join(this.agentsDir, agentId, 'memory');

    if (!(await fileExists(memoryDir))) {
      this.logger.debug(`No memory directory for agent ${agentId}`);
      return [];
    }

    let files: string[];
    try {
      files = await listFiles(memoryDir, '.md');
    } catch {
      this.logger.warn(`Failed to list memory directory for agent ${agentId}`);
      return [];
    }

    // 筛选符合 YYYY-MM-DD.md 格式的文件，降序排列（最新在前）
    const dateFiles = files
      .filter((f) => DATE_FILE_REGEX.test(f))
      .sort()
      .reverse();

    const limitedFiles = daysLimit !== undefined ? dateFiles.slice(0, daysLimit) : dateFiles;

    const memories: AgentMemory[] = [];
    for (const fileName of limitedFiles) {
      const filePath = join(memoryDir, fileName);
      const content = await readTextFile(filePath);
      const date = fileName.replace(/\.md$/, '');
      memories.push({ date, content });
    }

    this.logger.debug(`Loaded ${memories.length} memory entry(ies) for agent ${agentId}`);
    return memories;
  }

  /**
   * 列出所有可用的 Agent ID
   *
   * 扫描 agentsDir 下的子目录，每个包含 SOUL.md 的子目录视为一个有效 agent。
   */
  async listAgentIds(): Promise<string[]> {
    let dirs: string[];
    try {
      dirs = await listDirectories(this.agentsDir);
    } catch {
      this.logger.warn(`Failed to list agents directory: ${this.agentsDir}`);
      return [];
    }

    const validAgents: string[] = [];
    for (const dir of dirs) {
      const soulPath = join(this.agentsDir, dir, 'SOUL.md');
      if (await fileExists(soulPath)) {
        validAgents.push(dir);
      }
    }

    this.logger.debug(`Found ${validAgents.length} agent(s) in ${this.agentsDir}`);
    return validAgents;
  }

  /**
   * 从 config.yaml 中读取 Agent 的默认模型配置
   *
   * config.yaml 格式：
   * ```yaml
   * model:
   *   provider: anthropic
   *   name: claude-sonnet-4-20250514
   * ```
   *
   * @param agentId - Agent ID
   * @param agentDir - Agent 目录路径
   * @returns qualified ID （provider/model-id），找不到则返回 undefined
   */
  private async loadDefaultModel(agentId: string, agentDir: string): Promise<string | undefined> {
    const configPath = join(agentDir, 'config.yaml');
    if (!(await fileExists(configPath))) {
      this.logger.debug(`No config.yaml for agent ${agentId}`);
      return undefined;
    }

    try {
      const content = await readTextFile(configPath);

      // 简单的 YAML 解析（不引入外部依赖，只读取 model.provider 和 model.name）
      const providerMatch = content.match(/^\s+provider:\s*([^\s#]+)/m);
      const nameMatch = content.match(/^\s+name:\s*([^\s#]+)/m);

      const provider = providerMatch?.[1]?.trim();
      const modelName = nameMatch?.[1]?.trim();

      if (provider && modelName) {
        const qualifiedId = toQualifiedId(provider, modelName);
        this.logger.debug(`Agent ${agentId} default model: ${qualifiedId}`);
        return qualifiedId;
      }

      // 如果只有 model.name 没有 provider，返回纯模型名（调用方需自行确定 provider）
      if (modelName) {
        this.logger.debug(`Agent ${agentId} has model name but no provider: ${modelName}`);
      }

      return undefined;
    } catch (err) {
      this.logger.warn(`Failed to parse config.yaml for agent ${agentId}: ${err instanceof Error ? err.message : String(err)}`);
      return undefined;
    }
  }

  /**
   * 加载最近 N 天的 memory，并拼接为单个字符串（便于注入到 system prompt）
   *
   * @param agentId - Agent ID
   * @param days - 最多加载最近多少天（默认 7）
   */
  async loadRecentMemory(agentId: string, days = 7): Promise<string> {
    const memories = await this.loadMemory(agentId, days);
    if (memories.length === 0) return '';

    return memories
      .map((m) => `## Memory ${m.date}\n\n${m.content}`)
      .join('\n\n---\n\n');
  }
}
