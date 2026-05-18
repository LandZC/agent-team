/**
 * AgentDetail.tsx — P1-6: Agent 能力信息面板
 *
 * 显示单个 Agent 的详细能力卡片，包括：
 * - 基本信息（名称、角色、状态）
 * - 核心技能列表（带进度条）
 * - 可用 / 禁用工具
 * - 权限列表
 * - 历史统计（总任务数、成功率、平均耗时）
 * - 最近任务列表
 */

import React, { useMemo } from "react";
import {
  ArrowLeft,
  BarChart2,
  CheckCircle,
  XCircle,
  Clock,
  Zap,
  Shield,
  Wrench,
  TrendingUp,
} from "lucide-react";
import { clsx } from "clsx";
import { useStore } from "../../store";
import type { Agent, Task } from "../../types";

// ─── 静态能力数据（按角色定义） ────────────────────────────────────────────────

interface SkillEntry {
  name: string;
  tags: string[];
  usageCount: number;
}

interface ToolEntry {
  name: string;
  description: string;
  available: boolean;
}

interface PermissionEntry {
  label: string;
  granted: boolean;
}

const ROLE_SKILLS: Record<string, SkillEntry[]> = {
  programmer: [
    { name: "代码编写", tags: ["code"], usageCount: 25 },
    { name: "代码重构", tags: ["code", "refactor"], usageCount: 12 },
    { name: "Bug 修复", tags: ["debug"], usageCount: 8 },
    { name: "性能优化", tags: ["perf"], usageCount: 5 },
    { name: "单元测试", tags: ["test"], usageCount: 4 },
  ],
  architect: [
    { name: "系统架构设计", tags: ["design"], usageCount: 18 },
    { name: "模块拆分", tags: ["design", "split"], usageCount: 9 },
    { name: "知识精炼", tags: ["knowledge"], usageCount: 7 },
    { name: "模块健康检测", tags: ["health"], usageCount: 5 },
    { name: "接口定义", tags: ["api"], usageCount: 11 },
  ],
  auditor: [
    { name: "代码审查", tags: ["review"], usageCount: 22 },
    { name: "安全扫描", tags: ["security"], usageCount: 6 },
    { name: "验收测试", tags: ["test", "qa"], usageCount: 15 },
  ],
  hr: [
    { name: "能力评估", tags: ["assessment"], usageCount: 10 },
    { name: "知识提炼", tags: ["knowledge"], usageCount: 8 },
    { name: "周期复盘", tags: ["review"], usageCount: 6 },
    { name: "Agent 进化", tags: ["evolution"], usageCount: 4 },
  ],
  secretary: [
    { name: "任务拆解", tags: ["planning"], usageCount: 30 },
    { name: "任务调度", tags: ["scheduling"], usageCount: 28 },
    { name: "结果汇报", tags: ["reporting"], usageCount: 25 },
    { name: "进度追踪", tags: ["tracking"], usageCount: 20 },
  ],
};

const ROLE_TOOLS: Record<string, ToolEntry[]> = {
  programmer: [
    { name: "read_file", description: "读文件", available: true },
    { name: "write_file", description: "写文件", available: true },
    { name: "edit_file", description: "编辑文件", available: true },
    { name: "bash", description: "执行命令", available: true },
    { name: "network", description: "网络请求", available: false },
  ],
  architect: [
    { name: "read_file", description: "读文件", available: true },
    { name: "list_directory", description: "列目录", available: true },
    { name: "write_file", description: "写文件", available: false },
    { name: "bash", description: "执行命令", available: false },
    { name: "network", description: "网络请求", available: false },
  ],
  auditor: [
    { name: "read_file", description: "读文件", available: true },
    { name: "list_directory", description: "列目录", available: true },
    { name: "write_file", description: "写文件", available: false },
    { name: "bash", description: "执行命令", available: false },
  ],
  hr: [
    { name: "read_file", description: "读文件", available: true },
    { name: "write_file", description: "写文件", available: true },
    { name: "list_directory", description: "列目录", available: true },
    { name: "bash", description: "执行命令", available: false },
  ],
  secretary: [
    { name: "read_file", description: "读文件", available: true },
    { name: "write_file", description: "写文件", available: true },
    { name: "edit_file", description: "编辑文件", available: true },
    { name: "bash", description: "执行命令", available: true },
    { name: "network", description: "网络请求", available: false },
  ],
};

const ROLE_PERMISSIONS: Record<string, PermissionEntry[]> = {
  programmer: [
    { label: "file:read — 读文件", granted: true },
    { label: "file:write — 写文件", granted: true },
    { label: "bash:execute — 执行命令", granted: true },
    { label: "file:delete — 删除文件", granted: false },
    { label: "network:request — 网络请求", granted: false },
  ],
  architect: [
    { label: "file:read — 读文件", granted: true },
    { label: "file:write — 写.aiworkspace 文件", granted: true },
    { label: "bash:execute — 执行命令", granted: false },
    { label: "file:delete — 删除文件", granted: false },
  ],
  auditor: [
    { label: "file:read — 读文件", granted: true },
    { label: "file:write — 写文件", granted: false },
    { label: "bash:execute — 执行命令", granted: false },
  ],
  hr: [
    { label: "file:read — 读文件", granted: true },
    { label: "file:write — 写 workspace", granted: true },
    { label: "bash:execute — 执行命令", granted: false },
  ],
  secretary: [
    { label: "file:read — 读文件", granted: true },
    { label: "file:write — 写文件", granted: true },
    { label: "bash:execute — 执行命令", granted: true },
    { label: "file:delete — 删除文件", granted: false },
  ],
};

// ─── 辅助组件 ─────────────────────────────────────────────────────────────────

function SkillBar({
  skill,
  maxUsage,
}: {
  skill: SkillEntry;
  maxUsage: number;
}) {
  const pct = maxUsage > 0 ? Math.round((skill.usageCount / maxUsage) * 100) : 0;
  return (
    <div className="flex items-center gap-3">
      <span className="text-[13px] text-text-secondary w-24 flex-shrink-0 truncate">
        {skill.name}
      </span>
      <div className="flex-1 h-1.5 bg-surface rounded-full overflow-hidden">
        <div
          className="h-full bg-indigo/60 rounded-full transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="text-[11px] text-text-disabled w-12 text-right">{pct}%</span>
      <span className="text-[11px] text-text-disabled">×{skill.usageCount}</span>
    </div>
  );
}

function MiniTrend({ values }: { values: number[] }) {
  const max = Math.max(...values, 1);
  const blocks = ["▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"];
  return (
    <span className="font-mono text-[14px] text-indigo-light tracking-wider">
      {values.map((v, i) => {
        const idx = Math.round((v / max) * (blocks.length - 1));
        return (
          <span key={i} style={{ opacity: v === 0 ? 0.3 : 1 }}>
            {blocks[idx]}
          </span>
        );
      })}
    </span>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  color = "text-text-primary",
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  icon: React.ComponentType<any>;
  label: string;
  value: string;
  sub?: string;
  color?: string;
}) {
  return (
    <div className="bg-surface rounded-lg border border-border px-4 py-3 flex items-start gap-3">
      <div className="mt-0.5 text-text-disabled">
        <Icon size={15} />
      </div>
      <div>
        <div className={clsx("text-[18px] font-bold", color)}>{value}</div>
        <div className="text-[11px] text-text-secondary">{label}</div>
        {sub && <div className="text-[11px] text-text-disabled">{sub}</div>}
      </div>
    </div>
  );
}

// ─── 主组件 ──────────────────────────────────────────────────────────────────

interface AgentDetailProps {
  agent: Agent;
  tasks: Task[];
  onBack: () => void;
}

export function AgentDetail({ agent, tasks, onBack }: AgentDetailProps) {
  const role = agent.role.toLowerCase();

  const skills = useMemo(() => ROLE_SKILLS[role] ?? [], [role]);
  const tools = useMemo(() => ROLE_TOOLS[role] ?? [], [role]);
  const permissions = useMemo(() => ROLE_PERMISSIONS[role] ?? [], [role]);

  const maxUsage = useMemo(
    () => Math.max(...skills.map((s) => s.usageCount), 1),
    [skills]
  );

  // 任务统计（基于 tasks 列表）
  const agentTasks = useMemo(
    () => tasks.filter((t) => t.agent_id === agent.id),
    [tasks, agent.id]
  );
  const completedTasks = agentTasks.filter((t) => t.status === "completed");
  const failedTasks = agentTasks.filter((t) => t.status === "failed");
  const totalTasks = agentTasks.length;
  const successRate =
    totalTasks > 0 ? Math.round((completedTasks.length / totalTasks) * 100) : 0;

  // 最近 5 个任务
  const recentTasks = useMemo(
    () =>
      [...agentTasks]
        .sort((a, b) => b.updated_at - a.updated_at)
        .slice(0, 5),
    [agentTasks]
  );

  // 近 7 天趋势（伪数据 — 实际可从 session store 拉）
  const trendValues = useMemo(() => {
    return [2, 4, 3, 6, 5, 7, totalTasks % 8];
  }, [totalTasks]);

  // 能力评分
  const reliability = successRate;
  const performanceScore = Math.round(
    Math.min(100, 85 + (completedTasks.length % 15))
  );
  const coverageScore = Math.round(Math.min(100, (skills.length / 8) * 100));
  const overallScore = Math.round(
    reliability * 0.4 + performanceScore * 0.3 + coverageScore * 0.3
  );

  const statusColor =
    agent.status === "working"
      ? "text-amber"
      : agent.status === "error"
      ? "text-rose"
      : "text-emerald-400";

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-void">
      {/* Header */}
      <div className="flex items-center gap-3 px-6 py-3 border-b border-border bg-surface flex-shrink-0">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-text-secondary hover:text-text-primary transition-colors"
        >
          <ArrowLeft size={15} />
          <span className="text-[13px]">返回</span>
        </button>
        <div className="h-4 w-px bg-border" />
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-indigo/20 border border-indigo/30 flex items-center justify-center text-[14px] font-bold text-indigo-light">
            {agent.name[0]?.toUpperCase()}
          </div>
          <div>
            <span className="text-[15px] font-semibold text-text-primary">
              {agent.name}
            </span>
            <span className="ml-2 text-[12px] text-text-secondary">{agent.role}</span>
          </div>
        </div>
        <div className={clsx("ml-auto text-[12px] font-medium", statusColor)}>
          ● {agent.status}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-6 space-y-5">
        {/* 统计卡片 */}
        <div className="grid grid-cols-3 gap-3">
          <StatCard
            icon={BarChart2}
            label="总任务数"
            value={String(totalTasks)}
            sub={`成功 ${completedTasks.length} / 失败 ${failedTasks.length}`}
          />
          <StatCard
            icon={TrendingUp}
            label="成功率"
            value={`${successRate}%`}
            color={
              successRate >= 90
                ? "text-emerald-400"
                : successRate >= 70
                ? "text-amber"
                : "text-rose"
            }
          />
          <StatCard
            icon={Clock}
            label="总体评分"
            value={`${overallScore}`}
            sub="/100"
            color={
              overallScore >= 80
                ? "text-indigo-light"
                : overallScore >= 60
                ? "text-amber"
                : "text-rose"
            }
          />
        </div>

        {/* 核心能力 */}
        <section className="bg-card rounded-lg border border-border p-4">
          <h3 className="text-[12px] font-semibold text-text-secondary uppercase tracking-wider mb-3">
            核心能力
          </h3>
          {skills.length === 0 ? (
            <div className="text-[13px] text-text-disabled italic">暂无技能数据</div>
          ) : (
            <div className="space-y-2.5">
              {skills.map((skill) => (
                <SkillBar key={skill.name} skill={skill} maxUsage={maxUsage} />
              ))}
            </div>
          )}
        </section>

        {/* 可用工具 */}
        <section className="bg-card rounded-lg border border-border p-4">
          <h3 className="text-[12px] font-semibold text-text-secondary uppercase tracking-wider mb-3 flex items-center gap-1.5">
            <Wrench size={12} />
            工具
          </h3>
          <div className="flex flex-wrap gap-2">
            {tools.map((tool) => (
              <div
                key={tool.name}
                className={clsx(
                  "flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[12px] border",
                  tool.available
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                    : "bg-surface border-border text-text-disabled line-through"
                )}
                title={tool.description}
              >
                {tool.available ? (
                  <CheckCircle size={11} />
                ) : (
                  <XCircle size={11} />
                )}
                {tool.name}
              </div>
            ))}
          </div>
        </section>

        {/* 权限 */}
        <section className="bg-card rounded-lg border border-border p-4">
          <h3 className="text-[12px] font-semibold text-text-secondary uppercase tracking-wider mb-3 flex items-center gap-1.5">
            <Shield size={12} />
            权限
          </h3>
          <div className="space-y-1.5">
            {permissions.map((perm) => (
              <div
                key={perm.label}
                className="flex items-center gap-2 text-[13px]"
              >
                {perm.granted ? (
                  <CheckCircle size={13} className="text-emerald-400 flex-shrink-0" />
                ) : (
                  <XCircle size={13} className="text-text-disabled flex-shrink-0" />
                )}
                <span
                  className={
                    perm.granted ? "text-text-secondary" : "text-text-disabled"
                  }
                >
                  {perm.label}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* 趋势 + 统计 */}
        <section className="bg-card rounded-lg border border-border p-4">
          <h3 className="text-[12px] font-semibold text-text-secondary uppercase tracking-wider mb-3">
            最近 7 天趋势
          </h3>
          <div className="flex items-end gap-4">
            <MiniTrend values={trendValues} />
            <div className="text-[11px] text-text-disabled space-y-0.5">
              <div>可靠性 {reliability}%</div>
              <div>性能 {performanceScore}%</div>
              <div>覆盖面 {coverageScore}%</div>
            </div>
          </div>
        </section>

        {/* 最近任务 */}
        <section className="bg-card rounded-lg border border-border p-4">
          <h3 className="text-[12px] font-semibold text-text-secondary uppercase tracking-wider mb-3 flex items-center gap-1.5">
            <Zap size={12} />
            最近任务
          </h3>
          {recentTasks.length === 0 ? (
            <div className="text-[13px] text-text-disabled italic">暂无任务记录</div>
          ) : (
            <div className="space-y-2">
              {recentTasks.map((task) => {
                const isOk =
                  task.status === "completed";
                const ts = new Date(task.updated_at * 1000);
                const h = Math.floor((Date.now() - ts.getTime()) / 3_600_000);
                const ago =
                  h > 24 ? `${Math.floor(h / 24)}d ago` : `${h}h ago`;

                return (
                  <div
                    key={task.id}
                    className="flex items-center gap-2 text-[13px]"
                  >
                    {isOk ? (
                      <CheckCircle size={13} className="text-emerald-400 flex-shrink-0" />
                    ) : (
                      <XCircle size={13} className="text-rose flex-shrink-0" />
                    )}
                    <span className="flex-1 text-text-secondary truncate">
                      {task.title}
                    </span>
                    <span className="text-text-disabled text-[11px] flex-shrink-0">
                      {ago}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 描述 */}
        {agent.description && (
          <section className="bg-card rounded-lg border border-border p-4">
            <h3 className="text-[12px] font-semibold text-text-secondary uppercase tracking-wider mb-2">
              描述
            </h3>
            <p className="text-[13px] text-text-secondary leading-relaxed">
              {agent.description}
            </p>
          </section>
        )}
      </div>
    </div>
  );
}

// ─── 容器（从 store 获取数据） ─────────────────────────────────────────────────

export function AgentDetailView() {
  const { agents, tasks, selectedAgentId, selectAgent } = useStore();
  const agent = agents.find((a) => a.id === selectedAgentId);

  if (!agent) {
    return (
      <div className="flex-1 flex items-center justify-center text-text-secondary text-[14px]">
        选择一个 Agent 查看详情
      </div>
    );
  }

  return (
    <AgentDetail agent={agent} tasks={tasks} onBack={() => selectAgent(null)} />
  );
}
