# agentic-os — 根模块架构

## 定位

基于 Pi SDK 的多 Agent 协作系统。在 Pi 提供的单 Agent 运行时之上，构建多 Agent 编排层，实现任务自动拆解、Agent 间协作、共享上下文管理。Phase 1 以 CLI 交付，Phase 2 以 Tauri Desktop 交付。

## 子模块清单

```
agentic-os/
├── packages/
│   ├── core/          # 核心层：Agent 模型、编排引擎、共享上下文
│   ├── cli/           # CLI 界面层
│   └── desktop/       # Desktop GUI 层（Phase 2）
└── agents/            # 预设 Agent 配置模板（非代码模块）
```

| 子模块 | 定位 | 依赖 |
|--------|------|------|
| `packages/core` | 核心编排层，与 UI 无关的全部业务逻辑 | Pi SDK (`@earendil-works/pi-agent-core`, `@earendil-works/pi-ai`, `@earendil-works/pi-coding-agent`) |
| `packages/cli` | CLI 界面，用户与协调者 Agent 的交互入口 | `packages/core`, `@earendil-works/pi-tui` |
| `packages/desktop` | Tauri 封装的 Desktop GUI（Phase 2） | `packages/core` |

## 子模块间关系

```
                    ┌──────────┐
                    │  用户    │
                    └────┬─────┘
                         │
            ┌────────────┼────────────┐
            │            │            │
       ┌────▼────┐  ┌────▼────┐      │
       │   CLI   │  │ Desktop │      │  Interface Layer
       └────┬────┘  └────┬────┘      │
            │            │            │
            └────────┬───┘            │
                     │                │
              ┌──────▼──────┐         │
              │    Core     │         │  Core Layer
              └──────┬──────┘         │
                     │                │
         ┌───────────┼──────────┐     │
         │           │          │     │
    ┌────▼────┐ ┌────▼───┐ ┌───▼──┐  │
    │pi-agent │ │ pi-ai  │ │pi-ca │  │  Pi SDK Layer
    │  -core  │ │        │ │      │  │  (外部依赖)
    └─────────┘ └────────┘ └──────┘  │
```

**依赖方向：** CLI/Desktop → Core → Pi SDK。严格单向，无反向依赖。

## 设计约束

1. **不重复造轮子** — Pi SDK 已有的能力（Agent Loop、LLM API、工具系统、会话管理、上下文压缩、事件流）全部通过 SDK 调用，不重新实现。
2. **每个 Agent = 一个 Pi AgentSession** — 通过 `createAgentSession()` 创建，各自独立的 system prompt、工具集、对话历史。
3. **Core 与 UI 完全分离** — Core 通过事件总线对外通信，CLI 和 Desktop 是事件的消费者，不影响核心逻辑。
4. **配置驱动** — Agent 角色通过 YAML 配置文件定义，用户可扩展，不需要改代码。

## 关键决策

| 决策 | 选择 | 理由 |
|------|------|------|
| Agent 运行时 | Pi `createAgentSession()` SDK 模式 | 获得完整的 Agent 能力栈，不需要自己管理 Agent Loop |
| Agent 配置格式 | YAML | 人类可读，比 JSON 适合写 system prompt |
| 编排模式 | 协调者 Agent + Worker Agent | 用户只和协调者对话，协调者通过工具调用 Worker |
| Agent 间通信 | 工具调用（`delegate_task`、`query_agent`） | 复用 Pi 的工具系统，协调者通过自定义工具派发任务 |
| 会话存储 | Pi SessionManager + 自定义多 Agent 索引 | 复用 Pi 的 JSONL 会话格式，额外维护 Agent 会话映射 |
| 事件总线 | TypeScript EventEmitter（typed） | 轻量，Core → UI 单向通信 |
| CLI 框架 | `@earendil-works/pi-tui` | 与 Pi 保持一致的 TUI 风格 |
| Desktop 框架 | Tauri v2 | Rust 后端 + Web 前端，性能好，包体小 |
| 包管理 | npm workspaces（monorepo） | 与 Pi 自身一致 |
| 构建工具 | tsup | 快速，零配置，ESM + CJS 双输出 |
