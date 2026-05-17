import React from "react";
import { Zap, Activity } from "lucide-react";
import { useStore } from "../../store";

export function StatusBar() {
  const { agents, tasks, settings, liveLogLines } = useStore();

  const activeAgents = agents.filter((a) => a.status === "working").length;
  const totalAgents = agents.length;
  const pendingTasks = tasks.filter((t) => t.status === "pending" || t.status === "in_progress").length;
  const completedTasks = tasks.filter((t) => t.status === "completed").length;

  const totalLogs = liveLogLines.length;
  const secretaryAgent = agents.find((a) => a.role === "secretary");

  return (
    <div className="flex items-center h-7 bg-surface border-t border-border px-4 gap-4 flex-shrink-0 text-[12px] text-text-secondary select-none">
      {/* Secretary status */}
      <div className="flex items-center gap-2">
        {secretaryAgent ? (
          <>
            <div
              className={`w-1.5 h-1.5 rounded-full ${
                secretaryAgent.status === "working"
                  ? "agent-dot-working"
                  : "agent-dot-online"
              }`}
            />
            <span>{secretaryAgent.name}</span>
          </>
        ) : (
          <>
            <div className="w-1.5 h-1.5 rounded-full agent-dot-standby" />
            <span>No Secretary</span>
          </>
        )}
      </div>

      <div className="w-px h-3 bg-border" />

      {/* Agent count */}
      <div className="flex items-center gap-1.5">
        <Activity size={11} />
        <span>
          {activeAgents} / {totalAgents} agents active
        </span>
      </div>

      <div className="w-px h-3 bg-border" />

      {/* Task stats */}
      <div>
        <span className="text-amber">{pendingTasks}</span>
        <span className="mx-1">pending</span>
        <span className="text-emerald">{completedTasks}</span>
        <span className="mx-1">done</span>
      </div>

      <div className="w-px h-3 bg-border" />

      {/* Log count */}
      <div className="flex items-center gap-1">
        <span>{totalLogs} log lines</span>
      </div>

      {/* Right side — model */}
      <div className="ml-auto flex items-center gap-1.5">
        <Zap size={11} className="text-indigo-light" />
        <span>{settings?.default_model ?? "—"}</span>
      </div>
    </div>
  );
}
