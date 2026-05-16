/**
 * 加密文件凭据存储（EncryptedFileStore）
 *
 * 将凭据以加密形式存储在本地文件系统中。
 * 存储路径：<appDataDir>/auth/credentials/<service>/<name>.json
 *
 * 每个凭据独立文件存储，加密后的 secret 与元信息一起保存。
 * 提供 CredentialStore 接口的全部实现。
 *
 * ─── 文件结构 ───────────────────────────────────────────────
 * <appDataDir>/auth/credentials/
 *   github/
 *     personal-access-token.json
 *     oauth-app.json
 *   jira/
 *     password.json
 */

import { join, dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  readJsonFile,
  writeJsonFile,
  ensureDir,
  pathExists,
  listDirectories,
  listFiles,
} from '../../utils/file-utils.js';
import { encrypt, decrypt } from '../vault/encryption.js';
import type {
  CredentialStore,
  CredentialId,
  CredentialMeta,
  CredentialWithSecret,
  CreateCredentialInput,
  CredentialScope,
  CredentialType,
} from '../types.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('auth:encrypted-file-store');

// ─── 默认值 ───────────────────────────────────────────────────

const DEFAULT_SCOPE: CredentialScope = {
  agentIds: [],
  allowedOperations: [],
  allowedUrls: [],
};

// ─── 内部存储格式 ─────────────────────────────────────────────

/** 磁盘上的文件结构 */
interface StoredCredential {
  /** 元信息 */
  meta: CredentialMeta;
  /** 加密后的 secret（由 vault/encryption.ts 加密） */
  encryptedSecret: string;
}

// ─── EncryptedFileStore 实现 ─────────────────────────────────

export class EncryptedFileStore implements CredentialStore {
  /** 凭据存储根目录 */
  private readonly baseDir: string;

  /**
   * @param baseDir 存储根目录，默认为 <cwd>/.agentic-os/auth/credentials
   */
  constructor(baseDir?: string) {
    this.baseDir = baseDir ?? '.agentic-os/auth/credentials';
  }

  // ─── 公开接口 ───────────────────────────────────────────────

  async save(input: CreateCredentialInput): Promise<CredentialMeta> {
    const id: CredentialId = { service: input.service, name: input.name };
    const now = Date.now();

    const meta: CredentialMeta = {
      id,
      type: input.type,
      scope: {
        agentIds: input.scope?.agentIds ?? DEFAULT_SCOPE.agentIds,
        allowedOperations: input.scope?.allowedOperations ?? DEFAULT_SCOPE.allowedOperations,
        allowedUrls: input.scope?.allowedUrls ?? DEFAULT_SCOPE.allowedUrls,
      },
      expiresAt: input.expiresAt ?? null,
      revoked: false,
      createdAt: now,
      lastUsedAt: now,
      status: 'active',
    };

    // 加密 secret
    const encryptedSecret = encrypt(input.secret);

    await this.writeCredentialFile(id, {
      meta,
      encryptedSecret,
    });

    log.info('Credential saved', { service: input.service, name: input.name, type: input.type });
    return meta;
  }

  async get(id: CredentialId): Promise<CredentialMeta | null> {
    const stored = await this.readCredentialFile(id);
    if (!stored) return null;
    return stored.meta;
  }

  async getSecret(id: CredentialId): Promise<string | null> {
    const stored = await this.readCredentialFile(id);
    if (!stored) return null;
    if (stored.meta.revoked) {
      log.warn('Attempted to get secret for revoked credential', { id });
      return null;
    }
    return decrypt(stored.encryptedSecret);
  }

  async delete(id: CredentialId): Promise<void> {
    const filePath = this.filePath(id);
    if (!(await pathExists(filePath))) {
      log.warn('Credential not found for deletion', { id });
      return;
    }
    const { rm, unlink } = await import('node:fs/promises');
    await unlink(filePath);
    log.info('Credential deleted', { id });
  }

  async list(): Promise<CredentialMeta[]> {
    const services = await listDirectories(this.baseDir);
    const all: CredentialMeta[] = [];

    for (const service of services) {
      const serviceDir = join(this.baseDir, service);
      const files = await listFiles(serviceDir, '.json');
      for (const file of files) {
        const name = file.replace('.json', '');
        const stored = await this.readCredentialFile({ service, name });
        if (stored) {
          all.push(stored.meta);
        }
      }
    }

    return all;
  }

  async exists(id: CredentialId): Promise<boolean> {
    return pathExists(this.filePath(id));
  }

  async touch(id: CredentialId): Promise<void> {
    const stored = await this.readCredentialFile(id);
    if (!stored) {
      throw new Error(`Credential not found: ${id.service}/${id.name}`);
    }
    stored.meta = { ...stored.meta, lastUsedAt: Date.now() };
    await this.writeCredentialFile(id, stored);
  }

  async revoke(id: CredentialId): Promise<void> {
    const stored = await this.readCredentialFile(id);
    if (!stored) {
      throw new Error(`Credential not found: ${id.service}/${id.name}`);
    }
    stored.meta = { ...stored.meta, revoked: true, status: 'revoked' };
    await this.writeCredentialFile(id, stored);
    log.info('Credential revoked', { id });
  }

  async listByService(service: string): Promise<CredentialMeta[]> {
    const serviceDir = join(this.baseDir, service);
    if (!(await pathExists(serviceDir))) return [];

    const files = await listFiles(serviceDir, '.json');
    const credentials: CredentialMeta[] = [];

    for (const file of files) {
      const name = file.replace('.json', '');
      const stored = await this.readCredentialFile({ service, name });
      if (stored) {
        credentials.push(stored.meta);
      }
    }

    return credentials;
  }

  // ─── 内部方法 ───────────────────────────────────────────────

  /** 构造凭据文件路径 */
  private filePath(id: CredentialId): string {
    return join(this.baseDir, id.service, `${id.name}.json`);
  }

  /** 读取凭据文件 */
  private async readCredentialFile(
    id: CredentialId,
  ): Promise<StoredCredential | null> {
    const filePath = this.filePath(id);
    try {
      return await readJsonFile<StoredCredential>(filePath);
    } catch {
      return null;
    }
  }

  /** 写入凭据文件（自动创建目录） */
  private async writeCredentialFile(
    id: CredentialId,
    data: StoredCredential,
  ): Promise<void> {
    const filePath = this.filePath(id);
    await ensureDir(dirname(filePath));
    await writeJsonFile(filePath, data);
  }
}
