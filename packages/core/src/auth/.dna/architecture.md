# core-auth -- Architecture

## Positioning

External service credential management subsystem. Handles secure storage, runtime injection, lifecycle rotation, and audit trailing for credentials used by agents to access external services.

## Internal Structure

```
auth-manager.ts    Unified facade. Combines store, rotator, audit, providers.
                   addCredential(), getCredential(), removeCredential(), listCredentials().
                   buildAuthContext(): constructs runtime injection context.
index.ts           Public re-export surface for all auth sub-components.
types.ts           Credential domain types: CredentialId, CredentialType (api-key, oauth2,
                   basic-auth, bearer-token, ssh-key), CredentialMeta, CredentialStore interface,
                   AuthProvider interface, AuthContext, etc.

store/
  encrypted-file-store.ts   CredentialStore impl. AES-256-GCM encrypted JSON files.
                            Path: <appDataDir>/auth/credentials/<service>/<name>.json

provider/
  index.ts                  Provider registry: getProvider(), getSupportedTypes(), registerProvider().
  api-key-provider.ts       API key auth header + validator.
  oauth2-provider.ts        OAuth2 auth, JWT extraction, token expiry check.
  basic-auth-provider.ts    Basic auth (base64) header.
  bearer-token-provider.ts  Bearer token header.
  ssh-key-provider.ts       SSH key format validator.

injector/
  index.ts            buildAuthContext(): assembles envVars + authHeader + toolParams.
  env-injector.ts     Injects as environment variables.
  header-injector.ts  Injects as HTTP Authorization header.
  config-injector.ts  Injects as tool configuration parameters.

lifecycle/
  credential-rotator.ts    OAuth2 token rotation: advance-before-expiry + check interval.
  credential-validator.ts  Validates credential metadata completeness.

vault/
  encryption.ts      AES-256-GCM encrypt/decrypt. Key from AGENTIC_OS_MASTER_KEY or machine-derived.
  mask.ts            maskCredential(), maskAuthHeader(), maskEnvVar() for safe logging.

audit/
  credential-audit.ts  Append-only JSONL audit log per service per month.
```

## Sub-directory Rationale

The six sub-directories (store, provider, injector, lifecycle, vault, audit) are **internal implementation groupings**, not independent modules. They share `types.ts`, have no independent external interfaces, and are consumed exclusively through `AuthManager` or the `index.ts` barrel.

## Key Decisions

- **Encryption at rest.** All secrets stored as AES-256-GCM ciphertext.
- **Strategy pattern for providers.** Each credential type has a dedicated `AuthProvider`. Custom providers via `registerProvider()`.
- **Three injection modes.** Env vars, HTTP headers, or tool params -- independently or all at once.
- **Audit as append-only JSONL.** Monthly rotation, one file per service.
