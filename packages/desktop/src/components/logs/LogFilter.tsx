/**
 * LogFilter — 日志过滤栏
 *
 * 支持按 level、module、agent、task 过滤，以及全文搜索。
 */
import React from "react";
import { Search, X } from "lucide-react";
import { clsx } from "clsx";

export type LogLevelFilter = "all" | "debug" | "info" | "warn" | "error";

export interface LogFilterState {
  level: LogLevelFilter;
  module: string;
  agentId: string;
  taskId: string;
  keyword: string;
}

export const DEFAULT_FILTER: LogFilterState = {
  level: "all",
  module: "",
  agentId: "",
  taskId: "",
  keyword: "",
};

interface LogFilterProps {
  filter: LogFilterState;
  onChange: (f: LogFilterState) => void;
  totalCount: number;
  filteredCount: number;
  /** 可选：可用的 Agent ID 列表（用于下拉提示） */
  agentIds?: string[];
  /** 可选：可用的 Module 列表 */
  modules?: string[];
}

const LEVEL_OPTIONS: LogLevelFilter[] = ["all", "debug", "info", "warn", "error"];

const LEVEL_STYLES: Record<LogLevelFilter, string> = {
  all:   "text-text-secondary border-border",
  debug: "text-text-disabled border-border",
  info:  "text-emerald border-emerald/40",
  warn:  "text-amber border-amber/40",
  error: "text-rose border-rose/40",
};

export function LogFilter({ filter, onChange, totalCount, filteredCount, agentIds = [], modules = [] }: LogFilterProps) {
  const hasFilter =
    filter.level !== "all" ||
    filter.module !== "" ||
    filter.agentId !== "" ||
    filter.taskId !== "" ||
    filter.keyword !== "";

  const update = (partial: Partial<LogFilterState>) =>
    onChange({ ...filter, ...partial });

  const reset = () => onChange(DEFAULT_FILTER);

  return (
    <div className="px-3 py-2 border-b border-border bg-card/30 flex flex-col gap-2">
      {/* 全文搜索 */}
      <div className="flex items-center gap-2">
        <Search size={11} className="text-text-disabled flex-shrink-0" />
        <input
          type="text"
          placeholder="Search logs..."
          value={filter.keyword}
          onChange={(e) => update({ keyword: e.target.value })}
          className="flex-1 bg-transparent text-[12px] text-text-primary placeholder:text-text-disabled outline-none"
        />
        {filter.keyword && (
          <button
            onClick={() => update({ keyword: "" })}
            className="text-text-disabled hover:text-text-secondary text-[10px]"
          >
            <X size={10} />
          </button>
        )}
      </div>

      {/* 级别过滤 */}
      <div className="flex items-center gap-1 flex-wrap">
        {LEVEL_OPTIONS.map((level) => (
          <button
            key={level}
            onClick={() => update({ level })}
            className={clsx(
              "text-[10px] px-2 py-0.5 rounded border transition-colors",
              filter.level === level
                ? clsx("bg-indigo/20 border-indigo/40 text-indigo-light", LEVEL_STYLES[level])
                : "border-border text-text-disabled hover:text-text-secondary hover:border-border-active"
            )}
          >
            {level}
          </button>
        ))}
      </div>

      {/* Module 过滤 */}
      {modules.length > 0 ? (
        <select
          value={filter.module}
          onChange={(e) => update({ module: e.target.value })}
          className="bg-card border border-border rounded text-[11px] text-text-primary px-2 py-0.5 outline-none"
        >
          <option value="">All modules</option>
          {modules.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
      ) : (
        <input
          type="text"
          placeholder="Module filter..."
          value={filter.module}
          onChange={(e) => update({ module: e.target.value })}
          className="bg-transparent border border-border rounded text-[11px] text-text-primary px-2 py-0.5 outline-none placeholder:text-text-disabled"
        />
      )}

      {/* Agent / Task 过滤 */}
      <div className="flex gap-2">
        {agentIds.length > 0 ? (
          <select
            value={filter.agentId}
            onChange={(e) => update({ agentId: e.target.value })}
            className="flex-1 bg-card border border-border rounded text-[11px] text-text-primary px-2 py-0.5 outline-none"
          >
            <option value="">All agents</option>
            {agentIds.map((id) => (
              <option key={id} value={id}>{id}</option>
            ))}
          </select>
        ) : (
          <input
            type="text"
            placeholder="Agent ID..."
            value={filter.agentId}
            onChange={(e) => update({ agentId: e.target.value })}
            className="flex-1 bg-transparent border border-border rounded text-[11px] text-text-primary px-2 py-0.5 outline-none placeholder:text-text-disabled"
          />
        )}
        <input
          type="text"
          placeholder="Task ID..."
          value={filter.taskId}
          onChange={(e) => update({ taskId: e.target.value })}
          className="flex-1 bg-transparent border border-border rounded text-[11px] text-text-primary px-2 py-0.5 outline-none placeholder:text-text-disabled"
        />
      </div>

      {/* 过滤结果统计 + 重置 */}
      <div className="flex items-center justify-between">
        {hasFilter && (
          <span className="text-[10px] text-text-disabled">
            {filteredCount} / {totalCount} entries
          </span>
        )}
        {hasFilter && (
          <button
            onClick={reset}
            className="text-[10px] text-indigo-light hover:text-indigo ml-auto"
          >
            Clear filters
          </button>
        )}
      </div>
    </div>
  );
}
