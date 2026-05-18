/**
 * LogList — 日志列表组件
 *
 * 渲染结构化日志条目列表，支持：
 * - 实时滚动（auto-scroll）
 * - 级别图标和颜色
 * - 展开/折叠错误详情和上下文
 * - 虚拟化（简单实现：限制渲染条数）
 */
import React, { useEffect, useRef, useState, useCallback } from "react";
import { ChevronRight, ChevronDown } from "lucide-react";
import { clsx } from "clsx";

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface LogEntryData {
  id?: string;
  timestamp: number;
  level: LogLevel;
  module: string;
  message: string;
  agentId?: string;
  taskId?: string;
  sessionId?: string;
  duration?: number;
  chain?: string;
  context?: Record<string, unknown>;
  error?: {
    type: string;
    message: string;
    stack?: string;
  };
}

// ─── 级别样式 ────────────────────────────────────────────────────────────────

const LEVEL_DOT: Record<LogLevel, string> = {
  debug: "bg-text-disabled",
  info:  "bg-emerald",
  warn:  "bg-amber",
  error: "bg-rose",
};

const LEVEL_TEXT: Record<LogLevel, string> = {
  debug: "text-text-disabled",
  info:  "text-emerald",
  warn:  "text-amber",
  error: "text-rose",
};

const LEVEL_BADGE: Record<LogLevel, string> = {
  debug: "bg-surface text-text-disabled border-border",
  info:  "bg-emerald/10 text-emerald border-emerald/30",
  warn:  "bg-amber/10 text-amber border-amber/30",
  error: "bg-rose/10 text-rose border-rose/30",
};

const LEVEL_ICON: Record<LogLevel, string> = {
  debug: "🔍",
  info:  "ℹ",
  warn:  "⚠",
  error: "✕",
};

// ─── 单条日志 ────────────────────────────────────────────────────────────────

function LogItem({ entry }: { entry: LogEntryData }) {
  const [expanded, setExpanded] = useState(false);
  const hasDetails = !!entry.error || (entry.context && Object.keys(entry.context).length > 0);

  const timeStr = new Date(entry.timestamp).toISOString().slice(11, 23);

  return (
    <div
      className={clsx(
        "py-1 px-2 rounded -mx-1 hover:bg-hover/20 transition-colors group",
        entry.level === "error" && "bg-rose/5",
        entry.level === "warn" && "bg-amber/5",
      )}
    >
      {/* 主行 */}
      <div className="flex items-start gap-1.5">
        {/* 级别指示器 */}
        <span
          className={clsx(
            "flex-shrink-0 mt-0.5 text-[10px] font-mono font-semibold px-1 py-0 rounded border",
            LEVEL_BADGE[entry.level]
          )}
          title={entry.level}
        >
          {LEVEL_ICON[entry.level]}
        </span>

        {/* 时间 + 模块 */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-mono text-text-disabled flex-shrink-0">{timeStr}</span>
            {entry.module && (
              <span className="text-[10px] text-indigo-light font-medium flex-shrink-0">
                [{entry.module}]
              </span>
            )}
            {entry.agentId && (
              <span className="text-[10px] text-emerald flex-shrink-0">
                &lt;{entry.agentId}&gt;
              </span>
            )}
            {entry.taskId && (
              <span className="text-[10px] text-text-disabled flex-shrink-0">
                ({entry.taskId.slice(0, 8)})
              </span>
            )}
            {entry.duration !== undefined && (
              <span className="text-[10px] text-text-disabled flex-shrink-0">
                {entry.duration}ms
              </span>
            )}
          </div>

          {/* 消息 */}
          <p className={clsx("text-[12px] leading-snug mt-0.5 break-words", LEVEL_TEXT[entry.level])}>
            {entry.message}
          </p>

          {/* 可展开的详情 */}
          {hasDetails && (
            <button
              onClick={() => setExpanded((e) => !e)}
              className="flex items-center gap-1 mt-0.5 text-[10px] text-text-disabled hover:text-text-secondary transition-colors"
            >
              {expanded ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
              {expanded ? "Hide details" : "Show details"}
            </button>
          )}

          {expanded && (
            <div className="mt-1 pl-2 border-l border-border space-y-1">
              {entry.error && (
                <div className="text-[11px] font-mono bg-rose/10 rounded p-1.5">
                  <div className="text-rose font-semibold">{entry.error.type}: {entry.error.message}</div>
                  {entry.error.stack && (
                    <pre className="text-text-disabled text-[10px] mt-1 overflow-x-auto whitespace-pre-wrap">
                      {entry.error.stack.split('\n').slice(1, 6).join('\n')}
                    </pre>
                  )}
                </div>
              )}
              {entry.context && Object.keys(entry.context).length > 0 && (
                <pre className="text-[10px] text-text-secondary font-mono bg-card rounded p-1.5 overflow-x-auto">
                  {JSON.stringify(entry.context, null, 2)}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── LogList 主组件 ───────────────────────────────────────────────────────────

interface LogListProps {
  entries: LogEntryData[];
  /** 最大渲染条数（性能限制，默认 500） */
  maxRender?: number;
  emptyMessage?: string;
}

export function LogList({ entries, maxRender = 500, emptyMessage = "No logs yet" }: LogListProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);

  // 限制渲染条数
  const visible = entries.length > maxRender ? entries.slice(-maxRender) : entries;

  useEffect(() => {
    if (autoScroll && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [visible.length, autoScroll]);

  const handleScroll = useCallback(() => {
    if (!containerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = containerRef.current;
    setAutoScroll(scrollHeight - scrollTop - clientHeight < 60);
  }, []);

  if (entries.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center py-8">
        <div className="text-text-disabled text-[13px]">{emptyMessage}</div>
        <div className="text-text-disabled text-[11px] mt-1">Events will appear here in real-time</div>
      </div>
    );
  }

  return (
    <div className="relative flex-1 overflow-hidden flex flex-col">
      {/* 截断提示 */}
      {entries.length > maxRender && (
        <div className="flex-shrink-0 px-3 py-1 text-[10px] text-text-disabled text-center bg-card/50 border-b border-border">
          Showing last {maxRender} of {entries.length} entries
        </div>
      )}

      {/* 日志列表 */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto p-3 space-y-0.5"
      >
        {visible.map((entry, i) => (
          <LogItem key={entry.id ?? `${entry.timestamp}-${i}`} entry={entry} />
        ))}
        <div ref={bottomRef} />
      </div>

      {/* 跳转到最新 */}
      {!autoScroll && (
        <button
          onClick={() => {
            setAutoScroll(true);
            bottomRef.current?.scrollIntoView({ behavior: "smooth" });
          }}
          className="absolute bottom-3 right-3 px-3 py-1 text-[11px] text-indigo-light hover:text-indigo bg-card border border-indigo/30 hover:border-indigo/50 rounded-full shadow-lg transition-colors"
        >
          ↓ Latest
        </button>
      )}
    </div>
  );
}
