# agentic-os-cli — 内部架构

## 定位

agentic-os 的 CLI 界面层。基于 `@earendil-works/pi-tui` 构建多面板 TUI，是用户与编排系统交互的 Phase 1 入口。

## 内部结构

```
cli/src/
├── index.ts              # CLI 入口：参数解析、启动 app
├── app.ts                # 主应用：创建 Orchestrator、绑定 TUI
│
├── commands/             # 斜杠命令处理
│   ├── agents.ts         # /agents — 列出 Agent
│   ├── tasks.ts          # /tasks — 列出任务
│   ├── focus.ts          # /focus <id> — 聚焦 Agent 输出
│   ├── intervene.ts      # /intervene <id> — 直接与 Agent 对话
│   ├── status.ts         # /status — 总览
│   ├── sessions.ts       # /sessions, /resume — 会话管理
│   └── cancel.ts         # /cancel <id> — 取消任务
│
├── ui/                   # TUI 组件
│   ├── layout.ts         # 主布局：区域划分、键盘事件路由
│   ├── coordinator-panel.ts  # 协调者对话区
│   ├── task-panel.ts     # 任务列表 + 进度条
│   ├── agent-output-panel.ts # Agent 流式输出区
│   └── input-bar.ts      # 用户输入栏
│
└── config.ts             # CLI 参数 + 配置文件解析
```

## 设计约束

1. **只做渲染和输入** — 不含任何业务逻辑，全部委托给 `@agentic-os/core`。
2. **事件驱动更新** — 订阅 `OrchestratorAPI.on()` 事件驱动 TUI 重绘。
3. **与 Pi TUI 一致** — 使用 `@earendil-works/pi-tui` 组件，保持视觉风格统一。

## 关键决策

| 决策 | 选择 | 理由 |
|------|------|------|
| TUI 库 | `@earendil-works/pi-tui` | 与 Pi 视觉风格一致，减少用户学习成本 |
| 参数解析 | 内置 `parseArgs`（Node.js） | 足够简单，无需额外依赖 |
| 斜杠命令 | 注册表模式 | 可扩展，每个命令独立文件 |
