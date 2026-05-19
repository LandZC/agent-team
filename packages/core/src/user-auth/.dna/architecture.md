# core-user-auth -- Architecture

## Positioning

User identity authentication subsystem. Manages human user accounts: registration, login, password hashing, input validation, and user session token management. Separate from `core-auth` which handles external service credentials.

## Internal Structure

```
user-auth-manager.ts   Top-level facade: login(), register(), validateSession(), logout().
                       Orchestrates password hashing, validation, store interaction, session creation.
types.ts               Domain types: LoginRequest, RegisterRequest, UserProfile, UserRole,
                       SessionInfo, PasswordPolicy, UserStore/UserSessionStore interfaces.
password-hash.ts       bcrypt-based: hashPassword(), verifyPassword().
validator.ts           Input validation: validateLoginRequest(), validateRegisterRequest(),
                       validatePassword() (policy-based), validateUsername(), validateEmail().
session-manager.ts     User session token management: createSession(), validateSession(),
                       destroySession(). maskToken() for safe logging.
index.ts               Public re-export barrel.
```

## Key Decisions

- **bcrypt for password hashing.** Industry standard, built-in salt, configurable rounds.
- **Policy-based password validation.** `PasswordPolicy` defines min length, required character classes.
- **Separate from agent auth.** User identity is orthogonal to external service credential management.
