/**
 * Module 知识加载器
 *
 * 从 .aiworkspace/ 目录加载 Module 知识三件套（以及 changelogs、workflows 扩展内容）。
 * 将文件系统结构映射为 ModuleDefinition / ModuleKnowledge 对象。
 */

import { join } from 'node:path';
import type { ModuleDefinition, ModuleMetadata, ModuleKnowledge } from '../types/module.js';
import {
  readTextFile,
  readJsonFile,
  listFiles,
  fileExists,
} from '../utils/file-utils.js';
import {
  AIWORKSPACE_DIR,
  getModuleJsonPath,
  getArchitecturePath,
  getContractPath,
  getModuleRelativePath,
} from '../utils/path-utils.js';
import { createLogger } from '../utils/logger.js';

const logger = createLogger('module-loader');

/** Workflow 定义（对应 .aiworkspace/workflows/ 下的每个 .md 文件） */
export interface WorkflowDefinition {
  /** Workflow 文件名（不含扩展名），同时作为 id */
  readonly name: string;
  /** Workflow 内容（全文 markdown） */
  readonly content: string;
}

/** Module 加载选项 */
export interface ModuleLoadOptions {
  /** 是否递归加载子模块（默认 false） */
  readonly recursive?: boolean;
  /** 最大递归深度（默认 3） */
  readonly maxDepth?: number;
}

/**
 * Module 知识加载器
 *
 * 从 <module-path>/.aiworkspace/ 加载知识三件套及扩展内容：
 * - module.json      → ModuleMetadata
 * - architecture.md  → string
 * - contract.md      → string
 * - changelogs/      → string[]（所有 .md 文件内容）
 * - workflows/       → WorkflowDefinition[]（所有 .md 文件）
 */
export class ModuleLoader {
  private readonly projectPath: string;

  constructor(projectPath: string) {
    this.projectPath = projectPath;
  }

  // ─────────────────────────────────────────────
  // 公共 API
  // ─────────────────────────────────────────────

  /**
   * 加载模块的完整知识（元数据 + 三件套 + changelogs + workflows）
   *
   * @param modulePath 模块在文件系统中的绝对路径
   */
  async loadModule(modulePath: string, options?: ModuleLoadOptions): Promise<ModuleDefinition> {
    logger.debug('Loading module', modulePath);

    const metadata = await this.loadMetadata(modulePath);
    const architecture = (await this.loadArchitecture(modulePath)) ?? '';
    const contract = (await this.loadContract(modulePath)) ?? '';
    const changelogs = await this.loadChangelogs(modulePath);
    const workflows = await this.loadWorkflows(modulePath);

    const knowledge: ModuleKnowledge = { metadata, architecture, contract, changelogs, workflows };

    // 递归加载子模块（如有需要）
    const children: ModuleDefinition[] = [];
    if (options?.recursive) {
      const depth = options.maxDepth ?? 3;
      if (depth > 0) {
        const childPaths = await this._scanDirectChildModules(modulePath);
        for (const childPath of childPaths) {
          const child = await this.loadModule(childPath, {
            recursive: true,
            maxDepth: depth - 1,
          });
          children.push(child);
        }
      }
    }

    const relativePath = getModuleRelativePath(modulePath, this.projectPath);

    return {
      path: relativePath,
      absolutePath: modulePath,
      knowledge,
      children,
      health: 'healthy',
    };
  }

  /**
   * 仅加载模块元数据（解析 .aiworkspace/module.json）
   *
   * @param modulePath 模块绝对路径
   */
  async loadMetadata(modulePath: string): Promise<ModuleMetadata> {
    const jsonPath = getModuleJsonPath(modulePath);
    logger.debug('Reading module.json', jsonPath);
    return readJsonFile<ModuleMetadata>(jsonPath);
  }

  /**
   * 加载模块架构文档（.aiworkspace/architecture.md）
   * 文件不存在时返回 undefined。
   */
  async loadArchitecture(modulePath: string): Promise<string | undefined> {
    const archPath = getArchitecturePath(modulePath);
    if (!(await fileExists(archPath))) {
      logger.debug('architecture.md not found', archPath);
      return undefined;
    }
    return readTextFile(archPath);
  }

  /**
   * 加载模块契约文档（.aiworkspace/contract.md）
   * 文件不存在时返回 undefined。
   */
  async loadContract(modulePath: string): Promise<string | undefined> {
    const contractPath = getContractPath(modulePath);
    if (!(await fileExists(contractPath))) {
      logger.debug('contract.md not found', contractPath);
      return undefined;
    }
    return readTextFile(contractPath);
  }

  /**
   * 加载模块所有 changelogs（.aiworkspace/changelogs/*.md）
   * 目录不存在时返回空数组。
   */
  async loadChangelogs(modulePath: string): Promise<string[]> {
    const changelogsDir = join(modulePath, AIWORKSPACE_DIR, 'changelogs');
    return this._readMarkdownFilesInDir(changelogsDir, 'changelogs');
  }

  /**
   * 加载模块所有 workflows（.aiworkspace/workflows/*.md）
   * 目录不存在时返回空数组。
   */
  async loadWorkflows(modulePath: string): Promise<WorkflowDefinition[]> {
    const workflowsDir = join(modulePath, AIWORKSPACE_DIR, 'workflows');
    const contents = await this._readMarkdownFilesInDir(workflowsDir, 'workflows');

    // 同时读取文件名，以便构造 WorkflowDefinition.name
    const names = await this._listMarkdownFileNames(workflowsDir);
    return names.map((filename, idx) => ({
      name: filename.replace(/\.md$/i, ''),
      content: contents[idx] ?? '',
    }));
  }

  /**
   * 检查模块是否存在（有 .aiworkspace/module.json 即视为有效模块）
   */
  async moduleExists(modulePath: string): Promise<boolean> {
    return fileExists(getModuleJsonPath(modulePath));
  }

  // ─────────────────────────────────────────────
  // 内部辅助
  // ─────────────────────────────────────────────

  /**
   * 读取目录下所有 .md 文件的内容（按文件名排序）
   * 目录不存在时安静地返回空数组。
   */
  private async _readMarkdownFilesInDir(
    dirPath: string,
    label: string,
  ): Promise<string[]> {
    if (!(await fileExists(dirPath))) {
      logger.debug(`${label} directory not found`, dirPath);
      return [];
    }
    const filenames = await this._listMarkdownFileNames(dirPath);
    const results: string[] = [];
    for (const filename of filenames) {
      const fullPath = join(dirPath, filename);
      results.push(await readTextFile(fullPath));
    }
    return results;
  }

  /**
   * 列出目录下所有 .md 文件名（已排序）
   */
  private async _listMarkdownFileNames(dirPath: string): Promise<string[]> {
    try {
      const files = await listFiles(dirPath, '.md');
      return files.sort();
    } catch {
      return [];
    }
  }

  /**
   * 扫描直接子模块（查找直接子目录下含有 .aiworkspace/module.json 的目录）
   */
  private async _scanDirectChildModules(basePath: string): Promise<string[]> {
    const { listDirectories } = await import('../utils/file-utils.js');
    let subdirs: string[];
    try {
      subdirs = await listDirectories(basePath);
    } catch {
      return [];
    }

    const childModules: string[] = [];
    for (const dir of subdirs) {
      // 跳过 .aiworkspace 本身
      if (dir === AIWORKSPACE_DIR) continue;
      const candidatePath = join(basePath, dir);
      if (await this.moduleExists(candidatePath)) {
        childModules.push(candidatePath);
      }
    }
    return childModules;
  }
}
