# core-types -- Architecture

## Positioning

Stable foundation layer. Defines all domain types, interfaces, enums, and constants consumed by every other core subsystem. Zero runtime dependencies -- pure TypeScript type definitions with minimal runtime code (two utility functions, two enums, one constant).

## Internal Structure

```
agent.ts       AgentRole, AgentStatus, AgentDefinition, AgentInstance, AgentConfig,
               AgentCapabilities, AgentScore, calcAgentScore()
task.ts        TaskStatus, TaskDefinition, ExecutionPlan, TaskStage, TaskResult,
               TaskExecution, DryRunReport, and all dry-run / execution-step types
module.ts      ModuleMetadata, ModuleKnowledge, ModuleDefinition, ModuleIndexEntry,
               ModuleHealth, WorkflowDefinition
events.ts      BaseEvent, SystemEvent (discriminated union of 12 event types),
               EventBus interface, EventListener
permission.ts  Permission enum, PermissionMatrix, PermissionRule, PathZone,
               PermissionCheckRequest/Result, AuditLogEntry, DEFAULT_PERMISSION_MATRIX
error.ts       TaskErrorType enum, TaskError, classifyError(), toTaskError(),
               isRetryableErrorType(), shouldUseFallback()
log.ts         LogLevel enum, LOG_LEVEL_PRIORITY, LogEntry, LogFilter, LogExportFormat
```

## Design Constraints

- **No imports from sibling modules.** Types may only reference other type files within this directory (e.g., `events.ts` imports from `task.ts`).
- **Readonly by default.** All interface fields use `readonly` except mutable state fields (`status`, `currentTask`).
- **Runtime code is minimal.** Only `calcAgentScore()` (scoring formula), `classifyError()` / `toTaskError()` (error classification), `isRetryableErrorType()` / `shouldUseFallback()` (retry predicates), and `DEFAULT_PERMISSION_MATRIX` (constant).
- **Permission matrix as code.** `DEFAULT_PERMISSION_MATRIX` is the single source of truth for role-zone access control, mirroring the architecture design table.

## Key Decisions

- **SystemEvent as discriminated union.** All 12 event types share `BaseEvent` with a literal `type` field, enabling type-safe event dispatch without runtime checks.
- **Error classification by message pattern.** `classifyError()` infers `TaskErrorType` from error message text via keyword matching, avoiding coupling to specific error subclasses.
- **AgentRole as union type, not enum.** Keeps role values as plain strings for JSON serialization compatibility.
