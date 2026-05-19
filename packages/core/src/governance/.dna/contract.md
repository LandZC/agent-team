# core-governance -- Contract

## HR Governance Classes

### DailyHarvest

```typescript
class DailyHarvest {
  constructor(sessionsDir: string, outputDir: string)
  harvest(date: string): Promise<HarvestReport>
  getReport(date: string): Promise<HarvestReport | undefined>
}
```

### WeeklyReview

```typescript
class WeeklyReview {
  constructor(harvestDir: string, outputDir: string)
  review(weekStart: string): Promise<ReviewReport>
  getReport(weekStart: string): Promise<ReviewReport | undefined>
}
```

### EvolutionEngine

```typescript
class EvolutionEngine {
  constructor(workspaceDir: string)
  promoteMemoryToSkill(agentId: string, skillName: string, content: string): Promise<void>
  promoteSkillToIdentity(agentId: string, skillName: string): Promise<void>
}
```

## Architect Governance Classes

### ModuleHealthChecker

```typescript
class ModuleHealthChecker {
  constructor(projectRoot: string)
  check(modulePath: string): Promise<HealthCheckResult>
  checkAll(): Promise<HealthCheckResult[]>
}
```

### KnowledgeRefiner

```typescript
class KnowledgeRefiner {
  constructor(projectRoot: string)
  refineArchitecture(modulePath: string, content: string): Promise<void>
  extractWorkflow(modulePath: string, name: string, content: string): Promise<void>
  addChangelog(modulePath: string, entry: string): Promise<void>
}
```

### ModuleSplitter

```typescript
class ModuleSplitter {
  constructor(projectRoot: string)
  analyzeSplit(modulePath: string, plan: SplitPlan): Promise<{ impactedModules: string[] }>
  executeSplit(modulePath: string, plan: SplitPlan): Promise<void>
}
```

## Types

| Type | Description |
|------|-------------|
| `DailySignals` | `{ agentId, signals: AgentSignal[] }` |
| `AssessmentVerdict` | `'excellent' \| 'good' \| 'needs_training' \| 'needs_rebuild' \| 'archive'` |
| `HealthCheckResult` | `{ modulePath, status: ModuleHealth, details: HealthCheckDetail[] }` |
| `GovernanceProposal` | `{ type, modulePath, description, actions: GovernanceAction[] }` |
| `SplitPlan` | `{ subModules: NewModuleSpec[] }` |
