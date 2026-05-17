# agentic-os-desktop — 内部架构

## 定位

agentic-os 的 Desktop GUI 层（Phase 2）。Tauri v2 封装，Rust 后端通过 Node.js sidecar 运行 Core，Web 前端渲染 UI。

> **UX 设计规范**：完整设计方案见 `design.md`（色系、字体、组件库、布局、交互、动效）。

## 内部结构

```
desktop/
├── src-tauri/                # Rust 后端
│   ├── src/
│   │   ├── main.rs           # Tauri 入口
│   │   ├── ipc.rs            # IPC 命令定义（prompt, getAgents, getTasks...）
│   │   └── sidecar.rs        # Node.js sidecar 进程管理 + JSON-RPC 通信
│   ├── Cargo.toml
│   └── tauri.conf.json
│
├── src/                      # Web UI 前端
│   ├── App.tsx               # 根组件
│   ├── components/
│   │   ├── ChatPanel.tsx     # 协调者对话面板
│   │   ├── TaskBoard.tsx     # 任务看板（卡片式）
│   │   ├── AgentSidebar.tsx  # Agent 列表 + 状态指示
│   │   └── StatusBar.tsx     # 底部状态栏
│   └── hooks/
│       ├── useOrchestrator.ts # OrchestratorAPI 的 React hook 封装
│       └── useEventStream.ts  # Tauri 事件监听 hook
│
├── package.json
└── tsconfig.json
```

## 通信架构

```
Web UI (React) ◄── Tauri IPC ──▶ Rust Backend ◄── stdio JSON-RPC ──▶ Node.js Sidecar (@agentic-os/core)
```

## 设计约束

1. **Core 运行在 Node.js sidecar 中** — 不在 Rust 进程中运行 JS，通过 JSON-RPC 隔离。
2. **Rust 层只做桥接** — 不含业务逻辑，只负责 IPC 转发和进程管理。
3. **Web UI 与 CLI 共享 Core API** — 两端使用相同的 `OrchestratorEvents` 类型。

## 关键决策

| 决策 | 选择 | 理由 |
|------|------|------|
| Desktop 框架 | Tauri v2 | Rust 后端性能好，包体小（~10MB），跨平台 |
| 前端框架 | React 18 + TypeScript | 生态成熟，组件化，与 Pi 的 web-ui 包一致 |
| 状态管理 | Zustand | 轻量，与 React 紧密集成 |
| 样式方案 | Tailwind CSS + CSS Variables | 暗/亮主题切换，开发提速 |
| 组件基础 | Radix UI (headless) + 自建 | 无障碍基础 + 视觉一致性 |
| 拖拽 | @dnd-kit/core | React 拖拽库，无障碍支持 |
| 动画 | Framer Motion | 声明式 API，与 React 集成 |
| 图标 | Lucide Icons | 开源、统一风格、tree-shakable |
| Core 集成方式 | Node.js sidecar + stdio JSON-RPC | Core 依赖 Pi SDK（Node.js），不能直接嵌入 Rust |
| IPC 协议 | JSON-RPC 2.0 | 标准协议，双向通信，Pi 的 RPC 模式也用这个 |
