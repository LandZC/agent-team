# core-agent -- Architecture

## Positioning

Agent lifecycle subsystem. Manages the full lifecycle of AI agents: filesystem-based loading, in-memory registry, Pi Agent instance creation, system prompt assembly, and path-zone permission enforcement.

## Internal Structure

```
agent-manager.ts    Top-level facade. Combines Loader + Registry + Factory.
                    Key methods: initialize(), register(), getDefinition(), spawnSubagent().
                    Maintains running session records for concurrent dispatch scenarios.

agent-loader.ts     Loads AgentDefinition from filesystem structure:
                    <agentsDir>/<id>/SOUL.md, IDENTITY.md, skills/*/SKILL.md, config.yaml.
                    Infers role from id/content, extracts name from SOUL.md heading.
                    Also loads memory (YYYY-MM-DD.md files) and default model from config.yaml.

agent-registry.ts   In-memory registry: agentId -> AgentRegistryEntry.
                    Startup scan: scanAndRegister() loads all agents.
                    Query by id, role, or capability keyword (fuzzy match from SOUL/IDENTITY content).

agent-factory.ts    Creates Pi Agent instances via @earendil-works/pi-agent-core.
                    Injects system prompt, role-based tool set, and beforeToolCall permission hook.
                    runSubagent(): fire-and-collect wrapper -- creates agent, sends prompt,
                    collects streaming output (text_delta + message_end fallback), waits for idle.
                    Model resolution: Task override > Agent default > ModelManager current > config default.

prompt-builder.ts   Assembles system prompt from 3 sections:
                    1. Capability context (SOUL + IDENTITY + Skills)
                    2. Common work principles (role description + tool usage + output requirements)
                    3. Content context (ModuleKnowledge, optional)

permission-guard.ts Path-zone permission enforcement. classifyPath() determines zone
                    (workspace | aiworkspace | project). check() matches role + zone against
                    PermissionMatrix rules. createGuard() returns a beforeToolCall hook.
                    Also provides fine-grained Permission enum checks (checkPermission,
                    checkFileAccess, checkBashCommand) and wrapToolCall() for tool-level audit.
```

## Dependency Direction

```
AgentManager (facade)
  |-- AgentLoader     (filesystem -> definition)
  |-- AgentRegistry   (in-memory lookup)
  |-- AgentFactory    (definition -> Pi Agent instance)
       |-- PromptBuilder     (definition + knowledge -> prompt string)
       |-- PermissionGuard   (role + path -> allow/deny)
```

All arrows point inward/downward. No circular dependencies.

## Key Decisions

- **Lazy loading with memory cache.** `getDefinition()` loads from filesystem on first access, caches in Map thereafter.
- **Role inference from id + content.** `inferRole()` prioritizes agent id exact match (e.g., `architect` -> architect), falls back to IDENTITY.md heading keywords.
- **Streaming output collection with fallback.** Primary: `text_delta` events. Fallback 1: `message_end` content blocks. Fallback 2: `piAgent.state.messages` extraction. Ensures non-empty output.
- **Dual permission layers.** PermissionGuard (path-zone matrix) runs first, then AgentFactory's `defaultToolCallGuard` (role-level bash restrictions for architect/hr/auditor).

## External Dependencies

- `@earendil-works/pi-agent-core` -- Agent class, beforeToolCall hooks
- `@earendil-works/pi-coding-agent` -- createCodingTools, createReadOnlyTools
- `@earendil-works/pi-ai` -- registerBuiltInApiProviders
