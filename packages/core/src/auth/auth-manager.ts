/**
 * 认证管理器（AuthManager）
 *
 * 组合所有子模块，提供统一的高层 API。
 * 是 auth 模块对外的唯一入口。
 *
 * 职责：
 * 1. 凭据 CRUD（创建、读取、删除、列出）
 * 2. 运行时认证上下文构建
 * 3. 凭据生命周期管理（验证、轮换）
 * 4. 审计追踪
 */

import { EncryptedFileStore } from './store/encrypted-file-store.js';
import { CredentialRotator } from './lifecycle/credential-rotator.js';
import { validateCredentialMeta } from './lifecycle/credential-validator.js';
import { CredentialAudit } from './audit/credential-audit.js';
import { buildAuthContext, type InjectOptions } from './injector/index.js';
import { getProvider } from './provider/index.js';
import { maskCredential } from './vault/mask.js';
import type {
  CredentialStore,
  CredentialId,
  CredentialMeta,
  AnyCredential,
  CreateCredentialInput,
  CredentialType,
  AuthContext,
  CredentialAuditEntry,
} from './types.js';
import { createLogger } from '../utils/logger.js';

const log = createLogger('auth:manager');

// ─── AuthManager ──────────────────────────────────────────────

export class AuthManager {
  /** 凭据存储 */
  readonly store: CredentialStore;
  /** 审计 */
  readonly audit: CredentialAudit;
  /** 轮换器 */
  readonly rotator: CredentialRotator;

  constructor(options?: {
    store?: CredentialStore;
    audit?: CredentialAudit;
    rotator?: CredentialRotator;
    /** 凭据存储路径（覆盖默认） */
    storePath?: string;
    /** 审计路径（覆盖默认） */
    auditPath?: string;
  }) {
    this.store = options?.store ?? new EncryptedFileStore(options?.storePath);
    this.audit = options?.audit ?? new CredentialAudit(options?.auditPath);
    this.rotator = options?.rotator ?? new CredentialRotator(this.store);
  }

  // ─── 凭据 CRUD ──────────────────────────────────────────────

  /**
   * 添加凭据
   *
   * @param input 创建凭据的输入
   * @returns 凭据元信息
   */
  async addCredential(input: CreateCredentialInput): Promise<CredentialMeta> {
    // 先验证凭据格式
    const provider = getProvider(input.type);
    const validation = provider.validate(input.secret);

    if (!validation.valid) {
      throw new Error(`Invalid credential: ${validation.detail}`);
    }

    const meta = await this.store.save(input);

    await this.audit.record({
      credentialId: meta.id,
      agentId: 'system',
      operation: 'read',
      success: true,
      detail: `Credential added: ${input.type}`,
    });

    log.info('Credential added', {
      service: input.service,
      name: input.name,
      type: input.type,
    });

    return meta;
  }

  /**
   * 列出所有凭据（脱敏显示）
   *
   * @returns 凭据元信息列表
   */
  async listCredentials(): Promise<CredentialMeta[]> {
    return this.store.list();
  }

  /**
   * 获取单个凭据的元信息
   */
  async getCredential(id: CredentialId): Promise<CredentialMeta | null> {
    return this.store.get(id);
  }

  /**
   * 删除凭据
   */
  async removeCredential(id: CredentialId): Promise<void> {
    await this.store.delete(id);

    await this.audit.record({
      credentialId: id,
      agentId: 'system',
      operation: 'revoke',
      success: true,
      detail: 'Credential deleted',
    });

    log.info('Credential removed', { service: id.service, name: id.name });
  }

  // ─── 运行时注入 ──────────────────────────────────────────────

  /**
   * 为指定服务构建认证上下文
   *
   * @param service 服务名称
   * @param name 凭据名称（可选，使用该服务下的第一个有效凭据）
   * @param options 注入选项
   */
  async buildAuthContext(
    service: string,
    name?: string,
    options?: InjectOptions,
  ): Promise<AuthContext> {
    let id: CredentialId;

    if (name) {
      id = { service, name };
    } else {
      // 自动选择该服务下第一个有效凭据
      const credentials = await this.store.listByService(service);
      const valid = credentials.filter((c) => {
        const r = validateCredentialMeta(c);
        return r.valid;
      });

      if (valid.length === 0) {
        throw new Error(`No valid credentials found for service: ${service}`);
      }

      id = valid[0]!.id;
    }

    const ctx = await buildAuthContext(this.store, id, options);

    await this.audit.record({
      credentialId: id,
      agentId: 'system',
      operation: 'inject',
      success: true,
      detail: `AuthContext built for ${service}`,
    });

    return ctx;
  }

  // ─── 生命周期 ──────────────────────────────────────────────

  /**
   * 验证单个凭据
   */
  async validateCredential(id: CredentialId): Promise<boolean> {
    const meta = await this.store.get(id);
    if (!meta) return false;

    const result = validateCredentialMeta(meta);

    await this.audit.record({
      credentialId: id,
      agentId: 'system',
      operation: 'validate',
      success: result.valid,
      detail: result.valid ? 'Credential is valid' : (result.error ?? 'Validation failed'),
    });

    return result.valid;
  }

  /**
   * 吊销凭据
   */
  async revokeCredential(id: CredentialId): Promise<void> {
    await this.store.revoke(id);

    await this.audit.record({
      credentialId: id,
      agentId: 'system',
      operation: 'revoke',
      success: true,
      detail: 'Credential revoked',
    });

    log.info('Credential revoked', { service: id.service, name: id.name });
  }

  // ─── 审计查询 ──────────────────────────────────────────────

  /**
   * 查询凭据使用审计记录
   */
  async queryAudit(service: string, limit?: number): Promise<CredentialAuditEntry[]> {
    return this.audit.queryByService(service, limit);
  }
}
