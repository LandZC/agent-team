# cli-tui -- Architecture

## Positioning

Terminal UI rendering library for the CLI. Provides reusable, stateless rendering primitives and stateful panel components. All components produce plain strings (with ANSI escape codes) -- no direct I/O. The caller decides when and where to print.

## Internal Structure

| File | Responsibility |
|------|---------------|
| `layout.ts` | Layout primitives: `renderSectionHeader` (titled divider), `renderDivider` (plain divider), `renderTitleBox` (bordered title), `renderStatusBar` (key-value footer). Also provides a `Layout` class for multi-region TUI management (init, clear, refresh, renderRegion, renderFull, destroy). |
| `agent-panel.ts` | `AgentPanel` class: renders agent status as an aligned table (`render`), a compact one-liner (`renderCompact`), or a detailed card view (`renderDetailed`). Stateful: call `update(entries)` then render. |
| `task-panel.ts` | `TaskPanel` class: renders task queue with progress bar, status sorting, and duration formatting. Provides `render`, `renderCompact`, `renderSummary`, and `renderFailures` views. |

## Design Constraints

- **No external dependencies**: TUI components depend only on Node.js built-ins (`process.stdout.columns`). No third-party terminal libraries.
- **No core dependency**: TUI is a pure rendering layer. It receives pre-shaped data via its own entry interfaces (`AgentPanelEntry`, `TaskPanelEntry`, `LayoutConfig`) and has zero knowledge of core types.
- **Terminal width adaptation**: `layout.ts` reads `process.stdout.columns` dynamically; falls back to 80 columns.
- **ANSI-only styling**: Colors and formatting use raw ANSI escape codes. No curses, no blessed, no ink.

## Key Decisions

- Panel classes are stateful (call `update` then `render`) rather than pure functions, anticipating future incremental-update scenarios where diffing the previous state could optimize re-rendering.
- `renderProgressBar` uses Unicode block characters (`U+2588` filled, `U+2591` light shade) for visual density in narrow terminals.
- Status icon mappings (`STATUS_ICONS`) are defined locally in each panel file, allowing each panel to use context-appropriate icon sets.
