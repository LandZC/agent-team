/**
 * 凭据日志脱敏
 *
 * 在日志输出时对凭据进行脱敏处理，避免敏感信息泄露。
 * 只保留前缀（前 4 位）+ 星号 + 后缀（后 3 位）。
 *
 * 示例：
 *   "ghp_abcdefghij1234567890" → "ghp_******890"
 *   "sk-your-secret-key-here"  → "sk-y******ere"
 *   "AKIAIOSFODNN7EXAMPLE"     → "AKIA******PLE"
 */

// ─── 脱敏规则 ─────────────────────────────────────────────────

/** 脱敏配置 */
export interface MaskOptions {
  /** 保留的前缀字符数，默认 4 */
  readonly prefixLength: number;
  /** 保留的后缀字符数，默认 3 */
  readonly suffixLength: number;
  /** 掩码字符，默认 '*' */
  readonly maskChar: string;
  /** 最小掩码长度，默认 4 */
  readonly minMaskLength: number;
}

const DEFAULT_MASK_OPTIONS: MaskOptions = {
  prefixLength: 4,
  suffixLength: 3,
  maskChar: '*',
  minMaskLength: 4,
};

// ─── 核心函数 ─────────────────────────────────────────────────

/**
 * 脱敏凭据字符串
 *
 * @param secret 原始凭据
 * @param options 脱敏选项
 * @returns 脱敏后的字符串（如 "sk-y******ere"）
 */
export function maskCredential(
  secret: string,
  options: Partial<MaskOptions> = {},
): string {
  const opts = { ...DEFAULT_MASK_OPTIONS, ...options };
  const len = secret.length;

  if (len === 0) return '';

  // 太短的字符串完整显示
  if (len <= opts.prefixLength + opts.suffixLength + opts.minMaskLength) {
    return secret.slice(0, opts.prefixLength) + opts.maskChar.repeat(opts.minMaskLength);
  }

  const prefix = secret.slice(0, opts.prefixLength);
  const suffix = secret.slice(-opts.suffixLength);
  const masked = opts.maskChar.repeat(len - opts.prefixLength - opts.suffixLength);

  return `${prefix}${masked}${suffix}`;
}

/**
 * 脱敏 HTTP Authorization 头值
 *
 * 对 "Bearer sk-xxx..." 或 "Basic base64..." 等格式的 Authorization 头进行脱敏
 *
 * @param headerValue Authorization 头值
 * @returns 脱敏后的头值
 */
export function maskAuthHeader(headerValue: string): string {
  if (!headerValue) return '';

  // 尝试解析 Bearer token
  if (headerValue.startsWith('Bearer ')) {
    const token = headerValue.slice(7);
    return `Bearer ${maskCredential(token)}`;
  }

  // 尝试解析 Basic auth
  if (headerValue.startsWith('Basic ')) {
    return 'Basic <masked>';
  }

  // 其他格式：整体脱敏
  return maskCredential(headerValue);
}

/**
 * 脱敏环境变量值
 *
 * 对环境变量值进行脱敏，用于日志输出
 *
 * @param key 环境变量名
 * @param value 环境变量值
 * @returns 脱敏后的 "key=value" 字符串
 */
export function maskEnvVar(key: string, value: string): string {
  // 对于常见 API Key 环境变量名，进行脱敏
  const apiKeyPatterns = [
    'TOKEN', 'API_KEY', 'SECRET', 'PASSWORD', 'CREDENTIAL',
    'ACCESS_KEY', 'SECRET_KEY', 'AUTH',
  ];
  const isSecret = apiKeyPatterns.some((pat) => key.toUpperCase().includes(pat));

  if (isSecret) {
    return `${key}=${maskCredential(value)}`;
  }

  return `${key}=${value}`;
}
