/**
 * 会话管理器（SessionManager）
 *
 * 将 Pi Agent 执行生命周期与 SessionStore 持久化打通。
 * 负责：
 * - 在 Agent 执行前创建 SessionRecord（状态：running）
 * - 执行完成后更新状态（completed / failed）
 * - 将摘要条目同步到 SessionIndex
 * - 提供查询接口（按 agentId / 日期 / 最近 N 条）
 *
 * 设计原则：
 * - 纯可选增强：调用方不必依赖此类，SessionStore 和 SessionIndex 均可独立使用
 * - 无状态运行时：SessionManager 本身不持有 running agent 状态，由 AgentFactory 负责
 * - 幂等保存：所有写操作通过 SessionStore 保证文件级幂等
 */

import { SessionStore } from './session-store.js';
import { SessionIndex } from './session-index.js';
import type { SessionRecord } from './session-store.js';
import type { SessionIndexEntry } from './session-index.js';
import { createLogger } from '../utils/logger.js';

const logger = createLogger('SessionManager');

// ─── 类型定义 ────────────────────────────────────────────────────────────────

/** 创建会话时的可选元数据 */
export interface CreateSessionOptions {
  /** 关联的任务 ID（可选） */
  taskId?: string;

  /** 关联的执行计划 ID（可选） */
  planId?: string;

  /** 附加元数据 */
  metadata?: Record<string, unknown>;
}

/** 会话执行结果（用于关闭会话） */
export interface SessionOutcome {
  /** 是否成功 */
  success: boolean;

  /** 输出摘要（传给 result 字段） */
  output: string;

  /** 错误信息（失败时） */
  error?: string;

  /** 消息轮数 */
  messageCount?: number;

  /** Token 用量 */
  tokenCount?: number;
}

/** 会话管理器配置 */
export interface SessionManagerConfig {
  /** sessions 持久化目录 */
  sessionsDir: string;
}

// ─── SessionManager 类 ───────────────────────────────────────────────────────

/**
 * 会话管理器
 *
 * 封装 SessionStore + SessionIndex，提供面向执行生命周期的高层接口。
 */
export class SessionManager {
  private readonly store: SessionStore;
  private readonly index: SessionIndex;

  constructor(config: SessionManagerConfig) {
    this.store = new SessionStore(config.sessionsDir);
    this.index = new SessionIndex(config.sessionsDir);
  }

  /**
   * 从外部 Store 和 Index 构建（依赖注入用）
   */
  static fromStoreAndIndex(store: SessionStore, index: SessionIndex): SessionManager {
    // 构建一个临时配置，用一个不存在的路径占位（store 和 index 来自外部）
    const manager = new SessionManager({ sessionsDir: '__placeholder__' });
    // 用注入的实例替换内部字段
    Object.defineProperty(manager, 'store', { value: store, writable: false });
    Object.defineProperty(manager, 'index', { value: index, writable: false });
    return manager;
  }

  // ─── 生命周期 ─────────────────────────────────────────────────────────────

  /**
   * 在 Agent 执行开始前创建 session 记录
   *
   * @param agentId - 关联的 Agent ID
   * @param options - 可选元数据
   * @returns 新创建的 SessionRecord（含唯一 sessionId）
   */
  async startSession(agentId: string, options?: CreateSessionOptions): Promise<SessionRecord> {
    const session = await this.store.create(agentId, options?.taskId);

    // 注入可选字段
    if (options?.planId !== undefined || options?.metadata) {
      const updates: Partial<SessionRecord> = {};
      if (options.planId !== undefined) {
        updates.metadata = { ...session.metadata, planId: options.planId };
      }
      if (options.metadata) {
        updates.metadata = { ...session.metadata, ...options.planId ? { planId: options.planId } : {}, ...options.metadata };
      }
      if (Object.keys(updates).length > 0) {
        await this.store.update(session.id, updates);
      }
    }

    // 同步到索引
    await this.index.add(session);

    logger.info(`Session started: ${session.id} (agentId=${agentId}, taskId=${options?.taskId ?? 'none'})`);
    return session;
  }

  /**
   * 在 Agent 执行完成后关闭 session 记录
   *
   * 根据 outcome.success 决定调用 complete 还是 fail。
   *
   * @param sessionId - 目标 session ID
   * @param outcome - 执行结果
   */
  async closeSession(sessionId: string, outcome: SessionOutcome): Promise<void> {
    // 更新消息轮数 / token 用量（如有）
    if (outcome.messageCount !== undefined || outcome.tokenCount !== undefined) {
      await this.store.update(sessionId, {
        messageCount: outcome.messageCount ?? 0,
        tokenCount: outcome.tokenCount ?? 0,
      });
    }

    if (outcome.success) {
      await this.store.complete(sessionId, outcome.output);
      logger.info(`Session completed: ${sessionId}`);
    } else {
      await this.store.fail(sessionId, outcome.error ?? 'unknown error');
      logger.warn(`Session failed: ${sessionId} — ${outcome.error}`);
    }

    // 重新加载最新 session 状态并更新索引
    const updated = await this.store.get(sessionId);
    if (updated) {
      await this.index.add(updated);
    }
  }

  /**
   * 将 session 标记为 aborted（外部中止）
   *
   * @param sessionId - 目标 session ID
   */
  async abortSession(sessionId: string): Promise<void> {
    await this.store.update(sessionId, {
      status: 'aborted',
      endedAt: Date.now(),
    });

    const updated = await this.store.get(sessionId);
    if (updated) {
      await this.index.add(updated);
    }

    logger.info(`Session aborted: ${sessionId}`);
  }

  // ─── 查询接口 ─────────────────────────────────────────────────────────────

  /**
   * 获取单个 session 完整记录
   */
  async getSession(sessionId: string): Promise<SessionRecord | undefined> {
    return this.store.get(sessionId);
  }

  /**
   * 列出某个 agent 的 session（按时间降序）
   *
   * @param agentId - Agent ID
   * @param limit - 最多返回条数（可选）
   */
  async listByAgent(agentId: string, limit?: number): Promise<SessionRecord[]> {
    return this.store.listByAgent(agentId, limit);
  }

  /**
   * 列出某一天的所有 session
   *
   * @param date - 日期字符串（"YYYY-MM-DD"）
   */
  async listByDate(date: string): Promise<SessionRecord[]> {
    return this.store.listByDate(date);
  }

  /**
   * 列出最近 N 条 session（跨所有 agent）
   *
   * @param limit - 返回条数
   */
  async listRecent(limit: number): Promise<SessionRecord[]> {
    return this.store.listRecent(limit);
  }

  /**
   * 按 agent 查询索引摘要（轻量，不读取完整 JSON 文件）
   */
  queryIndexByAgent(agentId: string): SessionIndexEntry[] {
    return this.index.queryByAgent(agentId);
  }

  /**
   * 按日期范围查询索引摘要
   */
  queryIndexByDateRange(from: string, to: string): SessionIndexEntry[] {
    return this.index.queryByDateRange(from, to);
  }

  /**
   * 按状态查询索引摘要
   */
  queryIndexByStatus(status: string): SessionIndexEntry[] {
    return this.index.queryByStatus(status);
  }

  // ─── 便捷方法 ─────────────────────────────────────────────────────────────

  /**
   * 包裹一个异步执行函数，自动管理 session 生命周期
   *
   * 示例：
   * ```typescript
   * const result = await sessionManager.withSession('programmer', { taskId: 't-1' }, async () => {
   *   return agentFactory.runSubagent(definition, knowledge, task);
   * });
   * ```
   *
   * @param agentId - Agent ID
   * @param options - session 选项
   * @param fn - 实际执行的异步函数，返回 { success, output, error? }
   */
  async withSession<T extends { success: boolean; output: string; error?: string; sessionId?: string }>(
    agentId: string,
    options: CreateSessionOptions,
    fn: () => Promise<T>,
  ): Promise<T & { sessionId: string }> {
    const session = await this.startSession(agentId, options);

    try {
      const result = await fn();

      await this.closeSession(session.id, {
        success: result.success,
        output: result.output,
        error: result.error,
      });

      return { ...result, sessionId: session.id };
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      await this.closeSession(session.id, {
        success: false,
        output: '',
        error: errorMsg,
      });
      throw err;
    }
  }

  // ─── 统计 ─────────────────────────────────────────────────────────────────

  /**
   * 加载索引（显式预加载，避免懒加载延迟）
   */
  async loadIndex(): Promise<void> {
    await this.index.load();
  }

  /**
   * 返回底层 SessionStore（供外部直接操作）
   */
  getStore(): SessionStore {
    return this.store;
  }

  /**
   * 返回底层 SessionIndex（供外部直接操作）
   */
  getIndex(): SessionIndex {
    return this.index;
  }
}
