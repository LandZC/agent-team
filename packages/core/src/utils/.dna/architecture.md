# core-utils -- Architecture

## Positioning

Stable utility layer. Provides cross-cutting infrastructure consumed by all other subsystems: structured logging, filesystem I/O, path classification, and LLM model catalog/management. No business logic.

## Internal Structure

```
logger.ts          Structured logger with level filtering, child loggers, execution chain tags,
                   global LogCollector for aggregation, file persistence, and export (JSON/CSV/MD).
                   Re-exports LogLevel, LogEntry, etc. from types/log.ts.
file-utils.ts      Async filesystem helpers: readTextFile, writeTextFile, readJsonFile, writeJsonFile,
                   ensureDir, pathExists, fileExists, listDirectories, listFiles, appendToFile, etc.
path-utils.ts      Sync path helpers: .dna directory constants (AIWORKSPACE_DIR, MODULE_JSON, etc.),
                   path builders (getModuleJsonPath, getArchitecturePath, ...), path zone classification
                   (classifyPath → workspace | aiworkspace | project).
model-catalog.ts   Static LLM provider/model catalog: ModelInfo, ProviderGroup, PROVIDER_CATALOG,
                   findModelInfo(), toQualifiedId(), parseQualifiedId(), costLabel(), speedLabel().
model-manager.ts   Runtime model configuration: ModelManager singleton, available provider detection
                   via API key env vars, current model tracking, dynamic model switching.
                   Re-exports catalog helpers.
model-resolver.ts  Model ID resolution: resolveModel() bridges provider + model-id to pi-ai Model
                   objects, handles ANTHROPIC_BASE_URL proxy override and model ID mapping.
```

## Design Constraints

- **No business-domain imports.** Only imports from `types/` (for `LogLevel`, `PathZone`, etc.) and Node.js builtins.
- **Logger is singleton-pattern.** `createLogger(module)` creates named loggers; `getLogCollector()` returns the global collector. All loggers feed into the same collector.
- **Model resolution is environment-aware.** `resolveModel()` reads `ANTHROPIC_BASE_URL`, `AGENTIC_OS_MODEL_ID`, and provider API key env vars at runtime. Model ID format: `provider/model-id`.
- **Path constants define the `.dna/` convention.** `AIWORKSPACE_DIR = '.aiworkspace'` -- note: the codebase internally uses `.aiworkspace` as the directory name, while the CBIM framework uses `.dna`.
