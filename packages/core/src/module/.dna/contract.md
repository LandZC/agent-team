# core-module -- Contract

## Classes

### ModuleManager

```typescript
class ModuleManager {
  constructor(projectRoot: string)
  initialize(): Promise<void>
  listModules(): ModuleIndexEntry[]
  getModuleKnowledge(modulePath: string): Promise<ModuleKnowledge>
  getModulesKnowledge(modulePaths: string[]): Promise<ModuleKnowledge[]>
  createModule(relativePath: string, metadata: ModuleMetadata, architecture?: string, contract?: string): Promise<ModuleDefinition>
  updateModule(relativePath: string, updates: Partial<ModuleKnowledge>): Promise<void>
  checkModuleHealth(relativePath: string): Promise<{ status: 'healthy' | 'needs-review' | 'needs-split'; issues: string[] }>
  formatKnowledgeForPrompt(modulePath: string): Promise<string>
}
```

### ModuleLoader

```typescript
class ModuleLoader {
  constructor(projectPath: string)
  loadModule(modulePath: string, options?: ModuleLoadOptions): Promise<ModuleDefinition>
  loadMetadata(modulePath: string): Promise<ModuleMetadata>
  loadArchitecture(modulePath: string): Promise<string | undefined>
  loadContract(modulePath: string): Promise<string | undefined>
  loadChangelogs(modulePath: string): Promise<string[]>
  loadWorkflows(modulePath: string): Promise<WorkflowDefinition[]>
  moduleExists(modulePath: string): Promise<boolean>
}
```

### ModuleIndex

```typescript
class ModuleIndex {
  constructor(projectRoot: string)
  load(): Promise<void>
  save(): Promise<void>
  getEntries(): ReadonlyArray<ModuleIndexEntry>
  findByName(name: string): ModuleIndexEntry | undefined
  findByPath(relativePath: string): ModuleIndexEntry | undefined
  addEntry(entry: ModuleIndexEntry): Promise<void>
  removeEntry(relativePath: string): Promise<void>
}
```
