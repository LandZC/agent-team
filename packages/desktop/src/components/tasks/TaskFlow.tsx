import React, { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useStore } from "../../store";
import { TaskCard } from "./TaskCard";
import { TaskInput } from "./TaskInput";

export function TaskFlow() {
  const { tasks, agents, selectedTaskId, selectTask, activeProjectId } = useStore();
  const [showCompleted, setShowCompleted] = useState(false);

  const projectTasks = tasks.filter(
    (t) => !activeProjectId || t.project_id === activeProjectId
  );

  const activeTasks = projectTasks.filter(
    (t) => t.status === "pending" || t.status === "in_progress"
  );
  const completedTasks = projectTasks.filter(
    (t) => t.status === "completed" || t.status === "cancelled"
  );
  const failedTasks = projectTasks.filter((t) => t.status === "failed");

  const getAgent = (agentId: string | null) =>
    agentId ? agents.find((a) => a.id === agentId) : undefined;

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Task Input */}
      <div className="px-4 pt-4 pb-3 flex-shrink-0">
        <TaskInput />
      </div>

      {/* Task List */}
      <div className="flex-1 overflow-y-auto px-4 pb-4">
        {/* Active Tasks */}
        {activeTasks.length > 0 && (
          <div className="mb-4">
            <div className="flex items-center gap-2 mb-3">
              <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider">
                Active Tasks
              </span>
              <span className="text-[11px] text-text-disabled bg-card border border-border px-2 py-0.5 rounded-full">
                {activeTasks.length}
              </span>
            </div>
            <div className="flex flex-col gap-2">
              {activeTasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  agent={getAgent(task.agent_id)}
                  isSelected={selectedTaskId === task.id}
                  onClick={() => selectTask(task.id === selectedTaskId ? null : task.id)}
                />
              ))}
            </div>
          </div>
        )}

        {/* Failed Tasks */}
        {failedTasks.length > 0 && (
          <div className="mb-4">
            <div className="flex items-center gap-2 mb-3">
              <span className="text-[11px] font-semibold text-rose uppercase tracking-wider">
                Failed
              </span>
              <span className="text-[11px] text-text-disabled bg-card border border-border px-2 py-0.5 rounded-full">
                {failedTasks.length}
              </span>
            </div>
            <div className="flex flex-col gap-2">
              {failedTasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  agent={getAgent(task.agent_id)}
                  isSelected={selectedTaskId === task.id}
                  onClick={() => selectTask(task.id === selectedTaskId ? null : task.id)}
                />
              ))}
            </div>
          </div>
        )}

        {/* Empty state */}
        {activeTasks.length === 0 && failedTasks.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-12 h-12 rounded-xl bg-card border border-border flex items-center justify-center mb-4">
              <span className="text-2xl">🚀</span>
            </div>
            <p className="text-[14px] font-medium text-text-secondary mb-1">No active tasks</p>
            <p className="text-[13px] text-text-disabled">
              Tell the team what to do above
            </p>
          </div>
        )}

        {/* Completed Tasks (collapsible) */}
        {completedTasks.length > 0 && (
          <div>
            <button
              onClick={() => setShowCompleted(!showCompleted)}
              className="w-full flex items-center gap-2 py-2 text-[12px] text-text-secondary hover:text-text-primary transition-colors"
            >
              {showCompleted ? (
                <ChevronDown size={14} />
              ) : (
                <ChevronRight size={14} />
              )}
              <span className="font-medium uppercase tracking-wider">
                Completed ({completedTasks.length})
              </span>
              <div className="flex-1 h-px bg-border" />
            </button>
            {showCompleted && (
              <div className="flex flex-col gap-2 mt-2">
                {completedTasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    agent={getAgent(task.agent_id)}
                    isSelected={selectedTaskId === task.id}
                    onClick={() => selectTask(task.id === selectedTaskId ? null : task.id)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
