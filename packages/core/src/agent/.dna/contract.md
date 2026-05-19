# core-agent -- Contract

## Classes

### AgentManager

```typescript
class AgentManager {
  constructor(config: AgentManagerConfig)
  initialize(): Promise<void>
  getRegistry(): AgentRegistry
  register(agent: AgentDefinition): Promise<void>
  unregister(agentId: string): Promise<void>
  get(agentId: string): AgentDefinition | undefined
  getDefinition(agentId: string): Promise<AgentDefinition>
  getByRole(role: AgentRole): AgentDefinition[]
  listAll(): AgentDefinition[]
  listAgents(): Promise<AgentDefinition[]>
  updateStatus(agentId: string, status: AgentStatus): Promise<void>
  isCoreAgent(agentId: string): boolean
  spawnSubagent(agentId: string, moduleKnowledge: ModuleKnowledge | null, task: string, modelOverride?: string): Promise<TaskResult>
  getRunningInstances(): RunningSessionRecord[]
  abortInstance(sessionId: string): Promise<void>
}
```

### AgentLoader

```typescript
class AgentLoader {
  constructor(agentsDir: string)
  load(agentId: string, options?: AgentLoadOptions): Promise<AgentDefinition>
  loadSkills(agentId: string): Promise<SkillDefinition[]>
  loadMemory(agentId: string, daysLimit?: number): Promise<AgentMemory[]>
  listAgentIds(): Promise<string[]>
}
```

### AgentRegistry

```typescript
class AgentRegistry {
  constructor(agentsDir: string)
  scanAndRegister(): Promise<void>
  getAgent(id: string): AgentRegistryEntry | undefined
  findByRole(role: AgentRole): AgentRegistryEntry[]
  findByCapability(keyword: string): AgentRegistryEntry[]
  listAll(): AgentRegistryEntry[]
  get size(): number
}
```

### AgentFactory

```typescript
class AgentFactory {
  constructor(config: AgentFactoryConfig)
  runSubagent(definition: AgentDefinition, moduleKnowledge: ModuleKnowledge | null, task: string, modelOverride?: string): Promise<TaskResult>
  buildSystemPrompt(definition: AgentDefinition, moduleKnowledge: ModuleKnowledge | null): string
  buildToolSet(role: AgentRole, cwd?: string): any[]
}
```

### PromptBuilder

```typescript
class PromptBuilder {
  buildSystemPrompt(definition: AgentDefinition, moduleKnowledge: ModuleKnowledge | null): string
  buildCapabilityContext(definition: AgentDefinition): string
  buildCommonPrinciples(role: AgentRole): string
  buildContentContext(moduleKnowledge: ModuleKnowledge): string
}
```

### PermissionGuard

```typescript
class PermissionGuard {
  constructor(workspacePath: string, projectPath: string, matrix?: PermissionMatrix, permissionConfig?: AgentPermissionConfig)
  check(request: PermissionCheckRequest): PermissionCheckResult
  classifyPath(targetPath: string): PathZone
  createGuard(role: AgentRole, agentId: string): (context) => Promise<{ block?, reason? } | void>
  checkPermission(permission: Permission): Promise<void>
  checkFileAccess(path: string, operation: 'read' | 'write' | 'delete'): Promise<void>
  checkBashCommand(command: string): Promise<void>
  getAuditLog(): ReadonlyArray<AuditLogEntry>
}
```

| Export | Kind |
|--------|------|
| `PermissionDeniedError` | class (extends Error) |
| `DEFAULT_PERMISSION_MATRIX` | const |
