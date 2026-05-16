/**
 * 密码哈希工具
 *
 * 使用 Node.js 内置 crypto.scryptSync 进行密码哈希存储和比对。
 * 零外部依赖。
 *
 * ─── 算法 ───────────────────────────────────────────────────
 * - 哈希算法：scrypt（N=2^14, r=8, p=1）
 * - 盐：随机 16 字节
 * - 输出：hex 编码
 *
 * ─── 安全说明 ──────────────────────────────────────────────
 * - scrypt 是内存硬哈希函数，抗 GPU/ASIC 攻击
 * - 每次存储自动生成新盐
 * - 不存储明文密码
 */

import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';

// ─── 常量 ─────────────────────────────────────────────────────

/** scrypt 成本参数 */
const SCRYPT_N = 16384; // 2^14
const SCRYPT_R = 8;
const SCRYPT_P = 1;
/** 盐长度（字节） */
const SALT_LENGTH = 16;
/** 派生密钥长度（字节） */
const KEY_LENGTH = 64;

// ─── 公共 API ─────────────────────────────────────────────────

/**
 * 对密码进行哈希处理
 *
 * @param password 明文密码
 * @returns { hash: string, salt: string } 哈希值和盐（均为 hex 编码）
 */
export function hashPassword(password: string): { hash: string; salt: string } {
  const salt = randomBytes(SALT_LENGTH);
  const hash = scryptSync(password, salt, KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });

  return {
    hash: hash.toString('hex'),
    salt: salt.toString('hex'),
  };
}

/**
 * 验证密码是否与存储的哈希匹配
 *
 * @param password 明文密码
 * @param storedHash 存储的哈希值（hex 编码）
 * @param storedSalt 存储的盐（hex 编码）
 * @returns 是否匹配
 */
export function verifyPassword(
  password: string,
  storedHash: string,
  storedSalt: string,
): boolean {
  try {
    const salt = Buffer.from(storedSalt, 'hex');
    const hash = scryptSync(password, salt, KEY_LENGTH, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
    });

    const expectedHash = Buffer.from(storedHash, 'hex');

    // 使用 timing-safe 比较防止时序攻击
    if (hash.length !== expectedHash.length) {
      return false;
    }

    return timingSafeEqual(hash, expectedHash);
  } catch {
    // 任何错误（如 malformed hex）都视为不匹配
    return false;
  }
}
