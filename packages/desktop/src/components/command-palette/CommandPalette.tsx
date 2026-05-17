import React, { useState, useEffect, useRef, useCallback } from "react";
import { Search, Bot, ListTodo, Terminal, Settings } from "lucide-react";
import { clsx } from "clsx";
import { useStore } from "../../store";

interface CommandItem {
  id: string;
  label: string;
  description?: string;
  shortcut?: string;
  category: "agents" | "tasks" | "commands" | "recent";
  icon?: React.ReactNode;
  action: () => void;
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
}

const categoryLabels = {
  recent: "Recent",
  commands: "Commands",
  agents: "Agents",
  tasks: "Tasks",
};

export function CommandPalette({ isOpen, onClose }: CommandPaletteProps) {
  const {
    agents,
    tasks,
    selectAgent,
    setChatAgent,
    setEditingAgent,
    setSettingsOpen,
    setCommandPaletteOpen,
  } = useStore();

  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Build command list
  const allCommands: CommandItem[] = [
    {
      id: "open-settings",
      label: "Open Settings",
      shortcut: "Ctrl+,",
      category: "commands",
      icon: <Settings size={14} />,
      action: () => {
        onClose();
        setSettingsOpen(true);
      },
    },
    {
      id: "toggle-theme",
      label: "Toggle Theme",
      category: "commands",
      icon: <Terminal size={14} />,
      action: () => {
        onClose();
        const { theme, setTheme } = useStore.getState();
        setTheme(theme === "dark" ? "light" : "dark");
      },
    },
    ...agents.map((agent) => ({
      id: `agent-${agent.id}`,
      label: agent.name,
      description: `${agent.role} · ${agent.status}`,
      category: "agents" as const,
      icon: <Bot size={14} />,
      action: () => {
        onClose();
        selectAgent(agent.id);
      },
    })),
    ...agents.map((agent) => ({
      id: `chat-${agent.id}`,
      label: `Chat with ${agent.name}`,
      description: `Direct conversation`,
      category: "agents" as const,
      icon: <Bot size={14} />,
      action: () => {
        onClose();
        setChatAgent(agent.id);
      },
    })),
    ...agents.map((agent) => ({
      id: `edit-${agent.id}`,
      label: `Edit ${agent.name} Config`,
      description: `Configure agent`,
      category: "agents" as const,
      icon: <Bot size={14} />,
      action: () => {
        onClose();
        setEditingAgent(agent.id);
      },
    })),
    ...tasks
      .filter((t) => t.status === "in_progress" || t.status === "pending")
      .map((task) => ({
        id: `task-${task.id}`,
        label: task.title,
        description: `${task.status} · ${task.priority} priority`,
        category: "tasks" as const,
        icon: <ListTodo size={14} />,
        action: () => {
          onClose();
          useStore.getState().selectTask(task.id);
        },
      })),
  ];

  const filtered = query
    ? allCommands.filter(
        (cmd) =>
          cmd.label.toLowerCase().includes(query.toLowerCase()) ||
          cmd.description?.toLowerCase().includes(query.toLowerCase())
      )
    : allCommands.slice(0, 12);

  // Group by category
  const grouped = filtered.reduce<Record<string, CommandItem[]>>((acc, item) => {
    if (!acc[item.category]) acc[item.category] = [];
    acc[item.category].push(item);
    return acc;
  }, {});

  const flatList = Object.entries(grouped).flatMap(([, items]) => items);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
      setQuery("");
      setSelectedIndex(0);
    }
  }, [isOpen]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((i) => Math.min(i + 1, flatList.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      flatList[selectedIndex]?.action();
    } else if (e.key === "Escape") {
      onClose();
    }
  };

  // Scroll selected into view
  useEffect(() => {
    const el = listRef.current?.children[selectedIndex] as HTMLElement;
    el?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  if (!isOpen) return null;

  let globalIndex = 0;

  return (
    <div className="fixed inset-0 z-[1000] flex items-start justify-center pt-[20vh] animate-fade-in">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-void/70 backdrop-blur-sm" onClick={onClose} />

      {/* Palette */}
      <div className="relative w-full max-w-lg mx-4 bg-card border border-border rounded-xl shadow-2xl overflow-hidden animate-slide-up">
        {/* Search input */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border">
          <Search size={16} className="text-text-disabled flex-shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search commands, agents, tasks..."
            className="flex-1 bg-transparent text-[14px] text-text-primary placeholder:text-text-disabled outline-none"
          />
          <kbd className="text-[11px] text-text-disabled border border-border rounded px-1.5 py-0.5">
            Esc
          </kbd>
        </div>

        {/* Results */}
        <div ref={listRef} className="overflow-y-auto max-h-80 py-1">
          {flatList.length === 0 ? (
            <div className="px-4 py-8 text-center text-[13px] text-text-disabled">
              No results for "{query}"
            </div>
          ) : (
            Object.entries(grouped).map(([category, items]) => (
              <div key={category}>
                <div className="px-4 py-1.5 text-[11px] font-semibold text-text-disabled uppercase tracking-wider">
                  {categoryLabels[category as keyof typeof categoryLabels] ?? category}
                </div>
                {items.map((item) => {
                  const idx = globalIndex++;
                  return (
                    <button
                      key={item.id}
                      onClick={item.action}
                      className={clsx(
                        "w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors",
                        idx === selectedIndex
                          ? "bg-hover text-text-primary"
                          : "text-text-secondary hover:bg-hover/50 hover:text-text-primary"
                      )}
                    >
                      <span className="text-text-disabled flex-shrink-0">{item.icon}</span>
                      <div className="flex-1 min-w-0">
                        <div className="text-[13px] font-medium">{item.label}</div>
                        {item.description && (
                          <div className="text-[11px] text-text-disabled truncate">
                            {item.description}
                          </div>
                        )}
                      </div>
                      {item.shortcut && (
                        <kbd className="text-[11px] text-text-disabled border border-border rounded px-1.5 py-0.5 font-mono flex-shrink-0">
                          {item.shortcut}
                        </kbd>
                      )}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center gap-4 px-4 py-2 border-t border-border text-[11px] text-text-disabled">
          <span>↑↓ navigate</span>
          <span>↵ select</span>
          <span>Esc close</span>
        </div>
      </div>
    </div>
  );
}
