/**
 * TaskResult 组件 — 任务执行结果详情面板
 *
 * P1-7: 任务结果展示和导出
 *
 * 展示：
 * - 任务基本信息（状态、耗时、时间）
 * - 执行步骤（从 task.logs 解析）
 * - 输出详情（task.description 和 task.logs）
 * - 多格式导出
 * - 复制到剪贴板
 */

import React, { useState, useCallback } from "react";
import {
  CheckCircle,
  XCircle,
  Clock,
  ChevronDown,
  ChevronRight,
  Download,
  Copy,
  ArrowLeft,
  Activity,
  FileText,
  BarChart2,
} from "lucide-react";
import { clsx } from "clsx";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import type { Task } from "../../types";

// ─── 类型 ─────────────────────────────────────────────────────────────────────

interface TaskResultProps {
  task: Task;
  onBack?: () => void;
}

// 解析步骤的简单数据结构
interface ParsedStep {
  sequence: number;
  action: string;
  status: "success" | "failed" | "running";
  timestamp?: string;
  detail?: string;
}

// ─── 辅助函数 ─────────────────────────────────────────────────────────────────

function formatDuration(createdAt: number, updatedAt: number): string {
  const ms = (updatedAt - createdAt) * 1000;
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  return `${minutes}m ${seconds}s`;
}

function formatDateTime(ts: number): string {
  return new Date(ts * 1000).toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/**
 * 将 task.logs 解析为步骤列表
 * 日志格式（推断）：
 *   - "✓ action"  => success
 *   - "✗ action"  => failed
 *   - "▶ action"  => running
 *   - 其他       => info
 */
function parseStepsFromLogs(logs: string[]): ParsedStep[] {
  if (logs.length === 0) return [];

  return logs.map((log, idx) => {
    let status: ParsedStep["status"] = "success";
    let action = log;
    let timestamp: string | undefined;

    // 提取时间戳（如果有）
    const timeMatch = log.match(/^(\d{2}:\d{2}:\d{2})\s+/);
    if (timeMatch) {
      timestamp = timeMatch[1];
      action = log.slice(timeMatch[0].length);
    }

    // 判断状态
    if (action.includes("❌") || action.includes("✗") || action.includes("failed") || action.includes("失败")) {
      status = "failed";
    } else if (action.includes("⏳") || action.includes("▶") || action.includes("running") || action.includes("进行")) {
      status = "running";
    } else {
      status = "success";
    }

    // 去掉状态图标前缀
    action = action.replace(/^[✅✓❌✗⏳▶⚠️📝🤖]\s*/, "").trim();

    return {
      sequence: idx + 1,
      action,
      status,
      timestamp,
    };
  });
}

// ─── 导出功能 ─────────────────────────────────────────────────────────────────

/**
 * 生成 Markdown 格式报告
 */
function generateMarkdown(task: Task): string {
  const lines: string[] = [
    `# 任务执行报告`,
    ``,
    `## 任务信息`,
    ``,
    `- **任务 ID**: \`${task.id}\``,
    `- **标题**: ${task.title}`,
    `- **状态**: ${task.status}`,
    `- **优先级**: ${task.priority}`,
    `- **创建时间**: ${formatDateTime(task.created_at)}`,
    `- **更新时间**: ${formatDateTime(task.updated_at)}`,
    `- **执行耗时**: ${formatDuration(task.created_at, task.updated_at)}`,
    ``,
  ];

  if (task.model) {
    lines.push(`- **使用模型**: \`${task.model}\``);
    lines.push(``);
  }

  lines.push(`## 任务描述`, ``);
  lines.push(task.description);
  lines.push(``);

  if (task.logs && task.logs.length > 0) {
    lines.push(`## 执行过程`, ``);
    const steps = parseStepsFromLogs(task.logs);
    steps.forEach((step) => {
      const icon = step.status === "success" ? "✓" : step.status === "failed" ? "✗" : "▶";
      const timePrefix = step.timestamp ? `[${step.timestamp}] ` : "";
      lines.push(`${step.sequence}. ${icon} ${timePrefix}${step.action}`);
    });
    lines.push(``);

    lines.push(`## 执行日志`, ``, "```");
    task.logs.forEach((log) => lines.push(log));
    lines.push("```", ``);
  }

  lines.push(
    `## 结论`,
    ``,
    task.status === "completed"
      ? `任务成功完成，总耗时 ${formatDuration(task.created_at, task.updated_at)}。`
      : `任务执行${task.status === "failed" ? "失败" : "已取消"}。`,
    ``
  );

  return lines.join("\n");
}

/**
 * 生成 JSON 格式报告
 */
function generateJSON(task: Task): string {
  const report = {
    taskId: task.id,
    title: task.title,
    status: task.status,
    priority: task.priority,
    model: task.model,
    agentId: task.agent_id,
    createdAt: task.created_at,
    updatedAt: task.updated_at,
    durationMs: (task.updated_at - task.created_at) * 1000,
    description: task.description,
    logs: task.logs,
    steps: parseStepsFromLogs(task.logs),
  };
  return JSON.stringify(report, null, 2);
}

/**
 * 生成 HTML 格式报告
 */
function generateHTML(task: Task): string {
  const statusColor =
    task.status === "completed"
      ? "#10b981"
      : task.status === "failed"
      ? "#ef4444"
      : "#f59e0b";

  const steps = parseStepsFromLogs(task.logs);

  const stepsHTML = steps
    .map(
      (step) => `
    <div class="step ${step.status}">
      <span class="step-num">${step.sequence}</span>
      <span class="step-icon">${step.status === "success" ? "✓" : step.status === "failed" ? "✗" : "▶"}</span>
      <span class="step-action">${step.action}</span>
      ${step.timestamp ? `<span class="step-time">${step.timestamp}</span>` : ""}
    </div>`
    )
    .join("\n");

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <title>任务报告 — ${task.title}</title>
  <style>
    body { font-family: -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; padding: 2rem; }
    h1, h2 { color: #f8fafc; }
    .header { background: #1e293b; border-radius: 12px; padding: 1.5rem; margin-bottom: 2rem; }
    .status { display: inline-block; padding: 0.25rem 0.75rem; border-radius: 9999px; background: ${statusColor}22; color: ${statusColor}; font-weight: 600; }
    .meta { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 1rem; margin-top: 1rem; }
    .meta-item { background: #0f172a; border-radius: 8px; padding: 0.75rem; }
    .meta-label { font-size: 0.75rem; color: #64748b; text-transform: uppercase; }
    .meta-value { font-size: 0.95rem; color: #e2e8f0; font-weight: 500; margin-top: 0.25rem; }
    .step { display: flex; align-items: center; gap: 0.75rem; padding: 0.625rem 0.75rem; border-radius: 6px; margin-bottom: 0.375rem; background: #1e293b; }
    .step.failed { background: #2d1515; }
    .step-num { color: #64748b; font-size: 0.8rem; min-width: 1.5rem; }
    .step-icon.success { color: #10b981; } .step-icon.failed { color: #ef4444; } .step-icon.running { color: #f59e0b; }
    .step-action { flex: 1; font-size: 0.875rem; }
    .step-time { color: #64748b; font-size: 0.75rem; }
    pre { background: #1e293b; padding: 1rem; border-radius: 8px; overflow-x: auto; font-size: 0.85rem; color: #94a3b8; }
    code { background: #0f172a; padding: 0.125rem 0.375rem; border-radius: 4px; color: #7dd3fc; }
  </style>
</head>
<body>
  <h1>📋 任务执行报告</h1>
  <div class="header">
    <div class="status">${task.status === "completed" ? "✅" : task.status === "failed" ? "❌" : "⏳"} ${task.status}</div>
    <div class="meta">
      <div class="meta-item"><div class="meta-label">任务 ID</div><div class="meta-value"><code>${task.id.slice(0, 8)}</code></div></div>
      <div class="meta-item"><div class="meta-label">标题</div><div class="meta-value">${task.title}</div></div>
      <div class="meta-item"><div class="meta-label">创建时间</div><div class="meta-value">${formatDateTime(task.created_at)}</div></div>
      <div class="meta-item"><div class="meta-label">总耗时</div><div class="meta-value">${formatDuration(task.created_at, task.updated_at)}</div></div>
      ${task.model ? `<div class="meta-item"><div class="meta-label">模型</div><div class="meta-value"><code>${task.model.split("/").pop()}</code></div></div>` : ""}
    </div>
  </div>

  <h2>描述</h2>
  <p>${task.description}</p>

  ${steps.length > 0 ? `<h2>执行过程</h2><div class="steps">${stepsHTML}</div>` : ""}

  ${task.logs.length > 0 ? `<h2>执行日志</h2><pre>${task.logs.join("\n")}</pre>` : ""}

  <footer style="margin-top:3rem;padding-top:1rem;border-top:1px solid #1e293b;color:#475569;font-size:0.8rem;">
    Generated by agentic-os Desktop · ${new Date().toISOString()}
  </footer>
</body>
</html>`;
}

/**
 * 触发浏览器文件下载
 */
function downloadFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── 步骤组件 ─────────────────────────────────────────────────────────────────

function StepItem({ step }: { step: ParsedStep }) {
  const [expanded, setExpanded] = useState(false);

  const statusIcon =
    step.status === "success" ? (
      <CheckCircle size={13} className="text-emerald" />
    ) : step.status === "failed" ? (
      <XCircle size={13} className="text-rose" />
    ) : (
      <Activity size={13} className="text-amber animate-pulse" />
    );

  return (
    <div className="mb-1">
      <button
        className={clsx(
          "w-full flex items-center gap-2 px-3 py-2 rounded-md text-left transition-colors",
          step.status === "failed"
            ? "bg-rose/5 hover:bg-rose/10"
            : "bg-card hover:bg-hover"
        )}
        onClick={() => step.detail && setExpanded(!expanded)}
      >
        <span className="text-[12px] text-text-disabled w-5 text-right flex-shrink-0">
          {step.sequence}
        </span>
        {statusIcon}
        <span className="flex-1 text-[13px] text-text-primary truncate">{step.action}</span>
        {step.timestamp && (
          <span className="text-[11px] text-text-disabled flex-shrink-0">{step.timestamp}</span>
        )}
        {step.detail && (
          expanded ? <ChevronDown size={12} className="text-text-disabled" /> : <ChevronRight size={12} className="text-text-disabled" />
        )}
      </button>
      {expanded && step.detail && (
        <div className="ml-7 px-3 py-2 bg-surface rounded-md mt-1 text-[12px] text-text-secondary font-mono">
          {step.detail}
        </div>
      )}
    </div>
  );
}

// ─── 主组件 ───────────────────────────────────────────────────────────────────

export function TaskResult({ task, onBack }: TaskResultProps) {
  const [activeTab, setActiveTab] = useState<"steps" | "output" | "metrics">("steps");
  const [copied, setCopied] = useState(false);

  const steps = parseStepsFromLogs(task.logs);
  const successCount = steps.filter((s) => s.status === "success").length;
  const failedCount = steps.filter((s) => s.status === "failed").length;
  const durationLabel = formatDuration(task.created_at, task.updated_at);
  const startDate = formatDateTime(task.created_at);

  const isCompleted = task.status === "completed";
  const isFailed = task.status === "failed";

  // ─── 导出处理器 ──────────────────────────────────────────────────────────

  const handleExport = useCallback(
    (format: "md" | "json" | "html" | "txt") => {
      const shortId = task.id.slice(0, 8);
      const ts = new Date(task.created_at * 1000).toISOString().slice(0, 10);

      if (format === "md") {
        downloadFile(
          generateMarkdown(task),
          `task-${shortId}-${ts}.md`,
          "text/markdown"
        );
      } else if (format === "json") {
        downloadFile(
          generateJSON(task),
          `task-${shortId}-${ts}.json`,
          "application/json"
        );
      } else if (format === "html") {
        downloadFile(
          generateHTML(task),
          `task-${shortId}-${ts}.html`,
          "text/html"
        );
      } else if (format === "txt") {
        const lines = [
          `任务执行报告`,
          `${"─".repeat(50)}`,
          `任务 ID: ${task.id}`,
          `标题: ${task.title}`,
          `状态: ${task.status}`,
          `耗时: ${durationLabel}`,
          `时间: ${startDate}`,
          `${"─".repeat(50)}`,
          ``,
          `描述：`,
          task.description,
          ``,
          ...(task.logs.length > 0 ? [`执行日志：`, ...task.logs, ``] : []),
        ];
        downloadFile(lines.join("\n"), `task-${shortId}-${ts}.txt`, "text/plain");
      }
    },
    [task, durationLabel, startDate]
  );

  // ─── 复制处理器 ──────────────────────────────────────────────────────────

  const handleCopy = useCallback(async () => {
    const content = generateMarkdown(task);
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback: 无剪贴板权限
      console.warn("Clipboard not available");
    }
  }, [task]);

  // ─── 渲染 ─────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full bg-bg overflow-hidden">
      {/* 顶部 Header */}
      <div className="flex-shrink-0 px-4 py-3 border-b border-border bg-card">
        <div className="flex items-center gap-3 mb-3">
          {onBack && (
            <button
              className="text-text-disabled hover:text-text-secondary transition-colors"
              onClick={onBack}
              title="返回"
            >
              <ArrowLeft size={16} />
            </button>
          )}
          <div className="flex-1 min-w-0">
            <h2 className="text-[14px] font-semibold text-text-primary truncate">
              {task.title}
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            {isCompleted && <Badge variant="success">完成</Badge>}
            {isFailed && <Badge variant="error">失败</Badge>}
            {!isCompleted && !isFailed && (
              <Badge variant="warning">{task.status}</Badge>
            )}
          </div>
        </div>

        {/* 元数据行 */}
        <div className="flex items-center gap-4 text-[12px] text-text-secondary mb-3">
          <div className="flex items-center gap-1">
            <Clock size={11} />
            <span>{startDate}</span>
          </div>
          <span className="text-text-disabled">·</span>
          <span>{durationLabel}</span>
          {task.model && (
            <>
              <span className="text-text-disabled">·</span>
              <code className="text-[11px] px-1.5 py-0.5 bg-surface border border-border rounded text-text-disabled">
                {task.model.split("/").pop()}
              </code>
            </>
          )}
        </div>

        {/* 操作按钮 */}
        <div className="flex items-center gap-2">
          {/* 复制 */}
          <button
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] text-text-secondary border border-border rounded-md hover:bg-hover transition-colors"
            onClick={handleCopy}
            title="复制为 Markdown"
          >
            <Copy size={12} />
            {copied ? "已复制 ✓" : "复制"}
          </button>

          {/* 导出菜单 */}
          <ExportMenu onExport={handleExport} />
        </div>
      </div>

      {/* Tab 切换 */}
      <div className="flex-shrink-0 flex items-center gap-1 px-4 py-2 border-b border-border bg-card">
        <TabButton
          icon={<Activity size={11} />}
          label="执行步骤"
          count={steps.length}
          active={activeTab === "steps"}
          onClick={() => setActiveTab("steps")}
        />
        <TabButton
          icon={<FileText size={11} />}
          label="输出"
          active={activeTab === "output"}
          onClick={() => setActiveTab("output")}
        />
        <TabButton
          icon={<BarChart2 size={11} />}
          label="指标"
          active={activeTab === "metrics"}
          onClick={() => setActiveTab("metrics")}
        />
      </div>

      {/* 内容区 */}
      <div className="flex-1 overflow-y-auto px-4 py-3">
        {/* ── 执行步骤 Tab ── */}
        {activeTab === "steps" && (
          <div>
            {steps.length > 0 ? (
              <>
                {/* 步骤摘要 */}
                <div className="flex items-center gap-4 mb-3 text-[12px]">
                  <span className="text-emerald">{successCount} 成功</span>
                  {failedCount > 0 && (
                    <span className="text-rose">{failedCount} 失败</span>
                  )}
                  <span className="text-text-disabled">共 {steps.length} 步</span>
                </div>
                {/* 步骤列表 */}
                {steps.map((step) => (
                  <StepItem key={step.sequence} step={step} />
                ))}
              </>
            ) : (
              <div className="text-center py-8 text-text-disabled text-[13px]">
                暂无执行步骤记录
              </div>
            )}
          </div>
        )}

        {/* ── 输出 Tab ── */}
        {activeTab === "output" && (
          <div>
            {/* 描述 */}
            <div className="mb-4">
              <h3 className="text-[11px] font-semibold text-text-disabled uppercase tracking-wider mb-2">
                任务描述
              </h3>
              <div className="bg-card border border-border rounded-md p-3 text-[13px] text-text-secondary leading-relaxed">
                {task.description || "（无描述）"}
              </div>
            </div>

            {/* 日志输出 */}
            {task.logs.length > 0 && (
              <div>
                <h3 className="text-[11px] font-semibold text-text-disabled uppercase tracking-wider mb-2">
                  执行日志
                </h3>
                <div className="bg-card border border-border rounded-md p-3 font-mono text-[12px] text-text-secondary leading-relaxed max-h-64 overflow-y-auto">
                  {task.logs.map((log, idx) => (
                    <div key={idx} className="py-0.5">
                      {log}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {task.logs.length === 0 && !task.description && (
              <div className="text-center py-8 text-text-disabled text-[13px]">
                暂无输出内容
              </div>
            )}
          </div>
        )}

        {/* ── 指标 Tab ── */}
        {activeTab === "metrics" && (
          <div>
            <div className="grid grid-cols-2 gap-2 mb-4">
              <MetricCard label="总步骤数" value={String(steps.length)} />
              <MetricCard label="成功步骤" value={String(successCount)} variant="success" />
              {failedCount > 0 && (
                <MetricCard label="失败步骤" value={String(failedCount)} variant="error" />
              )}
              <MetricCard label="执行耗时" value={durationLabel} />
              <MetricCard
                label="成功率"
                value={steps.length > 0 ? `${Math.round((successCount / steps.length) * 100)}%` : "N/A"}
                variant={steps.length > 0 && successCount === steps.length ? "success" : "neutral"}
              />
              {task.model && (
                <MetricCard
                  label="使用模型"
                  value={task.model.split("/").pop() ?? task.model}
                />
              )}
            </div>

            {/* 状态分布 */}
            {steps.length > 0 && (
              <div className="mt-4">
                <h3 className="text-[11px] font-semibold text-text-disabled uppercase tracking-wider mb-2">
                  步骤状态分布
                </h3>
                <div className="h-3 rounded-full overflow-hidden bg-surface flex">
                  {successCount > 0 && (
                    <div
                      className="bg-emerald transition-all"
                      style={{ width: `${(successCount / steps.length) * 100}%` }}
                    />
                  )}
                  {failedCount > 0 && (
                    <div
                      className="bg-rose transition-all"
                      style={{ width: `${(failedCount / steps.length) * 100}%` }}
                    />
                  )}
                </div>
                <div className="flex items-center gap-4 mt-1.5 text-[11px] text-text-disabled">
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald inline-block" />
                    成功 {successCount}
                  </span>
                  {failedCount > 0 && (
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-rose inline-block" />
                      失败 {failedCount}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── 子组件 ───────────────────────────────────────────────────────────────────

function TabButton({
  icon,
  label,
  count,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  count?: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className={clsx(
        "flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] transition-colors",
        active
          ? "bg-indigo/20 text-indigo-light"
          : "text-text-disabled hover:text-text-secondary"
      )}
      onClick={onClick}
    >
      {icon}
      {label}
      {count !== undefined && (
        <span
          className={clsx(
            "px-1 py-0.5 rounded-full text-[10px]",
            active ? "bg-indigo/30 text-indigo-light" : "bg-card text-text-disabled"
          )}
        >
          {count}
        </span>
      )}
    </button>
  );
}

function MetricCard({
  label,
  value,
  variant = "neutral",
}: {
  label: string;
  value: string;
  variant?: "neutral" | "success" | "error";
}) {
  const valueColor =
    variant === "success"
      ? "text-emerald"
      : variant === "error"
      ? "text-rose"
      : "text-text-primary";

  return (
    <div className="bg-card border border-border rounded-md px-3 py-2.5">
      <div className="text-[10px] text-text-disabled uppercase tracking-wider mb-1">{label}</div>
      <div className={clsx("text-[15px] font-semibold", valueColor)}>{value}</div>
    </div>
  );
}

function ExportMenu({
  onExport,
}: {
  onExport: (format: "md" | "json" | "html" | "txt") => void;
}) {
  const [open, setOpen] = useState(false);

  const formats: Array<{ key: "md" | "json" | "html" | "txt"; label: string }> = [
    { key: "md", label: "Markdown" },
    { key: "json", label: "JSON" },
    { key: "html", label: "HTML 报告" },
    { key: "txt", label: "纯文本" },
  ];

  return (
    <div className="relative">
      <button
        className="flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] text-text-secondary border border-border rounded-md hover:bg-hover transition-colors"
        onClick={() => setOpen(!open)}
      >
        <Download size={12} />
        导出
        <ChevronDown size={10} />
      </button>

      {open && (
        <div
          className="absolute right-0 top-full mt-1 z-50 bg-card border border-border rounded-lg shadow-xl py-1 min-w-[130px] animate-slide-up"
          onMouseLeave={() => setOpen(false)}
        >
          {formats.map((fmt) => (
            <button
              key={fmt.key}
              className="w-full flex items-center gap-2 px-3 py-2 text-[12px] text-text-secondary hover:text-text-primary hover:bg-hover transition-colors"
              onClick={() => {
                setOpen(false);
                onExport(fmt.key);
              }}
            >
              <Download size={11} />
              {fmt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
