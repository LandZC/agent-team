# core-user-auth -- Contract

## Classes

### UserAuthManager

```typescript
class UserAuthManager {
  constructor(userStore: UserStore, sessionStore: UserSessionStore)
  login(request: LoginRequest): Promise<LoginResult>
  register(request: RegisterRequest): Promise<UserProfile>
  validateSession(token: string): Promise<SessionInfo | undefined>
  logout(token: string): Promise<void>
}
```

### SessionManager (user sessions)

```typescript
class SessionManager {
  createSession(userId: string): Promise<SessionInfo>
  validateSession(token: string): Promise<SessionInfo | undefined>
  destroySession(token: string): Promise<void>
}
```

## Functions

| Export | Signature |
|--------|-----------|
| `hashPassword` | `(password: string) => Promise<string>` |
| `verifyPassword` | `(password: string, hash: string) => Promise<boolean>` |
| `maskToken` | `(token: string) => string` |
| `validateLoginRequest` | `(request: LoginRequest) => InputValidationResult` |
| `validateRegisterRequest` | `(request: RegisterRequest) => InputValidationResult` |
| `validatePassword` | `(password: string, policy?: PasswordPolicy) => PasswordValidationResult` |
| `validateUsername` | `(username: string) => InputValidationResult` |
| `validateEmail` | `(email: string) => InputValidationResult` |

## Types

| Type | Description |
|------|-------------|
| `LoginRequest` | `{ username, password }` |
| `LoginResult` | `{ success, token?, profile?, error? }` |
| `RegisterRequest` | `{ username, email, password }` |
| `UserProfile` | `{ id, username, email, role, createdAt }` |
| `UserRole` | `'admin' \| 'user'` |
| `SessionInfo` | `{ token, userId, expiresAt }` |
| `PasswordPolicy` | `{ minLength, requireUppercase, requireLowercase, requireDigit, requireSpecial }` |
