/**
 * SSH Key 认证提供者
 *
 * 处理 SSH 私钥认证。
 * 用于外部服务（如 GitHub、GitLab）的 SSH 密钥管理。
 */

import type { AuthProvider, AuthValidationResult } from '../types.js';

/** SSH 私钥头部标识 */
const SSH_KEY_HEADERS = [
  '-----BEGIN OPENSSH PRIVATE KEY-----',
  '-----BEGIN RSA PRIVATE KEY-----',
  '-----BEGIN EC PRIVATE KEY-----',
  '-----BEGIN DSA PRIVATE KEY-----',
  '-----BEGIN ED25519 PRIVATE KEY-----',
];

/** 支持的 SSH 公钥算法前缀 */
const SSH_PUBKEY_PREFIXES = [
  'ssh-rsa',
  'ssh-ed25519',
  'ecdsa-sha2-nistp256',
  'ecdsa-sha2-nistp384',
  'ecdsa-sha2-nistp521',
];

export const sshKeyProvider: AuthProvider = {
  type: 'ssh-key',

  validate(secret: string): AuthValidationResult {
    if (!secret || secret.length === 0) {
      return { valid: false, detail: 'SSH key cannot be empty' };
    }

    // 检测私钥格式
    const isPrivateKey = SSH_KEY_HEADERS.some((header) => secret.includes(header));

    if (isPrivateKey) {
      // 识别具体私钥类型
      const keyType = SSH_KEY_HEADERS.find((h) => secret.includes(h)) ?? 'Unknown';
      const keyName = keyType.replace('-----BEGIN ', '').replace(' PRIVATE KEY-----', '');

      return {
        valid: true,
        detail: `SSH ${keyName} private key (${secret.length} chars)`,
        maskedCredential: `${keyName} private key`,
      };
    }

    // 检测公钥格式
    const isPublicKey = SSH_PUBKEY_PREFIXES.some((prefix) =>
      secret.startsWith(prefix),
    );

    if (isPublicKey) {
      const algo = secret.split(' ')[0] ?? 'Unknown';
      return {
        valid: true,
        detail: `SSH public key (${algo})`,
        maskedCredential: `${algo} public key`,
      };
    }

    // 既不是私钥也不是公钥
    return {
      valid: false,
      detail: 'Not a valid SSH key format',
    };
  },

  buildAuthHeader(_secret: string): string {
    // SSH 不使用 HTTP Authorization header
    // SSH 认证通过 SSH Agent 或直接使用私钥文件
    throw new Error('SSH keys do not use HTTP Authorization headers; use ssh-agent or identity file');
  },
};
