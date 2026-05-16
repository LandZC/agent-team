/**
 * 认证提供者注册中心
 *
 * 统一管理和获取所有认证提供者实例。
 */

import type { AuthProvider, CredentialType } from '../types.js';
import { apiKeyProvider as _apiKeyProvider } from './api-key-provider.js';
import { oauth2Provider as _oauth2Provider, extractJwtPayload as _extractJwtPayload, isTokenExpired as _isTokenExpired } from './oauth2-provider.js';
import { basicAuthProvider as _basicAuthProvider } from './basic-auth-provider.js';
import { bearerTokenProvider as _bearerTokenProvider } from './bearer-token-provider.js';
import { sshKeyProvider as _sshKeyProvider } from './ssh-key-provider.js';

// ─── 导出提供者实例 ───────────────────────────────────────────

export const apiKeyProvider = _apiKeyProvider;
export const oauth2Provider = _oauth2Provider;
export const basicAuthProvider = _basicAuthProvider;
export const bearerTokenProvider = _bearerTokenProvider;
export const sshKeyProvider = _sshKeyProvider;
export const extractJwtPayload = _extractJwtPayload;
export const isTokenExpired = _isTokenExpired;

// ─── 注册表 ───────────────────────────────────────────────────

const PROVIDERS: ReadonlyMap<CredentialType, AuthProvider> = new Map([
  ['api-key', apiKeyProvider],
  ['oauth2', oauth2Provider],
  ['basic-auth', basicAuthProvider],
  ['bearer-token', bearerTokenProvider],
  ['ssh-key', sshKeyProvider],
]);

// ─── 公开 API ─────────────────────────────────────────────────

/**
 * 获取指定类型的认证提供者
 *
 * @param type 凭据类型
 * @returns 认证提供者
 * @throws Error 如果类型不支持
 */
export function getProvider(type: CredentialType): AuthProvider {
  const provider = PROVIDERS.get(type);
  if (!provider) {
    throw new Error(`Unsupported credential type: ${type}`);
  }
  return provider;
}

/**
 * 获取所有支持的凭据类型
 */
export function getSupportedTypes(): CredentialType[] {
  return Array.from(PROVIDERS.keys());
}

/**
 * 注册自定义认证提供者
 *
 * @param provider 认证提供者实例
 */
export function registerProvider(provider: AuthProvider): void {
  (PROVIDERS as Map<CredentialType, AuthProvider>).set(provider.type, provider);
}
