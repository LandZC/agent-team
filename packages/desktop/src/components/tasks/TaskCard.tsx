import React, { useState } from "react";
import { MoreVertical, Clock, X, RefreshCw, User } from "lucide-react";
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

export function TaskCard({ task, agent, isSelected, onClick }: TaskCardProps) {
  const { cancelTask, selectAgent } = useStore();
  const [showMenu, setShowMenu] = useState(false);

  const config = statusConfig[task.status] || statusConfig.pending;
  const isActive = task.status === "in_progress";
  const isCompleted = task.status === "completed";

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
          <Badge variant={config.variant} className="ml-auto">
            {config.label}
          </Badge>
        </div>

        {/* Progress bar */}
        {(isActive || isCompleted || task.status === "failed") && (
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

      {/* Context menu */}
      {showMenu && (
        <div
          className="absolute right-2 top-10 z-50 bg-card border border-border rounded-lg shadow-xl py-1 min-w-[140px] animate-slide-up"
          onMouseLeave={() => setShowMenu(false)}
        >
          {task.status !== "cancelled" && task.status !== "completed" && (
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
          <button
            className="w-full flex items-center gap-2 px-3 py-2 text-[13px] text-text-secondary hover:text-text-primary hover:bg-hover transition-colors"
            onClick={(e) => {
              e.stopPropagation();
              setShowMenu(false);
            }}
          >
            <RefreshCw size={13} />
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
