/**
 * Basic Auth 认证提供者
 *
 * 处理 HTTP Basic Authentication 的用户名:密码认证。
 * 用于外部服务（如 Jira、Jenkins）的 Basic Auth 凭据管理。
 *
 * 注意：这不是系统用户登录认证，而是 Agent 访问外部服务时的凭据封装。
 */

import type { AuthProvider, AuthValidationResult } from '../types.js';

// ─── AuthProvider 实现 ────────────────────────────────────────

export const basicAuthProvider: AuthProvider = {
  type: 'basic-auth',

  validate(secret: string): AuthValidationResult {
    // secret 格式: "username:password"（管道符传入时拼接）
    if (!secret || !secret.includes(':')) {
      return {
        valid: false,
        detail: 'Basic Auth secret must be in format "username:password"',
      };
    }

    const colonIndex = secret.indexOf(':');
    const username = secret.slice(0, colonIndex);
    const password = secret.slice(colonIndex + 1);

    if (!username || username.length === 0) {
      return {
        valid: false,
        detail: 'Username cannot be empty',
      };
    }

    if (!password || password.length === 0) {
      return {
        valid: false,
        detail: 'Password cannot be empty',
      };
    }

    return {
      valid: true,
      detail: `Basic Auth credential for user "${username}"`,
      maskedCredential: `${username}:***`,
    };
  },

  buildAuthHeader(secret: string): string {
    const colonIndex = secret.indexOf(':');
    const username = secret.slice(0, colonIndex);
    const password = secret.slice(colonIndex + 1);

    const encoded = Buffer.from(`${username}:${password}`).toString('base64');
    return `Basic ${encoded}`;
  },
};
