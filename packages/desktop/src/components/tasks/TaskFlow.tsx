import React, { useState } from "react";
import { ChevronDown, ChevronRight, GitBranch, Layers } from "lucide-react";
import { useStore } from "../../store";
import { TaskCard } from "./TaskCard";
import { TaskInput } from "./TaskInput";
import type { Task } from "../../types";

// ─── 依赖关系可视化辅助 ────────────────────────────────────────────────

/**
 * 将任务列表按 stage_index 分组
 * - 有 stage_index 的任务归入对应阶段
 * - 没有 stage_index 的任务归入 stage 0
 */
function groupByStage(tasks: Task[]): Map<number, Task[]> {
  const stages = new Map<number, Task[]>();
  for (const task of tasks) {
    const stage = task.stage_index ?? 0;
    const existing = stages.get(stage) ?? [];
    existing.push(task);
    stages.set(stage, existing);
  }
  return stages;
}

/**
 * 检查是否有依赖关系（用于决定是否展示依赖视图）
 */
function hasDependencies(tasks: Task[]): boolean {
  return tasks.some((t) => t.dependencies && t.dependencies.length > 0);
}

/**
 * 获取任务依赖的前置任务列表（以 title 显示）
 */
function getDependencyTitles(task: Task, allTasks: Task[]): string[] {
  if (!task.dependencies || task.dependencies.length === 0) return [];
  return task.dependencies
    .map((depId) => allTasks.find((t) => t.id === depId))
    .filter((t): t is Task => t !== undefined)
    .map((t) => t.title);
}

// ─── Stage 分组视图 ─────────────────────────────────────────────────────────

interface StageGroupProps {
  stageIndex: number;
  tasks: Task[];
  allTasks: Task[];
  agents: ReturnType<typeof useStore>["agents"];
  selectedTaskId: string | null;
  selectTask: (id: string | null) => void;
}

function StageGroup({ stageIndex, tasks, allTasks, agents, selectedTaskId, selectTask }: StageGroupProps) {
  const [expanded, setExpanded] = useState(true);
  const getAgent = (agentId: string | null) =>
    agentId ? agents.find((a) => a.id === agentId) : undefined;

  const allDone = tasks.every((t) => t.status === "completed");
  const anyFailed = tasks.some((t) => t.status === "failed");
  const anyRunning = tasks.some((t) => t.status === "in_progress");

  const stageStatusColor = anyFailed
    ? "text-rose"
    : anyRunning
    ? "text-amber"
    : allDone
    ? "text-emerald"
    : "text-text-secondary";

  const isParallel = tasks.length > 1;

  return (
    <div className="mb-4">
      {/* Stage 头部 */}
      <button
        className="w-full flex items-center gap-2 py-1.5 mb-2 group"
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? <ChevronDown size={12} className="text-text-disabled" /> : <ChevronRight size={12} className="text-text-disabled" />}
        <Layers size={11} className={stageStatusColor} />
        <span className={`text-[11px] font-semibold uppercase tracking-wider ${stageStatusColor}`}>
          Stage {stageIndex + 1}
        </span>
        {isParallel && (
          <span className="flex items-center gap-1 text-[10px] text-text-disabled ml-1">
            <GitBranch size={9} />
            parallel
          </span>
        )}
        <span className="text-[10px] text-text-disabled bg-card border border-border px-2 py-0.5 rounded-full ml-auto">
          {tasks.length}
        </span>
      </button>

      {/* 依赖指示（仅 stage > 0 显示） */}
      {stageIndex > 0 && (
        <div className="ml-4 mb-2 flex items-center gap-1 text-[10px] text-text-disabled">
          <div className="w-px h-3 bg-border ml-1" />
          <span>depends on Stage {stageIndex}</span>
        </div>
      )}

      {expanded && (
        <div className="flex flex-col gap-2">
          {tasks.map((task) => {
            const depTitles = getDependencyTitles(task, allTasks);
            return (
              <div key={task.id}>
                <TaskCard
                  task={task}
                  agent={getAgent(task.agent_id)}
                  isSelected={selectedTaskId === task.id}
                  onClick={() => selectTask(task.id === selectedTaskId ? null : task.id)}
                />
                {/* 依赖提示 */}
                {depTitles.length > 0 && (
                  <div className="ml-3 mt-1 text-[10px] text-text-disabled flex items-center gap-1">
                    <GitBranch size={9} />
                    <span>after: {depTitles.slice(0, 2).map(t => `"${t.slice(0, 30)}"`).join(", ")}{depTitles.length > 2 ? ` +${depTitles.length - 2}` : ""}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── 主组件 ─────────────────────────────────────────────────────────────────

export function TaskFlow() {
  const { tasks, agents, selectedTaskId, selectTask, activeProjectId } = useStore();
  const [showCompleted, setShowCompleted] = useState(false);
  const [viewMode, setViewMode] = useState<"list" | "stages">("list");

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

  // 判断是否有依赖关系，用于显示 Stage 视图切换按钮
  const hasDepInfo = hasDependencies(projectTasks);

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Task Input */}
      <div className="px-4 pt-4 pb-3 flex-shrink-0">
        <TaskInput />
      </div>

      {/* 视图切换 (P1-2: 仅有依赖关系时显示) */}
      {hasDepInfo && (
        <div className="px-4 pb-2 flex items-center gap-2 flex-shrink-0">
          <button
            className={`text-[11px] px-2 py-1 rounded transition-colors ${viewMode === "list" ? "bg-indigo/20 text-indigo-light" : "text-text-disabled hover:text-text-secondary"}`}
            onClick={() => setViewMode("list")}
          >
            List
          </button>
          <button
            className={`text-[11px] px-2 py-1 rounded flex items-center gap-1 transition-colors ${viewMode === "stages" ? "bg-indigo/20 text-indigo-light" : "text-text-disabled hover:text-text-secondary"}`}
            onClick={() => setViewMode("stages")}
          >
            <Layers size={10} />
            Stages
          </button>
        </div>
      )}

      {/* Task List */}
      <div className="flex-1 overflow-y-auto px-4 pb-4">

        {/* ── Stage 视图 (P1-2) ── */}
        {viewMode === "stages" && hasDepInfo ? (
          <div>
            {/* Active tasks by stage */}
            {activeTasks.length > 0 && (() => {
              const stageGroups = groupByStage(activeTasks);
              const sortedStages = Array.from(stageGroups.entries()).sort(([a], [b]) => a - b);
              return sortedStages.map(([stageIndex, stageTasks]) => (
                <StageGroup
                  key={stageIndex}
                  stageIndex={stageIndex}
                  tasks={stageTasks}
                  allTasks={projectTasks}
                  agents={agents}
                  selectedTaskId={selectedTaskId}
                  selectTask={selectTask}
                />
              ));
            })()}

            {/* Failed tasks */}
            {failedTasks.length > 0 && (
              <div className="mb-4">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-[11px] font-semibold text-rose uppercase tracking-wider">Failed</span>
                  <span className="text-[11px] text-text-disabled bg-card border border-border px-2 py-0.5 rounded-full">{failedTasks.length}</span>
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

            {activeTasks.length === 0 && failedTasks.length === 0 && (
              <EmptyState />
            )}
          </div>
        ) : (
          /* ── 列表视图（默认） ── */
          <div>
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
              <EmptyState />
            )}
          </div>
        )}

        {/* Completed Tasks (collapsible) — both views */}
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

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="w-12 h-12 rounded-xl bg-card border border-border flex items-center justify-center mb-4">
        <span className="text-2xl">🚀</span>
      </div>
      <p className="text-[14px] font-medium text-text-secondary mb-1">No active tasks</p>
      <p className="text-[13px] text-text-disabled">
        Tell the team what to do above
      </p>
    </div>
  );
}
