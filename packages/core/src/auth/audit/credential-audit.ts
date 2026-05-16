/**
 * 凭据审计追踪
 *
 * 记录所有凭据操作事件（读取、注入、验证、轮换、吊销），
 * 提供审计追踪和查询能力。
 *
 * 存储路径：<appDataDir>/auth/audit/<service>/<yyyy-mm>.jsonl
 * 每月一个 JSONL 文件，追加写入。
 */

import { join, dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { appendFile, readFile } from 'node:fs/promises';
import { ensureDir, pathExists } from '../../utils/file-utils.js';
import type { CredentialAuditEntry, CredentialId } from '../types.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('auth:credential-audit');

// ─── AuditStore ───────────────────────────────────────────────

export class CredentialAudit {
  private readonly baseDir: string;

  /**
   * @param baseDir 审计日志存储根目录，默认为 <cwd>/.agentic-os/auth/audit
   */
  constructor(baseDir?: string) {
    this.baseDir = baseDir ?? '.agentic-os/auth/audit';
  }

  /**
   * 记录凭据使用事件
   */
  async record(entry: Omit<CredentialAuditEntry, 'id' | 'timestamp'>): Promise<void> {
    const fullEntry: CredentialAuditEntry = {
      ...entry,
      id: randomUUID(),
      timestamp: Date.now(),
    };

    const logFile = this.logFilePath(entry.credentialId.service);
    await ensureDir(dirname(logFile));
    await appendFile(logFile, JSON.stringify(fullEntry) + '\n', 'utf-8');

    log.debug('Audit record written', {
      service: entry.credentialId.service,
      operation: entry.operation,
      agentId: entry.agentId,
    });
  }

  /**
   * 查询指定服务的审计记录
   *
   * @param service 服务名称
   * @param limit 最多返回条数
   * @returns 审计记录列表（按时间降序）
   */
  async queryByService(service: string, limit: number = 50): Promise<CredentialAuditEntry[]> {
    const logFile = this.logFilePath(service);
    if (!(await pathExists(logFile))) return [];

    const content = await readFile(logFile, 'utf-8');
    const lines = content.trim().split('\n').filter(Boolean);

    const entries: CredentialAuditEntry[] = [];
    for (const line of lines.slice(-limit)) {
      try {
        entries.push(JSON.parse(line) as CredentialAuditEntry);
      } catch {
        // 跳过损坏的记录
      }
    }

    // 降序（最新的在前）
    return entries.reverse();
  }

  /**
   * 查询指定凭据的所有审计记录
   */
  async queryByCredential(
    credentialId: CredentialId,
    limit: number = 50,
  ): Promise<CredentialAuditEntry[]> {
    const all = await this.queryByService(credentialId.service, limit);
    return all.filter(
      (e) =>
        e.credentialId.service === credentialId.service &&
        e.credentialId.name === credentialId.name,
    );
  }

  /**
   * 构造审计日志文件路径
   *
   * 格式：<baseDir>/<service>/<yyyy-mm>.jsonl
   */
  private logFilePath(service: string): string {
    const now = new Date();
    const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    return join(this.baseDir, service, `${yearMonth}.jsonl`);
  }
}
