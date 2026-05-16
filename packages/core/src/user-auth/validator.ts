/**
 * 用户输入验证器
 *
 * 验证用户登录/注册时的输入格式。
 * 独立的验证层，不依赖存储或其他模块。
 */

import type {
  LoginRequest,
  RegisterRequest,
  InputValidationResult,
  PasswordValidationResult,
  PasswordPolicy,
} from './types.js';

// ─── 默认密码策略 ─────────────────────────────────────────────

const DEFAULT_PASSWORD_POLICY: PasswordPolicy = {
  minLength: 8,
  requireUppercase: true,
  requireLowercase: true,
  requireDigit: true,
  requireSpecialChar: true,
};

// ─── 常量 ─────────────────────────────────────────────────────

const SPECIAL_CHARS_REGEX = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/;
const UPPERCASE_REGEX = /[A-Z]/;
const LOWERCASE_REGEX = /[a-z]/;
const DIGIT_REGEX = /\d/;
const USERNAME_REGEX = /^[a-zA-Z0-9_\-.]{3,32}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ─── 公共 API ─────────────────────────────────────────────────

/**
 * 验证密码强度
 *
 * @param password 明文密码
 * @param policy 密码策略（可选，使用默认策略）
 * @returns 验证结果
 */
export function validatePassword(
  password: string,
  policy: PasswordPolicy = DEFAULT_PASSWORD_POLICY,
): PasswordValidationResult {
  const errors: string[] = [];

  if (!password || password.length < policy.minLength) {
    errors.push(`Password must be at least ${policy.minLength} characters long`);
  }

  if (policy.requireUppercase && !UPPERCASE_REGEX.test(password)) {
    errors.push('Password must contain at least one uppercase letter');
  }

  if (policy.requireLowercase && !LOWERCASE_REGEX.test(password)) {
    errors.push('Password must contain at least one lowercase letter');
  }

  if (policy.requireDigit && !DIGIT_REGEX.test(password)) {
    errors.push('Password must contain at least one digit');
  }

  if (policy.requireSpecialChar && !SPECIAL_CHARS_REGEX.test(password)) {
    errors.push('Password must contain at least one special character');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * 验证用户名格式
 *
 * @param username 用户名
 * @returns 验证结果
 */
export function validateUsername(username: string): InputValidationResult {
  const errors: string[] = [];

  if (!username || username.trim().length === 0) {
    return { valid: false, errors: ['Username is required'] };
  }

  if (!USERNAME_REGEX.test(username)) {
    errors.push(
      'Username must be 3-32 characters, alphanumeric with hyphens, underscores, or dots',
    );
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * 验证邮箱格式
 *
 * @param email 邮箱地址
 * @returns 验证结果
 */
export function validateEmail(email: string): InputValidationResult {
  const errors: string[] = [];

  if (!email || email.trim().length === 0) {
    return { valid: false, errors: ['Email is required'] };
  }

  if (!EMAIL_REGEX.test(email)) {
    errors.push('Invalid email format');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * 验证登录请求
 *
 * @param request 登录请求
 * @returns 验证结果
 */
export function validateLoginRequest(request: LoginRequest): InputValidationResult {
  const errors: string[] = [];

  // 验证用户名
  if (!request.username || request.username.trim().length === 0) {
    errors.push('Username is required');
  }

  // 验证密码
  if (!request.password || request.password.length === 0) {
    errors.push('Password is required');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * 验证注册请求
 *
 * @param request 注册请求
 * @returns 验证结果
 */
export function validateRegisterRequest(request: RegisterRequest): InputValidationResult {
  const errors: string[] = [];

  // 用户名验证
  const usernameResult = validateUsername(request.username);
  errors.push(...usernameResult.errors);

  // 邮箱验证
  const emailResult = validateEmail(request.email);
  errors.push(...emailResult.errors);

  // 密码验证
  const passwordResult = validatePassword(request.password);
  errors.push(...passwordResult.errors);

  return {
    valid: errors.length === 0,
    errors,
  };
}
