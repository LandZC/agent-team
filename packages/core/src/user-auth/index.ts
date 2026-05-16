/**
 * @agentic-os/core/user-auth — 用户身份认证模块
 *
 * 管理终端用户的登录、注册、会话和密码修改。
 * 提供安全的密码存储（scrypt 哈希）和会话令牌管理。
 *
 * ─── 使用示例 ─────────────────────────────────────────────────
 *
 * ```typescript
 * import { UserAuthManager } from './user-auth/index.js';
 * import type { UserStore, UserSessionStore } from './user-auth/types.js';
 *
 * // 你需要提供 UserStore 和 SessionStore 的实现
 * class MyUserStore implements UserStore { ... }
 * class MySessionStore implements UserSessionStore { ... }
 *
 * const auth = new UserAuthManager(new MyUserStore(), new MySessionStore());
 *
 * // 登录
 * const result = await auth.login({ username: 'alice', password: 'mypassword' });
 * if (result.success) {
 *   console.log('Session token:', result.sessionToken);
 * }
 *
 * // 验证会话
 * const session = await auth.validateSession('sess_...');
 * if (session) {
 *   console.log('Valid session for:', session.username);
 * }
 *
 * // 注销
 * await auth.logout('sess_...');
 * ```
 */

// ─── 用户认证管理器 ───────────────────────────────────────────
export { UserAuthManager } from './user-auth-manager.js';

// ─── 密码工具 ─────────────────────────────────────────────────
export { hashPassword, verifyPassword } from './password-hash.js';

// ─── 会话管理器 ───────────────────────────────────────────────
export { SessionManager, maskToken } from './session-manager.js';

// ─── 输入验证 ─────────────────────────────────────────────────
export {
  validateLoginRequest,
  validateRegisterRequest,
  validatePassword,
  validateUsername,
  validateEmail,
} from './validator.js';

// ─── 类型导出 ─────────────────────────────────────────────────
export type {
  // 认证
  LoginRequest,
  LoginResult,
  RegisterRequest,
  UserProfile,
  UserIdentity,
  UserRole,
  // 会话
  SessionInfo,
  // 密码
  PasswordPolicy,
  PasswordValidationResult,
  // 输入验证
  InputValidationResult,
  // 存储接口
  UserStore,
  UserRecord,
  UserSessionStore,
} from './types.js';
