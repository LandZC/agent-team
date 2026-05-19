# cli-config -- Architecture

## Positioning

Static configuration layer for the CLI runtime. Defines the shape of CLI configuration and provides the loading function that merges values from multiple sources by priority.

## Internal Structure

Single file: `cli-config.ts`.

- `CliConfig` interface: top-level config shape (projectPath, workspacePath, llm, logLevel).
- `LlmConfig` interface: LLM provider/model/apiKey configuration.
- `loadCliConfig(args)`: async config loader. Resolution priority (highest wins): command-line arguments > environment variables > config file > hardcoded defaults.

Current implementation returns hardcoded defaults (TODO: full resolution chain).

## Design Constraints

- All config interfaces use `readonly` properties -- config is immutable after loading.
- No dependency on core or other cli sub-modules. This module is a pure data-definition + loader.
- The loading function is async to support future file-based config reading (e.g., TOML).

## Key Decisions

- Config is a flat namespace (no deep nesting) to keep CLI flag mapping straightforward.
- LLM defaults: provider `anthropic`, model `claude-sonnet-4-20250514`. These are overridden at the entry point level by env-var auto-detection logic in `index.ts`.
