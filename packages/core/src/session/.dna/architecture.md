# core-session -- Architecture

## Positioning

Session persistence subsystem. Stores agent execution session records as JSON files on the filesystem. Provides CRUD, querying by agent/date/status, and a lightweight in-memory index for fast lookups.

## Internal Structure

```
session-store.ts     File-based session CRUD.
                     Storage: <sessionsDir>/<agentId>/<sessionId>.json
                     create(): generates UUID, writes initial running record.
                     update(): partial field update. complete()/fail(): terminal state transitions.
                     Query: get() (cross-agent scan), listByAgent(), listByDate(), listRecent().

session-index.ts     Lightweight summary index at <sessionsDir>/index.json.
                     SessionIndexEntry: sessionId, agentId, status, startedAt, endedAt.
                     Lazy-loaded, auto-persisted on mutation.
                     Query: queryByAgent(), queryByDateRange(), queryByStatus().

session-manager.ts   High-level lifecycle facade combining Store + Index.
                     startSession(): create record + sync to index.
                     closeSession(): update status + sync index.
                     withSession(): wraps async execution with automatic lifecycle management.
```

## Dependency Direction

```
SessionManager (facade)
  |-- SessionStore  (filesystem persistence)
  |-- SessionIndex  (in-memory index + index.json)
```

## Key Decisions

- **One JSON file per session.** Simple, git-friendly, no database dependency.
- **Dual-layer query.** Index for fast summaries; Store for full records.
- **SessionManager is optional.** Store and Index can be used independently.
