/**
 * Module Index 管理
 *
 * 解析和管理根模块的 index.md（全树模块列表）。
 * index.md 格式：markdown 表格，三列：相对路径 | 模块名 | 定位描述。
 */

import type { ModuleIndexEntry } from '../types/module.js';
import { readTextFile, writeTextFile, fileExists } from '../utils/file-utils.js';
import { getIndexPath } from '../utils/path-utils.js';
import { createLogger } from '../utils/logger.js';

const logger = createLogger('module-index');

/**
 * 模块索引管理器
 *
 * 负责：
 * - 从 .aiworkspace/index.md 加载模块条目
 * - 提供按名称/路径查找的方法
 * - 添加/移除条目后持久化回 index.md
 */
export class ModuleIndex {
  private entries: ModuleIndexEntry[] = [];
  private readonly projectRoot: string;

  constructor(projectRoot: string) {
    this.projectRoot = projectRoot;
  }

  // ─────────────────────────────────────────────
  // 加载 & 保存
  // ─────────────────────────────────────────────

  /**
   * 从 .aiworkspace/index.md 加载所有条目。
   * 文件不存在时 entries 保持为空数组。
   */
  async load(): Promise<void> {
    const indexPath = getIndexPath(this.projectRoot);
    if (!(await fileExists(indexPath))) {
      logger.warn('index.md not found, starting with empty index', indexPath);
      this.entries = [];
      return;
    }
    const content = await readTextFile(indexPath);
    this.entries = this.parseIndexTable(content);
    logger.info(`Loaded ${this.entries.length} modules from index.md`);
  }

  /**
   * 将当前条目持久化到 .aiworkspace/index.md。
   * 文件不存在时自动创建（含父目录）。
   */
  async save(): Promise<void> {
    const indexPath = getIndexPath(this.projectRoot);
    const content = this.renderIndexTable();
    await writeTextFile(indexPath, content);
    logger.info(`Saved ${this.entries.length} modules to index.md`);
  }

  // ─────────────────────────────────────────────
  // 查询
  // ─────────────────────────────────────────────

  /** 获取所有模块条目（只读） */
  getEntries(): ReadonlyArray<ModuleIndexEntry> {
    return this.entries;
  }

  /**
   * 按模块名查找
   * @param name 模块名（module.json 中的 name 字段）
   */
  findByName(name: string): ModuleIndexEntry | undefined {
    return this.entries.find((e) => e.name === name);
  }

  /**
   * 按相对路径查找（支持 `.` 表示根模块）
   * @param relativePath 相对于项目根目录的路径，如 `packages/core`
   */
  findByPath(relativePath: string): ModuleIndexEntry | undefined {
    return this.entries.find((e) => e.relativePath === relativePath);
  }

  // ─────────────────────────────────────────────
  // 变更
  // ─────────────────────────────────────────────

  /**
   * 添加新模块条目（若同路径已存在则覆盖）并持久化。
   */
  async addEntry(entry: ModuleIndexEntry): Promise<void> {
    const existingIdx = this.entries.findIndex(
      (e) => e.relativePath === entry.relativePath,
    );
    if (existingIdx >= 0) {
      // 覆盖已有条目
      this.entries[existingIdx] = entry;
      logger.debug('Updated existing index entry', entry.relativePath);
    } else {
      this.entries.push(entry);
      logger.debug('Added new index entry', entry.relativePath);
    }
    await this.save();
  }

  /**
   * 从 index 中移除指定路径的条目并持久化。
   * 条目不存在时静默忽略。
   */
  async removeEntry(relativePath: string): Promise<void> {
    const idx = this.entries.findIndex((e) => e.relativePath === relativePath);
    if (idx < 0) {
      logger.warn('removeEntry: entry not found', relativePath);
      return;
    }
    this.entries.splice(idx, 1);
    logger.debug('Removed index entry', relativePath);
    await this.save();
  }

  // ─────────────────────────────────────────────
  // 内部：解析 & 渲染
  // ─────────────────────────────────────────────

  /**
   * 解析 index.md 的 markdown 表格。
   *
   * 期望格式：
   * ```markdown
   * # Module Index
   *
   * | 相对路径 | 模块名 | 定位 |
   * |---------|--------|------|
   * | .       | root   | 根模块 |
   * ```
   *
   * - 跳过标题行（第一行，以 `#` 开头）
   * - 跳过分隔行（只含 `|`、`-`、`:` 和空格的行）
   * - 跳过表头行（第一个非分隔管道行，内容为列名）
   */
  private parseIndexTable(content: string): ModuleIndexEntry[] {
    const entries: ModuleIndexEntry[] = [];

    const lines = content.split('\n');
    // 跟踪是否已经跳过了表头行（列名行）
    let headerSkipped = false;

    for (const raw of lines) {
      const line = raw.trim();

      // 跳过空行和标题行
      if (!line || line.startsWith('#')) continue;

      // 只处理管道分隔行
      if (!line.startsWith('|')) continue;

      // 跳过分隔行（如 |---|---|---|）
      if (this._isSeparatorLine(line)) continue;

      // 第一个实际数据行是列名（表头），跳过
      if (!headerSkipped) {
        headerSkipped = true;
        continue;
      }

      // 解析数据行
      const cols = line
        .split('|')
        // 去掉首尾空字符串（因为行首/尾有 `|`）
        .slice(1, -1)
        // trim 空格后再去掉可能存在的反引号包裹（如 `packages/core`）
        .map((c) => c.trim().replace(/^`|`$/g, ''));

      // 至少需要 3 列
      if (cols.length < 3) continue;

      const [relativePath, name, description] = cols;
      if (!relativePath || !name) continue;

      entries.push({ relativePath, name, description: description ?? '' });
    }

    return entries;
  }

  /**
   * 生成 index.md 内容（markdown 表格格式）。
   */
  private renderIndexTable(): string {
    const header = '# Module Index\n';
    const tableHeader = '| 相对路径 | 模块名 | 定位 |';
    const separator = '|----------|--------|------|';

    // 路径使用反引号包裹，与 index.md 的既有格式保持一致
    const rows = this.entries.map(
      (e) => `| \`${e.relativePath}\` | ${e.name} | ${e.description} |`,
    );

    return [header, tableHeader, separator, ...rows, ''].join('\n');
  }

  /**
   * 判断一行是否为表格分隔行（仅含 `|`、`-`、`:` 和空格）
   */
  private _isSeparatorLine(line: string): boolean {
    return /^\|[\s\-:|]+\|$/.test(line);
  }
}
