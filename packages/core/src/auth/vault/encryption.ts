/**
 * 凭据加密（AES-256-GCM）
 *
 * 对凭据的 secret 部分进行加密存储，确保敏感信息在磁盘上以密文保存。
 * 加密密钥来源于环境变量或派生自机器标识。
 *
 * ─── 密钥管理策略 ───────────────────────────────────────────
 * 1. 优先使用环境变量 AGENTIC_OS_MASTER_KEY（32字节 hex 编码）
 * 2. 未设置时，从机器级密钥链派生（当前 fallback：派生自 hostname + os user）
 * 3. 每次加密生成随机 IV，密文 = IV + authTag + ciphertext
 *
 * ─── 安全说明 ──────────────────────────────────────────────
 * - 算法：AES-256-GCM（认证加密，防篡改）
 * - IV 长度：12 字节（推荐值）
 * - authTag 长度：16 字节
 * - 导出的密文为 hex 编码字符串
 */

import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'node:crypto';
import { createLogger } from '../../utils/logger.js';
import { homedir, hostname } from 'node:os';
import { userInfo } from 'node:os';

const log = createLogger('auth:encryption');

// ─── 常量 ─────────────────────────────────────────────────────

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;        // GCM 推荐的 IV 长度
const AUTH_TAG_LENGTH = 16;  // GCM 认证标签长度
const KEY_LENGTH = 32;       // 256 bits

// ─── 密钥管理 ─────────────────────────────────────────────────

/**
 * 获取加密密钥
 *
 * 优先级：
 * 1. AGENTIC_OS_MASTER_KEY 环境变量（32字节 hex）
 * 2. 派生密钥（hostname + username + homedir）
 */
function getMasterKey(): Buffer {
  const envKey = process.env['AGENTIC_OS_MASTER_KEY'];
  if (envKey) {
    const key = Buffer.from(envKey, 'hex');
    if (key.length === KEY_LENGTH) {
      return key;
    }
    log.warn('AGENTIC_OS_MASTER_KEY invalid length, falling back to derived key');
  }

  // 派生密钥：不依赖外部密钥管理服务时的 fallback
  const seed = [
    hostname(),
    userInfo().username,
    homedir(),
    'agentic-os-v1', // 密钥版本，轮换时修改此值
  ].join(':');
  
  return createHash('sha256').update(seed).digest();
}

// ─── 加密 / 解密 ─────────────────────────────────────────────

/**
 * 加密明文
 *
 * @param plaintext 明文（UTF-8 字符串）
 * @returns hex 编码的密文（格式：iv(24 hex) + authTag(32 hex) + ciphertext）
 */
export function encrypt(plaintext: string): string {
  const key = getMasterKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });

  const ciphertext = Buffer.concat([
    cipher.update(plaintext, 'utf-8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  // 格式：iv(hex) + authTag(hex) + ciphertext(hex)
  return iv.toString('hex') + authTag.toString('hex') + ciphertext.toString('hex');
}

/**
 * 解密密文
 *
 * @param encrypted hex 编码的密文
 * @returns 明文字符串
 * @throws Error 如果密钥错误或密文被篡改
 */
export function decrypt(encrypted: string): string {
  const key = getMasterKey();

  const ivHex = encrypted.slice(0, IV_LENGTH * 2);
  const authTagHex = encrypted.slice(IV_LENGTH * 2, IV_LENGTH * 2 + AUTH_TAG_LENGTH * 2);
  const ciphertextHex = encrypted.slice(IV_LENGTH * 2 + AUTH_TAG_LENGTH * 2);

  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const ciphertext = Buffer.from(ciphertextHex, 'hex');

  const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
  decipher.setAuthTag(authTag);

  return decipher.update(ciphertext, undefined, 'utf-8') + decipher.final('utf-8');
}

/**
 * 判断字符串是否为加密格式
 */
export function isEncrypted(text: string): boolean {
  // 加密格式：iv(24) + authTag(32) + ciphertext(至少1) = 至少 57 hex 字符
  return /^[0-9a-f]{57,}$/i.test(text);
}
