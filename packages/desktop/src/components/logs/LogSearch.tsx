/**
 * LogSearch — 独立全文搜索组件
 *
 * 可嵌入 LogPanel header 区域或单独使用。
 */
import React, { useRef, useEffect } from "react";
import { Search, X } from "lucide-react";

interface LogSearchProps {
  value: string;
  onChange: (v: string) => void;
  resultCount?: number;
  autoFocus?: boolean;
  placeholder?: string;
  className?: string;
}

export function LogSearch({
  value,
  onChange,
  resultCount,
  autoFocus,
  placeholder = "Search logs...",
  className,
}: LogSearchProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  return (
    <div className={`flex items-center gap-2 bg-card border border-border rounded px-2 py-1 ${className ?? ""}`}>
      <Search size={12} className="text-text-disabled flex-shrink-0" />
      <input
        ref={inputRef}
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="flex-1 bg-transparent text-[12px] text-text-primary placeholder:text-text-disabled outline-none min-w-0"
      />
      {value && resultCount !== undefined && (
        <span className="text-[10px] text-text-disabled flex-shrink-0">{resultCount}</span>
      )}
      {value && (
        <button
          onClick={() => onChange("")}
          className="text-text-disabled hover:text-text-secondary flex-shrink-0"
        >
          <X size={10} />
        </button>
      )}
    </div>
  );
}
