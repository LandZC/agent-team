# cli -- Architecture

## Positioning

User-facing command-line interface for agentic-os. Parses arguments, routes to command handlers, manages interactive REPL sessions, and renders TUI output. All domain logic is delegated to `@agentic-os/core`; this package owns only the presentation and interaction layer.

## Internal Structure

```
src/
  index.ts              Entry point: arg parsing, app creation, command dispatch
  sum.ts                Utility (sum function, demo/test artifact)
  commands/             Command handlers (one file per command)
    start.ts            Interactive REPL mode with slash commands
    run.ts              Single-task execution mode
    status.ts           Orchestrator status display
    agents.ts           Agent listing, status, removal
    sessions.ts         Session listing and details
    model.ts            LLM model query and switching
    task.ts             Task inspection
    logs.ts             Log viewing
    result.ts           Result display and recording
  config/
    cli-config.ts       CLI configuration defaults
  tui/                  Terminal UI components
    layout.ts           Box rendering, section headers
    agent-panel.ts      Agent status panel
    task-panel.ts       Task status panel
```

## Dependency Direction

```
index.ts (entry)
  |-- commands/*  (uses @agentic-os/core types + instance)
  |-- tui/*       (pure rendering, no core dependency)
  |-- config/*    (static configuration)
```

All command handlers depend on `@agentic-os/core` through the `AgenticOsInstance` interface passed at invocation. TUI components are pure rendering functions with no external dependencies.

## Key Decisions

- **Lazy core import**: `createAgenticOs` is dynamically imported only when a command needs it (not for `help`/`version`), keeping startup fast.
- **Slash commands in REPL**: The `start` command provides an interactive loop with `/agents`, `/sessions`, `/status`, `/model`, `/task`, `/logs`, `/result`, `/help`, `/quit` commands.
- **Auto-detect LLM provider**: Provider and model are inferred from available API key environment variables (`DEEPSEEK_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`) unless explicitly specified.
- **Binary name**: Installed as `agentic-os` via the `bin` field in `package.json`.
