# core-module -- Architecture

## Positioning

Module knowledge subsystem. Provides CRUD operations for the `.dna/` knowledge system: loading module metadata and documents from the filesystem, managing the module index, formatting knowledge for LLM prompt injection, and performing basic health checks.

## Internal Structure

```
module-manager.ts   Top-level facade. Combines Loader + Index.
                    initialize(): loads index.md.
                    getModuleKnowledge(): loads full knowledge triple for a module path.
                    createModule(): writes module.json + optional docs, updates index.
                    updateModule(): partial update of metadata/architecture/contract.
                    checkModuleHealth(): checks for missing docs, excessive sub-modules.
                    formatKnowledgeForPrompt(): formats knowledge for LLM injection.

module-loader.ts    Reads .dna/ filesystem structure into ModuleDefinition objects.
                    loadModule(): loads metadata + architecture + contract + changelogs + workflows.
                    Supports recursive child module scanning.
                    loadArchitecture/loadContract: individual file loaders, return undefined if missing.

module-index.ts     Manages .dna/index.md as a markdown table (path | name | description).
                    load(): parses markdown table. save(): renders markdown table.
                    addEntry(): upsert + auto-persist. removeEntry(): delete + auto-persist.
                    Query: findByName(), findByPath().
```

## Dependency Direction

```
ModuleManager (facade)
  |-- ModuleLoader  (filesystem -> ModuleDefinition)
  |-- ModuleIndex   (index.md parse/render/query)
```

## Key Decisions

- **Index as markdown table.** Human-readable, git-diffable, parseable without external dependencies.
- **Auto-persist on mutation.** `addEntry()` and `removeEntry()` call `save()` automatically, ensuring index.md is always in sync.
- **Prompt formatting as a first-class operation.** `formatKnowledgeForPrompt()` produces a structured text block with labeled sections (module.json, architecture.md, contract.md, changelogs, workflows) ready for direct injection into LLM system prompts.
