# core-utils -- Contract

## Logger

| Export | Kind | Signature |
|--------|------|-----------|
| `createLogger` | function | `(module: string) => Logger` |
| `Logger` | class | `.debug()`, `.info()`, `.warn()`, `.error()` with structured context |
| `getLogCollector` | function | `() => LogCollector` |
| `resetLogCollector` | function | `() => void` |
| `LogCollector` | class | `.getEntries()`, `.query(filter)`, `.export(format)`, `.clear()` |
| `persistDailyLogs` | function | `(logDir: string) => Promise<void>` |
| `cleanupOldLogs` | function | `(logDir: string, maxDays: number) => Promise<void>` |

## File Utilities

| Export | Kind | Signature |
|--------|------|-----------|
| `readFileOptional` | function | `(path: string) => Promise<string \| undefined>` |
| `readTextFile` | function | `(path: string) => Promise<string>` |
| `writeTextFile` | function | `(path: string, content: string) => Promise<void>` |
| `writeFileSafe` | function | `(path: string, content: string) => Promise<void>` |
| `appendToFile` | function | `(path: string, content: string) => Promise<void>` |
| `readJsonFile<T>` | function | `(path: string) => Promise<T>` |
| `writeJsonFile` | function | `(path: string, data: unknown) => Promise<void>` |
| `ensureDir` | function | `(dirPath: string) => Promise<void>` |
| `pathExists` | function | `(p: string) => Promise<boolean>` |
| `fileExists` | function | `(p: string) => Promise<boolean>` |
| `listDirectories` | function | `(dirPath: string) => Promise<string[]>` |
| `listSubDirs` | function | `(dirPath: string) => Promise<string[]>` |
| `listFiles` | function | `(dirPath: string, ext?: string) => Promise<string[]>` |
| `readMarkdownFiles` | function | `(dirPath: string) => Promise<string[]>` |

## Path Utilities

| Export | Kind | Signature |
|--------|------|-----------|
| `AIWORKSPACE_DIR` | const | `'.aiworkspace'` |
| `MODULE_JSON` | const | `'module.json'` |
| `ARCHITECTURE_MD` | const | `'architecture.md'` |
| `CONTRACT_MD` | const | `'contract.md'` |
| `INDEX_MD` | const | `'index.md'` |
| `getAiWorkspacePath` | function | `(modulePath: string) => string` |
| `getModuleJsonPath` | function | `(modulePath: string) => string` |
| `getArchitecturePath` | function | `(modulePath: string) => string` |
| `getContractPath` | function | `(modulePath: string) => string` |
| `getIndexPath` | function | `(projectRoot: string) => string` |
| `classifyPath` | function | `(path: string) => PathZone` |
| `resolveModulePath` | function | `(relative: string, root: string) => string` |
| `normalizePath` | function | `(p: string) => string` |

## Model Management

| Export | Kind | Signature |
|--------|------|-----------|
| `PROVIDER_CATALOG` | const | `ProviderGroup[]` (static model registry) |
| `findModelInfo` | function | `(provider: string, modelId: string) => ModelInfo \| undefined` |
| `toQualifiedId` | function | `(provider: string, modelId: string) => string` |
| `parseQualifiedId` | function | `(qualified: string) => { provider, modelId } \| undefined` |
| `ModelManager` | class | `.currentModel`, `.setModel()`, `.getAvailableModels()`, `.getAvailableProviders()` |
| `getModelManager` | function | `() => ModelManager` |
| `resetModelManager` | function | `() => void` |
| `resolveModel` | function | `(provider: string, modelId: string) => Model \| undefined` |
