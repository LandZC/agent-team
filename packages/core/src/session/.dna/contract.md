# core-session -- Contract

## Classes

### SessionStore

```typescript
class SessionStore {
  constructor(sessionsDir: string)
  create(agentId: string, taskId?: string): Promise<SessionRecord>
  update(sessionId: string, updates: Partial<SessionRecord>): Promise<void>
  complete(sessionId: string, result: string): Promise<void>
  fail(sessionId: string, error: string): Promise<void>
  get(sessionId: string): Promise<SessionRecord | undefined>
  listByAgent(agentId: string, limit?: number): Promise<SessionRecord[]>
  listByDate(date: string): Promise<SessionRecord[]>
  listRecent(limit: number): Promise<SessionRecord[]>
}
```

### SessionIndex

```typescript
class SessionIndex {
  constructor(sessionsDir: string)
  load(): Promise<void>
  save(): Promise<void>
  add(session: SessionRecord): Promise<void>
  queryByAgent(agentId: string): SessionIndexEntry[]
  queryByDateRange(from: string, to: string): SessionIndexEntry[]
  queryByStatus(status: string): SessionIndexEntry[]
}
```

### SessionManager (AgentSessionManager)

```typescript
class SessionManager {
  constructor(config: { sessionsDir: string })
  static fromStoreAndIndex(store: SessionStore, index: SessionIndex): SessionManager
  startSession(agentId: string, options?: CreateSessionOptions): Promise<SessionRecord>
  closeSession(sessionId: string, outcome: SessionOutcome): Promise<void>
  abortSession(sessionId: string): Promise<void>
  getSession(sessionId: string): Promise<SessionRecord | undefined>
  listByAgent(agentId: string, limit?: number): Promise<SessionRecord[]>
  listByDate(date: string): Promise<SessionRecord[]>
  listRecent(limit: number): Promise<SessionRecord[]>
  withSession<T>(agentId: string, options: CreateSessionOptions, fn: () => Promise<T>): Promise<T & { sessionId: string }>
  getStore(): SessionStore
  getIndex(): SessionIndex
}
```

## Types

| Type | Description |
|------|-------------|
| `SessionRecord` | `{ id, agentId, taskId?, status, startedAt, endedAt?, messageCount, tokenCount, result?, metadata }` |
| `SessionIndexEntry` | `{ sessionId, agentId, taskId?, status, startedAt, endedAt? }` |
| `CreateSessionOptions` | `{ taskId?, planId?, metadata? }` |
| `SessionOutcome` | `{ success, output, error?, messageCount?, tokenCount? }` |
