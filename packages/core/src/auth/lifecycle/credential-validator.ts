/**
 * 凭据验证器
 *
 * 检查凭据是否过期、被吊销、或格式异常。
 * 用于在运行时注入凭据前的预检。
 */

import type { CredentialMeta, CredentialValidateResult } from '../types.js';

/**
 * 验证凭据元信息
 *
 * @param meta 凭据元信息
 * @returns 验证结果
 */
export function validateCredentialMeta(meta: CredentialMeta): CredentialValidateResult {
  // 检查吊销状态
  if (meta.revoked || meta.status === 'revoked') {
    return {
      valid: false,
      error: 'Credential has been revoked',
    };
  }

  // 检查过期
  if (meta.expiresAt !== null) {
    const remaining = meta.expiresAt - Date.now();
    if (remaining <= 0) {
      return {
        valid: false,
        error: 'Credential has expired',
      };
    }
    return {
      valid: true,
      remainingTtlMs: remaining,
    };
  }

  // 永不过期
  return { valid: true };
}

/**
 * 批量验证凭据，返回有效和无效的列表
 */
export function validateAll(metas: CredentialMeta[]): {
  valid: CredentialMeta[];
  invalid: Array<{ meta: CredentialMeta; error: string }>;
} {
  const valid: CredentialMeta[] = [];
  const invalid: Array<{ meta: CredentialMeta; error: string }> = [];

  for (const meta of metas) {
    const result = validateCredentialMeta(meta);
    if (result.valid) {
      valid.push(meta);
    } else {
      invalid.push({ meta, error: result.error ?? 'Unknown error' });
    }
  }

  return { valid, invalid };
}
