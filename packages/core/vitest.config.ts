import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: false,
    environment: 'node',
    include: ['src/__tests__/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: [
        'src/agent/agent-factory.ts',
        'src/agent/agent-loader.ts',
        'src/agent/agent-registry.ts',
        'src/agent/permission-guard.ts',
        'src/orchestration/event-bus.ts',
        'src/orchestration/orchestrator.ts',
      ],
      exclude: ['src/__tests__/**'],
    },
  },
  resolve: {
    alias: {
      // 确保 .js 扩展名在 ESM 模式下正确解析
    },
  },
});
