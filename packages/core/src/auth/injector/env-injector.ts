/**
 * 环境变量注入器
 *
 * 将凭据注入为环境变量，供 Agent 在运行时通过 process.env 访问。
 * 适用于支持环境变量认证的外部服务（如 GITHUB_TOKEN、OPENAI_API_KEY）。
 */

import type { AuthContext } from '../types.js';
import { maskEnvVar } from '../vault/mask.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('auth:env-injector');

/** 常见服务的环境变量名映射 */
const SERVICE_ENV_MAP: Readonly<Record<string, string[]>> = {
  github: ['GITHUB_TOKEN', 'GH_TOKEN'],
  openai: ['OPENAI_API_KEY'],
  anthropic: ['ANTHROPIC_API_KEY', 'CLAUDE_API_KEY'],
  aws: ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY'],
  jira: ['JIRA_TOKEN', 'JIRA_API_TOKEN'],
  gitlab: ['GITLAB_TOKEN'],
  docker: ['DOCKER_API_KEY', 'DOCKER_TOKEN'],
  slack: ['SLACK_TOKEN', 'SLACK_BOT_TOKEN'],
  gcp: ['GOOGLE_APPLICATION_CREDENTIALS'],
  azure: ['AZURE_API_KEY'],
  vercel: ['VERCEL_TOKEN'],
  stripe: ['STRIPE_API_KEY', 'STRIPE_SECRET_KEY'],
};

/**
 * 获取指定服务的标准环境变量名
 */
export function getEnvVarName(service: string): string | undefined {
  const normalized = service.toLowerCase().trim();
  const names = SERVICE_ENV_MAP[normalized];
  if (names && names.length > 0) {
    return names[0]!;
  }
  // 没找到时自动构建：SERVICE_TOKEN
  return `${normalized.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_TOKEN`;
}

// ─── 注入器 ───────────────────────────────────────────────────

/**
 * 将凭据注入为环境变量
 *
 * @param service 服务名称（如 "github"）
 * @param secret 凭据明文
 * @returns AuthContext 中的 envVars 部分
 */
export function injectAsEnvVars(
  service: string,
  secret: string,
): Record<string, string> {
  const varName = getEnvVarName(service);

  if (!varName) {
    log.warn(`No env var mapping for service: ${service}`);
    return {};
  }

  log.debug(
    'Injecting credential as env var',
    { service, varName, masked: maskEnvVar(varName, secret) },
  );

  return { [varName]: secret };
}
