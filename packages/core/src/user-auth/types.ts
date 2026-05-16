/**
 * 用户认证模块类型定义
 *
 * 定义用户登录、注册、会话相关的类型。
 * 所有用户身份认证相关的类型收敛于此。
 *
 * ─── 语义界定 ───────────────────────────────────────────────
 * 此模块处理「终端用户身份认证」（User Login/Authentication），
 * 与 auth/ 模块（外部服务凭据管理）是两个不同的职责域。
 */

// ─── 用户标识 ─────────────────────────────────────────────────

/** 用户标识 */
export interface UserIdentity {
  /** 用户名或邮箱 */
  readonly username: string;
}

// ─── 认证输入 ─────────────────────────────────────────────────

/** 登录请求 */
export interface LoginRequest {
  /** 用户名或邮箱 */
  readonly username: string;
  /** 明文密码 */
  readonly password: string;
}

/** 注册请求 */
export interface RegisterRequest {
  /** 用户名 */
  readonly username: string;
  /** 邮箱 */
  readonly email: string;
  /** 明文密码 */
  readonly password: string;
}

// ─── 认证结果 ─────────────────────────────────────────────────

/** 登录结果 */
export interface LoginResult {
  /** 是否成功 */
  readonly success: boolean;
  /** 失败原因（success=false 时有效） */
  readonly error?: string;
  /** 会话令牌（success=true 时有效） */
  readonly sessionToken?: string;
  /** 用户信息（success=true 时有效） */
  readonly user?: UserProfile;
}

/** 用户公开信息 */
export interface UserProfile {
  /** 用户名 */
  readonly username: string;
  /** 邮箱 */
  readonly email: string;
  /** 角色 */
  readonly role: UserRole;
  /** 创建时间戳（ms） */
  readonly createdAt: number;
}

/** 用户角色 */
export type UserRole = 'admin' | 'user' | 'viewer';

// ─── 会话 ─────────────────────────────────────────────────────

/** 会话信息 */
export interface SessionInfo {
  /** 会话令牌 */
  readonly token: string;
  /** 关联的用户名 */
  readonly username: string;
  /** 过期时间戳（ms） */
  readonly expiresAt: number;
  /** 创建时间戳（ms） */
  readonly createdAt: number;
  /** 是否已注销 */
  readonly revoked: boolean;
}

// ─── 密码策略 ─────────────────────────────────────────────────

/** 密码策略配置 */
export interface PasswordPolicy {
  /** 最小长度，默认 8 */
  minLength: number;
  /** 是否要求大写字母 */
  requireUppercase: boolean;
  /** 是否要求小写字母 */
  requireLowercase: boolean;
  /** 是否要求数字 */
  requireDigit: boolean;
  /** 是否要求特殊字符 */
  requireSpecialChar: boolean;
}

/** 密码验证结果 */
export interface PasswordValidationResult {
  /** 是否通过所有规则 */
  readonly valid: boolean;
  /** 所有违规描述 */
  readonly errors: readonly string[];
}

// ─── 输入验证结果 ─────────────────────────────────────────────

/** 输入验证结果 */
export interface InputValidationResult {
  /** 是否通过 */
  readonly valid: boolean;
  /** 错误消息列表 */
  readonly errors: readonly string[];
}

// ─── 存储接口 ─────────────────────────────────────────────────

/** 用户存储接口 */
export interface UserStore {
  /** 按用户名查找用户 */
  findByUsername(username: string): Promise<UserRecord | null>;
  /** 按邮箱查找用户 */
  findByEmail(email: string): Promise<UserRecord | null>;
  /** 创建用户 */
  create(user: UserRecord): Promise<void>;
  /** 更新密码 */
  updatePassword(username: string, passwordHash: string, passwordSalt: string): Promise<void>;
}

/** 持久化的用户记录 */
export interface UserRecord {
  /** 用户名 */
  readonly username: string;
  /** 邮箱 */
  readonly email: string;
  /** 密码哈希（hex 编码的 scrypt 哈希） */
  readonly passwordHash: string;
  /** 密码哈希使用的盐（hex 编码） */
  readonly passwordSalt: string;
  /** 角色 */
  readonly role: UserRole;
  /** 创建时间戳（ms） */
  readonly createdAt: number;
  /** 最后登录时间戳（ms） */
  readonly lastLoginAt: number | null;
}

/** 会话存储接口 */
export interface UserSessionStore {
  /** 保存会话 */
  save(session: SessionInfo): Promise<void>;
  /** 按令牌查找会话 */
  findByToken(token: string): Promise<SessionInfo | null>;
  /** 注销会话（标记为 revoked） */
  revoke(token: string): Promise<void>;
  /** 清理过期会话 */
  cleanExpired(): Promise<number>;
}
