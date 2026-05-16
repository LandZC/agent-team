/**
 * 知识治理引擎（KnowledgeRefiner）
 *
 * 实现架构师的内容治理金字塔：
 *   Changelog（原始记录）
 *   → architecture.md / contract.md（结构化知识）
 *   → Workflow（确定性流程，反复出现 ≥2 次）
 *
 * 职责：
 * - 读取 changelogs/ 目录的原始记录
 * - 将 Changelog 内容提炼/追加到 architecture.md（refineArchitecture）
 * - 将确定性流程固化为 workflows/<name>.md（extractWorkflow）
 * - 记录新的 Changelog 条目（addChangelog）
 *
 * 铁律：只操作 .aiworkspace/，不触碰 workspace/
 */

import { join } from 'node:path';
import {
  readFileOptional,
  writeTextFile,
  appendToFile,
  ensureDir,
  pathExists,
  listFiles,
  readTextFile,
} from '../../utils/file-utils.js';
import {
  getArchitecturePath,
  getChangelogsPath,
  getWorkflowsPath,
  ARCHITECTURE_MD,
  CHANGELOGS_DIR,
} from '../../utils/path-utils.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('knowledge-refiner');

// ─── KnowledgeRefiner 类 ─────────────────────────────────────

/**
 * 知识治理引擎
 *
 * 操作路径均基于 <projectRoot>/<modulePath>/.aiworkspace/
 */
export class KnowledgeRefiner {
  constructor(private readonly projectRoot: string) {}

  // ─── Changelog → architecture.md 升格 ──────────────────────

  /**
   * 将 Changelog 内容提炼并追加到 architecture.md
   *
   * 提炼规则：
   * 1. 读取传入的 changelogs 内容列表
   * 2. 将其作为"已提炼的知识"格式化后追加到 architecture.md
   * 3. 返回追加的内容（供调用方审查）
   *
   * @param modulePath 模块路径（相对于 projectRoot）
   * @param changelogs 要提炼的 Changelog 内容列表（原始 Markdown 文本）
   * @returns 追加到 architecture.md 的内容字符串
   */
  async refineArchitecture(modulePath: string, changelogs: string[]): Promise<string> {
    const absPath = this.resolveModulePath(modulePath);
    const archPath = getArchitecturePath(absPath);

    if (changelogs.length === 0) {
      log.info('no changelogs to refine', { modulePath });
      return '';
    }

    // 构建提炼后的内容块
    const refinedContent = buildRefinedArchitectureBlock(changelogs);

    // 追加到 architecture.md（如不存在则创建）
    const existing = await readFileOptional(archPath);
    if (existing) {
      await appendToFile(archPath, `\n\n${refinedContent}`);
    } else {
      await writeTextFile(
        archPath,
        `# Architecture\n\n_Auto-generated from changelogs._\n\n${refinedContent}`,
      );
    }

    log.info('architecture refined from changelogs', {
      modulePath,
      changelogCount: changelogs.length,
    });

    return refinedContent;
  }

  // ─── Workflow 提炼 ───────────────────────────────────────────

  /**
   * 将确定性流程固化为 workflow 文件
   *
   * 路径：<modulePath>/.aiworkspace/workflows/<name>.md
   *
   * 触发条件（由调用方判断）：相同流程在 changelog 中记录 ≥2 次
   *
   * @param modulePath 模块路径（相对于 projectRoot）
   * @param name       Workflow 名称（文件名，不含 .md 后缀）
   * @param content    Workflow 的 Markdown 内容
   */
  async extractWorkflow(modulePath: string, name: string, content: string): Promise<void> {
    const absPath = this.resolveModulePath(modulePath);
    const workflowsDir = getWorkflowsPath(absPath);
    await ensureDir(workflowsDir);

    const workflowPath = join(workflowsDir, `${name}.md`);

    // 若已存在，追加版本记录；否则新建
    if (await pathExists(workflowPath)) {
      const timestamp = new Date().toISOString();
      await appendToFile(
        workflowPath,
        `\n\n---\n\n_Updated: ${timestamp}_\n\n${content}`,
      );
      log.info('workflow updated', { modulePath, name, workflowPath });
    } else {
      const header =
        `# Workflow: ${name}\n\n` +
        `_Auto-extracted from changelogs. Last updated: ${new Date().toISOString()}_\n\n`;
      await writeTextFile(workflowPath, header + content);
      log.info('workflow created', { modulePath, name, workflowPath });
    }
  }

  // ─── Changelog 记录 ──────────────────────────────────────────

  /**
   * 向模块的 changelogs/ 目录追加新记录
   *
   * 存储策略：
   * - type=decision  → changelogs/decisions.md
   * - type=incident  → changelogs/incidents.md
   * - type=constraint → changelogs/constraints.md
   *
   * @param modulePath 模块路径（相对于 projectRoot）
   * @param type       记录类型
   * @param content    记录内容（Markdown 格式）
   */
  async addChangelog(
    modulePath: string,
    type: 'decision' | 'incident' | 'constraint',
    content: string,
  ): Promise<void> {
    const absPath = this.resolveModulePath(modulePath);
    const changelogsDir = getChangelogsPath(absPath);
    await ensureDir(changelogsDir);

    // 文件名映射
    const fileNameMap: Record<string, string> = {
      decision: 'decisions.md',
      incident: 'incidents.md',
      constraint: 'constraints.md',
    };
    const fileName = fileNameMap[type] ?? `${type}.md`;
    const filePath = join(changelogsDir, fileName);

    // 格式化新条目（带时间戳）
    const timestamp = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
    const entry = `\n## ${timestamp}\n\n${content}\n`;

    const existing = await readFileOptional(filePath);
    if (existing) {
      await appendToFile(filePath, entry);
    } else {
      const header = `# ${capitalize(type)} Log\n`;
      await writeTextFile(filePath, header + entry);
    }

    log.info('changelog entry added', { modulePath, type, filePath });
  }

  // ─── 内部工具 ────────────────────────────────────────────────

  /**
   * 将模块相对路径解析为绝对路径
   *
   * @param modulePath 模块路径（相对于 projectRoot，或绝对路径）
   */
  private resolveModulePath(modulePath: string): string {
    if (modulePath === '.') return this.projectRoot;
    if (modulePath.startsWith('/') || /^[A-Za-z]:/.test(modulePath)) {
      return modulePath;
    }
    return join(this.projectRoot, modulePath);
  }
}

// ─── 内部工具函数 ─────────────────────────────────────────────

/**
 * 将 Changelog 列表格式化为提炼后的 architecture.md 内容块
 *
 * @param changelogs Changelog 内容列表
 * @returns 格式化后的 Markdown 内容
 */
function buildRefinedArchitectureBlock(changelogs: string[]): string {
  const timestamp = new Date().toISOString();
  const header = `## Knowledge Refined from Changelogs\n\n_Refined at: ${timestamp}_\n`;
  const bodies = changelogs
    .map((c, i) => `### Changelog #${i + 1}\n\n${c.trim()}`)
    .join('\n\n');
  return `${header}\n\n${bodies}`;
}

/** 首字母大写 */
function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// --- Backward-compat types (index.ts uses GovernanceAction, GovernanceProposal) ---
export type GovernanceAction = 'refine-architecture' | 'refine-contract' | 'create-workflow' | 'trigger-split';
export interface GovernanceProposal {
  modulePath: string;
  action: GovernanceAction;
  description: string;
  content: string;
}
