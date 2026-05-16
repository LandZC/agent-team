/**
 * OAuth2 认证提供者
 *
 * 处理 OAuth2 授权码流程的 Token 管理。
 * 封装 access token + refresh token 的生命周期。
 *
 * 注意：此提供者不实现完整的 OAuth2 授权码流程（需要用户浏览器交互），
 * 仅管理已获取的 Token 的存储、刷新和注入。
 */

import type { AuthProvider, AuthValidationResult } from '../types.js';

/** OAuth2 配置 */
export interface OAuth2Config {
  /** Client ID */
  clientId: string;
  /** Token endpoint URL */
  tokenEndpoint: string;
  /** 授权范围 */
  scopes?: string[];
}

// ─── Token 解析 ───────────────────────────────────────────────

/**
 * 解析 access token 获取基本信息
 *
 * JWT 格式：尝试解析 payload
 * Opaque 格式：仅返回长度信息
 */
function parseAccessToken(token: string): { type: 'jwt' | 'opaque'; expiry?: number } {
  const parts = token.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(
        Buffer.from(parts[1]!, 'base64url').toString('utf-8'),
      );
      if (payload.exp) {
        return { type: 'jwt', expiry: payload.exp * 1000 };
      }
    } catch {
      // fall through
    }
    return { type: 'jwt' };
  }
  return { type: 'opaque' };
}

// ─── AuthProvider 实现 ────────────────────────────────────────

export const oauth2Provider: AuthProvider = {
  type: 'oauth2',

  validate(secret: string): AuthValidationResult {
    // OAuth2 secret 格式: "access_token[:refresh_token]"
    if (!secret || secret.length === 0) {
      return { valid: false, detail: 'OAuth2 token cannot be empty' };
    }

    const [accessToken] = secret.split(':');

    if (!accessToken || accessToken.length === 0) {
      return { valid: false, detail: 'Access token cannot be empty' };
    }

    const info = parseAccessToken(accessToken);
    const expiryInfo = info.expiry
      ? `, expires ${new Date(info.expiry).toISOString()}`
      : ', no expiry info';

    return {
      valid: true,
      detail: `OAuth2 ${info.type} token (${accessToken.length} chars${expiryInfo})`,
      maskedCredential: `${accessToken.slice(0, 4)}****${accessToken.slice(-3)}`,
    };
  },

  buildAuthHeader(secret: string): string {
    const [accessToken] = secret.split(':');
    return `Bearer ${accessToken ?? secret}`;
  },
};

/**
 * 从 JWT token 中提取 payload
 *
 * @param token JWT token
 * @returns 解析后的 payload 对象，解析失败返回 null
 */
export function extractJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    return JSON.parse(Buffer.from(parts[1]!, 'base64url').toString('utf-8'));
  } catch {
    return null;
  }
}

/**
 * 检查 token 是否过期
 *
 * @param token JWT access token
 * @param bufferMs 提前过期缓冲时间（ms），默认 60000（1分钟）
 * @returns true 表示已过期
 */
export function isTokenExpired(token: string, bufferMs: number = 60_000): boolean {
  const payload = extractJwtPayload(token);
  if (!payload || typeof payload.exp !== 'number') return false;

  return Date.now() >= payload.exp * 1000 - bufferMs;
}
