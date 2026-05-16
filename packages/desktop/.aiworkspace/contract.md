# agentic-os-desktop — 对外契约

## 分发

Phase 2 产物，提供 Windows / macOS / Linux 三平台安装包。

## Tauri IPC 命令

```rust
// src-tauri/src/ipc.rs

#[tauri::command]
async fn prompt(text: String, state: State<OrchestratorBridge>) -> Result<(), String>;

#[tauri::command]
async fn get_agents(state: State<OrchestratorBridge>) -> Result<Vec<AgentInfo>, String>;

#[tauri::command]
async fn get_tasks(state: State<OrchestratorBridge>) -> Result<Vec<Task>, String>;

#[tauri::command]
async fn direct_prompt(agent_id: String, text: String, state: State<OrchestratorBridge>) -> Result<(), String>;

#[tauri::command]
async fn cancel_task(task_id: String, state: State<OrchestratorBridge>) -> Result<(), String>;

#[tauri::command]
async fn set_model(model: String, state: State<OrchestratorBridge>) -> Result<(), String>;
```

## Tauri 事件（Core → Web UI）

```typescript
// Web UI 通过 listen() 接收
import { listen } from "@tauri-apps/api/event";

listen("orchestrator-event", (event) => {
  const { type, payload } = event.payload;
  // type: OrchestratorEvents 的 key
  // payload: 对应的事件数据
});
```

## 使用方

| 使用方 | 使用方式 |
|--------|----------|
| 桌面用户 | 安装后双击启动 |
