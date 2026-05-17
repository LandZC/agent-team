import React from "react";
import { Search, Settings, Plus, X } from "lucide-react";
import { useStore } from "../../store";
import { GlobalModelSelector } from "../ui/ModelSelector";

export function TitleBar() {
  const {
    projects,
    activeProjectId,
    setActiveProject,
    setSettingsOpen,
    setCommandPaletteOpen,
  } = useStore();

  return (
    <div
      className="flex items-center h-9 bg-surface border-b border-border px-3 gap-2 flex-shrink-0 select-none"
      data-tauri-drag-region
    >
      {/* Window traffic lights placeholder (Tauri decorations handles actual) */}
      <div className="flex items-center gap-1.5 mr-2">
        <div className="w-3 h-3 rounded-full bg-rose/60" />
        <div className="w-3 h-3 rounded-full bg-amber/60" />
        <div className="w-3 h-3 rounded-full bg-emerald/60" />
      </div>

      {/* Project Tabs */}
      <div className="flex items-center gap-1 flex-1 min-w-0 overflow-x-auto">
        {projects.map((project) => (
          <button
            key={project.id}
            onClick={() => setActiveProject(project.id)}
            className={`flex items-center gap-2 px-3 py-1 rounded-md text-[13px] font-medium transition-all duration-150 flex-shrink-0 ${
              activeProjectId === project.id
                ? "bg-hover text-text-primary border border-border-active"
                : "text-text-secondary hover:text-text-primary hover:bg-hover/50"
            }`}
          >
            <span>{project.name}</span>
            {projects.length > 1 && (
              <X
                size={12}
                className="text-text-disabled hover:text-text-secondary"
                onClick={(e) => {
                  e.stopPropagation();
                  // Would close project — not implemented for now
                }}
              />
            )}
          </button>
        ))}
        <button className="flex items-center gap-1 px-2 py-1 rounded-md text-text-disabled hover:text-text-secondary hover:bg-hover/50 transition-all duration-150 text-[13px]">
          <Plus size={14} />
        </button>
      </div>

      {/* Right controls */}
      <div className="flex items-center gap-1 ml-auto flex-shrink-0">
        {/* 模型选择器（精简模式） */}
        <GlobalModelSelector compact />

        <div className="w-px h-4 bg-border mx-1" />

        <button
          onClick={() => setCommandPaletteOpen(true)}
          className="flex items-center gap-2 px-3 py-1 rounded-md text-[13px] text-text-secondary hover:text-text-primary hover:bg-hover transition-all duration-150"
        >
          <Search size={14} />
          <span className="text-text-disabled text-[11px]">Ctrl+K</span>
        </button>
        <button
          onClick={() => setSettingsOpen(true)}
          className="p-1.5 rounded-md text-text-secondary hover:text-text-primary hover:bg-hover transition-all duration-150"
          title="Settings (Ctrl+,)"
        >
          <Settings size={14} />
        </button>
      </div>
    </div>
  );
}
