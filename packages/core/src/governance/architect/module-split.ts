/**
 * 模块拆分执行器（ModuleSplitter）
 *
 * 当模块职责过宽时，将其拆分为多个子模块。
 * 对应架构文档内容治理金字塔的最后一级：
 *   职责过宽 → 拆分为多个子模块
 *
 * 执行步骤：
 * 1. 影响分析：读取 module.json 依赖，分析谁依赖此模块
 * 2. 创建新子模块目录 + .aiworkspace/ 骨架
 * 3. 写入 module.json、architecture.md、contract.md 初始内容
 * 4. 更新项目根 .aiworkspace/index.md
 *
 * 铁律：只操作 .aiworkspace/ 目录，不修改任何源代码
 */

import { join } from 'node:path';
import {
  pathExists,
  readJsonFile,
  readFileOptional,
  writeJsonFile,
  writeTextFile,
  appendToFile,
  ensureDir,
  listSubDirs,
} from '../../utils/file-utils.js';
import {
  getAiWorkspacePath,
  getArchitecturePath,
  getContractPath,
  getChangelogsPath,
  getWorkflowsPath,
  getIndexPath,
  CHANGELOGS_DIR,
  WORKFLOWS_DIR,
} from '../../utils/path-utils.js';
import type { ModuleMetadata } from '../../types/module.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('module-splitter');

// ─── 类型定义 ─────────────────────────────────────────────────

/** 影响分析结果 */
export interface ImpactAnalysis {
  /** 依赖此模块的其他模块路径列表（被依赖者） */
  dependents: string[];

  /** 此模块依赖的其他模块路径列表 */
  dependencies: string[];

  /** 是否安全拆分（dependents 为空，或调用方确认接受影响） */
  safe: boolean;
}

// ─── ModuleSplitter 类 ────────────────────────────────────────

/**
 * 模块拆分执行器
 *
 * 拆分操作是"纯创建"语义：
 * - 为每个新子模块创建 .aiworkspace/ 骨架
 * - 原模块目录不删除（保留历史，只做归档标记）
 * - 更新 index.md 注册新模块
 */
export class ModuleSplitter {
  constructor(private readonly projectRoot: string) {}

  // ─── 拆分执行 ────────────────────────────────────────────────

  /**
   * 拆分模块：将源模块拆分为若干子模块
   *
   * 对每个新子模块：
   * 1. 创建目录 + .aiworkspace/
   * 2. 写入 module.json
   * 3. 写入初始 architecture.md（含拆分来源说明）
   * 4. 写入初始 contract.md（模板）
   * 5. 创建 changelogs/ 和 workflows/ 空目录（写入 .gitkeep）
   * 最后更新项目根 index.md。
   *
   * @param sourceModulePath 源模块路径（相对于 projectRoot）
   * @param newModules       新子模块定义列表
   */
  async split(
    sourceModulePath: string,
    newModules: Array<{
      relativePath: string;
      name: string;
      description: string;
      architecture?: string;
      contract?: string;
    }>,
  ): Promise<void> {
    log.info('starting module split', {
      sourceModulePath,
      into: newModules.map((m) => m.relativePath),
    });

    const sourceAbsPath = this.resolveModulePath(sourceModulePath);

    for (const spec of newModules) {
      await this.createSubModule(sourceAbsPath, sourceModulePath, spec);
    }

    // 更新 index.md
    await this.updateIndex(newModules.map((m) => ({ path: m.relativePath, name: m.name, description: m.description })));

    // 在源模块的 changelogs/decisions.md 中记录拆分事件
    await this.recordSplitDecision(sourceAbsPath, sourceModulePath, newModules);

    log.info('module split completed', {
      sourceModulePath,
      newModuleCount: newModules.length,
    });
  }

  // ─── 影响分析 ────────────────────────────────────────────────

  /**
   * 分析拆分前的影响范围
   *
   * 扫描项目中所有模块的 module.json，找出：
   * - 依赖 sourceModulePath 对应模块名的其他模块（dependents）
   * - sourceModulePath 自身的依赖列表（dependencies）
   *
   * @param modulePath 源模块路径（相对于 projectRoot）
   * @returns 影响分析结果
   */
  async analyzeImpact(modulePath: string): Promise<ImpactAnalysis> {
    const absPath = this.resolveModulePath(modulePath);
    const aiWsPath = getAiWorkspacePath(absPath);
    const moduleJsonPath = join(aiWsPath, 'module.json');

    // 读取源模块的名称和依赖
    let moduleName = modulePath;
    let dependencies: string[] = [];

    if (await pathExists(moduleJsonPath)) {
      try {
        const meta = await readJsonFile<ModuleMetadata>(moduleJsonPath);
        moduleName = meta.name ?? modulePath;
        dependencies = [...(meta.dependencies ?? [])];
      } catch {
        log.warn('failed to read module.json for impact analysis', { modulePath });
      }
    }

    // 扫描所有子模块，查找谁依赖了 moduleName
    const allModulePaths = await this.discoverAllModulePaths();
    const dependents: string[] = [];

    for (const otherPath of allModulePaths) {
      if (otherPath === modulePath) continue;

      const otherAbsPath = this.resolveModulePath(otherPath);
      const otherMetaPath = join(getAiWorkspacePath(otherAbsPath), 'module.json');

      if (!(await pathExists(otherMetaPath))) continue;

      try {
        const otherMeta = await readJsonFile<ModuleMetadata>(otherMetaPath);
        if (otherMeta.dependencies?.includes(moduleName)) {
          dependents.push(otherPath);
        }
      } catch {
        // 忽略读取失败的模块
      }
    }

    return {
      dependents,
      dependencies,
      // 若有依赖方，拆分有风险；无依赖方则安全
      safe: dependents.length === 0,
    };
  }

  // ─── 私有方法 ────────────────────────────────────────────────

  /**
   * 创建单个子模块的 .aiworkspace/ 骨架
   *
   * @param sourceAbsPath   源模块绝对路径
   * @param sourceRelPath   源模块相对路径（用于注释）
   * @param spec            新子模块规格
   */
  private async createSubModule(
    sourceAbsPath: string,
    sourceRelPath: string,
    spec: {
      relativePath: string;
      name: string;
      description: string;
      architecture?: string;
      contract?: string;
    },
  ): Promise<void> {
    const newAbsPath = this.resolveModulePath(spec.relativePath);
    const aiWsPath = getAiWorkspacePath(newAbsPath);

    await ensureDir(aiWsPath);
    await ensureDir(getChangelogsPath(newAbsPath));
    await ensureDir(getWorkflowsPath(newAbsPath));

    // 写入 .gitkeep 到 changelogs/ 和 workflows/（保持目录追踪）
    await writeTextFile(join(getChangelogsPath(newAbsPath), '.gitkeep'), '');
    await writeTextFile(join(getWorkflowsPath(newAbsPath), '.gitkeep'), '');

    // 写入 module.json
    const meta: ModuleMetadata = {
      name: spec.name,
      owner: 'architect',
      description: spec.description,
      keywords: [],
      dependencies: [],
    };
    await writeJsonFile(join(aiWsPath, 'module.json'), meta);

    // 写入 architecture.md
    const archContent =
      spec.architecture ??
      buildInitialArchitecture(spec.name, spec.description, sourceRelPath);
    await writeTextFile(getArchitecturePath(newAbsPath), archContent);

    // 写入 contract.md
    const contractContent = spec.contract ?? buildInitialContract(spec.name);
    await writeTextFile(getContractPath(newAbsPath), contractContent);

    log.info('sub-module created', { relativePath: spec.relativePath, name: spec.name });
  }

  /**
   * 更新项目根 .aiworkspace/index.md，追加新模块条目
   *
   * index.md 格式：每行 `- \`<path>\` — <name>: <description>`
   *
   * @param entries 新模块条目列表
   */
  private async updateIndex(
    entries: Array<{ path: string; name: string; description: string }>,
  ): Promise<void> {
    const indexPath = getIndexPath(this.projectRoot);
    const newLines = entries
      .map((e) => `- \`${e.path}\` — ${e.name}: ${e.description}`)
      .join('\n');

    const existing = await readFileOptional(indexPath);
    if (existing) {
      await appendToFile(indexPath, `\n${newLines}`);
    } else {
      await writeTextFile(
        indexPath,
        `# Module Index\n\n_Auto-generated. Do not edit manually._\n\n${newLines}\n`,
      );
    }

    log.info('index.md updated', { addedCount: entries.length });
  }

  /**
   * 在源模块的 changelogs/decisions.md 中记录本次拆分
   *
   * @param sourceAbsPath  源模块绝对路径
   * @param sourceRelPath  源模块相对路径
   * @param newModules     新子模块列表
   */
  private async recordSplitDecision(
    sourceAbsPath: string,
    sourceRelPath: string,
    newModules: Array<{ relativePath: string; name: string }>,
  ): Promise<void> {
    const changelogsDir = getChangelogsPath(sourceAbsPath);
    await ensureDir(changelogsDir);

    const decisionsPath = join(changelogsDir, 'decisions.md');
    const date = new Date().toISOString().slice(0, 10);
    const entry =
      `\n## ${date}: Module Split\n\n` +
      `**Decision**: Split module \`${sourceRelPath}\` into sub-modules.\n\n` +
      `**New modules**:\n` +
      newModules.map((m) => `- \`${m.relativePath}\` (${m.name})`).join('\n') +
      '\n\n**Reason**: Responsibilities exceeded single-module scope.\n';

    const existing = await readFileOptional(decisionsPath);
    if (existing) {
      await appendToFile(decisionsPath, entry);
    } else {
      await writeTextFile(decisionsPath, `# Decision Log\n${entry}`);
    }
  }

  /**
   * 发现项目中所有已注册的模块路径（从 index.md 解析）
   *
   * @returns 模块路径列表
   */
  private async discoverAllModulePaths(): Promise<string[]> {
    const indexPath = getIndexPath(this.projectRoot);
    if (!(await pathExists(indexPath))) return ['.'];

    const content = await readFileOptional(indexPath);
    if (!content) return ['.'];

    const paths: string[] = [];
    for (const line of content.split('\n')) {
      const match = line.match(/`([^`]+)`/);
      if (match && match[1]) paths.push(match[1].trim());
    }

    return paths.length > 0 ? paths : ['.'];
  }

  /**
   * 将模块路径解析为绝对路径
   *
   * @param modulePath 模块路径（相对或绝对）
   */
  private resolveModulePath(modulePath: string): string {
    if (modulePath === '.') return this.projectRoot;
    if (modulePath.startsWith('/') || /^[A-Za-z]:/.test(modulePath)) return modulePath;
    return join(this.projectRoot, modulePath);
  }
}

// ─── 内部工具函数 ─────────────────────────────────────────────

/**
 * 生成新模块的初始 architecture.md 内容
 *
 * @param name         模块名
 * @param description  模块描述
 * @param sourceModule 来源模块路径
 */
function buildInitialArchitecture(
  name: string,
  description: string,
  sourceModule: string,
): string {
  return (
    `# ${name} — Architecture\n\n` +
    `_Split from \`${sourceModule}\` on ${new Date().toISOString().slice(0, 10)}._\n\n` +
    `## Module Responsibility\n\n${description}\n\n` +
    `## Key Design Decisions\n\n_To be documented._\n\n` +
    `## Dependencies\n\n_To be documented._\n`
  );
}

/**
 * 生成新模块的初始 contract.md 内容
 *
 * @param name 模块名
 */
function buildInitialContract(name: string): string {
  return (
    `# ${name} — Contract\n\n` +
    `_This file describes the public API and interface contract for the ${name} module._\n\n` +
    `## Exported Interfaces\n\n_To be documented._\n\n` +
    `## Usage Examples\n\n_To be documented._\n`
  );
}

// --- Backward-compat types (index.ts uses SplitPlan, NewModuleSpec) ---
export interface SplitPlan {
  sourceModule: string;
  newModules: ReadonlyArray<NewModuleSpec>;
  reasoning: string;
}
export interface NewModuleSpec {
  relativePath: string;
  name: string;
  description: string;
  dependencies: ReadonlyArray<string>;
}
