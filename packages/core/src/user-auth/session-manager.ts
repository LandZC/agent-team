/**
 * 会话管理器
 *
 * 管理用户登录后的会话令牌：生成、验证、注销、过期清理。
 * 使用 Node.js 内置 crypto.randomBytes 生成安全的会话令牌。
 *
 * ─── 令牌格式 ───────────────────────────────────────────────
 * 会话令牌：sess_<32字节随机hex>（64 hex 字符）
 * 示例：sess_a1b2c3d4e5f6789012345678abcdef0123456789abcdef0123456789abcdef
 */

import { randomBytes } from 'node:crypto';
import type { SessionInfo, UserSessionStore } from './types.js';
import { createLogger } from '../utils/logger.js';

const log = createLogger('user-auth:session');

// ─── 常量 ─────────────────────────────────────────────────────

/** 会话令牌前缀 */
const TOKEN_PREFIX = 'sess_';
/** 令牌随机部分字节数 */
const TOKEN_RANDOM_BYTES = 32;
/** 默认会话过期时间（24 小时，毫秒） */
const DEFAULT_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

// ─── 会话管理器 ───────────────────────────────────────────────

export class SessionManager {
  private readonly store: UserSessionStore;
  private readonly sessionTtlMs: number;

  /**
   * @param store 会话存储
   * @param sessionTtlMs 会话过期时间（毫秒，默认 24 小时）
   */
  constructor(store: UserSessionStore, sessionTtlMs: number = DEFAULT_SESSION_TTL_MS) {
    this.store = store;
    this.sessionTtlMs = sessionTtlMs;
  }

  /**
   * 为用户创建新的会话
   *
   * @param username 用户名
   * @returns 会话信息
   */
  async createSession(username: string): Promise<SessionInfo> {
    const now = Date.now();

    const session: SessionInfo = {
      token: this.generateToken(),
      username,
      expiresAt: now + this.sessionTtlMs,
      createdAt: now,
      revoked: false,
    };

    await this.store.save(session);

    log.info('Session created', {
      username,
      expiresAt: new Date(session.expiresAt).toISOString(),
    });

    return session;
  }

  /**
   * 验证会话令牌是否有效
   *
   * @param token 会话令牌
   * @returns 如果有效返回 SessionInfo，否则返回 null
   */
  async validateSession(token: string): Promise<SessionInfo | null> {
    // 基本格式校验
    if (!token || !token.startsWith(TOKEN_PREFIX)) {
      return null;
    }

    const session = await this.store.findByToken(token);
    if (!session) {
      return null;
    }

    // 检查是否已注销
    if (session.revoked) {
      log.debug('Session revoked', { token: maskToken(token) });
      return null;
    }

    // 检查是否过期
    if (Date.now() > session.expiresAt) {
      log.debug('Session expired', { token: maskToken(token) });
      return null;
    }

    return session;
  }

  /**
   * 注销会话
   *
   * @param token 会话令牌
   */
  async revokeSession(token: string): Promise<void> {
    await this.store.revoke(token);
    log.info('Session revoked', { token: maskToken(token) });
  }

  /**
   * 清理所有过期会话
   *
   * @returns 清理的会话数
   */
  async cleanExpiredSessions(): Promise<number> {
    const count = await this.store.cleanExpired();
    if (count > 0) {
      log.info('Expired sessions cleaned', { count });
    }
    return count;
  }

  // ─── 私有方法 ───────────────────────────────────────────────

  /**
   * 生成安全的会话令牌
   *
   * 格式：sess_<64 hex 字符>
   * 熵：256 bits
   */
  private generateToken(): string {
    const randomPart = randomBytes(TOKEN_RANDOM_BYTES).toString('hex');
    return `${TOKEN_PREFIX}${randomPart}`;
  }
}

// ─── 工具 ─────────────────────────────────────────────────────

/**
 * 脱敏会话令牌（日志输出用）
 *
 * 显示前 12 个字符，剩余用 * 替代
 *
 * @param token 完整令牌
 * @returns 脱敏后的令牌
 */
export function maskToken(token: string): string {
  if (!token || token.length <= 12) {
    return token ?? 'unknown';
  }
  return token.slice(0, 12) + '****';
}
