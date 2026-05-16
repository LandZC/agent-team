# agentic-os — 对外契约

## 安装

```bash
npm install -g @agentic-os/cli
```

## CLI 命令

```bash
# 启动交互会话
aos

# 指定工作目录
aos --cwd /path/to/project

# 指定 Agent 配置目录
aos --agents ./my-agents

# 恢复会话
aos --resume

# 非交互模式（执行单条指令后退出）
aos -p "重构 src/utils.ts"

# 列出可用 Agent
aos agents list

# 查看 Agent 状态
aos agents status
```

## SDK 入口（@agentic-os/core）

```typescript
import {
  createOrchestrator,
  AgentRegistry,
  TaskManager,
  SharedContext,
} from "@agentic-os/core";

// 创建编排器
const orchestrator = await createOrchestrator({
  agentConfigDir: "./agents",       // Agent 配置文件目录
  workDir: process.cwd(),           // 工作目录
  model: "anthropic/claude-sonnet-4-20250514", // 默认模型
});

// 订阅事件
orchestrator.on("task:created", (event) => { ... });
orchestrator.on("task:assigned", (event) => { ... });
orchestrator.on("task:completed", (event) => { ... });
orchestrator.on("agent:message", (event) => { ... });

// 发送用户请求
await orchestrator.prompt("把 auth 模块拆成 login 和 register 两个子模块");

// 查询状态
const agents = orchestrator.getAgents();
const tasks = orchestrator.getTasks();

// 介入特定 Agent
await orchestrator.directPrompt("architect", "解释一下你的拆分方案");

// 清理
orchestrator.dispose();
```

## 事件类型

```typescript
interface OrchestratorEvents {
  // 任务生命周期
  "task:created":    { taskId: string; title: string; parentTaskId?: string };
  "task:assigned":   { taskId: string; agentId: string };
  "task:progress":   { taskId: string; agentId: string; message: string };
  "task:completed":  { taskId: string; agentId: string; result: string };
  "task:failed":     { taskId: string; agentId: string; error: string };

  // Agent 生命周期
  "agent:spawned":   { agentId: string; role: string };
  "agent:message":   { agentId: string; message: string; delta?: string };
  "agent:idle":      { agentId: string };
  "agent:error":     { agentId: string; error: string };

  // 编排决策
  "plan:created":    { tasks: TaskPlan[] };
  "plan:updated":    { taskId: string; change: string };
}
```

## Agent 配置文件格式（YAML）

```yaml
# agents/architect.yaml
name: architect
displayName: 架构师
description: 负责系统架构设计和模块划分

model: anthropic/claude-sonnet-4-20250514
thinkingLevel: medium

systemPrompt: |
  你是一个架构师，负责...

tools:
  - read
  - write
  - bash
  - list_files

permissions:
  fileWrite: true
  fileRead: true
  bash: true
  network: false

maxTurns: 50
```

## 使用方

| 使用方 | 使用方式 |
|--------|----------|
| CLI（`@agentic-os/cli`） | 通过 `createOrchestrator()` 创建编排器，渲染事件到 TUI |
| Desktop（Phase 2） | 通过 Tauri IPC 桥接 `createOrchestrator()`，渲染事件到 Web UI |
| 第三方集成 | 直接引用 `@agentic-os/core` SDK |
