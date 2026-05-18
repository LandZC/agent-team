import React, { useState } from "react";
import { MoreVertical, Clock, X, RefreshCw, User, Download, BarChart2 } from "lucide-react";
import { clsx } from "clsx";
import { ProgressBar } from "../ui/ProgressBar";
import { Badge } from "../ui/Badge";
import { useStore } from "../../store";
import type { Task, Agent } from "../../types";

interface TaskCardProps {
  task: Task;
  agent?: Agent;
  isSelected: boolean;
  onClick: () => void;
}

function formatDuration(createdAt: number): string {
  const seconds = Math.floor(Date.now() / 1000 - createdAt);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

const statusConfig = {
  pending: {
    label: "Pending",
    variant: "info" as const,
    borderColor: "border-sky",
    progress: undefined as number | undefined,
  },
  in_progress: {
    label: "In Progress",
    variant: "warning" as const,
    borderColor: "border-amber",
    progress: undefined as number | undefined,
  },
  completed: {
    label: "Done",
    variant: "success" as const,
    borderColor: "border-emerald",
    progress: 100,
  },
  failed: {
    label: "Failed",
    variant: "error" as const,
    borderColor: "border-rose",
    progress: 100,
  },
  cancelled: {
    label: "Cancelled",
    variant: "muted" as const,
    borderColor: "border-border",
    progress: 0,
  },
};

const priorityLabel = {
  high: "HIGH",
  medium: "MED",
  low: "LOW",
};

/**
 * 重试任务 — 以相同描述重新创建一个新任务
 */
function retryTask(task: Task, createTask: (input: { title: string; description: string; priority: string; project_id: string; agent_id?: string; model?: string }) => Promise<void>): void {
  createTask({
    title: `[Retry] ${task.title}`,
    description: task.description,
    priority: task.priority,
    project_id: task.project_id,
    agent_id: task.agent_id ?? undefined,
    model: task.model,
  }).catch((e) => console.error("Retry failed:", e));
}

/**
 * 导出任务结果 — 将任务信息导出为 Markdown
 */
function exportTaskResult(task: Task): void {
  const lines: string[] = [
    `# Task Result: ${task.title}`,
    "",
    `**Status:** ${task.status}`,
    `**Priority:** ${task.priority}`,
    `**Created:** ${new Date(task.created_at * 1000).toISOString()}`,
    `**Updated:** ${new Date(task.updated_at * 1000).toISOString()}`,
    "",
    "## Description",
    "",
    task.description,
    "",
  ];

  if (task.logs && task.logs.length > 0) {
    lines.push("## Execution Log", "");
    for (const log of task.logs) {
      lines.push(`- ${log}`);
    }
    lines.push("");
  }

  if (task.model) {
    lines.push(`**Model:** ${task.model}`, "");
  }

  const markdown = lines.join("\n");
  const blob = new Blob([markdown], { type: "text/markdown" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `task-${task.id.slice(0, 8)}-result.md`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * 导出任务结果为 JSON
 */
function exportTaskResultJSON(task: Task): void {
  const json = JSON.stringify(task, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `task-${task.id.slice(0, 8)}-result.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function TaskCard({ task, agent, isSelected, onClick }: TaskCardProps) {
  const { cancelTask, selectAgent, createTask, setResultTask } = useStore();
  const [showMenu, setShowMenu] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);

  const config = statusConfig[task.status] || statusConfig.pending;
  const isActive = task.status === "in_progress";
  const isCompleted = task.status === "completed";
  const isFailed = task.status === "failed";

  const lastLog = task.logs[task.logs.length - 1];

  const handleDragStart = (e: React.DragEvent) => {
    if (task.status === "in_progress") {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData("taskId", task.id);
    e.dataTransfer.effectAllowed = "move";
  };

  return (
    <div
      draggable={task.status !== "in_progress"}
      onDragStart={handleDragStart}
      onClick={onClick}
      className={clsx(
        "group relative bg-card rounded-lg border-l-2 border border-border",
        "cursor-pointer transition-all duration-200",
        "hover:border-border-active hover:bg-hover/30",
        config.borderColor,
        isSelected && "border-border-active ring-1 ring-indigo/20",
        isActive && "task-card-active",
        isCompleted && "opacity-70"
      )}
    >
      <div className="p-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 mb-3">
          <h3 className="text-[14px] font-medium text-text-primary leading-snug flex-1 min-w-0">
            {task.title}
          </h3>
          <div className="flex items-center gap-1 flex-shrink-0">
            <Badge
              variant={task.priority === "high" ? "error" : task.priority === "medium" ? "warning" : "muted"}
            >
              {priorityLabel[task.priority]}
            </Badge>
            <button
              className="opacity-0 group-hover:opacity-100 text-text-disabled hover:text-text-secondary transition-all"
              onClick={(e) => {
                e.stopPropagation();
                setShowMenu(!showMenu);
                setShowExportMenu(false);
              }}
            >
              <MoreVertical size={14} />
            </button>
          </div>
        </div>

        {/* Meta row */}
        <div className="flex items-center gap-3 mb-3">
          {agent && (
            <button
              className="flex items-center gap-1.5 text-[12px] text-text-secondary hover:text-indigo-light transition-colors"
              onClick={(e) => {
                e.stopPropagation();
                selectAgent(agent.id);
              }}
            >
              <User size={11} />
              <span>{agent.name}</span>
            </button>
          )}
          {isActive && (
            <div className="flex items-center gap-1 text-[12px] text-text-secondary">
              <Clock size={11} />
              <span>{formatDuration(task.created_at)}</span>
            </div>
          )}
          {/* 模型标签 */}
          {task.model && (
            <span
              className="text-[10px] px-1.5 py-0.5 rounded bg-surface border border-border text-text-disabled font-mono"
              title={task.model}
            >
              {task.model.split("/").pop()}
            </span>
          )}
          <Badge variant={config.variant} className="ml-auto">
            {config.label}
          </Badge>
        </div>

        {/* Progress bar */}
        {(isActive || isCompleted || isFailed) && (
          <ProgressBar
            value={config.progress}
            variant={
              task.status === "completed"
                ? "success"
                : task.status === "failed"
                ? "error"
                : "warning"
            }
            className="mb-3"
          />
        )}

        {/* Last log line */}
        {lastLog && isActive && (
          <p className="text-[12px] text-text-secondary leading-relaxed truncate">
            {lastLog}
          </p>
        )}

        {/* Description for non-active */}
        {!isActive && task.description && (
          <p className="text-[12px] text-text-disabled leading-relaxed line-clamp-2">
            {task.description}
          </p>
        )}
      </div>

      {/* 失败任务的内联重试按钮 (P1-3) */}
      {isFailed && (
        <div className="px-4 pb-3">
          <button
            className="w-full flex items-center justify-center gap-2 py-1.5 text-[12px] text-amber border border-amber/30 rounded-md hover:bg-amber/10 transition-colors"
            onClick={(e) => {
              e.stopPropagation();
              retryTask(task, createTask);
            }}
          >
            <RefreshCw size={12} />
            Retry Task
          </button>
        </div>
      )}

      {/* Context menu */}
      {showMenu && (
        <div
          className="absolute right-2 top-10 z-50 bg-card border border-border rounded-lg shadow-xl py-1 min-w-[150px] animate-slide-up"
          onMouseLeave={() => setShowMenu(false)}
        >
          {/* 取消 */}
          {task.status !== "cancelled" && task.status !== "completed" && task.status !== "failed" && (
            <button
              className="w-full flex items-center gap-2 px-3 py-2 text-[13px] text-rose hover:bg-rose/10 transition-colors"
              onClick={(e) => {
                e.stopPropagation();
                setShowMenu(false);
                cancelTask(task.id);
              }}
            >
              <X size={13} />
              Cancel Task
            </button>
          )}
          {/* 重试 (P1-3) */}
          {(isFailed || task.status === "cancelled") && (
            <button
              className="w-full flex items-center gap-2 px-3 py-2 text-[13px] text-amber hover:bg-amber/10 transition-colors"
              onClick={(e) => {
                e.stopPropagation();
                setShowMenu(false);
                retryTask(task, createTask);
              }}
            >
              <RefreshCw size={13} />
              Retry Task
            </button>
          )}
          {/* 查看结果 / 导出 (P1-7) */}
          {(isCompleted || isFailed) && (
            <>
              <div className="h-px bg-border mx-2 my-1" />
              {/* 查看完整结果面板 */}
              <button
                className="w-full flex items-center gap-2 px-3 py-2 text-[13px] text-indigo-light hover:bg-indigo/10 transition-colors"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMenu(false);
                  setResultTask(task.id);
                }}
              >
                <BarChart2 size={13} />
                View Result
              </button>
              <div className="h-px bg-border mx-2 my-1" />
              <button
                className="w-full flex items-center gap-2 px-3 py-2 text-[13px] text-text-secondary hover:text-text-primary hover:bg-hover transition-colors"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMenu(false);
                  exportTaskResult(task);
                }}
              >
                <Download size={13} />
                Export Markdown
              </button>
              <button
                className="w-full flex items-center gap-2 px-3 py-2 text-[13px] text-text-secondary hover:text-text-primary hover:bg-hover transition-colors"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMenu(false);
                  exportTaskResultJSON(task);
                }}
              >
                <Download size={13} />
                Export JSON
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
