/**
 * @agentic-os/core/auth — 外部服务认证模块
 *
 * 管理 Agent 访问外部服务所需的认证凭据（API Key、OAuth Token、Basic Auth 等），
 * 提供安全的凭据存储、自动轮换、权限管控和运行时注入。
 *
 * ─── 使用示例 ─────────────────────────────────────────────────
 *
 * ```typescript
 * import { AuthManager } from './auth/index.js';
 *
 * const auth = new AuthManager();
 *
 * // 1. 添加凭据
 * await auth.addCredential({
 *   service: 'github',
 *   name: 'personal-access-token',
 *   type: 'api-key',
 *   secret: 'ghp_xxxxxxxxxxxxxxxxxxxx',
 * });
 *
 * // 2. 构建运行时上下文
 * const ctx = await auth.buildAuthContext('github');
 * // ctx.envVars => { GITHUB_TOKEN: 'ghp_xxx' }
 * // ctx.authHeader => 'Bearer ghp_xxx'
 *
 * // 3. 注入到任务执行环境
 * process.env = { ...process.env, ...ctx.envVars };
 * ```
 */

// ─── AuthManager ──────────────────────────────────────────────
export { AuthManager } from './auth-manager.js';

// ─── 类型 ─────────────────────────────────────────────────────
export type {
  CredentialId,
  CredentialType,
  CredentialScope,
  CredentialMeta,
  AnyCredential,
  ApiKeyCredential,
  OAuth2Credential,
  BasicAuthCredential,
  SshKeyCredential,
  BearerTokenCredential,
  CredentialWithSecret,
  CreateCredentialInput,
  CredentialStore,
  AuthProvider,
  AuthValidationResult,
  AuthContext,
  CredentialAuditEntry,
  CredentialRotateResult,
  CredentialValidateResult,
} from './types.js';

// ─── 存储 ─────────────────────────────────────────────────────
export { EncryptedFileStore } from './store/encrypted-file-store.js';

// ─── 提供者 ───────────────────────────────────────────────────
export { getProvider, getSupportedTypes, registerProvider } from './provider/index.js';
export { apiKeyProvider } from './provider/api-key-provider.js';
export { oauth2Provider, extractJwtPayload, isTokenExpired } from './provider/oauth2-provider.js';
export { basicAuthProvider } from './provider/basic-auth-provider.js';
export { bearerTokenProvider } from './provider/bearer-token-provider.js';
export { sshKeyProvider } from './provider/ssh-key-provider.js';

// ─── 注入 ────────────────────────────────────────────────────
export { buildAuthContext, injectAsAuthHeader, injectAsEnvVars, injectAsToolParams } from './injector/index.js';
export type { InjectMode, InjectOptions } from './injector/index.js';

// ─── 生命周期 ─────────────────────────────────────────────────
export { CredentialRotator } from './lifecycle/credential-rotator.js';
export type { RotatorConfig } from './lifecycle/credential-rotator.js';
export { validateCredentialMeta, validateAll } from './lifecycle/credential-validator.js';

// ─── 审计 ─────────────────────────────────────────────────────
export { CredentialAudit } from './audit/credential-audit.js';

// ─── Vault ────────────────────────────────────────────────────
export { encrypt, decrypt, isEncrypted } from './vault/encryption.js';
export { maskCredential, maskAuthHeader, maskEnvVar } from './vault/mask.js';
