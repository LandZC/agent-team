/**
 * 注入器统一入口
 *
 * 将解密后的凭据注入到 TaskContext 中，支持三种注入模式：
 * 1. 环境变量（envVars）
 * 2. HTTP Header（authHeader）
 * 3. 工具参数（toolParams）
 */

export { injectAsEnvVars } from './env-injector.js';
export { injectAsAuthHeader } from './header-injector.js';
export { injectAsToolParams } from './config-injector.js';

import type { AuthContext, CredentialType, CredentialId } from '../types.js';
import type { CredentialStore } from '../types.js';
import { getProvider } from '../provider/index.js';
import { injectAsEnvVars } from './env-injector.js';
import { injectAsAuthHeader } from './header-injector.js';
import { injectAsToolParams } from './config-injector.js';
import { maskCredential } from '../vault/mask.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('auth:injector');

/** 注入模式 */
export type InjectMode = 'env-vars' | 'auth-header' | 'tool-params' | 'all';

/** 注入选项 */
export interface InjectOptions {
  /** 注入模式，默认 'all' */
  mode?: InjectMode;
  /** 是否将 secret 注入为环境变量 */
  injectEnv?: boolean;
  /** 是否将 secret 注入为 HTTP header */
  injectHeader?: boolean;
  /** 是否将 secret 注入为工具参数 */
  injectParams?: boolean;
}

/**
 * 构建完整的 AuthContext
 *
 * @param store 凭据存储
 * @param id 凭据 ID
 * @param options 注入选项
 * @returns AuthContext
 */
export async function buildAuthContext(
  store: CredentialStore,
  id: CredentialId,
  options?: InjectOptions,
): Promise<AuthContext> {
  const meta = await store.get(id);
  if (!meta) {
    throw new Error(`Credential not found: ${id.service}/${id.name}`);
  }

  const secret = await store.getSecret(id);
  if (!secret) {
    throw new Error(`Secret unavailable for credential: ${id.service}/${id.name} (revoked?)`);
  }

  // 更新使用时间
  await store.touch(id);

  // 默认注入模式：全部
  const modeAll = options?.mode === undefined || options.mode === 'all';
  const injectEnv = options?.injectEnv ?? (modeAll || options?.mode === 'env-vars');
  const injectHeader = options?.injectHeader ?? (modeAll || options?.mode === 'auth-header');
  const injectParams = options?.injectParams ?? (modeAll || options?.mode === 'tool-params');

  const ctx: AuthContext = {
    service: id.service,
    envVars: injectEnv ? injectAsEnvVars(id.service, secret) : undefined,
    authHeader: injectHeader ? (() => {
      const provider = getProvider(meta.type);
      return provider.buildAuthHeader(secret);
    })() : undefined,
    toolParams: injectParams ? injectAsToolParams(id.service, secret) : undefined,
  };

  log.info('AuthContext built', {
    service: id.service,
    name: id.name,
    type: meta.type,
    secretMasked: maskCredential(secret),
  });

  return ctx;
}
