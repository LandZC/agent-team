# agentic-os -- Contract

## Workspace Scripts

| Script | Description |
|--------|-------------|
| `npm run build` | Build all packages |
| `npm run check` | Type-check all packages |
| `npm run test` | Run unit tests across all packages |
| `npm run test:e2e` | Run end-to-end tests (`test/e2e.mjs`) |
| `npm run test:integration` | Run integration tests (`test/integration/run-all.mjs`) |
| `npm run dev` | Start CLI in development mode |

## Package Map

| Package | npm Name | Entry |
|---------|----------|-------|
| `packages/core` | `@agentic-os/core` | `dist/index.js` (library) |
| `packages/cli` | `@agentic-os/cli` | `dist/index.js` (binary: `agentic-os`) |
