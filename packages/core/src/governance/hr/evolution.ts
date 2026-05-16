/**
 * 能力进化管理器（EvolutionManager）
 *
 * 实现 HR 的能力进化金字塔：
 *   执行记录 → Memory（跨任务教训）
 *   → Skill（可复用单项能力，反复出现 ≥2 次）
 *   → Soul/Identity（内化后跨项目生效）
 *
 * 铁律：
 * - 能力进 workspace/<agentId>/
 * - 不操作 .aiworkspace/（那是架构师的领域）
 *
 * 目录结构：
 *   workspace/
 *   └── <agentId>/
 *       ├── SOUL.md
 *       ├── IDENTITY.md
 *       ├── memory/
 *       │   ├── YYYY-MM-DD.md
 *       │   └── skills.md        ← 已提炼为 skill 的记录
 *       └── skills/
 *           └── <skillName>.md
 */

import { join } from 'node:path';
import {
  readFileOptional,
  writeTextFile,
  appendToFile,
  ensureDir,
  pathExists,
  writeJsonFile,
} from '../../utils/file-utils.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('evolution-manager');

// ─── EvolutionManager 类 ──────────────────────────────────────

/**
 * 能力进化执行器
 *
 * 所有操作均严格限制在 workspace/<agentId>/ 目录下，
 * 不触碰 .aiworkspace/ 或项目工作区。
 */
export class EvolutionManager {
  constructor(private readonly workspacePath: string) {}

  // ─── Memory 追加 ────────────────────────────────────────────

  /**
   * 向 Agent 的日记忆文件追加内容
   *
   * 路径：workspace/<agentId>/memory/<date>.md
   *
   * @param agentId  Agent ID
   * @param content  追加的 Markdown 内容
   * @param date     日期字符串（YYYY-MM-DD），默认今日
   */
  async appendMemory(agentId: string, content: string, date?: string): Promise<void> {
    const targetDate = date ?? todayString();
    const memoryDir = this.agentMemoryDir(agentId);
    await ensureDir(memoryDir);

    const filePath = join(memoryDir, `${targetDate}.md`);

    // 追加分隔线，避免多条内容粘连
    const separator = '\n\n---\n\n';
    const existing = await readFileOptional(filePath);
    if (existing) {
      await appendToFile(filePath, `${separator}${content}`);
    } else {
      await writeTextFile(filePath, content);
    }

    log.info('memory appended', { agentId, date: targetDate, filePath });
  }

  // ─── Memory → Skill 升格 ────────────────────────────────────

  /**
   * 将 Memory 内容提炼为可复用 Skill
   *
   * 升格条件（由调用方判断）：相同教训在 Memory 中出现 ≥2 次
   *
   * 执行步骤：
   * 1. 将 Skill 内容写入 workspace/<agentId>/skills/<skillName>.md
   * 2. 在 workspace/<agentId>/memory/skills.md 中追加升格记录
   *
   * @param agentId          Agent ID
   * @param memoryContent    原始 Memory 内容（用于记录来源）
   * @param skillName        技能名称（文件名，无需 .md 后缀）
   * @param skillDescription Skill 描述（写入 SKILL.md 首行）
   */
  async promoteToSkill(
    agentId: string,
    memoryContent: string,
    skillName: string,
    skillDescription: string,
  ): Promise<void> {
    const skillsDir = this.agentSkillsDir(agentId);
    await ensureDir(skillsDir);

    // 1. 写入 Skill 文件
    const skillPath = join(skillsDir, `${skillName}.md`);
    const skillContent = buildSkillContent(skillName, skillDescription, memoryContent);
    await writeTextFile(skillPath, skillContent);
    log.info('skill promoted', { agentId, skillName, skillPath });

    // 2. 在 skills.md 中追加升格记录
    const skillsLogPath = join(this.agentMemoryDir(agentId), 'skills.md');
    const logEntry = buildSkillLogEntry(skillName, skillDescription);
    const existing = await readFileOptional(skillsLogPath);
    if (existing) {
      await appendToFile(skillsLogPath, `\n\n${logEntry}`);
    } else {
      await writeTextFile(skillsLogPath, `# Skills Log\n\n${logEntry}`);
    }
  }

  // ─── Skill → Soul 升格 ──────────────────────────────────────

  /**
   * 将 Skill 内化为 Soul/Identity 定义
   *
   * 升格条件（由调用方判断）：该 Skill 在多项目中稳定使用，已成为 agent 核心能力。
   *
   * 执行步骤：
   * 1. 在 SOUL.md 末尾追加 soulUpdate 内容
   * 2. 记录升格历史到 memory/evolution-log.md
   *
   * @param agentId      Agent ID
   * @param skillContent 原始 Skill 内容（用于日志追踪）
   * @param soulUpdate   要追加到 SOUL.md 的内容
   */
  async promoteToSoul(
    agentId: string,
    skillContent: string,
    soulUpdate: string,
  ): Promise<void> {
    const agentDir = this.agentDir(agentId);
    await ensureDir(agentDir);

    // 1. 追加到 SOUL.md
    const soulPath = join(agentDir, 'SOUL.md');
    const existing = await readFileOptional(soulPath);
    if (existing) {
      await appendToFile(soulPath, `\n\n## [Promoted from Skill]\n\n${soulUpdate}`);
    } else {
      await writeTextFile(soulPath, `# ${agentId} SOUL\n\n${soulUpdate}`);
    }
    log.info('skill promoted to soul', { agentId, soulPath });

    // 2. 记录升格历史
    await this.appendEvolutionLog(agentId, {
      action: 'skill-to-soul',
      timestamp: Date.now(),
      description: `Promoted skill content to SOUL: ${soulUpdate.slice(0, 100)}...`,
      sourceContent: skillContent.slice(0, 200),
    });
  }

  // ─── Agent 裂变 ──────────────────────────────────────────────

  /**
   * Agent 裂变：将一个能力维度过宽的 agent 拆分为多个专精 agent
   *
   * 执行步骤：
   * 1. 为每个新 agent 创建目录结构（SOUL.md + IDENTITY.md）
   * 2. 为每个新 agent 创建空的 memory/ 目录
   * 3. 记录裂变历史到源 agent 的 evolution-log.md
   *
   * @param sourceAgentId 源 Agent ID（被裂变的）
   * @param newAgents     新 agent 定义列表
   */
  async splitAgent(
    sourceAgentId: string,
    newAgents: Array<{
      id: string;
      name: string;
      soulContent: string;
      identityContent: string;
    }>,
  ): Promise<void> {
    log.info('splitting agent', { sourceAgentId, into: newAgents.map((a) => a.id) });

    for (const agent of newAgents) {
      const agentDir = this.agentDir(agent.id);
      const memoryDir = join(agentDir, 'memory');
      const skillsDir = join(agentDir, 'skills');

      await ensureDir(agentDir);
      await ensureDir(memoryDir);
      await ensureDir(skillsDir);

      // 写入 SOUL.md
      await writeTextFile(join(agentDir, 'SOUL.md'), agent.soulContent);

      // 写入 IDENTITY.md
      await writeTextFile(join(agentDir, 'IDENTITY.md'), agent.identityContent);

      // 创建初始 memory（记录来源）
      const initMemory =
        `# ${agent.name} — 初始化\n\n` +
        `由 agent \`${sourceAgentId}\` 裂变而来。\n\n` +
        `裂变时间：${new Date().toISOString()}\n`;
      await writeTextFile(join(memoryDir, `${todayString()}.md`), initMemory);

      log.info('new agent created via split', { agentId: agent.id, sourceAgentId });
    }

    // 记录裂变历史到源 agent
    await this.appendEvolutionLog(sourceAgentId, {
      action: 'split',
      timestamp: Date.now(),
      description: `Agent split into: ${newAgents.map((a) => a.id).join(', ')}`,
      sourceContent: '',
    });
  }

  // ─── Agent 归档 ──────────────────────────────────────────────

  /**
   * 归档 Agent
   *
   * 将 agent 目录移动到 workspace/_archived/<agentId>/，
   * 并写入归档说明文件。
   *
   * 注意：不物理删除，保留所有历史记录供审计。
   *
   * @param agentId 要归档的 Agent ID
   */
  async archiveAgent(agentId: string): Promise<void> {
    const agentDir = this.agentDir(agentId);
    const archiveDir = join(this.workspacePath, '_archived', agentId);

    if (!(await pathExists(agentDir))) {
      log.warn('agent directory not found, skip archive', { agentId });
      return;
    }

    // 写入归档元数据（在原目录写入，随后由调用方决定是否移动）
    const archiveMeta = {
      agentId,
      archivedAt: Date.now(),
      archivedAtISO: new Date().toISOString(),
      reason: 'Archived by HR weekly review',
    };

    await ensureDir(archiveDir);
    await writeJsonFile(join(archiveDir, '_archive-meta.json'), archiveMeta);
    await writeTextFile(
      join(archiveDir, 'README.md'),
      `# Archived Agent: ${agentId}\n\nArchived at: ${archiveMeta.archivedAtISO}\n\nThis agent was archived by the HR governance process.\n`,
    );

    log.info('agent archived', { agentId, archiveDir });
  }

  // ─── 私有工具 ────────────────────────────────────────────────

  /** Agent 根目录：workspace/<agentId>/ */
  private agentDir(agentId: string): string {
    return join(this.workspacePath, agentId);
  }

  /** Agent memory 目录：workspace/<agentId>/memory/ */
  private agentMemoryDir(agentId: string): string {
    return join(this.workspacePath, agentId, 'memory');
  }

  /** Agent skills 目录：workspace/<agentId>/skills/ */
  private agentSkillsDir(agentId: string): string {
    return join(this.workspacePath, agentId, 'skills');
  }

  /**
   * 追加进化历史记录到 memory/evolution-log.md
   *
   * @param agentId Agent ID
   * @param entry   进化记录条目
   */
  private async appendEvolutionLog(
    agentId: string,
    entry: {
      action: string;
      timestamp: number;
      description: string;
      sourceContent: string;
    },
  ): Promise<void> {
    const logPath = join(this.agentMemoryDir(agentId), 'evolution-log.md');
    const logLine =
      `\n\n## [${new Date(entry.timestamp).toISOString()}] ${entry.action}\n\n` +
      `${entry.description}\n`;

    const existing = await readFileOptional(logPath);
    if (existing) {
      await appendToFile(logPath, logLine);
    } else {
      await writeTextFile(logPath, `# Evolution Log — ${agentId}\n${logLine}`);
    }
  }
}

// ─── 内部工具函数 ─────────────────────────────────────────────

/** 返回今日日期字符串（UTC，YYYY-MM-DD） */
function todayString(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * 构建 Skill 文件内容
 *
 * @param name        技能名称
 * @param description 技能描述
 * @param memory      原始 Memory 内容（作为上下文背景）
 */
function buildSkillContent(name: string, description: string, memory: string): string {
  return (
    `# Skill: ${name}\n\n` +
    `**描述**：${description}\n\n` +
    `**升格时间**：${new Date().toISOString()}\n\n` +
    `---\n\n` +
    `## 原始来源（Memory）\n\n` +
    `${memory}\n`
  );
}

/**
 * 构建 skills.md 中的升格记录条目
 *
 * @param name        技能名称
 * @param description 技能描述
 */
function buildSkillLogEntry(name: string, description: string): string {
  return (
    `## ${name}\n\n` +
    `- **描述**：${description}\n` +
    `- **升格时间**：${new Date().toISOString()}\n`
  );
}

// --- Backward-compat aliases (index.ts uses EvolutionEngine, EvolutionAction, EvolutionProposal) ---
export { EvolutionManager as EvolutionEngine };
export type EvolutionAction = 'memory-update' | 'skill-create' | 'skill-upgrade' | 'soul-update' | 'identity-update' | 'split';
export interface EvolutionProposal {
  agentId: string;
  action: EvolutionAction;
  description: string;
  content: string;
  needsApproval: boolean;
}
