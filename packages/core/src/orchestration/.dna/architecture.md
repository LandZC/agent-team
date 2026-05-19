# core-orchestration -- Architecture

## Positioning

Task orchestration subsystem. Implements the end-to-end pipeline: user request -> plan -> schedule -> execute -> aggregate results. Also provides error recovery (retry + fallback), event-driven status tracking, dry-run analysis, and result export.

## Internal Structure

```
orchestrator.ts       Top-level pipeline facade.
                      execute(): plan -> runPlan -> aggregate, emits plan:created/plan:completed.
                      dryRun(): generates plan + structural analysis without executing.
                      abort(): cancels all running tasks. getStatus(): runtime snapshot.

planner.ts            Task decomposition. Dual-mode:
                      Primary: LLM-driven (completeSimple via pi-ai), parses JSON into tasks.
                      Fallback: rule-based keyword matching + serial intent detection.
                      buildDependencyGraph(): topological sort (Kahn's BFS) for stage grouping.

scheduler.ts          Stage-based execution. Stages run sequentially; tasks within a stage
                      run in parallel (Promise.all) with configurable concurrency limit.
                      Emits task:started, task:completed, task:failed, stage:completed events.

task-runner.ts        Single-task executor. Loads module knowledge, builds prompt
                      (task description + dependency results), delegates to spawnSubagent().
                      withTimeout(): AbortController-based. withRetry(): exponential backoff
                      with error classification. Fallback agent chain after retries exhausted.

event-bus.ts          SimpleEventBus: in-memory pub/sub implementing EventBus interface.
                      Typed by SystemEvent union. Listener error isolation. on() returns unsub fn.

result-aggregator.ts  Merges task results into human-readable output (markdown/text/json).

result-exporter.ts    Exports TaskExecution records to markdown, JSON, HTML, text.
                      compare(): diff report between two executions.

error-handler.ts      Error recovery framework: RetryPolicy, FallbackPolicy,
                      RecoveryStrategy (retry | fallback | fail), ErrorHandler entry point.
```

## Dependency Direction

```
Orchestrator (pipeline facade)
  |-- Planner          (request -> ExecutionPlan)
  |-- Scheduler        (plan -> TaskResult[])
  |    |-- TaskRunner   (single task execution)
  |-- ResultAggregator (results -> summary text)
  |-- EventBus         (pub/sub, injected)

ErrorHandler / RecoveryStrategy -- used internally by TaskRunner
ResultExporter -- standalone, no orchestration deps
```

## Key Decisions

- **LLM planner with rule-engine fallback.** Seamless degradation on LLM failure or unknown agent IDs.
- **Stage-based parallelism.** Simpler than full DAG scheduling, sufficient for current workloads.
- **Error classification drives recovery.** `TaskErrorType` determines retry eligibility and fallback priority.
- **EventBus is interface-based.** SimpleEventBus is swappable with Redis/NATS-backed implementations.
