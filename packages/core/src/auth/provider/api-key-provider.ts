/**
 * API Key 认证提供者
 *
 * 处理 HTTP Bearer Token / API Key 认证。
 * 用于外部服务（如 GitHub、OpenAI、Anthropic）的 API Key 管理。
 */

import type { AuthProvider, AuthValidationResult } from '../types.js';

/** 常见 API Key 前缀模式 */
const KEY_PATTERNS: ReadonlyArray<{ prefix: string; minLen: number; source: string }> = [
  { prefix: 'ghp_', minLen: 36, source: 'GitHub Personal Access Token' },
  { prefix: 'gho_', minLen: 36, source: 'GitHub OAuth Access Token' },
  { prefix: 'sk-', minLen: 20, source: 'OpenAI / Anthropic API Key' },
  { prefix: 'AKIA', minLen: 20, source: 'AWS Access Key ID' },
  { prefix: 'eyJ', minLen: 20, source: 'JWT Token (base64)' },
];

export const apiKeyProvider: AuthProvider = {
  type: 'api-key',

  validate(secret: string): AuthValidationResult {
    if (!secret || secret.length === 0) {
      return { valid: false, detail: 'API Key cannot be empty' };
    }

    // 尝试识别 Key 来源
    const matched = KEY_PATTERNS.find(
      (p) => secret.startsWith(p.prefix) && secret.length >= p.minLen,
    );

    if (matched) {
      return {
        valid: true,
        detail: `${matched.source} (${secret.length} chars)`,
        maskedCredential: `${secret.slice(0, Math.min(matched.prefix.length, 4))}****${secret.slice(-3)}`,
      };
    }

    // 未知格式但非空的 API Key
    return {
      valid: true,
      detail: `API Key (${secret.length} chars, unrecognized format)`,
      maskedCredential: `${secret.slice(0, 4)}****${secret.slice(-3)}`,
    };
  },

  buildAuthHeader(secret: string): string {
    return `Bearer ${secret}`;
  },
};
