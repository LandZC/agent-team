import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Agent, Task, Project, Settings, LogEntry, OrchestratorEvent } from "../types";

interface UIState {
  selectedAgentId: string | null;
  selectedTaskId: string | null;
  activeProjectId: string | null;
  isSettingsOpen: boolean;
  isCommandPaletteOpen: boolean;
  isAgentPanelCollapsed: boolean;
  isLogPanelCollapsed: boolean;
  theme: "dark" | "light";
  activeView: "main" | "agent-config" | "chat" | "agent-detail" | "agent-compare" | "task-result";
  editingAgentId: string | null;
  chatAgentId: string | null;
  /** P1-6: 能力对比的 Agent ID 列表 */
  compareAgentIds: string[];
  /** P1-7: 当前查看结果的任务 ID */
  resultTaskId: string | null;
  /** 当前选中的模型 (qualified ID: provider/model-id) */
  currentModel: string | null;
}

interface AppStore extends UIState {
  // Data
  agents: Agent[];
  tasks: Task[];
  projects: Project[];
  settings: Settings | null;
  logs: LogEntry[];
  liveLogLines: string[];
  toasts: Toast[];

  // Actions
  loadAll: () => Promise<void>;
  refreshAgents: () => Promise<void>;
  refreshTasks: () => Promise<void>;
  setupEventListener: () => Promise<() => void>;

  // UI Actions
  selectAgent: (id: string | null) => void;
  selectTask: (id: string | null) => void;
  setActiveProject: (id: string) => void;
  setSettingsOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  toggleAgentPanel: () => void;
  toggleLogPanel: () => void;
  setTheme: (theme: "dark" | "light") => void;
  setActiveView: (view: UIState["activeView"]) => void;
  setEditingAgent: (id: string | null) => void;
  setChatAgent: (id: string | null) => void;
  /** P1-6: 设置 Agent 详情视图 */
  setAgentDetailView: (id: string) => void;
  /** P1-6: 设置 Agent 对比视图 */
  setAgentCompareView: (ids: string[]) => void;
  /** P1-7: 设置任务结果视图 */
  setResultTask: (id: string | null) => void;
  /** 设置当前模型 (qualified ID: provider/model-id) */
  setCurrentModel: (model: string) => void;

  // Agent CRUD
  createAgent: (input: Omit<Agent, "id" | "status" | "task_count">) => Promise<void>;
  updateAgent: (input: Partial<Agent> & { id: string }) => Promise<void>;
  deleteAgent: (id: string) => Promise<void>;

  // Task CRUD
  createTask: (input: {
    title: string;
    description: string;
    priority: string;
    project_id: string;
    agent_id?: string;
    /** Task 使用的模型 (qualified ID: provider/model-id)，优先级最高 */
    model?: string;
  }) => Promise<void>;
  updateTask: (id: string, status?: string, agent_id?: string) => Promise<void>;
  cancelTask: (id: string) => Promise<void>;
  assignTask: (taskId: string, agentId: string) => Promise<void>;

  // Settings
  loadSettings: () => Promise<void>;
  saveSettings: (settings: Settings) => Promise<void>;

  // Toasts
  addToast: (toast: Omit<Toast, "id">) => void;
  removeToast: (id: string) => void;

  // Live logs
  addLiveLog: (line: string) => void;
  clearLiveLogs: () => void;
}

export interface Toast {
  id: string;
  type: "success" | "error" | "info" | "warning";
  title: string;
  message?: string;
}

let eventUnlisten: (() => void) | null = null;

export const useStore = create<AppStore>((set, get) => ({
  // Initial UI state
  selectedAgentId: null,
  selectedTaskId: null,
  activeProjectId: null,
  isSettingsOpen: false,
  isCommandPaletteOpen: false,
  isAgentPanelCollapsed: false,
  isLogPanelCollapsed: false,
  theme: "dark",
  activeView: "main",
  editingAgentId: null,
  chatAgentId: null,
  compareAgentIds: [],
  resultTaskId: null,
  currentModel: null,

  // Initial data state
  agents: [],
  tasks: [],
  projects: [],
  settings: null,
  logs: [],
  liveLogLines: [],
  toasts: [],

  loadAll: async () => {
    try {
      const [agents, tasks, projects, settings] = await Promise.all([
        invoke<Agent[]>("get_agents"),
        invoke<Task[]>("get_tasks"),
        invoke<Project[]>("get_projects"),
        invoke<Settings>("get_settings"),
      ]);
      set({
        agents,
        tasks,
        projects,
        settings,
        activeProjectId: projects[0]?.id ?? null,
        theme: settings.theme as "dark" | "light",
        // 初始化当前模型（不覆盖会话内已手动切换的）
        currentModel: get().currentModel ?? settings.default_model ?? null,
      });
      if (settings.theme === "light") {
        document.documentElement.setAttribute("data-theme", "light");
      } else {
        document.documentElement.removeAttribute("data-theme");
      }
    } catch (e) {
      console.error("Failed to load data:", e);
      get().addToast({ type: "error", title: "Failed to load data", message: String(e) });
    }
  },

  refreshAgents: async () => {
    try {
      const agents = await invoke<Agent[]>("get_agents");
      set({ agents });
    } catch (e) {
      console.error("Failed to refresh agents:", e);
    }
  },

  refreshTasks: async () => {
    try {
      const tasks = await invoke<Task[]>("get_tasks");
      set({ tasks });
    } catch (e) {
      console.error("Failed to refresh tasks:", e);
    }
  },

  setupEventListener: async () => {
    if (eventUnlisten) {
      eventUnlisten();
    }

    const unlisten = await listen<OrchestratorEvent>("orchestrator-event", (event: { payload: OrchestratorEvent }) => {
      const { event_type, payload, timestamp } = event.payload;
      const timeStr = new Date(timestamp * 1000).toLocaleTimeString();

      switch (event_type) {
        case "task_progress": {
          const p = payload as { task_id: string; progress: number; message: string };
          get().addLiveLog(`${timeStr}  ▶ ${p.message}`);
          // Refresh tasks to get updated data
          get().refreshTasks();
          break;
        }
        case "agent_status": {
          const p = payload as { agent_id: string; status: string; current_task?: string };
          get().addLiveLog(`${timeStr}  🤖 Agent ${p.agent_id}: ${p.status}`);
          get().refreshAgents();
          break;
        }
        case "log_entry": {
          const p = payload as { level: string; agent_id?: string; message: string };
          const prefix = p.level === "error" ? "❌" : p.level === "warn" ? "⚠️" : "📝";
          get().addLiveLog(`${timeStr}  ${prefix} ${p.message}`);
          break;
        }
        case "task_completed": {
          const p = payload as { task_id: string; title?: string };
          get().addLiveLog(`${timeStr}  ✅ Task completed`);
          get().addToast({ type: "success", title: "Task Completed", message: p.title });
          get().refreshTasks();
          break;
        }
        case "task_failed": {
          const p = payload as { task_id: string; error?: string };
          get().addLiveLog(`${timeStr}  ❌ Task failed: ${p.error ?? "unknown error"}`);
          get().addToast({ type: "error", title: "Task Failed", message: p.error });
          get().refreshTasks();
          break;
        }
        default: {
          const p = payload as { active_agents?: number; pending_tasks?: number };
          if (p.active_agents !== undefined) {
            get().addLiveLog(`${timeStr}  📊 System: ${p.active_agents} active agents`);
          }
        }
      }
    });

    eventUnlisten = unlisten;
    return unlisten;
  },

  // UI Actions
  selectAgent: (id) => set({ selectedAgentId: id }),
  selectTask: (id) => set({ selectedTaskId: id }),
  setActiveProject: (id) => set({ activeProjectId: id }),
  setSettingsOpen: (open) => set({ isSettingsOpen: open }),
  setCommandPaletteOpen: (open) => set({ isCommandPaletteOpen: open }),
  toggleAgentPanel: () => set((s) => ({ isAgentPanelCollapsed: !s.isAgentPanelCollapsed })),
  toggleLogPanel: () => set((s) => ({ isLogPanelCollapsed: !s.isLogPanelCollapsed })),
  setTheme: (theme) => {
    set({ theme });
    if (theme === "light") {
      document.documentElement.setAttribute("data-theme", "light");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
  },
  setActiveView: (view) => set({ activeView: view }),
  setEditingAgent: (id) => set({ editingAgentId: id, activeView: id ? "agent-config" : "main" }),
  setChatAgent: (id) => set({ chatAgentId: id, activeView: id ? "chat" : "main" }),
  setAgentDetailView: (id) => set({ selectedAgentId: id, activeView: "agent-detail" }),
  setAgentCompareView: (ids) => set({ compareAgentIds: ids, activeView: "agent-compare" }),
  setResultTask: (id) => set({ resultTaskId: id, activeView: id ? "task-result" : "main" }),
  setCurrentModel: (model) => set({ currentModel: model }),

  // Agent CRUD
  createAgent: async (input) => {
    try {
      await invoke("create_agent", { input });
      await get().refreshAgents();
      get().addToast({ type: "success", title: "Agent Created", message: input.name });
    } catch (e) {
      get().addToast({ type: "error", title: "Failed to create agent", message: String(e) });
      throw e;
    }
  },

  updateAgent: async (input) => {
    try {
      await invoke("update_agent", { input });
      await get().refreshAgents();
      get().addToast({ type: "success", title: "Agent Updated" });
    } catch (e) {
      get().addToast({ type: "error", title: "Failed to update agent", message: String(e) });
      throw e;
    }
  },

  deleteAgent: async (id) => {
    try {
      await invoke("delete_agent", { id });
      await get().refreshAgents();
      if (get().selectedAgentId === id) {
        set({ selectedAgentId: null });
      }
      get().addToast({ type: "success", title: "Agent Deleted" });
    } catch (e) {
      get().addToast({ type: "error", title: "Failed to delete agent", message: String(e) });
      throw e;
    }
  },

  // Task CRUD
  createTask: async (input) => {
    try {
      // 如果没有指定 model，注入当前全局模型
      const taskInput = {
        ...input,
        model: input.model ?? get().currentModel ?? undefined,
      };
      const newTask = await invoke<Task>("create_task", { input: taskInput });
      await get().refreshTasks();
      const modelLabel = taskInput.model ? ` [${taskInput.model.split("/").pop()}]` : "";
      get().addLiveLog(`${new Date().toLocaleTimeString()}  ▶ New task created: ${input.title}${modelLabel}`);

      // Execute the task via the real Core orchestrator (non-blocking)
      // The run_task command spawns a Node.js subprocess and streams progress via orchestrator-event
      invoke("run_task", {
        taskId: newTask.id,
        description: input.description || input.title,
        projectRoot: null, // let Rust resolve from env
        model: taskInput.model ?? null,
      }).catch((e: unknown) => {
        get().addLiveLog(
          `${new Date().toLocaleTimeString()}  ⚠️ Task execution failed to start: ${String(e)}`
        );
        get().addToast({ type: "error", title: "Task Execution Failed", message: String(e) });
      });
    } catch (e) {
      get().addToast({ type: "error", title: "Failed to create task", message: String(e) });
      throw e;
    }
  },

  updateTask: async (id, status, agent_id) => {
    try {
      await invoke("update_task", { id, status, agentId: agent_id });
      await get().refreshTasks();
    } catch (e) {
      get().addToast({ type: "error", title: "Failed to update task", message: String(e) });
      throw e;
    }
  },

  cancelTask: async (id) => {
    try {
      await invoke("cancel_task", { id });
      await get().refreshTasks();
      get().addToast({ type: "info", title: "Task Cancelled" });
    } catch (e) {
      get().addToast({ type: "error", title: "Failed to cancel task", message: String(e) });
      throw e;
    }
  },

  assignTask: async (taskId, agentId) => {
    try {
      await invoke("update_task", { id: taskId, status: undefined, agentId });
      await get().refreshTasks();
      const task = get().tasks.find((t) => t.id === taskId);
      const agent = get().agents.find((a) => a.id === agentId);
      get().addToast({
        type: "success",
        title: "Task Assigned",
        message: `"${task?.title}" → ${agent?.name}`,
      });
    } catch (e) {
      get().addToast({ type: "error", title: "Failed to assign task", message: String(e) });
      throw e;
    }
  },

  // Settings
  loadSettings: async () => {
    try {
      const settings = await invoke<Settings>("get_settings");
      set({ settings });
    } catch (e) {
      console.error("Failed to load settings:", e);
    }
  },

  saveSettings: async (settings) => {
    try {
      const updated = await invoke<Settings>("update_settings", { settings });
      set({ settings: updated });
      get().setTheme(updated.theme as "dark" | "light");
      get().addToast({ type: "success", title: "Settings Saved" });
    } catch (e) {
      get().addToast({ type: "error", title: "Failed to save settings", message: String(e) });
      throw e;
    }
  },

  // Toasts
  addToast: (toast) => {
    const id = Math.random().toString(36).slice(2);
    const full: Toast = { ...toast, id };
    set((s) => ({ toasts: [...s.toasts, full] }));
    // Auto-remove after 3s for non-error toasts
    if (toast.type !== "error") {
      setTimeout(() => get().removeToast(id), 3000);
    }
  },
  removeToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  // Live logs
  addLiveLog: (line) => {
    set((s) => ({
      liveLogLines: [...s.liveLogLines.slice(-500), line], // Keep last 500 lines
    }));
  },
  clearLiveLogs: () => set({ liveLogLines: [] }),
}));
