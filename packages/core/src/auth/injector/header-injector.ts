/**
 * HTTP Header 注入器
 *
 * 将凭据注入为 HTTP Authorization Header，供 Agent 在 HTTP 请求中使用。
 * 适用于 REST API 调用的认证。
 */

import type { AuthProvider, AuthContext, CredentialType } from '../types.js';
import { getProvider } from '../provider/index.js';
import { maskAuthHeader } from '../vault/mask.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('auth:header-injector');

/**
 * 将凭据注入为 HTTP Authorization Header
 *
 * @param type 凭据类型（决定使用哪个 provider 构建 header）
 * @param secret 凭据明文
 * @returns Authorization header 值
 */
export function injectAsAuthHeader(
  type: CredentialType,
  secret: string,
): string {
  const provider: AuthProvider = getProvider(type);
  const header = provider.buildAuthHeader(secret);

  log.debug(
    'Injecting credential as auth header',
    { type, masked: maskAuthHeader(header) },
  );

  return header;
}
