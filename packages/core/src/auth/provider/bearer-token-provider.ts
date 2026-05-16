/**
 * Bearer Token 认证提供者
 *
 * 处理 HTTP Bearer Token 认证（JWT、Opaque Token 等）。
 * 与 API Key 的区别：Bearer Token 通常是服务颁发的临时令牌，可能有较短有效期。
 */

import type { AuthProvider, AuthValidationResult } from '../types.js';

export const bearerTokenProvider: AuthProvider = {
  type: 'bearer-token',

  validate(secret: string): AuthValidationResult {
    if (!secret || secret.length === 0) {
      return { valid: false, detail: 'Bearer Token cannot be empty' };
    }

    // JWT 检测：三段式 base64url
    const isJwt = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(secret);
    const parts = secret.split('.');

    if (isJwt && parts.length === 3) {
      // 尝试解析 JWT payload 获取过期时间
      let payloadInfo = '';
      try {
        const payload = JSON.parse(
          Buffer.from(parts[1]!, 'base64url').toString('utf-8'),
        );
        if (payload.exp) {
          const expDate = new Date(payload.exp * 1000);
          payloadInfo = `, expires ${expDate.toISOString()}`;
        }
      } catch {
        // 解析失败不影响验证结果
      }

      return {
        valid: true,
        detail: `JWT Bearer Token (${secret.length} chars${payloadInfo})`,
        maskedCredential: `${secret.slice(0, 4)}****${secret.slice(-3)}`,
      };
    }

    // 非 JWT 的 Bearer Token
    return {
      valid: true,
      detail: `Bearer Token (${secret.length} chars)`,
      maskedCredential: `${secret.slice(0, 4)}****${secret.slice(-3)}`,
    };
  },

  buildAuthHeader(secret: string): string {
    return `Bearer ${secret}`;
  },
};
