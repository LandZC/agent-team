# cli -- Contract

## Package

- **npm name**: `@agentic-os/cli`
- **Binary**: `agentic-os` (via `bin` in package.json)
- **Entry**: `dist/index.js` (ESM)

## CLI Commands

```
agentic-os start                     Interactive REPL mode (default)
agentic-os run "<task>"              Single-task execution, then exit
agentic-os status                    Show orchestrator status
agentic-os agents list               List registered agents
agentic-os agents status [id]        Show agent details
agentic-os agents remove <id>        Unregister an agent
agentic-os sessions                  List recent sessions
agentic-os sessions get <sid>        Show session details
agentic-os help                      Show help
```

## CLI Options

| Flag | Description |
|------|-------------|
| `--cwd <path>` / `--project <path>` | Set project root directory |
| `--agents <path>` | Agents directory (default: `~/.agentic-os/agents`) |
| `--sessions <path>` | Sessions directory (default: `~/.agentic-os/sessions`) |
| `--resume [sid]` | Resume previous session (interactive mode) |
| `-p <text>` / `--prompt <text>` | Non-interactive prompt execution |
| `--model <model>` | LLM model name |
| `--provider <name>` | LLM provider name |
| `--json` | Output as JSON |
| `--verbose` | Verbose output |
| `--debug` | Debug mode with stack traces |
| `--version` | Print version |
| `--help` / `-h` | Print help |

## Interactive Slash Commands

Available inside the `start` REPL:

| Command | Description |
|---------|-------------|
| `/agents [list\|status\|remove]` | Agent management |
| `/sessions [list\|get]` | Session management |
| `/status` | Orchestrator status |
| `/model [show\|set]` | LLM model management |
| `/task [show]` | Task inspection |
| `/logs` | View logs |
| `/result` | View last result |
| `/help` | Show help |
| `/quit` / `/exit` | Exit |

## Environment Variables

| Variable | Description |
|----------|-------------|
| `AGENTIC_OS_MODEL` | Default LLM model |
| `AGENTIC_OS_PROVIDER` | Default LLM provider |
| `AGENTIC_OS_DEBUG` | Enable debug mode (`1`) |
| `DEEPSEEK_API_KEY` | DeepSeek API key |
| `CLAW_DEEPSEEK_API_KEY` | Auto-mapped to `DEEPSEEK_API_KEY` |
| `ANTHROPIC_API_KEY` | Anthropic API key |
| `OPENAI_API_KEY` | OpenAI API key |

## Programmatic Exports

```typescript
parseArgs(argv: string[]): CliOptions    // Exported for testing
interface CliOptions { command, subArgs, projectRoot, model, provider, ... }
```
