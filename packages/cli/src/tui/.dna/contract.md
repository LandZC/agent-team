# cli-tui -- Contract

## layout.ts

### Types

```typescript
interface LayoutRegion {
  readonly name: string;
  readonly heightRatio: number;
}

interface LayoutConfig {
  readonly regions: ReadonlyArray<LayoutRegion>;
  readonly termWidth?: number;
}

type DividerStyle = 'single' | 'double' | 'thick' | 'dashed';
```

### Functions

```typescript
function renderSectionHeader(title: string, style?: DividerStyle): string
function renderDivider(style?: DividerStyle): string
function renderTitleBox(title: string, subtitle?: string): string
function renderStatusBar(items: Record<string, string>): string
```

### Class: Layout

```typescript
class Layout {
  constructor(config: LayoutConfig)
  get termWidth(): number
  init(): void
  clear(): void
  renderRegion(name: string, content: string): void
  refresh(): void
  destroy(): void
  renderFull(sections: Array<{ name: string; content: string }>): void
}
```

## agent-panel.ts

### Types

```typescript
interface AgentPanelEntry {
  readonly id: string;
  readonly name: string;
  readonly status: string;
  readonly role?: string;
  readonly currentTask?: string;
  readonly completedTasks?: number;
  readonly error?: string;
}
```

### Class: AgentPanel

```typescript
class AgentPanel {
  update(entries: AgentPanelEntry[]): void
  render(): string
  renderCompact(): string
  renderDetailed(): string
}
```

## task-panel.ts

### Types

```typescript
interface TaskPanelEntry {
  readonly id: string;
  readonly description: string;
  readonly status: string;
  readonly agentId: string;
  readonly priority?: string;
  readonly durationMs?: number;
  readonly startedAt?: number;
  readonly error?: string;
  readonly dependencies?: string[];
}
```

### Class: TaskPanel

```typescript
class TaskPanel {
  update(entries: TaskPanelEntry[]): void
  render(): string
  renderCompact(): string
  renderSummary(): string
  renderFailures(): string
}
```
