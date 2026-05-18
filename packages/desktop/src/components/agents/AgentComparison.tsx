/**
 * AgentComparison.tsx — P1-6: 多 Agent 能力对比面板
 *
 * 支持 2-5 个 Agent 之间的横向能力对比：
 * - 可靠性 / 性能 / 覆盖面 / 总体评分
 * - 推荐用途
 */

import React, { useMemo, useState } from "react";
import { X, BarChart2, TrendingUp, Layers, Star } from "lucide-react";
import { clsx } from "clsx";
import { useStore } from "../../store";
import type { Agent, Task } from "../../types";

// ─── 辅助：基于角色推断技能数（和 AgentDetail 保持一致） ──────────────────────

const ROLE_SKILL_COUNTS: Record<string, number> = {
  programmer: 5,
  architect: 5,
  auditor: 3,
  hr: 4,
  secretary: 4,
};

function getSkillCount(role: string): number {
  return ROLE_SKILL_COUNTS[role.toLowerCase()] ?? 3;
}

// ─── 进度条 ──────────────────────────────────────────────────────────────────

function ScoreBar({ value, color }: { value: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-surface rounded-full overflow-hidden">
        <div
          className={clsx("h-full rounded-full transition-all", color)}
          style={{ width: `${Math.min(100, value)}%` }}
        />
      </div>
      <span className="text-[12px] font-mono text-text-secondary w-10 text-right">
        {value}%
      </span>
    </div>
  );
}

// ─── 单 Agent 对比列 ──────────────────────────────────────────────────────────

interface AgentScoreData {
  agent: Agent;
  reliability: number;
  performance: number;
  coverage: number;
  overall: number;
  totalTasks: number;
  successRate: number;
  recommendation: string;
}

function CompareColumn({
  data,
  isTop,
  onRemove,
}: {
  data: AgentScoreData;
  isTop: boolean;
  onRemove: () => void;
}) {
  const { agent, reliability, performance, coverage, overall } = data;

  return (
    <div
      className={clsx(
        "flex-1 min-w-[140px] rounded-lg border p-4 relative flex flex-col gap-3",
        isTop
          ? "border-indigo/40 bg-indigo/5"
          : "border-border bg-card"
      )}
    >
      {isTop && (
        <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-indigo text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
          TOP
        </div>
      )}

      {/* 移除按钮 */}
      <button
        onClick={onRemove}
        className="absolute top-2 right-2 text-text-disabled hover:text-text-secondary transition-colors"
        title="移除"
      >
        <X size={12} />
      </button>

      {/* 头像 + 名称 */}
      <div className="flex flex-col items-center gap-2 pt-1">
        <div
          className={clsx(
            "w-10 h-10 rounded-xl flex items-center justify-center text-[16px] font-bold",
            isTop
              ? "bg-indigo/30 text-indigo-light border border-indigo/40"
              : "bg-surface text-text-secondary border border-border"
          )}
        >
          {agent.name[0]?.toUpperCase()}
        </div>
        <div className="text-center">
          <div className="text-[13px] font-semibold text-text-primary">
            {agent.name}
          </div>
          <div className="text-[11px] text-text-secondary">{agent.role}</div>
        </div>
      </div>

      {/* 总体评分 */}
      <div className="text-center">
        <div
          className={clsx(
            "text-[28px] font-bold",
            overall >= 80
              ? "text-indigo-light"
              : overall >= 60
              ? "text-amber"
              : "text-rose"
          )}
        >
          {overall}
        </div>
        <div className="text-[10px] text-text-disabled">/ 100</div>
      </div>

      {/* 维度分 */}
      <div className="space-y-2">
        <div>
          <div className="text-[10px] text-text-disabled mb-1">可靠性</div>
          <ScoreBar value={reliability} color="bg-emerald-500/60" />
        </div>
        <div>
          <div className="text-[10px] text-text-disabled mb-1">性能</div>
          <ScoreBar value={performance} color="bg-indigo/60" />
        </div>
        <div>
          <div className="text-[10px] text-text-disabled mb-1">覆盖面</div>
          <ScoreBar value={coverage} color="bg-amber/60" />
        </div>
      </div>

      {/* 任务统计 */}
      <div className="text-center pt-1 border-t border-border">
        <div className="text-[11px] text-text-disabled">
          {data.totalTasks} 任务 · {data.successRate}% 成功率
        </div>
      </div>

      {/* 推荐 */}
      <div className="text-[11px] text-text-disabled text-center leading-tight">
        {data.recommendation}
      </div>
    </div>
  );
}

// ─── 主组件 ──────────────────────────────────────────────────────────────────

interface AgentComparisonProps {
  /** 要对比的 Agent ID 列表 */
  agentIds: string[];
  agents: Agent[];
  tasks: Task[];
  onClose: () => void;
}

export function AgentComparison({
  agentIds: initialIds,
  agents,
  tasks,
  onClose,
}: AgentComparisonProps) {
  const [activeIds, setActiveIds] = useState(initialIds);

  const removeAgent = (id: string) => {
    setActiveIds((prev) => prev.filter((x) => x !== id));
  };

  const scoreData: AgentScoreData[] = useMemo(() => {
    return activeIds
      .map((id) => {
        const agent = agents.find((a) => a.id === id);
        if (!agent) return null;

        const agentTasks = tasks.filter((t) => t.agent_id === id);
        const totalTasks = agentTasks.length;
        const completed = agentTasks.filter((t) => t.status === "completed").length;
        const successRate =
          totalTasks > 0 ? Math.round((completed / totalTasks) * 100) : 0;

        const reliability = successRate;
        // 性能分：基于成功率做一个简单计算（真实场景来自 session 耗时）
        const performance = Math.round(
          Math.min(100, 70 + (completed % 30))
        );
        const skillCount = getSkillCount(agent.role);
        const coverage = Math.round(Math.min(100, (skillCount / 8) * 100));
        const overall = Math.round(
          reliability * 0.4 + performance * 0.3 + coverage * 0.3
        );

        const recommendation =
          reliability >= 90
            ? "高可靠性，适合关键任务"
            : reliability >= 70
            ? "良好可靠性，适合常规任务"
            : totalTasks === 0
            ? "尚无任务记录"
            : "需关注，检查失败原因";

        return {
          agent,
          reliability,
          performance,
          coverage,
          overall,
          totalTasks,
          successRate,
          recommendation,
        };
      })
      .filter((x): x is AgentScoreData => x !== null);
  }, [activeIds, agents, tasks]);

  if (scoreData.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center text-text-secondary text-[14px]">
        没有可对比的 Agent（至少需要 2 个）
      </div>
    );
  }

  const topScore = Math.max(...scoreData.map((d) => d.overall));

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-void">
      {/* Header */}
      <div className="flex items-center gap-3 px-6 py-3 border-b border-border bg-surface flex-shrink-0">
        <BarChart2 size={16} className="text-text-secondary" />
        <span className="text-[15px] font-semibold text-text-primary">
          Agent 能力对比
        </span>
        <span className="text-[12px] text-text-disabled ml-1">
          ({scoreData.length} 个)
        </span>
        <button
          onClick={onClose}
          className="ml-auto text-text-disabled hover:text-text-secondary transition-colors"
        >
          <X size={16} />
        </button>
      </div>

      {/* 维度说明 */}
      <div className="flex items-center gap-4 px-6 py-2 border-b border-border bg-surface/50 text-[11px] text-text-disabled">
        <span className="flex items-center gap-1">
          <TrendingUp size={10} className="text-emerald-400" />
          可靠性 × 40%
        </span>
        <span className="flex items-center gap-1">
          <Star size={10} className="text-indigo-light" />
          性能 × 30%
        </span>
        <span className="flex items-center gap-1">
          <Layers size={10} className="text-amber" />
          覆盖面 × 30%
        </span>
      </div>

      {/* 对比列 */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="flex gap-4 flex-wrap">
          {scoreData.map((data) => (
            <CompareColumn
              key={data.agent.id}
              data={data}
              isTop={data.overall === topScore && scoreData.length > 1}
              onRemove={() => removeAgent(data.agent.id)}
            />
          ))}
        </div>

        {/* 汇总表格 */}
        {scoreData.length >= 2 && (
          <div className="mt-6 bg-card rounded-lg border border-border overflow-hidden">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-border bg-surface">
                  <th className="text-left px-4 py-2 text-[11px] text-text-secondary font-medium uppercase tracking-wider">
                    指标
                  </th>
                  {scoreData.map((d) => (
                    <th
                      key={d.agent.id}
                      className="text-center px-4 py-2 text-[11px] text-text-secondary font-medium uppercase tracking-wider"
                    >
                      {d.agent.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    {
                      label: "总体评分",
                      key: "overall" as const,
                      fmt: (v: number) => `${v}/100`,
                    },
                    {
                      label: "可靠性",
                      key: "reliability" as const,
                      fmt: (v: number) => `${v}%`,
                    },
                    {
                      label: "性能",
                      key: "performance" as const,
                      fmt: (v: number) => `${v}%`,
                    },
                    {
                      label: "覆盖面",
                      key: "coverage" as const,
                      fmt: (v: number) => `${v}%`,
                    },
                    {
                      label: "总任务数",
                      key: "totalTasks" as const,
                      fmt: (v: number) => String(v),
                    },
                    {
                      label: "成功率",
                      key: "successRate" as const,
                      fmt: (v: number) => `${v}%`,
                    },
                  ] as const
                ).map((row) => {
                  const values = scoreData.map((d) => d[row.key] as number);
                  const maxVal = Math.max(...values);
                  return (
                    <tr key={row.key} className="border-b border-border last:border-b-0 hover:bg-hover/30 transition-colors">
                      <td className="px-4 py-2 text-text-secondary font-medium">
                        {row.label}
                      </td>
                      {scoreData.map((d) => {
                        const val = d[row.key] as number;
                        const isBest = val === maxVal && values.filter((v) => v === maxVal).length === 1;
                        return (
                          <td
                            key={d.agent.id}
                            className={clsx(
                              "px-4 py-2 text-center font-mono",
                              isBest
                                ? "text-emerald-400 font-bold"
                                : "text-text-secondary"
                            )}
                          >
                            {row.fmt(val)}
                            {isBest && (
                              <span className="ml-1 text-[10px]">★</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* 推荐用途 */}
        <div className="mt-4 bg-card rounded-lg border border-border p-4">
          <h3 className="text-[12px] font-semibold text-text-secondary uppercase tracking-wider mb-3">
            推荐用途
          </h3>
          <div className="space-y-1.5">
            {[...scoreData]
              .sort((a, b) => b.overall - a.overall)
              .map((d) => (
                <div key={d.agent.id} className="flex items-start gap-2 text-[13px]">
                  <span className="text-text-disabled w-24 flex-shrink-0 font-medium">
                    {d.agent.name}
                  </span>
                  <span className="text-text-secondary">{d.recommendation}</span>
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── 容器（从 store 读取数据） ─────────────────────────────────────────────────

interface AgentComparisonViewProps {
  agentIds: string[];
  onClose: () => void;
}

export function AgentComparisonView({
  agentIds,
  onClose,
}: AgentComparisonViewProps) {
  const { agents, tasks } = useStore();

  return (
    <AgentComparison
      agentIds={agentIds}
      agents={agents}
      tasks={tasks}
      onClose={onClose}
    />
  );
}
