import React, { useState } from "react";
import { Edit, MessageSquare, Trash2, MoreVertical, Zap, Info } from "lucide-react";
import { clsx } from "clsx";
import type { Agent, Task } from "../../types";
import { useStore } from "../../store";

interface AgentRowProps {
  agent: Agent;
  currentTask?: Task;
  isSelected: boolean;
  isDragOver: boolean;
  onSelect: () => void;
  onEdit: () => void;
  onChat: () => void;
  onDetail?: () => void;
  onDrop: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: () => void;
}

const statusLabel: Record<string, string> = {
  idle: "idle",
  working: "working",
  error: "error",
  standby: "standby",
};

export function AgentRow({
  agent,
  currentTask,
  isSelected,
  isDragOver,
  onSelect,
  onEdit,
  onChat,
  onDetail,
  onDrop,
  onDragOver,
  onDragLeave,
}: AgentRowProps) {
  const [showMenu, setShowMenu] = useState(false);
  const { deleteAgent } = useStore();

  const dotClass =
    agent.status === "working"
      ? "agent-dot-working"
      : agent.status === "error"
      ? "agent-dot-error"
      : agent.status === "standby"
      ? "agent-dot-standby"
      : "agent-dot-idle";

  return (
    <div
      className={clsx(
        "group relative px-2 py-2 cursor-pointer transition-all duration-150",
        isSelected
          ? "bg-hover border-r-2 border-r-indigo"
          : "hover:bg-hover/50",
        isDragOver && "drag-over rounded-md mx-1"
      )}
      onClick={onSelect}
      onDrop={onDrop}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
    >
      <div className="flex items-start gap-2">
        {/* Status dot */}
        <div className="flex-shrink-0 mt-1.5">
          <div className={clsx("w-2 h-2 rounded-full", dotClass)} />
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[13px] font-medium text-text-primary truncate">
              {agent.name}
            </span>
            <button
              className="opacity-0 group-hover:opacity-100 text-text-disabled hover:text-text-secondary transition-all flex-shrink-0"
              onClick={(e) => {
                e.stopPropagation();
                setShowMenu(!showMenu);
              }}
            >
              <MoreVertical size={13} />
            </button>
          </div>
          <div className="text-[11px] text-text-secondary truncate">
            {agent.role} · {statusLabel[agent.status]}
          </div>
          {currentTask && (
            <div className="flex items-center gap-1 mt-1">
              <Zap size={10} className="text-amber flex-shrink-0" />
              <span className="text-[11px] text-amber truncate">{currentTask.title}</span>
            </div>
          )}
          {!currentTask && agent.task_count > 0 && (
            <div className="text-[11px] text-text-disabled mt-0.5">
              🔄 {agent.task_count} tasks
            </div>
          )}
        </div>
      </div>

      {/* Context menu */}
      {showMenu && (
        <div
          className="absolute right-2 top-8 z-50 bg-card border border-border rounded-lg shadow-xl py-1 min-w-[140px] animate-slide-up"
          onMouseLeave={() => setShowMenu(false)}
        >
          {onDetail && (
            <button
              className="w-full flex items-center gap-2 px-3 py-2 text-[13px] text-text-secondary hover:text-text-primary hover:bg-hover transition-colors"
              onClick={(e) => {
                e.stopPropagation();
                setShowMenu(false);
                onDetail();
              }}
            >
              <Info size={13} />
              Agent 详情
            </button>
          )}
          <button
            className="w-full flex items-center gap-2 px-3 py-2 text-[13px] text-text-secondary hover:text-text-primary hover:bg-hover transition-colors"
            onClick={(e) => {
              e.stopPropagation();
              setShowMenu(false);
              onEdit();
            }}
          >
            <Edit size={13} />
            Edit Config
          </button>
          <button
            className="w-full flex items-center gap-2 px-3 py-2 text-[13px] text-text-secondary hover:text-text-primary hover:bg-hover transition-colors"
            onClick={(e) => {
              e.stopPropagation();
              setShowMenu(false);
              onChat();
            }}
          >
            <MessageSquare size={13} />
            Direct Chat
          </button>
          <div className="h-px bg-border my-1" />
          <button
            className="w-full flex items-center gap-2 px-3 py-2 text-[13px] text-rose hover:bg-rose/10 transition-colors"
            onClick={(e) => {
              e.stopPropagation();
              setShowMenu(false);
              deleteAgent(agent.id);
            }}
          >
            <Trash2 size={13} />
            Delete
          </button>
        </div>
      )}
    </div>
  );
}
