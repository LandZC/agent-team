export interface Agent {
  id: string;
  name: string;
  role: string;
  status: "idle" | "working" | "error" | "standby";
  description: string;
  model: string;
  task_count: number;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  status: "pending" | "in_progress" | "completed" | "failed" | "cancelled";
  priority: "low" | "medium" | "high";
  agent_id: string | null;
  project_id: string;
  created_at: number;
  updated_at: number;
  logs: string[];
  /** Task 使用的模型 (qualified ID: provider/model-id) */
  model?: string;
  /** 前置依赖的任务 ID 列表（P1-2: 任务依赖关系） */
  dependencies?: string[];
  /** Stage 索引（同一 stage 的任务并行执行） */
  stage_index?: number;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  agent_count: number;
  task_count: number;
}

export interface Settings {
  theme: "dark" | "light";
  default_model: string;
  api_key: string;
  log_level: "debug" | "info" | "warn" | "error";
  auto_assign: boolean;
  /** 多个 provider 的 API Keys (key: provider 名称, value: API Key) */
  api_keys?: Record<string, string>;
}

export interface LogEntry {
  id: string;
  timestamp: number;
  level: "debug" | "info" | "warn" | "error";
  agent_id: string | null;
  task_id: string | null;
  message: string;
}

export interface OrchestratorEvent {
  event_type: string;
  payload: Record<string, unknown>;
  timestamp: number;
}

export interface CommandItem {
  id: string;
  label: string;
  description?: string;
  icon?: string;
  shortcut?: string;
  category: "recent" | "commands" | "agents" | "tasks";
  action: () => void;
}
