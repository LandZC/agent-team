import React, { useState, useRef } from "react";
import { Send, ChevronDown } from "lucide-react";
import { clsx } from "clsx";
import { useStore } from "../../store";
import { ModelSelector } from "../ui/ModelSelector";

export function TaskInput() {
  const { createTask, activeProjectId, agents, currentModel, settings } = useStore();
  const [text, setText] = useState("");
  const [priority, setPriority] = useState<"low" | "medium" | "high">("medium");
  const [selectedAgent, setSelectedAgent] = useState<string | null>(null);
  const [taskModel, setTaskModel] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const secretaryAgent = agents.find((a) => a.role === "secretary");
  // 任务使用的模型：任务指定 > 当前全局 > 设置默认
  const effectiveModel = taskModel ?? currentModel ?? settings?.default_model ?? null;

  const handleSubmit = async () => {
    if (!text.trim() || !activeProjectId) return;
    setLoading(true);
    try {
      await createTask({
        title: text.trim().slice(0, 80),
        description: text.trim(),
        priority,
        project_id: activeProjectId,
        agent_id: selectedAgent || secretaryAgent?.id || undefined,
        model: taskModel ?? undefined, // Task 优先级最高，null 表示使用全局设置
      });
      setText("");
      setTaskModel(null); // 重置 task-level model 选择
      textareaRef.current?.focus();
    } catch {
      // Error handled in store
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="bg-card border border-border rounded-lg overflow-hidden">
      <textarea
        ref={textareaRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Tell the team what to do... (Ctrl+Enter to send)"
        className="w-full px-4 py-3 bg-transparent text-[14px] text-text-primary placeholder:text-text-disabled resize-none outline-none leading-relaxed"
        rows={3}
      />
      <div className="flex items-center gap-2 px-3 py-2 border-t border-border">
        {/* Priority selector */}
        <select
          value={priority}
          onChange={(e) => setPriority(e.target.value as typeof priority)}
          className="text-[12px] bg-transparent text-text-secondary outline-none cursor-pointer"
        >
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>

        <div className="h-4 w-px bg-border" />

        {/* Agent selector */}
        <div className="flex items-center gap-1 text-[12px] text-text-secondary">
          <span>→</span>
          <select
            value={selectedAgent || ""}
            onChange={(e) => setSelectedAgent(e.target.value || null)}
            className="bg-transparent text-text-secondary outline-none cursor-pointer"
          >
            <option value="">Auto-assign</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>

        <div className="h-4 w-px bg-border" />

        {/* Model selector （任务级别，可覆盖全局） */}
        <ModelSelector
          value={effectiveModel ?? "anthropic/claude-sonnet-4-20250514"}
          onChange={(id) => setTaskModel(id)}
          compact
          className="text-[12px]"
        />
        {taskModel && taskModel !== (currentModel ?? settings?.default_model) && (
          <button
            onClick={() => setTaskModel(null)}
            className="text-[11px] text-text-disabled hover:text-text-secondary transition-colors"
            title="重置为全局模型"
          >
            ×
          </button>
        )}

        {/* Send button */}
        <button
          onClick={handleSubmit}
          disabled={!text.trim() || loading}
          className={clsx(
            "ml-auto flex items-center gap-2 px-4 py-1.5 rounded-md text-[13px] font-medium transition-all",
            text.trim()
              ? "bg-indigo hover:bg-indigo-dark text-white"
              : "bg-card text-text-disabled cursor-not-allowed border border-border"
          )}
        >
          <Send size={13} />
          {loading ? "Sending..." : "Send"}
        </button>
      </div>
    </div>
  );
}
