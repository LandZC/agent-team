# core-types -- Contract

## Type Exports

All exports are TypeScript types/interfaces/enums. Grouped by file:

### agent.ts

| Export | Kind | Signature |
|--------|------|-----------|
| `AgentRole` | type | `'secretary' \| 'architect' \| 'hr' \| 'auditor' \| 'programmer' \| 'worker'` |
| `AgentStatus` | type | `'active' \| 'archived' \| 'suspended'` |
| `SkillDefinition` | interface | `{ name, description, content }` |
| `AgentDefinition` | interface | `{ id, role, name, soul, identity, skills, memoryDir, status, defaultModel? }` |
| `AgentInstance` | interface | `{ definition, sessionId, status, currentTask?, startedAt, endedAt? }` |
| `AgentConfig` | interface | `{ model, provider, maxTurns, temperature, thinkingLevel }` |
| `AgentCapabilities` | interface | `{ agentId, role, displayName, description, skills, tools, permissions, stats, score }` |
| `AgentScore` | interface | `{ overallScore, reliability, performance, coverage, recommendation }` |
| `calcAgentScore` | function | `(stats: AgentStats, skillCount: number, maxSkillCount?: number) => AgentScore` |

### task.ts

| Export | Kind | Signature |
|--------|------|-----------|
| `TaskStatus` | type | `'pending' \| 'assigned' \| 'running' \| 'done' \| 'failed' \| 'cancelled'` |
| `TaskPriority` | type | `'low' \| 'normal' \| 'high' \| 'critical'` |
| `TaskDefinition` | interface | `{ id, description, agentId, moduleContext, dependencies, priority, createdAt, model? }` |
| `TaskResult` | interface | `{ success, output, artifacts?, error?, sessionId?, completedAt?, durationMs? }` |
| `ExecutionPlan` | interface | `{ id, tasks, stages, createdAt }` |
| `TaskStage` | interface | `{ stageIndex, taskIds }` |
| `DryRunReport` | interface | `{ planId, stageCount, taskCount, maxTotalExecutions, issues, stages, tasks }` |
| `TaskExecution` | interface | `{ taskId, startTime, endTime, duration, status, steps, output, error? }` |

### module.ts

| Export | Kind | Signature |
|--------|------|-----------|
| `ModuleMetadata` | interface | `{ name, owner, description?, keywords?, dependencies?, includeDirs? }` |
| `ModuleKnowledge` | interface | `{ metadata, architecture, contract, changelogs, workflows }` |
| `ModuleDefinition` | interface | `{ path, absolutePath, knowledge, children, health }` |
| `ModuleIndexEntry` | interface | `{ relativePath, name, description }` |
| `ModuleHealth` | type | `'healthy' \| 'needs-governance' \| 'needs-split' \| 'deprecated'` |

### events.ts

| Export | Kind | Signature |
|--------|------|-----------|
| `SystemEvent` | type | Discriminated union of 12 event types |
| `EventBus` | interface | `{ emit(event), on(type, listener), off(type, listener) }` |
| `EventListener<T>` | type | `(event: T) => void \| Promise<void>` |

### permission.ts

| Export | Kind | Signature |
|--------|------|-----------|
| `Permission` | enum | `FILE_READ, FILE_WRITE, FILE_DELETE, BASH_EXECUTE, BASH_KILL, NETWORK_REQUEST, NETWORK_UPLOAD, MODULE_CREATE, MODULE_DELETE, AGENT_SPAWN` |
| `PermissionMatrix` | interface | `{ rules: PermissionRule[] }` |
| `DEFAULT_PERMISSION_MATRIX` | const | Role-zone permission matrix |

### error.ts

| Export | Kind | Signature |
|--------|------|-----------|
| `TaskErrorType` | enum | `AGENT_CRASH, TOOL_FAILED, TIMEOUT, PERMISSION_DENIED, INVALID_INPUT, NETWORK_ERROR, UNKNOWN` |
| `TaskError` | interface | `{ type, message, stack?, timestamp, context? }` |
| `classifyError` | function | `(message: string) => TaskErrorType` |
| `toTaskError` | function | `(error: unknown, context?) => TaskError` |
| `isRetryableErrorType` | function | `(type: TaskErrorType) => boolean` |
| `shouldUseFallback` | function | `(type: TaskErrorType) => boolean` |

### log.ts

| Export | Kind | Signature |
|--------|------|-----------|
| `LogLevel` | enum | `DEBUG, INFO, WARN, ERROR` |
| `LOG_LEVEL_PRIORITY` | const | `Record<LogLevel, number>` |
| `LogEntry` | interface | `{ timestamp, level, module, message, context?, agentId?, taskId?, ... }` |
| `LogFilter` | interface | `{ level?, module?, agentId?, taskId?, from?, to?, keyword?, last? }` |
| `LogExportFormat` | type | `'json' \| 'csv' \| 'markdown'` |
