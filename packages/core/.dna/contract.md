# core -- Contract

## Package

- **npm name**: `@agentic-os/core`
- **Entry**: `dist/index.js` (ESM)
- **Types**: `dist/index.d.ts`

## Public API

All exports come from `src/index.ts`. Grouped by domain:

### App Factory

```typescript
createAgenticOs(options: AgenticOsOptions): Promise<AgenticOsInstance>
```

Primary entry point. Returns `{ orchestrator, agentManager, moduleManager, sessionStore, authManager }`.

### Agent Subsystem

| Export | Kind | Description |
|--------|------|-------------|
| `AgentManager` | class | Agent lifecycle: register, load, query, spawn subagent |
| `AgentLoader` | class | Load agent definitions from filesystem |
| `AgentRegistry` | class | In-memory agent id-to-definition map |
| `AgentFactory` | class | Create Pi Agent instances |
| `PromptBuilder` | class | Assemble system prompts from agent + module context |
| `PermissionGuard` | class | Enforce path-zone permissions per agent role |
| `PermissionDeniedError` | class | Thrown on permission violations |

### Module Subsystem

| Export | Kind | Description |
|--------|------|-------------|
| `ModuleManager` | class | Module CRUD, knowledge query, prompt formatting |
| `ModuleLoader` | class | Read module knowledge from `.aiworkspace/` files |
| `ModuleIndex` | class | Parse and update `index.md` |

### Orchestration Subsystem

| Export | Kind | Description |
|--------|------|-------------|
| `Orchestrator` | class | End-to-end pipeline: plan, schedule, run, aggregate |
| `Planner` | class | Decompose user request into execution plan |
| `Scheduler` | class | Stage-based task scheduling |
| `TaskRunner` | class | Execute a single task assignment |
| `ResultAggregator` | class | Merge results across tasks |
| `ResultExporter` | class | Export to JSON / Markdown / text |
| `SimpleEventBus` | class | Typed pub/sub event bus |

### Session Subsystem

| Export | Kind | Description |
|--------|------|-------------|
| `SessionStore` | class | Session CRUD on filesystem |
| `SessionIndex` | class | Query and list sessions |
| `AgentSessionManager` | class | Pi Agent execution lifecycle persistence |

### Auth Subsystem (External Service Credentials)

| Export | Kind | Description |
|--------|------|-------------|
| `AuthManager` | class | Unified credential CRUD + injection facade |
| `EncryptedFileStore` | class | Encrypted credential storage |
| `CredentialRotator` | class | Credential rotation lifecycle |
| `CredentialAudit` | class | Credential access audit trail |
| Provider functions | function | `getProvider`, `registerProvider`, `apiKeyProvider`, `oauth2Provider`, etc. |
| Injection functions | function | `buildAuthContext`, `injectAsAuthHeader`, `injectAsEnvVars`, `injectAsToolParams` |
| Vault functions | function | `encrypt`, `decrypt`, `isEncrypted`, `maskCredential`, `maskAuthHeader` |

### User Auth Subsystem

| Export | Kind | Description |
|--------|------|-------------|
| `UserAuthManager` | class | User login / register / session management |
| `SessionManager` | class | User session token management |
| `hashPassword`, `verifyPassword` | function | bcrypt password hashing |
| Validators | function | `validateLoginRequest`, `validateRegisterRequest`, `validatePassword`, etc. |

### Governance Subsystem

| Export | Kind | Description |
|--------|------|-------------|
| `DailyHarvest` | class | Collect daily agent performance signals |
| `WeeklyReview` | class | Periodic agent assessment |
| `EvolutionEngine` | class | Agent capability evolution proposals |
| `ModuleHealthChecker` | class | Module health checking |
| `KnowledgeRefiner` | class | Knowledge distillation and promotion |
| `ModuleSplitter` | class | Module responsibility splitting |

### Utilities

| Export | Kind | Description |
|--------|------|-------------|
| `resolveModel` | function | Resolve model ID to qualified form |
| `ModelManager` | class | Runtime model configuration |
| File utils | functions | `readJsonFile`, `writeJsonFile`, `ensureDir`, `pathExists`, etc. |
| Path utils | functions | `getAiWorkspacePath`, `classifyPath`, `normalizePath`, etc. |
| Path constants | const | `AIWORKSPACE_DIR`, `MODULE_JSON`, `ARCHITECTURE_MD`, etc. |
| `Logger`, `createLogger` | class/fn | Structured logging with file persistence |

### Type Exports

All domain types are exported as TypeScript type-only exports. Key interfaces: `AgentDefinition`, `TaskDefinition`, `ExecutionPlan`, `TaskResult`, `ModuleMetadata`, `ModuleKnowledge`, `PermissionMatrix`, `SessionMetadata`, `AnyCredential`, `AuthContext`, `UserProfile`.

## Events Protocol

The `SimpleEventBus` emits typed events (`BaseEvent` subtypes):

| Event | Emitter | Description |
|-------|---------|-------------|
| `PlanCreatedEvent` | Orchestrator | Execution plan created |
| `TaskAssignedEvent` | Scheduler | Task assigned to agent |
| `TaskStartedEvent` | TaskRunner | Task execution started |
| `TaskCompletedEvent` | TaskRunner | Task completed successfully |
| `TaskFailedEvent` | TaskRunner | Task execution failed |
| `StageCompletedEvent` | Scheduler | All tasks in a stage finished |
| `PlanCompletedEvent` | Orchestrator | Full plan execution done |
| `AgentRecruitedEvent` | AgentManager | New agent registered |
| `PermissionViolationEvent` | PermissionGuard | Access denied |
