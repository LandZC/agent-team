/**
 * 会话索引（SessionIndex）
 *
 * 维护所有 session 的轻量摘要索引，存储于 <sessionsDir>/index.json。
 * 支持按 agentId、日期范围、状态等多维度快速检索，避免遍历大量 JSON 文件。
 *
 * 职责：
 * - 加载/保存全量索引文件
 * - 新增/查询 session 摘要条目
 * - 为 HR 日采提供高效检索入口
 */

import { join } from 'node:path';
import {
  readJsonFile,
  writeJsonFile,
  pathExists,
} from '../utils/file-utils.js';
import type { SessionRecord } from './session-store.js';
import { createLogger } from '../utils/logger.js';

const log = createLogger('session-index');

// ─── 类型定义 ─────────────────────────────────────────────────

/** 索引文件中每条 session 的摘要信息 */
export interface SessionIndexEntry {
  /** Session ID */
  sessionId: string;

  /** 关联的 Agent ID */
  agentId: string;

  /** 关联的任务 ID（可选） */
  taskId?: string;

  /** 会话状态 */
  status: string;

  /** 启动时间戳（ms） */
  startedAt: number;

  /** 结束时间戳（ms，结束后设置） */
  endedAt?: number;
}

// ─── SessionIndex 类 ──────────────────────────────────────────

/**
 * 会话索引管理器
 *
 * 索引文件路径：<sessionsDir>/index.json
 */
export class SessionIndex {
  private readonly indexPath: string;

  /** 内存中的索引条目列表 */
  private entries: SessionIndexEntry[] = [];

  /** 是否已从磁盘加载 */
  private loaded = false;

  constructor(sessionsDir: string) {
    this.indexPath = join(sessionsDir, 'index.json');
  }

  // ─── 加载 / 保存 ────────────────────────────────────────────

  /**
   * 从磁盘加载索引文件
   * 文件不存在时初始化为空列表
   */
  async load(): Promise<void> {
    if (await pathExists(this.indexPath)) {
      try {
        const data = await readJsonFile<{ entries: SessionIndexEntry[] }>(this.indexPath);
        this.entries = data.entries ?? [];
        log.info('index loaded', { count: this.entries.length });
      } catch (err) {
        log.warn('failed to load index, starting fresh', { err });
        this.entries = [];
      }
    } else {
      this.entries = [];
      log.info('no existing index, starting fresh');
    }
    this.loaded = true;
  }

  /**
   * 将当前索引写入磁盘
   */
  async save(): Promise<void> {
    await writeJsonFile(this.indexPath, { entries: this.entries });
    log.debug('index saved', { count: this.entries.length });
  }

  // ─── 写入操作 ───────────────────────────────────────────────

  /**
   * 将 SessionRecord 添加到索引（若已存在则更新）
   *
   * @param session 要添加的 SessionRecord
   */
  async add(session: SessionRecord): Promise<void> {
    await this.ensureLoaded();

    const entry: SessionIndexEntry = {
      sessionId: session.id,
      agentId: session.agentId,
      taskId: session.taskId,
      status: session.status,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
    };

    // 已存在则覆盖，保持幂等
    const idx = this.entries.findIndex((e) => e.sessionId === session.id);
    if (idx >= 0) {
      this.entries[idx] = entry;
    } else {
      this.entries.push(entry);
    }

    await this.save();
    log.debug('index entry added/updated', { sessionId: session.id });
  }

  // ─── 查询操作 ───────────────────────────────────────────────

  /**
   * 按 Agent ID 查询所有 session 摘要
   *
   * @param agentId Agent ID
   * @returns 匹配的索引条目列表（按 startedAt 降序）
   */
  queryByAgent(agentId: string): SessionIndexEntry[] {
    const results = this.entries.filter((e) => e.agentId === agentId);
    return results.sort((a, b) => b.startedAt - a.startedAt);
  }

  /**
   * 按日期范围查询 session 摘要
   *
   * @param from 起始日期字符串（"YYYY-MM-DD"，含）
   * @param to   结束日期字符串（"YYYY-MM-DD"，含）
   * @returns 匹配的索引条目列表（按 startedAt 降序）
   */
  queryByDateRange(from: string, to: string): SessionIndexEntry[] {
    const fromTs = new Date(`${from}T00:00:00.000Z`).getTime();
    const toTs = new Date(`${to}T23:59:59.999Z`).getTime();

    const results = this.entries.filter(
      (e) => e.startedAt >= fromTs && e.startedAt <= toTs,
    );
    return results.sort((a, b) => b.startedAt - a.startedAt);
  }

  /**
   * 按状态查询 session 摘要
   *
   * @param status 状态字符串（如 "running" / "completed" / "failed" / "aborted"）
   * @returns 匹配的索引条目列表（按 startedAt 降序）
   */
  queryByStatus(status: string): SessionIndexEntry[] {
    const results = this.entries.filter((e) => e.status === status);
    return results.sort((a, b) => b.startedAt - a.startedAt);
  }

  // ─── 私有工具 ────────────────────────────────────────────────

  /**
   * 确保索引已从磁盘加载
   * 若尚未加载则自动触发 load()
   */
  private async ensureLoaded(): Promise<void> {
    if (!this.loaded) {
      await this.load();
    }
  }
}

// --- Backward-compat alias (index.ts uses SessionQuery) ---
export interface SessionQuery {
  agentId?: string;
  taskId?: string;
  modulePath?: string;
  status?: string;
  since?: number;
  until?: number;
  limit?: number;
}
