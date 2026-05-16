/**
 * Module 生命周期管理器
 *
 * 提供模块的完整生命周期 API：初始化、查询、创建、更新、健康检查、
 * 以及将模块知识格式化为适合注入 LLM prompt 的文本。
 */

import { join, isAbsolute } from 'node:path';
import type {
  ModuleDefinition,
  ModuleMetadata,
  ModuleKnowledge,
  ModuleIndexEntry,
} from '../types/module.js';
import { ModuleLoader } from './module-loader.js';
import { ModuleIndex } from './module-index.js';
import {
  writeJsonFile,
  writeTextFile,
} from '../utils/file-utils.js';
import { AIWORKSPACE_DIR } from '../utils/path-utils.js';
import { createLogger } from '../utils/logger.js';

const logger = createLogger('module-manager');

/**
 * Module 生命周期管理器
 *
 * 依赖：
 * - ModuleLoader  — 从文件系统读取模块知识
 * - ModuleIndex   — 维护 index.md 中的模块目录
 */
export class ModuleManager {
  private readonly loader: ModuleLoader;
  private readonly index: ModuleIndex;
  private readonly projectRoot: string;

  constructor(projectRoot: string) {
    this.projectRoot = projectRoot;
    this.loader = new ModuleLoader(projectRoot);
    this.index = new ModuleIndex(projectRoot);
  }

  // ─────────────────────────────────────────────
  // 初始化
  // ─────────────────────────────────────────────

  /**
   * 初始化管理器：从 index.md 加载所有已知模块。
   * 在使用其他方法之前必须先调用。
   */
  async initialize(): Promise<void> {
    logger.info('Initializing ModuleManager for', this.projectRoot);
    await this.index.load();
    logger.info(`Module index loaded with ${this.index.getEntries().length} entries`);
  }

  // ─────────────────────────────────────────────
  // 查询
  // ─────────────────────────────────────────────

  /**
   * 列出 index 中的所有模块条目（不加载知识）。
   */
  listModules(): ModuleIndexEntry[] {
    return [...this.index.getEntries()];
  }

  /**
   * 获取单个模块的完整知识（从文件系统实时读取）。
   *
   * @param modulePath 模块在文件系统中的绝对路径，或相对于项目根目录的相对路径
   */
  async getModuleKnowledge(modulePath: string): Promise<ModuleKnowledge> {
    const absPath = this._resolveModulePath(modulePath);
    logger.debug('getModuleKnowledge', absPath);
    const definition = await this.loader.loadModule(absPath);
    return definition.knowledge;
  }

  /**
   * 批量获取多个模块的完整知识（并发加载）。
   */
  async getModulesKnowledge(modulePaths: string[]): Promise<ModuleKnowledge[]> {
    return Promise.all(modulePaths.map((p) => this.getModuleKnowledge(p)));
  }

  // ─────────────────────────────────────────────
  // 创建
  // ─────────────────────────────────────────────

  /**
   * 创建新模块：
   * 1. 写入 .aiworkspace/module.json
   * 2. 可选写入 architecture.md / contract.md
   * 3. 将模块添加到 index.md
   *
   * @param relativePath 相对于项目根目录的路径（如 `packages/core`，根模块为 `.`）
   * @param metadata     模块元数据（写入 module.json）
   * @param architecture 可选的 architecture.md 初始内容
   * @param contract     可选的 contract.md 初始内容
   */
  async createModule(
    relativePath: string,
    metadata: ModuleMetadata,
    architecture?: string,
    contract?: string,
  ): Promise<ModuleDefinition> {
    const absPath = this._resolveRelativePath(relativePath);
    logger.info('Creating module', relativePath);

    // 1. 写入 module.json
    const moduleJsonPath = join(absPath, AIWORKSPACE_DIR, 'module.json');
    await writeJsonFile(moduleJsonPath, metadata);

    // 2. 可选内容文件
    if (architecture !== undefined) {
      const archPath = join(absPath, AIWORKSPACE_DIR, 'architecture.md');
      await writeTextFile(archPath, architecture);
    }
    if (contract !== undefined) {
      const contractPath = join(absPath, AIWORKSPACE_DIR, 'contract.md');
      await writeTextFile(contractPath, contract);
    }

    // 3. 更新 index.md
    const entry: ModuleIndexEntry = {
      relativePath,
      name: metadata.name,
      description: metadata.description ?? '',
    };
    await this.index.addEntry(entry);

    // 4. 加载并返回完整定义
    return this.loader.loadModule(absPath);
  }

  // ─────────────────────────────────────────────
  // 更新
  // ─────────────────────────────────────────────

  /**
   * 更新模块知识（部分更新）。
   *
   * 支持更新：metadata（module.json）、architecture（architecture.md）、contract（contract.md）。
   *
   * @param relativePath 相对路径
   * @param updates      要更新的知识字段（Partial<ModuleKnowledge>）
   */
  async updateModule(
    relativePath: string,
    updates: Partial<ModuleKnowledge>,
  ): Promise<void> {
    const absPath = this._resolveRelativePath(relativePath);
    logger.info('Updating module', relativePath);

    if (updates.metadata !== undefined) {
      const moduleJsonPath = join(absPath, AIWORKSPACE_DIR, 'module.json');
      await writeJsonFile(moduleJsonPath, updates.metadata);

      // 同步更新 index.md 中的名称/描述
      const existingEntry = this.index.findByPath(relativePath);
      if (existingEntry) {
        await this.index.addEntry({
          relativePath,
          name: updates.metadata.name ?? existingEntry.name,
          description: updates.metadata.description ?? existingEntry.description,
        });
      }
    }

    if (updates.architecture !== undefined) {
      const archPath = join(absPath, AIWORKSPACE_DIR, 'architecture.md');
      await writeTextFile(archPath, updates.architecture);
    }

    if (updates.contract !== undefined) {
      const contractPath = join(absPath, AIWORKSPACE_DIR, 'contract.md');
      await writeTextFile(contractPath, updates.contract);
    }
  }

  // ─────────────────────────────────────────────
  // 健康检查
  // ─────────────────────────────────────────────

  /**
   * 检查模块健康状态。
   *
   * 判断标准：
   * - "needs-review"：缺少 architecture.md 或 contract.md
   * - "needs-split"：存在大量子模块（>5 个直接子模块，且均无子模块 → 暗示职责过宽）
   * - "healthy"：其他情况
   *
   * @param relativePath 相对路径
   */
  async checkModuleHealth(
    relativePath: string,
  ): Promise<{ status: 'healthy' | 'needs-review' | 'needs-split'; issues: string[] }> {
    const absPath = this._resolveRelativePath(relativePath);
    const issues: string[] = [];

    // 检查必须存在的文件
    const arch = await this.loader.loadArchitecture(absPath);
    if (arch === undefined) {
      issues.push('缺少 architecture.md：尚未定义内部架构');
    }
    const contract = await this.loader.loadContract(absPath);
    if (contract === undefined) {
      issues.push('缺少 contract.md：尚未定义对外契约');
    }

    // 检查直接子模块数量
    const allEntries = this.index.getEntries();
    const directChildren = allEntries.filter((e) => {
      if (e.relativePath === relativePath) return false;
      const isChild =
        relativePath === '.'
          ? // 根模块：其他所有条目的直接子节点（路径不含 /）
            !e.relativePath.includes('/')
          : e.relativePath.startsWith(relativePath + '/') &&
            !e.relativePath
              .slice(relativePath.length + 1)
              .includes('/');
      return isChild;
    });

    if (directChildren.length > 5) {
      issues.push(
        `直接子模块过多（${directChildren.length} 个），考虑拆分为多层结构`,
      );
    }

    if (issues.length === 0) {
      return { status: 'healthy', issues: [] };
    }

    // 有子模块过多时视为需要拆分，否则视为需要审查
    const needsSplit = directChildren.length > 5;
    return {
      status: needsSplit ? 'needs-split' : 'needs-review',
      issues,
    };
  }

  // ─────────────────────────────────────────────
  // Prompt 格式化
  // ─────────────────────────────────────────────

  /**
   * 将模块知识格式化为适合注入 LLM prompt 的文本。
   *
   * 输出格式：
   * ```
   * === 内容上下文：<模块名> ===
   *
   * --- module.json ---
   * { ... }
   *
   * --- architecture.md ---
   * ...
   *
   * --- contract.md ---
   * ...
   *
   * --- workflows ---
   * [workflow_name]: ...
   * ```
   *
   * @param modulePath 模块绝对路径或相对于项目根的相对路径
   */
  async formatKnowledgeForPrompt(modulePath: string): Promise<string> {
    const absPath = this._resolveModulePath(modulePath);
    logger.debug('formatKnowledgeForPrompt', absPath);

    const [definition, changelogs, workflows] = await Promise.all([
      this.loader.loadModule(absPath),
      this.loader.loadChangelogs(absPath),
      this.loader.loadWorkflows(absPath),
    ]);

    const { metadata, architecture, contract } = definition.knowledge;
    const sections: string[] = [];

    // 标题
    sections.push(`=== 内容上下文：${metadata.name} ===`);
    sections.push('');

    // module.json
    sections.push('--- module.json ---');
    sections.push(JSON.stringify(metadata, null, 2));
    sections.push('');

    // architecture.md
    sections.push('--- architecture.md ---');
    sections.push(architecture || '（暂无）');
    sections.push('');

    // contract.md
    sections.push('--- contract.md ---');
    sections.push(contract || '（暂无）');
    sections.push('');

    // changelogs
    if (changelogs.length > 0) {
      sections.push('--- changelogs ---');
      for (const log of changelogs) {
        sections.push(log);
        sections.push('');
      }
    }

    // workflows
    if (workflows.length > 0) {
      sections.push('--- workflows ---');
      for (const wf of workflows) {
        sections.push(`[${wf.name}]:`);
        sections.push(wf.content);
        sections.push('');
      }
    }

    return sections.join('\n');
  }

  // ─────────────────────────────────────────────
  // 内部辅助
  // ─────────────────────────────────────────────

  /**
   * 将模块路径（绝对或相对）统一转换为绝对路径。
   *
   * 规则：
   * - 绝对路径直接返回
   * - 相对路径（包括 `.`）基于 projectRoot 拼接
   */
  private _resolveModulePath(modulePath: string): string {
    if (isAbsolute(modulePath)) return modulePath;
    return this._resolveRelativePath(modulePath);
  }

  /**
   * 将相对路径（相对于 projectRoot）转换为绝对路径。
   * 特殊情况：`.` 直接返回 projectRoot。
   */
  private _resolveRelativePath(relativePath: string): string {
    if (relativePath === '.') return this.projectRoot;
    return join(this.projectRoot, relativePath);
  }
}
