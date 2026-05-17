# AgenticOS Desktop — Phase 2

A minimal, sophisticated desktop interface for the agent-team orchestration system.  
Built with **Tauri v2 + React + TypeScript + TailwindCSS**.

---

## Architecture

```
packages/desktop/
├── src/                        ← React frontend
│   ├── App.tsx                 ← Root component, layout routing
│   ├── main.tsx                ← React entry point
│   ├── styles/
│   │   └── global.css          ← CSS variables + Tailwind + animations
│   ├── types/
│   │   └── index.ts            ← Shared TypeScript interfaces
│   ├── store/
│   │   └── index.ts            ← Zustand global store (data + UI state)
│   ├── hooks/
│   │   └── useKeyboard.ts      ← Global keyboard shortcuts
│   └── components/
│       ├── layout/
│       │   ├── TitleBar.tsx    ← Project tabs + window controls
│       │   └── StatusBar.tsx   ← Bottom status bar
│       ├── agents/
│       │   ├── AgentPanel.tsx  ← Left sidebar: agent list
│       │   ├── AgentRow.tsx    ← Single agent row with drag-drop target
│       │   ├── AgentConfig.tsx ← Agent configuration view
│       │   ├── ChatView.tsx    ← Direct chat with an agent
│       │   └── CreateAgentModal.tsx
│       ├── tasks/
│       │   ├── TaskFlow.tsx    ← Central task board
│       │   ├── TaskCard.tsx    ← Individual task card (draggable)
│       │   └── TaskInput.tsx   ← New task input
│       ├── logs/
│       │   └── LiveOutput.tsx  ← Right sidebar: real-time logs
│       ├── settings/
│       │   └── SettingsPanel.tsx ← Settings slide-in drawer
│       ├── command-palette/
│       │   └── CommandPalette.tsx ← Ctrl+K command palette
│       └── ui/
│           ├── Badge.tsx
│           ├── Button.tsx
│           ├── Input.tsx       ← Input, Textarea, Select
│           ├── Modal.tsx
│           ├── ProgressBar.tsx
│           └── Toast.tsx
├── src-tauri/                  ← Rust Tauri backend
│   ├── src/
│   │   ├── main.rs             ← Binary entry point
│   │   ├── lib.rs              ← App setup, plugin registration
│   │   ├── state.rs            ← App state + data models + event loop
│   │   └── ipc.rs              ← All Tauri commands (CRUD)
│   ├── tauri.conf.json         ← Tauri configuration
│   └── Cargo.toml
├── index.html
├── package.json
├── vite.config.ts
├── tailwind.config.js
└── tsconfig.json
```

---

## Visual Design

**"Deep Space Control Console"** — dark theme, minimal, high contrast.

| Layer | Color | Hex |
|-------|-------|-----|
| App background | Void | `#08080C` |
| Panel background | Surface | `#0F0F14` |
| Card background | Card | `#16161E` |
| Hover state | Hover | `#1E1E28` |
| Primary accent | Indigo | `#6366F1` |
| Success | Emerald | `#10B981` |
| Warning/Active | Amber | `#F59E0B` |
| Error | Rose | `#F43F5E` |
| Info | Sky | `#38BDF8` |

---

## Three-Column Layout

```
┌─── Title Bar ────────────────────────────────────────────────────┐
│ [agent-team ✕]  [+ Open Project]              🔍 Search  ⚙      │
├──────────┬─────────────────────────────────┬─────────────────────┤
│  AGENTS  │         TASK FLOW               │    LIVE OUTPUT      │
│  240px   │         flex-1                  │     320px           │
│          │                                 │                     │
│ ● Sec    │  [Task input...]       [Send ▸] │  [agent ▾]          │
│ ● Arch   │                                 │  10:42 ▶ Start      │
│ ● HR     │  ── Active Tasks ──             │  10:42 📖 Read...   │
│ ○ Audit  │  [Task card]                    │  10:42 ✅ Done      │
│ ● Prog   │  [Task card]                    │                     │
│          │                                 │  [Copy] [Export]    │
│ [+ New]  │  ── Completed (3) ──            │                     │
├──────────┴─────────────────────────────────┴─────────────────────┤
│  Sec ●  │  2 active  │  5 pending  │  claude-sonnet-4            │
└─────────────────────────────────────────────────────────────────┘
```

---

## Tauri IPC Commands

| Command | Description |
|---------|-------------|
| `get_agents` | List all agents |
| `create_agent` | Create new agent |
| `update_agent` | Update agent fields |
| `delete_agent` | Remove agent |
| `get_tasks` | List all tasks |
| `create_task` | Create new task |
| `update_task` | Update task status/assignment |
| `cancel_task` | Cancel a task |
| `get_projects` | List projects |
| `get_logs` | Get filtered log entries |
| `get_settings` | Load settings |
| `update_settings` | Save settings |
| `emit_test_event` | Fire a test orchestrator event |

## Real-time Events

The backend emits `orchestrator-event` on a 3-second loop:

| Event Type | Payload |
|------------|---------|
| `task_progress` | task_id, progress, message |
| `agent_status` | agent_id, status, current_task |
| `log_entry` | level, agent_id, message |
| `task_completed` | task_id, title |
| `task_failed` | task_id, error |
| `system_status` | active_agents, pending_tasks |

---

## Development

### Prerequisites

- Rust + Cargo (stable)
- Node.js ≥ 20
- npm ≥ 9

### Setup (from project root)

```bash
npm install
```

### Run in development mode

```bash
cd packages/desktop
npm run tauri:dev
```

This starts the Vite dev server (port 1420) and the Tauri window simultaneously.

### Build for production

```bash
cd packages/desktop
npm run tauri:build
```

Outputs installers to `src-tauri/target/release/bundle/`.

### Frontend only (browser)

```bash
cd packages/desktop
npm run dev
# Open http://localhost:1420
```

> Note: In browser mode, Tauri IPC calls will fail. Use mock data or run within Tauri.

---

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl/Cmd + K` | Open Command Palette |
| `Ctrl/Cmd + ,` | Open Settings |
| `Ctrl/Cmd + Enter` | Send task (in input) |
| `Ctrl/Cmd + Tab` | Switch project |
| `Esc` | Close modal / palette |
| `↑↓` | Navigate lists |

---

## Features Implemented

- [x] Three-column layout (Agent list / Task Flow / Live Output)
- [x] Real-time event subscription via Tauri IPC
- [x] Agent CRUD (create, edit, delete)
- [x] Task CRUD (create, assign, cancel)
- [x] Drag-and-drop task assignment to agents
- [x] Command Palette (Ctrl+K) with fuzzy search
- [x] Settings panel (theme, model, log level)
- [x] Dark/Light theme switching
- [x] Agent status indicators (breathing animation)
- [x] Task progress indicators
- [x] Live log streaming
- [x] Toast notifications
- [x] Agent configuration view
- [x] Direct chat view
- [x] Responsive collapsible panels
- [x] Keyboard shortcuts

## Planned / Future

- [ ] Monaco Editor for SOUL.md editing
- [ ] Real agent integration (via @agentic-os/core SDK)
- [ ] Project persistence (load/save from filesystem)
- [ ] Token usage tracking
- [ ] Drag-and-drop tab reordering
- [ ] Context menu polish
