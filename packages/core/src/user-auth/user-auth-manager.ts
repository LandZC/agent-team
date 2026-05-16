/**
 * 用户认证管理器（UserAuthManager）
 *
 * 用户登录认证的统一入口。组合验证、密码哈希、会话管理三个子模块。
 *
 * 职责：
 * 1. 用户登录（验证输入 → 校验密码 → 生成会话）
 * 2. 用户注册（验证输入 → 哈希密码 → 存储用户）
 * 3. 会话验证（检查令牌有效性和过期）
 * 4. 会话注销
 *
 * ─── 与 auth/ 模块的关系 ────────────────────────────────────
 * auth/ 模块处理「外部服务凭据管理」（API Key、OAuth Token 等）。
 * 本模块处理「终端用户身份认证」—— 这是两个不同的职责域。
 * 本模块不依赖 auth/ 模块的任何实现。
 */

import {
  validateLoginRequest,
  validateRegisterRequest,
  validatePassword,
} from './validator.js';
import { hashPassword, verifyPassword } from './password-hash.js';
import { SessionManager } from './session-manager.js';
import type {
  LoginRequest,
  LoginResult,
  RegisterRequest,
  UserProfile,
  UserRecord,
  UserStore,
  UserSessionStore,
  SessionInfo,
  UserRole,
} from './types.js';
import { createLogger } from '../utils/logger.js';

const log = createLogger('user-auth:manager');

// ─── 用户认证管理器 ───────────────────────────────────────────

export class UserAuthManager {
  private readonly userStore: UserStore;
  private readonly sessionManager: SessionManager;

  /**
   * @param userStore 用户存储实现
   * @param sessionStore 会话存储实现
   */
  constructor(userStore: UserStore, sessionStore: UserSessionStore) {
    this.userStore = userStore;
    this.sessionManager = new SessionManager(sessionStore);
  }

  // ─── 用户登录 ───────────────────────────────────────────────

  /**
   * 用户登录
   *
   * 三步流程：
   * 1. 验证输入格式
   * 2. 查找用户并校验密码
   * 3. 生成会话令牌
   *
   * @param request 登录请求（username + password）
   * @returns 登录结果
   */
  async login(request: LoginRequest): Promise<LoginResult> {
    // 第一步：验证输入格式
    const inputValidation = validateLoginRequest(request);
    if (!inputValidation.valid) {
      log.warn('Login input validation failed', {
        errors: inputValidation.errors,
      });
      return {
        success: false,
        error: inputValidation.errors.join('; '),
      };
    }

    const normalizedUsername = request.username.trim().toLowerCase();

    // 第二步：查找用户
    const user = await this.userStore.findByUsername(normalizedUsername);
    if (!user) {
      log.warn('Login failed: user not found', { username: normalizedUsername });
      return {
        success: false,
        error: 'Invalid username or password',
      };
    }

    // 第三步：校验密码
    const passwordValid = verifyPassword(
      request.password,
      user.passwordHash,
      user.passwordSalt,
    );

    if (!passwordValid) {
      log.warn('Login failed: invalid password', { username: normalizedUsername });
      return {
        success: false,
        error: 'Invalid username or password',
      };
    }

    // 第四步：生成会话
    const session = await this.sessionManager.createSession(normalizedUsername);

    log.info('User logged in successfully', { username: normalizedUsername });

    return {
      success: true,
      sessionToken: session.token,
      user: this.toUserProfile(user),
    };
  }

  // ─── 用户注册 ───────────────────────────────────────────────

  /**
   * 注册新用户
   *
   * @param request 注册请求
   * @returns 登录结果（注册成功后自动登录）
   */
  async register(request: RegisterRequest): Promise<LoginResult> {
    // 验证输入格式
    const inputValidation = validateRegisterRequest(request);
    if (!inputValidation.valid) {
      log.warn('Registration input validation failed', {
        errors: inputValidation.errors,
      });
      return {
        success: false,
        error: inputValidation.errors.join('; '),
      };
    }

    const normalizedUsername = request.username.trim().toLowerCase();
    const normalizedEmail = request.email.trim().toLowerCase();

    // 检查用户名是否已存在
    const existingUser = await this.userStore.findByUsername(normalizedUsername);
    if (existingUser) {
      return {
        success: false,
        error: 'Username already exists',
      };
    }

    // 检查邮箱是否已存在
    const existingEmail = await this.userStore.findByEmail(normalizedEmail);
    if (existingEmail) {
      return {
        success: false,
        error: 'Email already registered',
      };
    }

    // 哈希密码
    const { hash, salt } = hashPassword(request.password);

    // 创建用户记录
    const userRecord: UserRecord = {
      username: normalizedUsername,
      email: normalizedEmail,
      passwordHash: hash,
      passwordSalt: salt,
      role: 'user',
      createdAt: Date.now(),
      lastLoginAt: null,
    };

    await this.userStore.create(userRecord);

    log.info('User registered successfully', { username: normalizedUsername });

    // 注册成功后自动登录
    return this.login({
      username: normalizedUsername,
      password: request.password,
    });
  }

  // ─── 会话管理 ───────────────────────────────────────────────

  /**
   * 验证会话令牌
   *
   * @param token 会话令牌
   * @returns 如果有效返回 SessionInfo，否则返回 null
   */
  async validateSession(token: string): Promise<SessionInfo | null> {
    return this.sessionManager.validateSession(token);
  }

  /**
   * 注销（结束会话）
   *
   * @param token 会话令牌
   */
  async logout(token: string): Promise<void> {
    await this.sessionManager.revokeSession(token);
    log.info('User logged out');
  }

  /**
   * 清理过期会话
   */
  async cleanExpiredSessions(): Promise<number> {
    return this.sessionManager.cleanExpiredSessions();
  }

  // ─── 密码修改 ───────────────────────────────────────────────

  /**
   * 修改密码
   *
   * @param username 用户名
   * @param oldPassword 旧密码
   * @param newPassword 新密码
   * @returns 是否成功
   */
  async changePassword(
    username: string,
    oldPassword: string,
    newPassword: string,
  ): Promise<{ success: boolean; error?: string }> {
    const normalizedUsername = username.trim().toLowerCase();

    // 查找用户
    const user = await this.userStore.findByUsername(normalizedUsername);
    if (!user) {
      return { success: false, error: 'User not found' };
    }

    // 验证旧密码
    const oldValid = verifyPassword(oldPassword, user.passwordHash, user.passwordSalt);
    if (!oldValid) {
      return { success: false, error: 'Current password is incorrect' };
    }

    // 验证新密码强度
    const passwordValidation = validatePassword(newPassword);
    if (!passwordValidation.valid) {
      return {
        success: false,
        error: passwordValidation.errors.join('; '),
      };
    }

    // 哈希新密码
    const { hash, salt } = hashPassword(newPassword);

    // 更新密码
    await this.userStore.updatePassword(normalizedUsername, hash, salt);

    log.info('Password changed', { username: normalizedUsername });
    return { success: true };
  }

  // ─── 私有方法 ───────────────────────────────────────────────

  /** 将 UserRecord 转为公开的 UserProfile */
  private toUserProfile(user: UserRecord): UserProfile {
    return {
      username: user.username,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
    };
  }
}
