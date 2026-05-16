/**
 * 配置注入器
 *
 * 将凭据注入为工具/函数的参数格式。
 * 适用于自定义工具调用时需要显式传入认证参数的服务。
 */

import type { AuthContext } from '../types.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('auth:config-injector');

/** 常见服务的参数名映射 */
const SERVICE_PARAM_MAP: Readonly<Record<string, Record<string, string>>> = {
  github: { token: 'token' },
  openai: { apiKey: 'api_key' },
  aws: { accessKeyId: 'access_key_id', secretAccessKey: 'secret_access_key' },
};

/**
 * 将凭据注入为工具参数
 *
 * @param service 服务名称
 * @param secret 凭据明文
 * @returns 工具参数字典
 */
export function injectAsToolParams(
  service: string,
  secret: string,
): Record<string, string> {
  const normalized = service.toLowerCase().trim();
  const paramMap = SERVICE_PARAM_MAP[normalized];

  if (!paramMap) {
    // 默认格式：{ "api_key": secret }
    log.debug('Using default param mapping for service', { service });
    return { api_key: secret };
  }

  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(paramMap)) {
    params[value] = secret;
  }

  log.debug('Injecting credential as tool params', {
    service,
    params: Object.keys(params),
  });

  return params;
}
