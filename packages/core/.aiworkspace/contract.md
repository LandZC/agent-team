# agentic-os-core — 对外契约

## 公共 API

### createOrchestrator()

创建编排器实例，是 Core 的唯一入口。

```typescript
import { createOrchestrator } from "@agentic-os/core";

const orchestrator = await createOrchestrator({
  agentConfigDir: "./agents",            // Agent YAML 配置目录
  workDir: process.cwd(),                // 项目工作目录
  model?: "anthropic/claude-sonnet-4-20250514",  // 默认模型（可选）
  maxConcurrency?: 3,                    // 最大并发 Agent 数（可选）
  sessionDir?: "~/.agentic-os/sessions", // 会话存储目录（可选）
  resumeSessionId?: string,              // 恢复指定会话（可选）
});
```

### OrchestratorAPI

```typescript
interface OrchestratorAPI {
  // 生命周期
  prompt(text: string): Promise<void>;
  dispose(): void;

  // 事件订阅（返回取消订阅函数）
  on<K extends keyof OrchestratorEvents>(
    event: K,
    listener: (payload: OrchestratorEvents[K]) => void
  ): () => void;

  // 查询
  getAgents(): AgentInfo[];
  getTasks(): Task[];
  getSession(): SessionManifest;

  // 控制
  directPrompt(agentId: string, text: string): Promise<void>;
  cancelTask(taskId: string): Promise<void>;
  focusAgent(agentId: string): void;
  setModel(model: string): Promise<void>;
  compact(): Promise<void>;
}
```

### 事件类型

```typescript
interface OrchestratorEvents {
  "task:created":   { taskId: string; title: string; parentTaskId?: string };
  "task:assigned":  { taskId: string; agentId: string };
  "task:progress":  { taskId: string; agentId: string; message: string };
  "task:completed": { taskId: string; agentId: string; result: string };
  "task:failed":    { taskId: string; agentId: string; error: string };
  "agent:spawned":  { agentId: string; role: string };
  "agent:message":  { agentId: string; message: string; delta?: string };
  "agent:idle":     { agentId: string };
  "agent:error":    { agentId: string; error: string };
  "plan:created":   { tasks: TaskPlan[] };
  "plan:updated":   { taskId: string; change: string };
}
```

### 导出类型

```typescript
// 以下类型从 @agentic-os/core 导出
export {
  // API
  createOrchestrator,
  OrchestratorAPI,
  OrchestratorEvents,

  // Agent
  AgentConfig,
  AgentPermissions,
  AgentInfo,

  // Task
  Task,
  TaskStatus,
  TaskResult,
  Artifact,

  // Session
  SessionManifest,

  // Context
  SharedContext,
};
```

## 使用方

| 使用方 | 入口 |
|--------|------|
| `@agentic-os/cli` | `createOrchestrator()` → `OrchestratorAPI` |
| `@agentic-os/desktop` | `createOrchestrator()` → `OrchestratorAPI`（通过 JSON-RPC sidecar） |
| 第三方集成 | `createOrchestrator()` → `OrchestratorAPI` |
