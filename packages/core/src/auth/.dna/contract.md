# core-auth -- Contract

## Classes

### AuthManager

```typescript
class AuthManager {
  constructor(options?: { store?, audit?, rotator?, storePath? })
  addCredential(input: CreateCredentialInput): Promise<CredentialMeta>
  getCredential(id: CredentialId): Promise<CredentialMeta | undefined>
  removeCredential(id: CredentialId): Promise<void>
  listCredentials(service?: string): Promise<CredentialMeta[]>
  buildAuthContext(service: string, name?: string): Promise<AuthContext>
}
```

### EncryptedFileStore

```typescript
class EncryptedFileStore implements CredentialStore {
  constructor(basePath?: string)
  save(meta: CredentialMeta, secret: string): Promise<void>
  get(id: CredentialId): Promise<CredentialMeta | undefined>
  getSecret(id: CredentialId): Promise<string | undefined>
  remove(id: CredentialId): Promise<void>
  list(service?: string): Promise<CredentialMeta[]>
  touch(id: CredentialId): Promise<void>
}
```

### CredentialRotator

```typescript
class CredentialRotator {
  constructor(store: CredentialStore, config?: RotatorConfig)
  checkAndRotate(id: CredentialId): Promise<CredentialRotateResult>
}
```

### CredentialAudit

```typescript
class CredentialAudit {
  constructor(baseDir?: string)
  record(entry: CredentialAuditEntry): Promise<void>
  query(service: string, month?: string): Promise<CredentialAuditEntry[]>
}
```

## Provider Functions

| Export | Signature |
|--------|-----------|
| `getProvider` | `(type: CredentialType) => AuthProvider` |
| `getSupportedTypes` | `() => CredentialType[]` |
| `registerProvider` | `(provider: AuthProvider) => void` |

## Injection Functions

| Export | Signature |
|--------|-----------|
| `buildAuthContext` | `(store: CredentialStore, id: CredentialId, options?: InjectOptions) => Promise<AuthContext>` |
| `injectAsAuthHeader` | `(service: string, secret: string) => string` |
| `injectAsEnvVars` | `(service: string, secret: string) => Record<string, string>` |
| `injectAsToolParams` | `(service: string, secret: string) => Record<string, string>` |

## Vault Functions

| Export | Signature |
|--------|-----------|
| `encrypt` | `(plaintext: string) => string` |
| `decrypt` | `(ciphertext: string) => string` |
| `isEncrypted` | `(text: string) => boolean` |
| `maskCredential` | `(secret: string) => string` |
| `maskAuthHeader` | `(header: string) => string` |
| `maskEnvVar` | `(value: string) => string` |
