/**
 * LogPanel — 结构化日志面板
 *
 * 完整的日志查看面板，支持：
 * - 实时日志流（通过 store.liveLogLines 驱动）
 * - 级别 / 模块 / Agent / Task 过滤
 * - 全文搜索
 * - 多格式导出（JSON、CSV、Markdown、Text）
 * - 自动滚动到最新
 * - 折叠/展开面板
 *
 * UI 示意：
 * ┌─ Logs Panel ───────────────────────────────────────┐
 * │ [≡ All] [≡ Filter] [Search: ______] [↓ Export]    │
 * ├────────────────────────────────────────────────────┤
 * │ [debug] ✓ [Orchestrator]  22:42:01                 │
 * │   Orchestrator initialized                         │
 * │ [info]  ℹ [Agent]         22:42:02                 │
 * │   Spawning subagent: programmer                    │
 * │ [warn]  ⚠ [Planner]       22:42:03                 │
 * │   LLM returned no text content                     │
 * │   → Context: {...}                                 │
 * └────────────────────────────────────────────────────┘
 */
import React, { useState, useMemo, useCallback } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Filter,
  Trash2,
  Copy,
  BarChart2,
} from "lucide-react";
import { clsx } from "clsx";
import { useStore } from "../../store";
import { LogList, type LogEntryData, type LogLevel } from "./LogList";
import { LogFilter, DEFAULT_FILTER, type LogFilterState, type LogLevelFilter } from "./LogFilter";
import { LogExport } from "./LogExport";
import { LogSearch } from "./LogSearch";

// ─── 日志解析（从 liveLogLines 字符串推断结构） ──────────────────────────────

/** 从 CLI 日志行文本推断日志级别 */
function inferLevel(line: string): LogLevel {
  if (line.includes("❌") || line.includes("ERROR") || line.includes("[error]")) return "error";
  if (line.includes("⚠️") || line.includes("WARN")  || line.includes("[warn]"))  return "warn";
  if (line.includes("✅") || line.includes("INFO")  || line.includes("[info]"))  return "info";
  return "debug";
}

/** 从日志行提取模块名（如 [Orchestrator]） */
function inferModule(line: string): string {
  const m = line.match(/\[([A-Za-z][A-Za-z0-9_:-]{1,30})\]/);
  return m ? m[1]! : "";
}

/** 将 liveLogLine 字符串转换为 LogEntryData */
function lineToEntry(line: string, index: number): LogEntryData {
  // 尝试解析 ISO 时间戳
  const tsMatch = line.match(/^(\d{2}:\d{2}:\d{2}(?:\.\d+)?)/);
  const now = Date.now();
  const timestamp = tsMatch
    ? (() => {
        const [hh, mm, ss] = tsMatch[1]!.split(':').map(Number);
        const d = new Date();
        d.setHours(hh!, mm!, Math.floor(ss!), 0);
        return d.getTime();
      })()
    : now - (1000 * index); // fallback: 按顺序递减

  return {
    id: `line-${index}`,
    timestamp,
    level: inferLevel(line),
    module: inferModule(line),
    message: line,
  };
}

// ─── 过滤逻辑 ────────────────────────────────────────────────────────────────

const LEVEL_PRIORITY: Record<LogLevelFilter, number> = {
  all: -1, debug: 0, info: 1, warn: 2, error: 3,
};

function applyFilter(entries: LogEntryData[], filter: LogFilterState): LogEntryData[] {
  let result = entries;

  if (filter.level !== "all") {
    const min = LEVEL_PRIORITY[filter.level];
    result = result.filter((e) => LEVEL_PRIORITY[e.level as LogLevelFilter] >= min);
  }
  if (filter.module) {
    const m = filter.module.toLowerCase();
    result = result.filter((e) => e.module.toLowerCase().includes(m));
  }
  if (filter.agentId) {
    result = result.filter((e) => e.agentId?.toLowerCase().includes(filter.agentId.toLowerCase()));
  }
  if (filter.taskId) {
    result = result.filter((e) => e.taskId?.toLowerCase().includes(filter.taskId.toLowerCase()));
  }
  if (filter.keyword) {
    const kw = filter.keyword.toLowerCase();
    result = result.filter((e) =>
      e.message.toLowerCase().includes(kw) ||
      e.module.toLowerCase().includes(kw) ||
      (e.agentId && e.agentId.toLowerCase().includes(kw)) ||
      (e.taskId && e.taskId.toLowerCase().includes(kw)) ||
      JSON.stringify(e.context ?? {}).toLowerCase().includes(kw)
    );
  }

  return result;
}

// ─── 统计面板 ────────────────────────────────────────────────────────────────

function StatsPanel({ entries }: { entries: LogEntryData[] }) {
  const byLevel = { debug: 0, info: 0, warn: 0, error: 0 };
  for (const e of entries) {
    byLevel[e.level] = (byLevel[e.level] ?? 0) + 1;
  }

  const total = entries.length;

  return (
    <div className="px-3 py-2 border-b border-border bg-card/50 flex gap-4 text-[11px]">
      {(["debug", "info", "warn", "error"] as LogLevel[]).map((level) => {
        const count = byLevel[level];
        const pct = total > 0 ? Math.round((count / total) * 100) : 0;
        return (
          <div key={level} className="flex items-center gap-1">
            <span className={clsx(
              "font-medium",
              level === "debug" ? "text-text-disabled" :
              level === "info"  ? "text-emerald" :
              level === "warn"  ? "text-amber" : "text-rose"
            )}>
              {count}
            </span>
            <span className="text-text-disabled">{level}</span>
            <span className="text-text-disabled">({pct}%)</span>
          </div>
        );
      })}
    </div>
  );
}

// ─── 主组件 ──────────────────────────────────────────────────────────────────

export function LogPanel() {
  const {
    liveLogLines,
    clearLiveLogs,
    isLogPanelCollapsed,
    toggleLogPanel,
  } = useStore();

  const [showFilter, setShowFilter] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [filter, setFilter] = useState<LogFilterState>(DEFAULT_FILTER);

  // 将 string[] 转换为 LogEntryData[]
  const allEntries = useMemo<LogEntryData[]>(
    () => liveLogLines.map((line, i) => lineToEntry(line, liveLogLines.length - 1 - i)),
    [liveLogLines]
  );

  // 应用过滤
  const filteredEntries = useMemo(
    () => applyFilter(allEntries, filter),
    [allEntries, filter]
  );

  const hasFilter =
    filter.level !== "all" ||
    filter.module !== "" ||
    filter.agentId !== "" ||
    filter.taskId !== "" ||
    filter.keyword !== "";

  // 获取可用的模块列表（用于下拉）
  const modules = useMemo(() => {
    const set = new Set<string>();
    for (const e of allEntries) {
      if (e.module) set.add(e.module);
    }
    return Array.from(set).sort();
  }, [allEntries]);

  // 获取可用的 Agent ID 列表
  const agentIds = useMemo(() => {
    const set = new Set<string>();
    for (const e of allEntries) {
      if (e.agentId) set.add(e.agentId);
    }
    return Array.from(set).sort();
  }, [allEntries]);

  // 复制日志
  const handleCopy = useCallback(() => {
    const text = filteredEntries.map((e) => e.message).join('\n');
    navigator.clipboard.writeText(text);
  }, [filteredEntries]);

  // 折叠态
  if (isLogPanelCollapsed) {
    return (
      <div className="flex flex-col items-center py-3 gap-2 w-8 border-l border-border bg-surface flex-shrink-0">
        <button
          onClick={toggleLogPanel}
          className="text-text-disabled hover:text-text-secondary transition-colors"
          title="Expand logs"
        >
          <ChevronLeft size={14} />
        </button>
        <div
          className="mt-2 text-[10px] text-text-disabled"
          style={{ writingMode: "vertical-rl", textOrientation: "mixed" }}
        >
          LOGS
        </div>
        {allEntries.some((e) => e.level === "error") && (
          <div className="w-1.5 h-1.5 rounded-full bg-rose animate-pulse mt-auto mb-2" />
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col w-80 border-l border-border bg-surface flex-shrink-0 overflow-hidden">
      {/* ── Header ── */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border">
        <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider flex-1">
          Logs
        </span>
        {/* 快速搜索（内联） */}
        <LogSearch
          value={filter.keyword}
          onChange={(v) => setFilter((f) => ({ ...f, keyword: v }))}
          resultCount={filter.keyword ? filteredEntries.length : undefined}
          className="flex-1 h-6 text-[11px]"
        />
        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            onClick={() => { setShowStats((s) => !s); setShowFilter(false); }}
            className={clsx("text-text-disabled hover:text-text-secondary transition-colors", showStats && "text-indigo-light")}
            title="Statistics"
          >
            <BarChart2 size={12} />
          </button>
          <button
            onClick={() => { setShowFilter((s) => !s); setShowStats(false); }}
            className={clsx(
              "text-text-disabled hover:text-text-secondary transition-colors",
              (showFilter || hasFilter) && "text-indigo-light"
            )}
            title="Filter"
          >
            <Filter size={12} />
          </button>
          <button
            onClick={toggleLogPanel}
            className="text-text-disabled hover:text-text-secondary transition-colors"
            title="Collapse"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {/* ── Stats Panel ── */}
      {showStats && <StatsPanel entries={allEntries} />}

      {/* ── Filter Panel ── */}
      {showFilter && (
        <LogFilter
          filter={filter}
          onChange={setFilter}
          totalCount={allEntries.length}
          filteredCount={filteredEntries.length}
          modules={modules}
          agentIds={agentIds}
        />
      )}

      {/* ── Log List ── */}
      <LogList
        entries={filteredEntries}
        emptyMessage={allEntries.length === 0 ? "No logs yet" : "No logs match filters"}
      />

      {/* ── Footer ── */}
      <div className="flex items-center gap-1 px-3 py-2 border-t border-border relative">
        <button
          onClick={handleCopy}
          disabled={filteredEntries.length === 0}
          className="flex items-center gap-1.5 px-2 py-1 rounded text-[11px] text-text-secondary hover:text-text-primary hover:bg-hover transition-colors disabled:opacity-40"
        >
          <Copy size={11} />
          Copy
        </button>

        <LogExport
          getLines={() => filteredEntries.map((e) => e.message)}
          getStructured={() =>
            filteredEntries.map((e) => ({
              timestamp: e.timestamp,
              level: e.level,
              module: e.module,
              agentId: e.agentId,
              taskId: e.taskId,
              message: e.message,
              error: e.error,
            }))
          }
          disabled={filteredEntries.length === 0}
        />

        <button
          onClick={clearLiveLogs}
          disabled={liveLogLines.length === 0}
          className="ml-auto flex items-center gap-1.5 px-2 py-1 rounded text-[11px] text-text-disabled hover:text-rose hover:bg-rose/10 transition-colors disabled:opacity-40"
        >
          <Trash2 size={11} />
          Clear
        </button>
      </div>
    </div>
  );
}
