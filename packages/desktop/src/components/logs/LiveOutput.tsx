import React, { useEffect, useRef, useState } from "react";
import { ChevronRight, Copy, Download, Trash2, ChevronLeft } from "lucide-react";
import { clsx } from "clsx";
import { useStore } from "../../store";

function classifyLogLine(line: string): string {
  if (line.includes("✅")) return "text-emerald";
  if (line.includes("❌")) return "text-rose";
  if (line.includes("⚠️")) return "text-amber";
  if (line.includes("🤔")) return "text-indigo-light";
  if (line.includes("📖") || line.includes("✏️") || line.includes("🔍"))
    return "text-sky";
  if (line.includes("▶") || line.includes("📝") || line.includes("🤖"))
    return "text-text-secondary";
  return "text-text-secondary";
}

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
  const bottomRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedAgent = agents.find((a) => a.id === selectedAgentId);
  const agentTasks = tasks.filter((t) => t.agent_id === selectedAgentId);

  useEffect(() => {
    if (autoScroll && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [liveLogLines, autoScroll]);

  const handleScroll = () => {
    if (!containerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = containerRef.current;
    const isAtBottom = scrollHeight - scrollTop - clientHeight < 50;
    setAutoScroll(isAtBottom);
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(liveLogLines.join("\n"));
  };

  const handleExport = () => {
    const blob = new Blob([liveLogLines.join("\n")], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `agent-logs-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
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
        <div className="mt-2 text-[10px] text-text-disabled writing-mode-vertical" style={{ writingMode: "vertical-rl", textOrientation: "mixed" }}>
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
        <button
          onClick={toggleLogPanel}
          className="text-text-disabled hover:text-text-secondary transition-colors flex-shrink-0"
          title="Collapse"
        >
          <ChevronRight size={14} />
        </button>
      </div>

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
        {liveLogLines.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center py-8">
            <div className="text-text-disabled text-[13px]">No logs yet</div>
            <div className="text-text-disabled text-[11px] mt-1">
              Events will appear here in real-time
            </div>
          </div>
        ) : (
          <>
            {liveLogLines.map((line, i) => (
              <div
                key={i}
                className={clsx("py-0.5 hover:bg-hover/30 rounded px-1 -mx-1 transition-colors", classifyLogLine(line))}
              >
                {line}
              </div>
            ))}
            <div ref={bottomRef} />
          </>
        )}
      </div>

      {/* Auto-scroll indicator */}
      {!autoScroll && liveLogLines.length > 0 && (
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
      <div className="flex items-center gap-1 px-3 py-2 border-t border-border">
        <button
          onClick={handleCopy}
          disabled={liveLogLines.length === 0}
          className="flex items-center gap-1.5 px-2 py-1 rounded text-[11px] text-text-secondary hover:text-text-primary hover:bg-hover transition-colors disabled:opacity-40"
        >
          <Copy size={11} />
          Copy
        </button>
        <button
          onClick={handleExport}
          disabled={liveLogLines.length === 0}
          className="flex items-center gap-1.5 px-2 py-1 rounded text-[11px] text-text-secondary hover:text-text-primary hover:bg-hover transition-colors disabled:opacity-40"
        >
          <Download size={11} />
          Export
        </button>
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
