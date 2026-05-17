import React, { useEffect, useRef, useState, useMemo } from "react";
import { ChevronRight, Copy, Download, Trash2, ChevronLeft, Search, Filter } from "lucide-react";
import { clsx } from "clsx";
import { useStore } from "../../store";

// ─── 日志分类 ────────────────────────────────────────────────────────────────

type LogLevel = "debug" | "info" | "warn" | "error" | "all";

/** 从日志行推断级别 */
function inferLogLevel(line: string): LogLevel {
  if (line.includes("❌") || line.includes("ERROR") || line.includes("error")) return "error";
  if (line.includes("⚠️") || line.includes("WARN") || line.includes("warn")) return "warn";
  if (line.includes("✅") || line.includes("INFO") || line.includes("▶") || line.includes("🤖")) return "info";
  return "debug";
}

function classifyLogLine(line: string): string {
  if (line.includes("✅")) return "text-emerald";
  if (line.includes("❌")) return "text-rose";
  if (line.includes("⚠️")) return "text-amber";
  if (line.includes("🤔")) return "text-indigo-light";
  if (line.includes("📖") || line.includes("✏️") || line.includes("🔍"))
    return "text-sky";
  if (line.includes("▶") || line.includes("📝") || line.includes("🤖"))
    return "text-text-secondary";
  return "text-text-disabled";
}

const LEVEL_COLORS: Record<LogLevel, string> = {
  all: "text-text-secondary",
  debug: "text-text-disabled",
  info: "text-emerald",
  warn: "text-amber",
  error: "text-rose",
};

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  all: -1,
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

// ─── 导出工具 ────────────────────────────────────────────────────────────────

function exportLogs(lines: string[], format: "txt" | "json" | "markdown"): void {
  let content: string;
  let filename: string;
  let mimeType: string;

  const ts = new Date().toISOString().slice(0, 19).replace(/:/g, "-");

  if (format === "json") {
    const entries = lines.map((line, i) => ({
      index: i,
      level: inferLogLevel(line),
      message: line,
    }));
    content = JSON.stringify(entries, null, 2);
    filename = `logs-${ts}.json`;
    mimeType = "application/json";
  } else if (format === "markdown") {
    const mdLines = [
      "# Agent Logs",
      "",
      `**Exported:** ${new Date().toISOString()}`,
      `**Total lines:** ${lines.length}`,
      "",
      "```",
      ...lines,
      "```",
    ];
    content = mdLines.join("\n");
    filename = `logs-${ts}.md`;
    mimeType = "text/markdown";
  } else {
    content = lines.join("\n");
    filename = `logs-${ts}.txt`;
    mimeType = "text/plain";
  }

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── 主组件 ─────────────────────────────────────────────────────────────────

export function LiveOutput() {
  const {
    agents,
    tasks,
    selectedAgentId,
    liveLogLines,
    clearLiveLogs,
    isLogPanelCollapsed,
    toggleLogPanel,
  } = useStore();

  const [autoScroll, setAutoScroll] = useState(true);
  const [levelFilter, setLevelFilter] = useState<LogLevel>("all");
  const [keyword, setKeyword] = useState("");
  const [showFilterBar, setShowFilterBar] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedAgent = agents.find((a) => a.id === selectedAgentId);
  const agentTasks = tasks.filter((t) => t.agent_id === selectedAgentId);

  // ─── 过滤日志 ─────────────────────────────────────────────────────────────

  const filteredLines = useMemo(() => {
    let lines = liveLogLines;

    // 级别过滤
    if (levelFilter !== "all") {
      const minPriority = LEVEL_PRIORITY[levelFilter];
      lines = lines.filter((line) => {
        const level = inferLogLevel(line);
        return LEVEL_PRIORITY[level] >= minPriority;
      });
    }

    // 关键词过滤
    if (keyword.trim()) {
      const kw = keyword.toLowerCase();
      lines = lines.filter((line) => line.toLowerCase().includes(kw));
    }

    return lines;
  }, [liveLogLines, levelFilter, keyword]);

  useEffect(() => {
    if (autoScroll && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [filteredLines, autoScroll]);

  const handleScroll = () => {
    if (!containerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = containerRef.current;
    const isAtBottom = scrollHeight - scrollTop - clientHeight < 50;
    setAutoScroll(isAtBottom);
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(filteredLines.join("\n"));
  };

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
        <div className="mt-2 text-[10px] text-text-disabled" style={{ writingMode: "vertical-rl", textOrientation: "mixed" }}>
          LIVE OUTPUT
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col w-80 border-l border-border bg-surface flex-shrink-0 overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider">
            Live Output
          </span>
          {selectedAgent && (
            <>
              <span className="text-text-disabled">—</span>
              <div className="flex items-center gap-1">
                <div
                  className={clsx(
                    "w-1.5 h-1.5 rounded-full flex-shrink-0",
                    selectedAgent.status === "working"
                      ? "agent-dot-working"
                      : "agent-dot-idle"
                  )}
                />
                <span className="text-[12px] text-text-primary truncate">
                  {selectedAgent.name}
                </span>
              </div>
            </>
          )}
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            onClick={() => setShowFilterBar(!showFilterBar)}
            className={clsx("text-text-disabled hover:text-text-secondary transition-colors", showFilterBar && "text-indigo-light")}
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

      {/* Filter bar (P1-5) */}
      {showFilterBar && (
        <div className="px-3 py-2 border-b border-border bg-card/30 flex flex-col gap-2">
          {/* 关键词搜索 */}
          <div className="flex items-center gap-2">
            <Search size={11} className="text-text-disabled flex-shrink-0" />
            <input
              type="text"
              placeholder="Search logs..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              className="flex-1 bg-transparent text-[12px] text-text-primary placeholder:text-text-disabled outline-none"
            />
            {keyword && (
              <button onClick={() => setKeyword("")} className="text-text-disabled hover:text-text-secondary text-[10px]">
                ✕
              </button>
            )}
          </div>
          {/* 级别过滤 */}
          <div className="flex items-center gap-1">
            {(["all", "debug", "info", "warn", "error"] as LogLevel[]).map((level) => (
              <button
                key={level}
                onClick={() => setLevelFilter(level)}
                className={clsx(
                  "text-[10px] px-2 py-0.5 rounded border transition-colors",
                  levelFilter === level
                    ? "bg-indigo/20 border-indigo/40 text-indigo-light"
                    : "border-border text-text-disabled hover:text-text-secondary hover:border-border-active"
                )}
              >
                {level}
              </button>
            ))}
          </div>
          {/* 过滤结果提示 */}
          {(levelFilter !== "all" || keyword) && (
            <div className="text-[10px] text-text-disabled">
              {filteredLines.length} / {liveLogLines.length} lines
            </div>
          )}
        </div>
      )}

      {/* Agent info (when selected) */}
      {selectedAgent && (
        <div className="px-3 py-2 border-b border-border bg-card/50">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[12px] font-medium text-text-primary">{selectedAgent.name}</p>
              <p className="text-[11px] text-text-secondary">{selectedAgent.role} · {selectedAgent.status}</p>
            </div>
            <div className="text-right text-[11px] text-text-disabled">
              <div>{agentTasks.length} tasks</div>
            </div>
          </div>
        </div>
      )}

      {/* Log lines */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto p-3 font-mono text-[12px] leading-relaxed"
      >
        {filteredLines.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center py-8">
            <div className="text-text-disabled text-[13px]">
              {liveLogLines.length === 0 ? "No logs yet" : "No logs match filters"}
            </div>
            <div className="text-text-disabled text-[11px] mt-1">
              {liveLogLines.length === 0
                ? "Events will appear here in real-time"
                : "Try adjusting the level or keyword filter"}
            </div>
          </div>
        ) : (
          <>
            {filteredLines.map((line, i) => {
              const level = inferLogLevel(line);
              return (
                <div
                  key={i}
                  className={clsx(
                    "py-0.5 hover:bg-hover/30 rounded px-1 -mx-1 transition-colors",
                    classifyLogLine(line)
                  )}
                  title={`Level: ${level}`}
                >
                  {/* 级别指示点 */}
                  <span className={clsx("inline-block w-1.5 h-1.5 rounded-full mr-1.5 align-middle", LEVEL_COLORS[level])} style={{ backgroundColor: "currentColor" }} />
                  {line}
                </div>
              );
            })}
            <div ref={bottomRef} />
          </>
        )}
      </div>

      {/* Auto-scroll indicator */}
      {!autoScroll && filteredLines.length > 0 && (
        <button
          onClick={() => {
            setAutoScroll(true);
            bottomRef.current?.scrollIntoView({ behavior: "smooth" });
          }}
          className="mx-3 mb-2 py-1 text-[12px] text-indigo-light hover:text-indigo border border-indigo/30 hover:border-indigo/50 rounded-md transition-colors text-center"
        >
          ↓ Jump to latest
        </button>
      )}

      {/* Footer actions */}
      <div className="flex items-center gap-1 px-3 py-2 border-t border-border relative">
        <button
          onClick={handleCopy}
          disabled={filteredLines.length === 0}
          className="flex items-center gap-1.5 px-2 py-1 rounded text-[11px] text-text-secondary hover:text-text-primary hover:bg-hover transition-colors disabled:opacity-40"
        >
          <Copy size={11} />
          Copy
        </button>

        {/* 多格式导出 (P1-5 / P1-7) */}
        <div className="relative">
          <button
            onClick={() => setShowExportMenu(!showExportMenu)}
            disabled={filteredLines.length === 0}
            className="flex items-center gap-1.5 px-2 py-1 rounded text-[11px] text-text-secondary hover:text-text-primary hover:bg-hover transition-colors disabled:opacity-40"
          >
            <Download size={11} />
            Export ▾
          </button>
          {showExportMenu && (
            <div
              className="absolute bottom-8 left-0 z-50 bg-card border border-border rounded-lg shadow-xl py-1 min-w-[120px] animate-slide-up"
              onMouseLeave={() => setShowExportMenu(false)}
            >
              {(["txt", "json", "markdown"] as const).map((fmt) => (
                <button
                  key={fmt}
                  className="w-full text-left px-3 py-1.5 text-[12px] text-text-secondary hover:text-text-primary hover:bg-hover transition-colors"
                  onClick={() => {
                    setShowExportMenu(false);
                    exportLogs(filteredLines, fmt);
                  }}
                >
                  {fmt === "txt" ? "Text (.txt)" : fmt === "json" ? "JSON (.json)" : "Markdown (.md)"}
                </button>
              ))}
            </div>
          )}
        </div>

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
