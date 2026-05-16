/**
 * 认证模块类型定义
 *
 * 定义凭据、存储、上下文的接口和类型。
 * 所有外部服务认证相关的类型收敛于此。
 */

// ─── 凭据标识 ─────────────────────────────────────────────────

/** 凭据唯一标识 */
export interface CredentialId {
  /** 服务标识，如 "github"、"aws"、"jira" */
  readonly service: string;
  /** 凭据名称，如 "personal-access-token" */
  readonly name: string;
}

// ─── 凭据类型 ─────────────────────────────────────────────────

/** 凭据类型枚举 */
export type CredentialType =
  | 'api-key'
  | 'oauth2'
  | 'basic-auth'
  | 'ssh-key'
  | 'bearer-token';

/** 凭据适用范围 */
export interface CredentialScope {
  /** 允许使用此凭据的 Agent ID 列表（空数组 = 所有 Agent） */
  readonly agentIds: readonly string[];
  /** 允许使用此凭据的操作 */
  readonly allowedOperations: readonly string[];
  /** 允许访问的 URL 模式 */
  readonly allowedUrls: readonly string[];
}

/** 凭据基类（只读元信息） */
export interface CredentialMeta {
  /** 凭据唯一标识 */
  readonly id: CredentialId;
  /** 凭据类型 */
  readonly type: CredentialType;
  /** 适用范围 */
  readonly scope: CredentialScope;
  /** 过期时间戳（ms），null 表示永不过期 */
  readonly expiresAt: number | null;
  /** 是否已吊销 */
  readonly revoked: boolean;
  /** 创建时间戳（ms） */
  readonly createdAt: number;
  /** 最后使用时间戳（ms） */
  readonly lastUsedAt: number | null;
  /** 状态 */
  readonly status: 'active' | 'expired' | 'revoked';
}

/** API Key 凭据 */
export interface ApiKeyCredential extends CredentialMeta {
  readonly type: 'api-key';
  /** 密钥前缀（用于日志显示 "sk-****"） */
  readonly keyPrefix: string;
}

/** OAuth2 凭据 */
export interface OAuth2Credential extends CredentialMeta {
  readonly type: 'oauth2';
  /** OAuth token 类型 */
  readonly tokenType: string; // "Bearer" | "Basic"
  /** 授权范围 */
  readonly scopes: readonly string[];
  /** 是否有 refresh token */
  readonly hasRefreshToken: boolean;
}

/** Basic Auth 凭据 */
export interface BasicAuthCredential extends CredentialMeta {
  readonly type: 'basic-auth';
  /** 用户名 */
  readonly username: string;
}

/** SSH Key 凭据 */
export interface SshKeyCredential extends CredentialMeta {
  readonly type: 'ssh-key';
  /** SSH 公钥指纹（用于识别） */
  readonly fingerprint: string;
}

/** Bearer Token 凭据 */
export interface BearerTokenCredential extends CredentialMeta {
  readonly type: 'bearer-token';
  /** Token 前缀 */
  readonly tokenPrefix: string;
}

/** 联合凭据类型 */
export type AnyCredential =
  | ApiKeyCredential
  | OAuth2Credential
  | BasicAuthCredential
  | SshKeyCredential
  | BearerTokenCredential;

// ─── 凭据存储（含 secret） ────────────────────────────────────

/** 存储层使用的带 secret 的凭据 */
export interface CredentialWithSecret {
  /** 元信息 */
  readonly meta: CredentialMeta;
  /** 加密后的 secret（由 vault/encryption.ts 加密） */
  readonly encryptedSecret: string;
  /** secret 类型说明 */
  readonly secretType: string; // "api-key" | "password" | "private-key" | "refresh-token" | "access-token"
}

/** 创建凭据时的输入 */
export interface CreateCredentialInput {
  /** 服务标识 */
  service: string;
  /** 凭据名称 */
  name: string;
  /** 凭据类型 */
  type: CredentialType;
  /** 明文 secret */
  secret: string;
  /** 适用范围（可选） */
  scope?: Partial<CredentialScope>;
  /** 过期时间戳（ms，可选） */
  expiresAt?: number | null;
  /** 类型特有属性 */
  attributes?: Record<string, string>;
}

// ─── 存储接口 ─────────────────────────────────────────────────

/** 凭据存储接口 */
export interface CredentialStore {
  /** 保存凭据 */
  save(input: CreateCredentialInput): Promise<CredentialMeta>;
  /** 读取凭据元信息 */
  get(id: CredentialId): Promise<CredentialMeta | null>;
  /** 获取凭据（含 secret，解密后） */
  getSecret(id: CredentialId): Promise<string | null>;
  /** 删除凭据 */
  delete(id: CredentialId): Promise<void>;
  /** 列出所有凭据 */
  list(): Promise<CredentialMeta[]>;
  /** 检查凭据是否存在 */
  exists(id: CredentialId): Promise<boolean>;
  /** 更新凭据使用时间 */
  touch(id: CredentialId): Promise<void>;
  /** 标记凭据为已吊销 */
  revoke(id: CredentialId): Promise<void>;
  /** 按服务列出凭据 */
  listByService(service: string): Promise<CredentialMeta[]>;
}

// ─── 认证提供者 ───────────────────────────────────────────────

/** 认证验证结果 */
export interface AuthValidationResult {
  /** 是否有效 */
  readonly valid: boolean;
  /** 验证详情 */
  readonly detail: string;
  /** 如果有效，返回脱敏后的凭据描述 */
  readonly maskedCredential?: string;
}

/** 认证提供者接口 */
export interface AuthProvider {
  /** 提供者类型 */
  readonly type: CredentialType;
  /** 验证凭据是否有效 */
  validate(secret: string): AuthValidationResult;
  /** 从凭据构建认证头 */
  buildAuthHeader(secret: string): string;
}

// ─── 运行时上下文 ─────────────────────────────────────────────

/** 运行时认证上下文（注入给任务执行环境） */
export interface AuthContext {
  /** 服务名称 */
  readonly service: string;
  /** HTTP Authorization 头值（如 "Bearer eyJ..."） */
  readonly authHeader?: string;
  /** 环境变量注入（如 { GITHUB_TOKEN: "ghp_xxx" }） */
  readonly envVars?: Readonly<Record<string, string>>;
  /** 额外的工具参数注入 */
  readonly toolParams?: Readonly<Record<string, string>>;
}

// ─── 审计 ─────────────────────────────────────────────────────

/** 凭据使用审计记录 */
export interface CredentialAuditEntry {
  /** 审计记录 ID */
  readonly id: string;
  /** 凭据 ID */
  readonly credentialId: CredentialId;
  /** 使用凭据的 Agent ID */
  readonly agentId: string;
  /** 操作类型 */
  readonly operation: 'read' | 'inject' | 'validate' | 'rotate' | 'revoke';
  /** 时间戳（ms） */
  readonly timestamp: number;
  /** 关联的任务 ID（可选） */
  readonly taskId?: string;
  /** 是否成功 */
  readonly success: boolean;
  /** 详情 */
  readonly detail: string;
}

// ─── 凭据生命周期 ─────────────────────────────────────────────

/** 凭据轮换结果 */
export interface CredentialRotateResult {
  /** 轮换是否成功 */
  readonly success: boolean;
  /** 新凭据的元信息 */
  readonly newCredential?: CredentialMeta;
  /** 错误信息 */
  readonly error?: string;
}

/** 凭据验证结果 */
export interface CredentialValidateResult {
  /** 是否有效 */
  readonly valid: boolean;
  /** 错误信息 */
  readonly error?: string;
  /** 剩余有效时间（ms） */
  readonly remainingTtlMs?: number;
}
