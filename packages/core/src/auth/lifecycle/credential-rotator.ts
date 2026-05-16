/**
 * 凭据轮换器
 *
 * 管理 OAuth2 凭据的自动轮换逻辑。
 * 对于有 refresh_token 的 OAuth2 凭据，支持过期前自动刷新。
 *
 * 注意：当前实现为轮换逻辑框架，实际的 token refresh HTTP 请求
 * 由调用方根据具体服务的 OAuth2 端点实现。
 */

import type {
  CredentialStore,
  CredentialMeta,
  OAuth2Credential,
  CredentialRotateResult,
} from '../types.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('auth:credential-rotator');

/** 轮换配置 */
export interface RotatorConfig {
  /** 过期前多少毫秒触发轮换，默认 5 分钟 */
  readonly advanceMs: number;
  /** 轮换检查间隔（ms），默认 1 小时 */
  readonly checkIntervalMs: number;
}

const DEFAULT_CONFIG: RotatorConfig = {
  advanceMs: 5 * 60 * 1000,      // 5 分钟
  checkIntervalMs: 60 * 60 * 1000, // 1 小时
};

// ─── 轮换器 ───────────────────────────────────────────────────

export class CredentialRotator {
  private readonly store: CredentialStore;
  private readonly config: RotatorConfig;
  private timerId?: ReturnType<typeof setInterval>;

  constructor(store: CredentialStore, config?: Partial<RotatorConfig>) {
    this.store = store;
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * 查找需要轮换的凭据
   *
   * OAuth2 凭据且 expiresAt 在 advanceMs 内的视为需要轮换。
   */
  async findExpiring(): Promise<OAuth2Credential[]> {
    const all = await this.store.list();
    const threshold = Date.now() + this.config.advanceMs;

    return all.filter(
      (m): m is OAuth2Credential =>
        m.type === 'oauth2' &&
        m.status === 'active' &&
        !m.revoked &&
        (m as OAuth2Credential).hasRefreshToken &&
        m.expiresAt !== null &&
        m.expiresAt <= threshold,
    );
  }

  /**
   * 轮换单个凭据
   *
   * @param credential 要轮换的凭据
   * @param refreshCallback 刷新 token 的回调函数，接收当前 secret，返回新 secret
   * @returns 轮换结果
   */
  async rotate(
    credential: OAuth2Credential,
    refreshCallback: (currentSecret: string) => Promise<string>,
  ): Promise<CredentialRotateResult> {
    const { service, name } = credential.id;

    try {
      log.info('Rotating credential', { service, name });

      // 获取当前 secret
      const currentSecret = await this.store.getSecret(credential.id);
      if (!currentSecret) {
        return { success: false, error: 'Current secret unavailable' };
      }

      // 调用回调获取新 secret
      const newSecret = await refreshCallback(currentSecret);

      // 保存为新凭据（保留原 ID，覆盖更新）
      const newMeta = await this.store.save({
        service,
        name,
        type: 'oauth2',
        secret: newSecret,
        scope: {
          agentIds: [...credential.scope.agentIds],
          allowedOperations: [...credential.scope.allowedOperations],
          allowedUrls: [...credential.scope.allowedUrls],
        },
      });

      log.info('Credential rotated successfully', { service, name });
      return { success: true, newCredential: newMeta };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      log.error('Credential rotation failed', { service, name, error });
      return { success: false, error };
    }
  }

  /**
   * 启动定时检查
   *
   * @param refreshCallback 刷新 token 的回调
   */
  startAutoRotate(
    refreshCallback: (currentSecret: string) => Promise<string>,
  ): void {
    if (this.timerId) {
      log.warn('Auto rotate already running');
      return;
    }

    this.timerId = setInterval(async () => {
      try {
        const expiring = await this.findExpiring();
        for (const cred of expiring) {
          await this.rotate(cred, refreshCallback);
        }
      } catch (err) {
        log.error('Auto rotate check failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }, this.config.checkIntervalMs);

    log.info('Auto rotate started', {
      checkIntervalMs: this.config.checkIntervalMs,
      advanceMs: this.config.advanceMs,
    });
  }

  /**
   * 停止定时检查
   */
  stopAutoRotate(): void {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = undefined;
      log.info('Auto rotate stopped');
    }
  }
}
