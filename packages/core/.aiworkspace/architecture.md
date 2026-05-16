# agentic-os-core — 内部架构

## 定位

agentic-os 的核心业务层。包含 Agent 模型、编排引擎、共享上下文、会话管理、事件总线——所有与 UI 无关的逻辑。对上层（CLI / Desktop）只暴露 `OrchestratorAPI` 接口。

## 内部结构

```
core/src/
├── index.ts                 # 公共 API 导出收口
├── orchestrator.ts          # createOrchestrator() 工厂 + Orchestrator 类
│
├── agent/                   # Agent 层
│   ├── types.ts             # AgentConfig, AgentPermissions, AgentState
│   ├── agent-instance.ts    # AgentInstance：封装单个 Pi AgentSession
│   ├── agent-registry.ts    # AgentRegistry：配置加载、实例管理
│   ├── config-loader.ts     # YAML → AgentConfig 解析 + 校验
│   └── permission-guard.ts  # beforeToolCall 权限拦截器
│
├── orchestration/           # 编排层
│   ├── coordinator.ts       # Coordinator Agent 构建逻辑
│   ├── coordinator-tools.ts # 编排工具：delegate_task, list_agents, query_task, message_agent
│   ├── task.ts              # Task, TaskStatus, TaskResult 类型
│   ├── scheduler.ts         # TaskScheduler：DAG 依赖调度
│   └── result-aggregator.ts # ResultAggregator：结果收集与注入
│
├── context/                 # 共享上下文
│   ├── shared-context.ts    # SharedContext：项目信息 + KV store
│   └── project-info.ts     # Git 状态、文件树采集
│
├── session/                 # 会话管理
│   ├── session-store.ts     # SessionStore：CRUD + 恢复
│   └── manifest.ts          # SessionManifest 类型定义
│
└── events/                  # 事件系统
    ├── event-bus.ts         # TypedEventBus 实现
    └── types.ts             # OrchestratorEvents 类型定义
```

## 模块间依赖（内部）

```
orchestrator.ts
    │
    ├──▶ agent/agent-registry.ts ──▶ agent/agent-instance.ts
    │                                       │
    │                                       ▼
    │                              Pi SDK (AgentSession)
    │
    ├──▶ orchestration/coordinator.ts ──▶ orchestration/coordinator-tools.ts
    │                                              │
    │                                              ▼
    │                                    orchestration/scheduler.ts
    │                                              │
    │                                              ▼
    │                                    orchestration/result-aggregator.ts
    │
    ├──▶ context/shared-context.ts
    │
    ├──▶ session/session-store.ts
    │
    └──▶ events/event-bus.ts
```

**依赖方向：** orchestrator → 各子目录 → Pi SDK。子目录之间无横向依赖（orchestration 通过 orchestrator 间接使用 agent，不直接 import）。

## 设计约束

1. **纯逻辑层** — 不依赖任何 UI 框架（pi-tui、React、DOM）。
2. **Pi SDK 封装不泄漏** — 上层不直接接触 `AgentSession`，只通过 `OrchestratorAPI`。
3. **事件驱动** — Core → UI 方向只通过事件总线，不用回调或轮询。
4. **YAML 配置驱动** — Agent 定义不硬编码，全部通过配置文件加载。

## 关键决策

| 决策 | 选择 | 理由 |
|------|------|------|
| 模块入口 | `createOrchestrator()` 工厂函数 | 隐藏内部初始化顺序，对外只暴露接口 |
| Agent 创建 | 按需创建（lazy） | 协调者始终在线，Worker 在任务分配时才创建 |
| 调度模型 | 异步 DAG | 支持串行 / 并行 / 混合执行模式 |
| 权限检查 | Pi `beforeToolCall` 钩子 | 复用 Pi 的拦截机制，不另起一套 |
| 配置校验 | TypeBox schema | 与 Pi 工具参数校验一致 |
