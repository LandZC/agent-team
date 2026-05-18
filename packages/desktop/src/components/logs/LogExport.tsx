/**
 * LogExport — 日志导出下拉菜单
 *
 * 支持导出当前过滤后的日志为 JSON、CSV、Markdown、文本格式。
 */
import React, { useState, useRef, useEffect } from "react";
import { Download } from "lucide-react";

export type ExportFormat = "txt" | "json" | "csv" | "markdown";

interface LogExportProps {
  /** 获取当前日志内容（过滤后的文本行，用于简单导出） */
  getLines: () => string[];
  /** 获取结构化日志条目（用于 JSON/CSV 导出） */
  getStructured?: () => Array<{
    timestamp: number;
    level: string;
    module: string;
    agentId?: string;
    taskId?: string;
    message: string;
    error?: { type: string; message: string };
  }>;
  disabled?: boolean;
}

const FORMAT_OPTIONS: { key: ExportFormat; label: string }[] = [
  { key: "txt",      label: "Text (.txt)" },
  { key: "json",     label: "JSON (.json)" },
  { key: "csv",      label: "CSV (.csv)" },
  { key: "markdown", label: "Markdown (.md)" },
];

export function LogExport({ getLines, getStructured, disabled }: LogExportProps) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // 点击外部关闭
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const doExport = (format: ExportFormat) => {
    setOpen(false);

    const ts = new Date().toISOString().slice(0, 19).replace(/:/g, "-");
    let content: string;
    let filename: string;
    let mimeType: string;

    switch (format) {
      case "json": {
        const entries = getStructured ? getStructured() : getLines().map((line, i) => ({ index: i, message: line }));
        content = JSON.stringify(entries, null, 2);
        filename = `logs-${ts}.json`;
        mimeType = "application/json";
        break;
      }
      case "csv": {
        if (getStructured) {
          const entries = getStructured();
          const rows = [
            "timestamp,level,module,agentId,taskId,message,error",
            ...entries.map((e) => {
              const isoTs = new Date(e.timestamp).toISOString();
              const msg = (e.message || "").replace(/"/g, '""');
              const errMsg = e.error ? `${e.error.type}: ${e.error.message}`.replace(/"/g, '""') : "";
              return `"${isoTs}","${e.level}","${e.module}","${e.agentId ?? ""}","${e.taskId ?? ""}","${msg}","${errMsg}"`;
            }),
          ];
          content = rows.join("\n");
        } else {
          content = getLines().join("\n");
        }
        filename = `logs-${ts}.csv`;
        mimeType = "text/csv";
        break;
      }
      case "markdown": {
        const lines = getLines();
        const mdLines = [
          "# Agent Logs",
          "",
          `**Exported:** ${new Date().toISOString()}`,
          `**Total entries:** ${lines.length}`,
          "",
          "```",
          ...lines,
          "```",
        ];
        content = mdLines.join("\n");
        filename = `logs-${ts}.md`;
        mimeType = "text/markdown";
        break;
      }
      default: {
        content = getLines().join("\n");
        filename = `logs-${ts}.txt`;
        mimeType = "text/plain";
      }
    }

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setOpen((o) => !o)}
        disabled={disabled}
        className="flex items-center gap-1.5 px-2 py-1 rounded text-[11px] text-text-secondary hover:text-text-primary hover:bg-hover transition-colors disabled:opacity-40"
      >
        <Download size={11} />
        Export ▾
      </button>

      {open && (
        <div className="absolute bottom-8 left-0 z-50 bg-card border border-border rounded-lg shadow-xl py-1 min-w-[140px] animate-slide-up">
          {FORMAT_OPTIONS.map(({ key, label }) => (
            <button
              key={key}
              className="w-full text-left px-3 py-1.5 text-[12px] text-text-secondary hover:text-text-primary hover:bg-hover transition-colors"
              onClick={() => doExport(key)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
