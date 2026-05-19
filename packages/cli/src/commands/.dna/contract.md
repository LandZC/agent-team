# cli-commands -- Contract

## start.ts

```typescript
interface StartOptions {
  projectRoot?: string;
  model?: string;
  provider?: string;
  resumeSessionId?: string;
  initialPrompt?: string;
}

function startCommand(agenticOs: AgenticOsInstance, options?: StartOptions): Promise<void>
```

## run.ts

```typescript
interface RunOptions {
  projectRoot?: string;
  model?: string;
  jsonOutput?: boolean;
  verbose?: boolean;
  dryRun?: boolean;
}

function runCommand(agenticOs: AgenticOsInstance, task: string, options?: RunOptions): Promise<void>
```

## status.ts

```typescript
function statusCommand(agenticOs: AgenticOsInstance): Promise<void>
```

## agents.ts

```typescript
function agentsCommand(agenticOs: AgenticOsInstance, subArgs: string[]): Promise<void>
function agentsListCommand(agenticOs: AgenticOsInstance): Promise<void>
function agentsStatusCommand(agenticOs: AgenticOsInstance, agentId?: string): Promise<void>
function agentsInfoCommand(agenticOs: AgenticOsInstance, agentId: string): Promise<void>
function agentsStatsCommand(agenticOs: AgenticOsInstance, agentId: string): Promise<void>
function agentsTasksCommand(agenticOs: AgenticOsInstance, agentId: string, limit?: number): Promise<void>
function agentsCompareCommand(agenticOs: AgenticOsInstance, agentIds: string[]): Promise<void>
function agentsRemoveCommand(agenticOs: AgenticOsInstance, agentId: string): Promise<void>
```

## sessions.ts

```typescript
function sessionsCommand(agenticOs: AgenticOsInstance, subArgs: string[]): Promise<void>
function sessionsListCommand(agenticOs: AgenticOsInstance, opts?: { agentId?: string; limit?: number }): Promise<void>
function sessionsGetCommand(agenticOs: AgenticOsInstance, sessionId: string): Promise<void>
function sessionsResumeCommand(agenticOs: AgenticOsInstance, sessionId: string): Promise<SessionMetadata | undefined>
function sessionsExportCommand(agenticOs: AgenticOsInstance, opts?: { format?: 'json' | 'markdown' | 'csv'; agentId?: string; limit?: number }): Promise<void>
```

## model.ts

```typescript
function modelCommand(args: string[]): Promise<boolean>
function formatCurrentModelForPrompt(): string
```

## task.ts

```typescript
function taskCommand(agenticOs: AgenticOsInstance, args: string[], lastPlan?: ExecutionPlan): Promise<void>
function renderTaskTree(plan: ExecutionPlan): string
function renderParallelGroups(plan: ExecutionPlan): string
function findParallelGroups(plan: ExecutionPlan): Array<{ stageIndex: number; tasks: TaskDefinition[] }>
function groupByStage(plan: ExecutionPlan): Map<number, TaskDefinition[]>
```

## logs.ts

```typescript
function logsCommand(args: string[]): Promise<void>
```

## result.ts

```typescript
function resultCommand(args: string[]): Promise<void>
function recordResult(result: OrchestratorResult, taskDescription: string): void
function getExecutionHistory(): TaskExecution[]
```
