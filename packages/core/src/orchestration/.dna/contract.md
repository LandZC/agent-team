# core-orchestration -- Contract

## Classes

### Orchestrator

```typescript
class Orchestrator {
  constructor(options: { config: OrchestratorConfig; agentManager: AgentManager; moduleManager: ModuleManager; eventBus: EventBus; planner?: Planner; scheduler?: Scheduler; aggregator?: ResultAggregator })
  execute(userRequest: string): Promise<OrchestratorResult>
  execute(request: OrchestrationRequest): Promise<OrchestrationResult>
  plan(userRequest: string): Promise<ExecutionPlan>
  dryRun(userRequest: string): Promise<DryRunReport>
  runPlan(plan: ExecutionPlan): Promise<TaskResult[]>
  aggregate(results: TaskResult[], plan?: ExecutionPlan): Promise<string>
  abort(): Promise<void>
  getStatus(): OrchestratorStatus
}
```

### Planner

```typescript
class Planner {
  constructor(agentManager: AgentManager, moduleManager: ModuleManager)
  constructor(config: PlannerConfig, moduleManager: ModuleManager)
  createPlan(userRequest: string, projectPath?: string): Promise<ExecutionPlan>
  matchAgent(requiredCapability: string): Promise<string | undefined>
  buildDependencyGraph(tasks: ReadonlyArray<TaskDefinition>): TaskStage[]
}
```

### Scheduler

```typescript
class Scheduler {
  constructor(agentManager: AgentManager, moduleManager: ModuleManager, eventBus: EventBus, config?: Partial<SchedulerConfig>)
  executePlan(plan: ExecutionPlan): Promise<TaskResult[]>
  abortAll(): Promise<void>
  getRunningTasks(): TaskAssignment[]
}
```

### TaskRunner

```typescript
class TaskRunner {
  constructor(agentManager: AgentManager, moduleManager: ModuleManager)
  run(task: TaskDefinition, context: TaskContext): Promise<TaskResult>
  abort(taskId: string): Promise<void>
  abortAll(): Promise<void>
}
```

### SimpleEventBus

```typescript
class SimpleEventBus implements EventBus {
  emit(event: SystemEvent): Promise<void>
  on<T extends SystemEvent>(type: T['type'], listener: EventListener<T>): () => void
  off<T extends SystemEvent>(type: T['type'], listener: EventListener<T>): void
  removeAll(): void
  listenerCount(type: string): number
}
```

### ResultAggregator

```typescript
class ResultAggregator {
  aggregate(results: ReadonlyArray<TaskResult>, plan: ExecutionPlan, options?: AggregationOptions): string
  allSuccessful(results: ReadonlyArray<TaskResult>): boolean
  getFailures(results: ReadonlyArray<TaskResult>): TaskResult[]
  formatSummary(results: ReadonlyArray<TaskResult>, plan: ExecutionPlan): string
}
```

### ResultExporter

```typescript
class ResultExporter {
  export(execution: TaskExecution, options?: ExportOptions): string
  static fromTaskResult(params: { taskId, startTime, endTime, success, output, error? }): TaskExecution
  compare(a: TaskExecution, b: TaskExecution): string
}
```

### Error Recovery

```typescript
class RecoveryStrategy {
  constructor(retryPolicy?: RetryPolicy, fallbackPolicy?: FallbackPolicy)
  decide(error: TaskError, attempt: number, triedAgents: string[]): RecoveryAction
}

class ErrorHandler {
  constructor(options: ErrorHandlerOptions)
  handle(rawError: unknown, attempt: number, triedAgents: string[]): RecoveryAction
  classify(rawError: unknown): TaskError
}

function createErrorHandler(taskId: string, agentId: string, options?): ErrorHandler
```

## Config Types

| Type | Key Fields |
|------|-----------|
| `OrchestratorConfig` | `workspacePath, projectPath, taskTimeoutMs, maxConcurrency?, maxRetries?, llmPlanner?` |
| `SchedulerConfig` | `maxConcurrency, taskTimeoutMs, maxRetries` |
| `RetryPolicy` | `maxRetries, delayMs, exponentialBackoff, maxDelayMs` |
| `FallbackPolicy` | `primary, fallbacks[]` |
