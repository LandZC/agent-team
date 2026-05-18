# agentic-os -- Architecture

## Positioning

Monorepo root for the agentic-os multi-agent collaboration system. Coordinates two packages that together form a CLI-driven orchestration platform for LLM-powered agent teams.

## Child Modules

| Module | Path | Positioning |
|--------|------|-------------|
| `@agentic-os/core` | `packages/core` | Runtime engine: types, agent lifecycle, module knowledge, orchestration, session persistence, auth, governance |
| `@agentic-os/cli` | `packages/cli` | User-facing CLI: argument parsing, command dispatch, TUI panels |

## Inter-Module Relationships

```
cli ──depends-on──> core
```

Unidirectional dependency. `cli` depends on `core`; `core` has zero knowledge of `cli`. This is a **composition** relationship at the monorepo level: the root composes both packages via npm workspaces.

## Build & Tooling

- **Package manager**: npm workspaces (`packages/*`)
- **Language**: TypeScript (ESM, `tsup` bundler, `tsc` type-checking)
- **Test runner**: vitest (core), manual e2e scripts (root)
- **Node requirement**: >= 20.0.0

## Key Constraints

- All cross-package imports go through the published contract (`@agentic-os/core` main export). No deep imports.
- The monorepo root owns no runtime source code; it owns only workspace orchestration scripts (`build`, `check`, `test`, `test:e2e`).
