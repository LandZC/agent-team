/**
 * 模块健康考核（ModuleHealthChecker）
 *
 * 评估 .aiworkspace/ 下模块的知识健康状态：
 * - missing_docs：缺少 architecture.md 或 contract.md
 * - stale_content：文件最后修改时间超过 30 天
 * - changelog_backlog：changelogs/ 有内容但 architecture.md 未更新
 * - boundary_unclear：module.json 没有 dependencies 或 description
 *
 * 对应架构文档中"模块生命周期考核"阶段：
 *   健康 / 需治理 / 需拆分 / 陈旧
 */

import { join } from 'node:path';
import { stat } from 'node:fs/promises';
import {
  pathExists,
  readJsonFile,
  listFiles,
  readFileOptional,
} from '../../utils/file-utils.js';
import {
  getAiWorkspacePath,
  getArchitecturePath,
  getContractPath,
  getChangelogsPath,
  ARCHITECTURE_MD,
  CONTRACT_MD,
} from '../../utils/path-utils.js';
import type { ModuleDefinition, ModuleHealth, ModuleMetadata } from '../../types/module.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('module-health');

/** 文件"陈旧"阈值（30 天，单位 ms） */
const STALE_THRESHOLD_MS = 30 * 24 * 60 * 60 * 1000;

// ─── 类型定义 ─────────────────────────────────────────────────

/** 模块健康报告 */
export interface ModuleHealthReport {
  /** 模块路径（相对于项目根目录） */
  modulePath: string;

  /** 模块名称 */
  moduleName: string;

  /** 综合健康状态 */
  status: 'healthy' | 'needs_review' | 'needs_split' | 'stale';

  /** 检查到的问题列表 */
  issues: HealthIssue[];

  /** 最后更新时间（ms，来自 architecture.md 的 mtime） */
  lastUpdated?: number;
}

/** 单项健康问题 */
export interface HealthIssue {
  /**
   * 问题类型：
   * - changelog_backlog：Changelog 积压，知识未同步到三件套
   * - knowledge_drift：知识漂移（architecture.md 与实际可能不一致）
   * - boundary_unclear：模块边界不清晰
   * - missing_docs：缺少关键文档
   * - stale_content：内容长期未更新
   */
  type:
    | 'changelog_backlog'
    | 'knowledge_drift'
    | 'boundary_unclear'
    | 'missing_docs'
    | 'stale_content';

  /** 问题描述 */
  description: string;

  /** 严重程度 */
  severity: 'low' | 'medium' | 'high';
}

// ─── ModuleHealthChecker 类 ───────────────────────────────────

/**
 * 模块健康检查器
 *
 * 对模块的 .aiworkspace/ 目录执行系列检查，
 * 综合所有检查结果判定模块健康状态。
 */
export class ModuleHealthChecker {
  constructor(private readonly projectRoot: string) {}

  // ─── 单模块检查 ─────────────────────────────────────────────

  /**
   * 考核单个模块的健康状态
   *
   * @param modulePath 模块路径（相对或绝对均可，最终解析为绝对路径检查）
   * @returns 健康报告
   */
  async check(modulePath: string): Promise<ModuleHealthReport> {
    // 解析绝对路径
    const absPath = resolveAbsolute(this.projectRoot, modulePath);
    const aiWsPath = getAiWorkspacePath(absPath);

    log.debug('checking module health', { modulePath, absPath });

    // 读取模块元数据（module.json）
    let moduleName = modulePath;
    let metadata: ModuleMetadata | undefined;
    const moduleJsonPath = join(aiWsPath, 'module.json');

    if (await pathExists(moduleJsonPath)) {
      try {
        metadata = await readJsonFile<ModuleMetadata>(moduleJsonPath);
        moduleName = metadata.name ?? modulePath;
      } catch {
        // module.json 损坏，算作 missing_docs
      }
    }

    const issues: HealthIssue[] = [];

    // 检查 1：缺少关键文档
    await this.checkMissingDocs(absPath, issues);

    // 检查 2：内容陈旧
    await this.checkStaleContent(absPath, issues);

    // 检查 3：Changelog 积压
    await this.checkChangelogBacklog(absPath, issues);

    // 检查 4：模块边界不清晰
    this.checkBoundaryUnclear(metadata, issues);

    // 读取 architecture.md 的最后修改时间
    const archPath = getArchitecturePath(absPath);
    let lastUpdated: number | undefined;
    if (await pathExists(archPath)) {
      try {
        const s = await stat(archPath);
        lastUpdated = s.mtimeMs;
      } catch {
        // 忽略
      }
    }

    // 综合判定状态
    const status = deriveStatus(issues);

    return {
      modulePath,
      moduleName,
      status,
      issues,
      lastUpdated,
    };
  }

  // ─── 批量检查 ────────────────────────────────────────────────

  /**
   * 考核所有模块
   *
   * @returns 各模块的健康报告列表
   */
  async checkAll(): Promise<ModuleHealthReport[]> {
    // 从项目根的 .aiworkspace/index.md 解析模块路径列表
    const modulePaths = await this.discoverModules();
    log.info('checking all modules', { count: modulePaths.length });

    const reports: ModuleHealthReport[] = [];
    for (const mp of modulePaths) {
      try {
        const report = await this.check(mp);
        reports.push(report);
      } catch (err) {
        log.warn('failed to check module', { modulePath: mp, err });
      }
    }

    return reports;
  }

  // ─── 私有检查方法 ────────────────────────────────────────────

  /**
   * 检查 1：缺少关键文档（architecture.md / contract.md）
   *
   * 严重程度：high（缺少 architecture.md），medium（缺少 contract.md）
   */
  private async checkMissingDocs(absPath: string, issues: HealthIssue[]): Promise<void> {
    const archPath = getArchitecturePath(absPath);
    const contractPath = getContractPath(absPath);

    if (!(await pathExists(archPath))) {
      issues.push({
        type: 'missing_docs',
        description: `Missing architecture.md: ${ARCHITECTURE_MD} not found in .aiworkspace/`,
        severity: 'high',
      });
    }

    if (!(await pathExists(contractPath))) {
      issues.push({
        type: 'missing_docs',
        description: `Missing contract.md: ${CONTRACT_MD} not found in .aiworkspace/`,
        severity: 'medium',
      });
    }
  }

  /**
   * 检查 2：内容陈旧（文件最后修改时间 > 30 天）
   *
   * 检查 architecture.md 和 contract.md 的 mtime。
   * 严重程度：medium
   */
  private async checkStaleContent(absPath: string, issues: HealthIssue[]): Promise<void> {
    const now = Date.now();

    for (const fileName of [ARCHITECTURE_MD, CONTRACT_MD]) {
      const filePath = join(getAiWorkspacePath(absPath), fileName);
      if (!(await pathExists(filePath))) continue;

      try {
        const s = await stat(filePath);
        const ageMs = now - s.mtimeMs;

        if (ageMs > STALE_THRESHOLD_MS) {
          const ageDays = Math.floor(ageMs / (24 * 60 * 60 * 1000));
          issues.push({
            type: 'stale_content',
            description: `${fileName} has not been updated for ${ageDays} days (threshold: 30 days)`,
            severity: 'medium',
          });
        }
      } catch {
        // stat 失败，忽略此项检查
      }
    }
  }

  /**
   * 检查 3：Changelog 积压
   *
   * 判断：changelogs/ 目录有 .md 文件，但 architecture.md 的修改时间早于最新 changelog。
   * 说明 changelog 有新内容但尚未提炼到 architecture.md。
   * 严重程度：high
   */
  private async checkChangelogBacklog(absPath: string, issues: HealthIssue[]): Promise<void> {
    const changelogsDir = getChangelogsPath(absPath);
    const archPath = getArchitecturePath(absPath);

    if (!(await pathExists(changelogsDir))) return;
    if (!(await pathExists(archPath))) return; // 已在 missing_docs 中处理

    const changelogFiles = await listFiles(changelogsDir, '.md');
    if (changelogFiles.length === 0) return;

    try {
      const archStat = await stat(archPath);
      let latestChangelogMtime = 0;

      for (const file of changelogFiles) {
        const fileStat = await stat(join(changelogsDir, file));
        if (fileStat.mtimeMs > latestChangelogMtime) {
          latestChangelogMtime = fileStat.mtimeMs;
        }
      }

      if (latestChangelogMtime > archStat.mtimeMs) {
        const lagMs = latestChangelogMtime - archStat.mtimeMs;
        const lagDays = Math.floor(lagMs / (24 * 60 * 60 * 1000));

        issues.push({
          type: 'changelog_backlog',
          description:
            `changelogs/ has ${changelogFiles.length} file(s) with content newer than architecture.md ` +
            `(lag: ~${lagDays} day(s)). Consider refining changelogs into architecture.md.`,
          severity: 'high',
        });
      }
    } catch {
      // stat 失败，忽略
    }
  }

  /**
   * 检查 4：模块边界不清晰
   *
   * 判断：module.json 缺少 dependencies 字段或 description 字段。
   * 严重程度：medium（缺少其中一个），high（两者都缺）
   */
  private checkBoundaryUnclear(
    metadata: ModuleMetadata | undefined,
    issues: HealthIssue[],
  ): void {
    if (!metadata) {
      issues.push({
        type: 'boundary_unclear',
        description: 'module.json is missing or unreadable. Cannot verify module boundaries.',
        severity: 'high',
      });
      return;
    }

    const missingFields: string[] = [];

    if (!metadata.description || metadata.description.trim() === '') {
      missingFields.push('description');
    }

    if (!metadata.dependencies) {
      missingFields.push('dependencies');
    }

    if (missingFields.length > 0) {
      issues.push({
        type: 'boundary_unclear',
        description: `module.json is missing field(s): ${missingFields.join(', ')}. Boundary definition is incomplete.`,
        severity: missingFields.length >= 2 ? 'high' : 'medium',
      });
    }
  }

  // ─── 模块发现 ────────────────────────────────────────────────

  /**
   * 从项目根 .aiworkspace/index.md 解析已注册的模块路径列表
   *
   * index.md 格式约定（每行一个模块）：
   *   - `<relativePath>` — <name>: <description>
   *
   * 若 index.md 不存在，仅检查根模块本身。
   */
  private async discoverModules(): Promise<string[]> {
    const indexPath = join(this.projectRoot, '.aiworkspace', 'index.md');
    const paths: string[] = [];

    if (await pathExists(indexPath)) {
      const content = await readFileOptional(indexPath);
      if (content) {
        // 解析每行，提取 ` ... ` 中的路径
        const lines = content.split('\n');
        for (const line of lines) {
          const match = line.match(/`([^`]+)`/);
          if (match && match[1]) {
            paths.push(match[1].trim());
          }
        }
      }
    }

    // 兜底：如果没有解析到任何模块，把项目根本身作为唯一模块
    if (paths.length === 0) {
      paths.push('.');
    }

    return paths;
  }
}

// ─── 内部工具函数 ─────────────────────────────────────────────

/**
 * 根据问题列表派生综合健康状态
 *
 * 规则：
 * - 有 high 级 missing_docs → needs_review（缺文档是最严重的）
 * - 有 high 级 changelog_backlog → needs_review
 * - 有 high 级 boundary_unclear → needs_review
 * - 只有 stale_content（medium） → stale
 * - 无问题 → healthy
 *
 * @param issues 问题列表
 * @returns 综合健康状态
 */
function deriveStatus(issues: HealthIssue[]): ModuleHealthReport['status'] {
  if (issues.length === 0) return 'healthy';

  const hasHighSeverity = issues.some((i) => i.severity === 'high');
  const onlyStale =
    issues.every((i) => i.type === 'stale_content') &&
    issues.every((i) => i.severity !== 'high');

  if (hasHighSeverity) return 'needs_review';
  if (onlyStale) return 'stale';

  // medium 级问题但不只是 stale
  return 'needs_review';
}

/**
 * 将路径解析为绝对路径（已是绝对路径则直接返回）
 *
 * @param projectRoot 项目根目录
 * @param modulePath  模块路径（相对或绝对）
 */
function resolveAbsolute(projectRoot: string, modulePath: string): string {
  if (modulePath === '.') return projectRoot;
  // 简单判断：以 / 或驱动器字母开头的视为绝对路径（Windows/Unix 兼容）
  if (modulePath.startsWith('/') || /^[A-Za-z]:/.test(modulePath)) {
    return modulePath;
  }
  return join(projectRoot, modulePath);
}

// --- Backward-compat aliases (index.ts uses HealthCheckResult, HealthCheckDetail) ---
export type HealthCheckResult = ModuleHealthReport;
export type HealthCheckDetail = HealthIssue;
