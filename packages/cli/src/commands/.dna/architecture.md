# cli-commands -- Architecture

## Positioning

Command handler layer for the CLI. Each file implements one top-level CLI command (or slash command in REPL mode). Handlers receive an `AgenticOsInstance` from the entry point, invoke core APIs, and format output for terminal display. No domain logic lives here -- all orchestration, agent management, and session storage are delegated to `@agentic-os/core`.

## Internal Structure

| File | Responsibility |
|------|---------------|
| `start.ts` | Interactive REPL mode. Manages readline loop, slash-command registry, session state, and task execution. Entry point for interactive usage. |
| `run.ts` | Single-task execution mode. Supports `--dry-run` (plan preview without execution), `--json` (machine-readable output), and `--verbose` (sub-task details). |
| `status.ts` | Displays orchestrator runtime status: running state, task progress, current plan, running tasks, and module count. |
| `agents.ts` | Agent management sub-commands: `list`, `status`, `info`, `stats`, `tasks`, `compare`, `remove`. Uses `AgentPanel` from tui for rendering. |
| `sessions.ts` | Session management sub-commands: `list`, `get`, `resume`, `export`. Renders session tables with status icons and duration formatting. |
| `model.ts` | LLM model management: `list`, `set` (with fuzzy matching), `info`, `reset`. Uses `ModelManager` singleton from core. |
| `task.ts` | Task dependency visualization: `tree` (ASCII DAG) and `parallel` (parallel group analysis). Operates on the last `ExecutionPlan`. |
| `logs.ts` | Log viewing and analysis: `list`, `filter`, `search`, `export`, `stats`, `clear`. Uses `LogCollector` from core. |
| `result.ts` | Task result viewing and export: `show`, `list`, `export` (md/json/html/txt), `compare`, `copy`. Maintains in-memory execution history (max 10). |

## Design Constraints

- **Pure presentation**: Handlers format and print; they never mutate domain state directly. All mutations go through core APIs (`orchestrator.execute`, `agentManager.unregister`, etc.).
- **Slash-command registry pattern**: `start.ts` defines a `SLASH_COMMANDS` record mapping command names to async handlers. Adding a new REPL command requires only adding an entry to this record.
- **Backward compatibility**: `start.ts` preserves legacy bare commands (`status`, `help`, `exit`) alongside the `/slash` convention.
- **Session state passing**: `start.ts` maintains a `SessionState` object (currently holding `lastPlan`) shared across slash-command invocations within a single REPL session.
- **In-memory result history**: `result.ts` stores up to 10 `TaskExecution` records in a module-level array. This is volatile -- lost on process exit. The `recordResult` function is called by `start.ts` after each task execution.

## Key Decisions

- Each command file exports a single main dispatcher function (e.g., `agentsCommand`, `sessionsCommand`) that parses its own sub-arguments internally, keeping the entry point's routing logic minimal.
- ANSI color helpers are defined locally in files that need them (`agents.ts`, `task.ts`, `logs.ts`, `result.ts`) rather than shared, accepting minor duplication in exchange for file-level independence.
- `model.ts` supports fuzzy model ID resolution (partial match, provider inference) to reduce user friction.
