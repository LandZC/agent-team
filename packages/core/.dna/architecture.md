# core -- Architecture

## Positioning

The runtime engine of agentic-os. Provides all domain logic as a library: type definitions, agent lifecycle, module knowledge management, task orchestration, session persistence, credential auth, user auth, and governance automation. Consumed exclusively by `@agentic-os/cli`.

## Internal Structure

```
src/
  index.ts              Public facade (re-exports all public API)
  app.ts                Application factory (createAgenticOs)
  types/                Shared type definitions
    agent.ts            AgentDefinition, AgentInstance, AgentCapabilities
    task.ts             TaskDefinition, ExecutionPlan, TaskResult
    module.ts           ModuleMetadata, ModuleKnowledge, ModuleHealth
    events.ts           Event types for the event bus
    permission.ts       PermissionMatrix, PermissionRule, PathZone
    error.ts            Error type definitions
    log.ts              Log entry types
  agent/                Agent lifecycle subsystem
    agent-manager.ts    Lifecycle manager (register, load, query, spawn)
    agent-loader.ts     Filesystem-based agent definition loader
    agent-registry.ts   In-memory agent registry (id -> definition)
    agent-factory.ts    Agent instance creation via pi-agent-core
    prompt-builder.ts   System prompt assembly from agent + module knowledge
    permission-guard.ts Path-zone permission enforcement
  module/               Module knowledge subsystem
    module-manager.ts   Module CRUD + knowledge formatting for prompts
    module-loader.ts    .aiworkspace file reader
    module-index.ts     index.md parser and updater
  orchestration/        Task orchestration subsystem
    orchestrator.ts     Top-level pipeline: plan -> schedule -> run -> aggregate
    planner.ts          Task decomposition (LLM or rule-based)
    scheduler.ts        Stage-based parallel/sequential scheduling
    task-runner.ts      Single-task execution wrapper
    event-bus.ts        Pub/sub event bus (SimpleEventBus)
    result-aggregator.ts Result merging across tasks
    result-exporter.ts  Export results to JSON/Markdown/text
    error-handler.ts    Error classification and retry logic
  session/              Session persistence subsystem
    session-store.ts    Session CRUD on filesystem
    session-index.ts    Session query and listing
    session-manager.ts  Pi Agent execution lifecycle persistence
  auth/                 External service credential management
    auth-manager.ts     Unified facade for credential CRUD + injection
    types.ts            Credential types (API key, OAuth2, SSH, Bearer, Basic)
    store/              Encrypted file-based credential storage
    provider/           Auth strategy providers (api-key, oauth2, bearer, basic, ssh)
    injector/           Runtime credential injection (header, env, config)
    lifecycle/          Credential rotation and validation
    vault/              Encryption and masking primitives
    audit/              Credential access audit trail
  user-auth/            User identity authentication
    user-auth-manager.ts  Login/register/session management
    password-hash.ts      bcrypt-based password hashing
    session-manager.ts    User session token management
    validator.ts          Input validation (username, email, password)
    types.ts              User auth types
  governance/           Automated governance subsystem
    hr/                 Agent performance governance
      daily-harvest.ts  Daily signal collection from agent activity
      weekly-review.ts  Periodic agent performance assessment
      evolution.ts      Agent capability evolution proposals
    architect/          Architecture governance
      module-health.ts  Module health checking
      knowledge-refine.ts  Knowledge distillation and promotion
      module-split.ts   Module responsibility splitting
  utils/                Cross-cutting utilities
    logger.ts           Structured logger with file persistence
    file-utils.ts       Filesystem read/write helpers
    path-utils.ts       Path classification and .aiworkspace path builders
    model-catalog.ts    LLM provider/model catalog (static)
    model-manager.ts    Runtime model configuration manager
    model-resolver.ts   Model ID resolution
```

## Dependency Direction (internal)

```
app.ts (factory)
  |-- orchestration/* (uses agent, module, events)
  |-- agent/*         (uses types, utils)
  |-- module/*        (uses types, utils)
  |-- session/*       (uses utils)
  |-- auth/*          (uses utils)
  |-- governance/*    (uses types, utils)
  |-- user-auth/*     (uses utils)

types/   <-- stable foundation, depended on by all
utils/   <-- stable foundation, depended on by all
```

All dependency arrows point downward toward `types/` and `utils/`. No circular dependencies exist between subsystems.

## Key Decisions

- **Single public facade**: `index.ts` is the sole public export surface. All consumers import from `@agentic-os/core`, never from internal paths.
- **Factory pattern**: `createAgenticOs()` in `app.ts` assembles all subsystems and returns a sealed `AgenticOsInstance`. Consumers interact through this instance only.
- **Event-driven orchestration**: `SimpleEventBus` decouples orchestration stages. Subsystems communicate through typed events rather than direct references.
- **Permission model**: `PermissionGuard` enforces path-zone-based access control (project / workspace / aiworkspace zones) per agent role.
- **External dependencies**: `@earendil-works/pi-agent-core` (agent execution runtime), `@earendil-works/pi-ai` (LLM abstraction), `@anthropic-ai/sdk` (Anthropic API client).
