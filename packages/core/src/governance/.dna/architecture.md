# core-governance -- Architecture

## Positioning

Automated governance subsystem. Implements two governance domains: HR governance (agent performance) and architect governance (module health / knowledge quality). Runs periodic assessments and produces actionable proposals.

## Internal Structure

```
hr/                          Agent performance governance
  daily-harvest.ts           DailyHarvest: collects session records for a date, extracts signals
                             (failure, bottleneck, boundary_confusion, insight, excellence).
                             Output: HarvestReport at workspace/hr/daily-harvest/<date>.json.
  weekly-review.ts           WeeklyReview: aggregates daily signals into per-agent assessments.
                             Rating: excellent | good | needs_training | needs_rebuild | archive.
                             Generates action proposals (train, split, archive, recruit).
  evolution.ts               EvolutionEngine: capability evolution pyramid.
                             Memory -> Skill (>=2 occurrences) -> Soul/Identity (internalized).

architect/                   Architecture governance
  module-health.ts           ModuleHealthChecker: evaluates .dna/ health per module.
                             Checks: missing_docs, stale_content, changelog_backlog, boundary_unclear.
  knowledge-refine.ts        KnowledgeRefiner: content governance pyramid.
                             Changelog -> architecture/contract docs -> Workflow crystallization.
  module-split.ts            ModuleSplitter: splits over-responsible modules into sub-modules.
                             Impact analysis -> scaffold sub-modules -> update index.md.
```

## Sub-directory Rationale

`hr/` and `architect/` are **internal organizational groupings**, not independent modules. Each group shares the parent governance concern, has no independent facade or barrel export. The split reflects ownership domain clarity (HR = agent capability, Architect = module knowledge).

## Key Decisions

- **Signal-based assessment.** Daily harvest extracts typed signals; weekly review aggregates into ratings. Two-stage pipeline separates collection from judgment.
- **Evolution pyramid.** Strict progression: Memory -> Skill -> Soul/Identity. Each promotion requires evidence.
- **Governance is .dna/-only.** ModuleSplitter and KnowledgeRefiner only modify .dna/ files, never source code.
