/**
 * 会话存储（SessionStore）
 *
 * 管理多个 Agent 的会话记录，每个 session 以 JSON 文件形式持久化。
 * 存储路径：<sessionsDir>/<agentId>/<sessionId>.json
 *
 * 职责：
 * - 创建、更新、完成、失败会话记录
 * - 按 agent、日期、最近 N 条检索
 * - 维护会话状态生命周期
 */

import { join } from 'node:path';
import { readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import {
  readJsonFile,
  writeJsonFile,
  ensureDir,
  pathExists,
  listDirectories,
} from '../utils/file-utils.js';
import { createLogger } from '../utils/logger.js';

const log = createLogger('session-store');

// ─── SessionRecord 定义 ────────────────────────────────────────

/** 会话记录 */
export interface SessionRecord {
  /** 会话唯一标识 */
  id: string;

  /** 关联的 Agent ID */
  agentId: string;

  /** 关联的任务 ID（可选） */
  taskId?: string;

  /** 关联的计划 ID（可选） */
  planId?: string;

  /** 会话状态 */
  status: 'running' | 'completed' | 'failed' | 'aborted';

  /** 启动时间戳（ms） */
  startedAt: number;

  /** 结束时间戳（ms，结束后设置） */
  endedAt?: number;

  /** 消息轮数 */
  messageCount: number;

  /** Token 用量 */
  tokenCount: number;

  /** 最终结果摘要（completed 后设置） */
  result?: string;

  /** 附加元数据（自由扩展） */
  metadata: Record<string, unknown>;
}

// ─── SessionStore 类 ──────────────────────────────────────────

/**
 * 会话存储
 *
 * 每个 session 以独立 JSON 文件存储，路径规则：
 *   <sessionsDir>/<agentId>/<sessionId>.json
 */
export class SessionStore {
  private readonly sessionsDir: string;

  constructor(sessionsDir: string) {
    this.sessionsDir = sessionsDir;
  }

  // ─── 写入操作 ───────────────────────────────────────────────

  /**
   * 创建新的 session 记录
   *
   * @param agentId 关联的 Agent ID
   * @param taskId  关联的任务 ID（可选）
   * @returns 新创建的 SessionRecord
   */
  async create(agentId: string, taskId?: string): Promise<SessionRecord> {
    const session: SessionRecord = {
      id: randomUUID(),
      agentId,
      taskId,
      status: 'running',
      startedAt: Date.now(),
      messageCount: 0,
      tokenCount: 0,
      metadata: {},
    };

    await this.saveSession(session);
    log.info('session created', { sessionId: session.id, agentId });
    return session;
  }

  /**
   * 更新 session 字段（部分更新）
   *
   * @param sessionId 目标 session ID
   * @param updates   要更新的字段
   */
  async update(sessionId: string, updates: Partial<SessionRecord>): Promise<void> {
    const session = await this.loadSessionOrThrow(sessionId);
    const updated: SessionRecord = { ...session, ...updates, id: session.id };
    await this.saveSession(updated);
    log.debug('session updated', { sessionId, keys: Object.keys(updates) });
  }

  /**
   * 标记 session 完成
   *
   * @param sessionId 目标 session ID
   * @param result    最终结果摘要
   */
  async complete(sessionId: string, result: string): Promise<void> {
    await this.update(sessionId, {
      status: 'completed',
      endedAt: Date.now(),
      result,
    });
    log.info('session completed', { sessionId });
  }

  /**
   * 标记 session 失败
   *
   * @param sessionId 目标 session ID
   * @param error     错误信息
   */
  async fail(sessionId: string, error: string): Promise<void> {
    await this.update(sessionId, {
      status: 'failed',
      endedAt: Date.now(),
      result: `ERROR: ${error}`,
    });
    log.warn('session failed', { sessionId, error });
  }

  // ─── 读取操作 ───────────────────────────────────────────────

  /**
   * 获取单个 session
   *
   * @param sessionId 目标 session ID
   * @returns SessionRecord 或 undefined（不存在时）
   */
  async get(sessionId: string): Promise<SessionRecord | undefined> {
    // 需要遍历所有 agent 目录查找
    const agentDirs = await listDirectories(this.sessionsDir);
    for (const agentId of agentDirs) {
      const filePath = this.sessionFilePath(agentId, sessionId);
      if (await pathExists(filePath)) {
        return this.loadSession(sessionId, agentId);
      }
    }
    return undefined;
  }

  /**
   * 列出某个 agent 的所有 session（按 startedAt 降序）
   *
   * @param agentId Agent ID
   * @param limit   最多返回条数（可选）
   */
  async listByAgent(agentId: string, limit?: number): Promise<SessionRecord[]> {
    const agentDir = join(this.sessionsDir, agentId);
    if (!(await pathExists(agentDir))) return [];

    const files: string[] = await readdir(agentDir);
    const jsonFiles: string[] = files.filter((f: string) => f.endsWith('.json'));

    const sessions = await Promise.all(
      jsonFiles.map(async (file: string) => {
        const sessionId = file.replace('.json', '');
        return this.loadSession(sessionId, agentId);
      }),
    );

    // 过滤掉加载失败的（undefined），按时间降序排序
    const valid: SessionRecord[] = sessions.filter((s): s is SessionRecord => s !== undefined);
    valid.sort((a: SessionRecord, b: SessionRecord) => b.startedAt - a.startedAt);

    return limit ? valid.slice(0, limit) : valid;
  }

  /**
   * 列出某一天的所有 session
   *
   * @param date 日期字符串，格式 "YYYY-MM-DD"
   */
  async listByDate(date: string): Promise<SessionRecord[]> {
    // 将 date 转为当天的起止时间戳
    const dayStart = new Date(`${date}T00:00:00.000Z`).getTime();
    const dayEnd = new Date(`${date}T23:59:59.999Z`).getTime();

    const agentDirs = await listDirectories(this.sessionsDir);
    const results: SessionRecord[] = [];

    for (const agentId of agentDirs) {
      const agentSessions = await this.listByAgent(agentId);
      for (const s of agentSessions) {
        if (s.startedAt >= dayStart && s.startedAt <= dayEnd) {
          results.push(s);
        }
      }
    }

    results.sort((a, b) => b.startedAt - a.startedAt);
    return results;
  }

  /**
   * 列出最近 N 个 session（跨所有 agent，按 startedAt 降序）
   *
   * @param limit 返回条数
   */
  async listRecent(limit: number): Promise<SessionRecord[]> {
    const agentDirs = await listDirectories(this.sessionsDir);
    const allSessions: SessionRecord[] = [];

    for (const agentId of agentDirs) {
      const sessions = await this.listByAgent(agentId);
      allSessions.push(...sessions);
    }

    allSessions.sort((a, b) => b.startedAt - a.startedAt);
    return allSessions.slice(0, limit);
  }

  // ─── 私有方法 ────────────────────────────────────────────────

  /** 构造 session 文件路径 */
  private sessionFilePath(agentId: string, sessionId: string): string {
    return join(this.sessionsDir, agentId, `${sessionId}.json`);
  }

  /**
   * 将 session 写入文件（自动创建目录）
   *
   * @param session 要保存的 SessionRecord
   */
  private async saveSession(session: SessionRecord): Promise<void> {
    const agentDir = join(this.sessionsDir, session.agentId);
    await ensureDir(agentDir);
    const filePath = this.sessionFilePath(session.agentId, session.id);
    await writeJsonFile(filePath, session);
  }

  /**
   * 从文件加载 session（已知 agentId 时使用）
   *
   * @param sessionId 目标 session ID
   * @param agentId   Agent ID（已知时提供，避免遍历）
   * @returns SessionRecord 或 undefined
   */
  private async loadSession(
    sessionId: string,
    agentId: string,
  ): Promise<SessionRecord | undefined> {
    const filePath = this.sessionFilePath(agentId, sessionId);
    try {
      return await readJsonFile<SessionRecord>(filePath);
    } catch (err) {
      log.warn('failed to load session', { sessionId, agentId, err });
      return undefined;
    }
  }

  /**
   * 加载 session，不存在时抛出错误
   *
   * @param sessionId 目标 session ID
   */
  private async loadSessionOrThrow(sessionId: string): Promise<SessionRecord> {
    const session = await this.get(sessionId);
    if (!session) {
      throw new Error(`Session not found: ${sessionId}`);
    }
    return session;
  }
}

// --- Backward-compat alias (index.ts uses SessionMetadata) ---
export type SessionMetadata = SessionRecord;
