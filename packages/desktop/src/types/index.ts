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
