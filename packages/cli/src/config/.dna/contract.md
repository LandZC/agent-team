# cli-config -- Contract

## Exported Types

```typescript
interface CliConfig {
  readonly projectPath: string;
  readonly workspacePath: string;
  readonly llm: LlmConfig;
  readonly logLevel: 'debug' | 'info' | 'warn' | 'error';
}

interface LlmConfig {
  readonly provider: string;
  readonly model: string;
  readonly apiKey?: string;
}
```

## Exported Functions

```typescript
function loadCliConfig(args: string[]): Promise<CliConfig>
```

Loads CLI configuration with layered priority: CLI args > env vars > config file > defaults.
