import React, { useEffect } from "react";
import { TitleBar } from "./components/layout/TitleBar";
import { StatusBar } from "./components/layout/StatusBar";
import { AgentPanel } from "./components/agents/AgentPanel";
import { TaskFlow } from "./components/tasks/TaskFlow";
import { LiveOutput } from "./components/logs/LiveOutput";
import { LogPanel } from "./components/logs/LogPanel";
import { AgentConfig } from "./components/agents/AgentConfig";
import { ChatView } from "./components/agents/ChatView";
import { AgentDetailView } from "./components/agents/AgentDetail";
import { AgentComparisonView } from "./components/agents/AgentComparison";
import { TaskResult } from "./components/tasks/TaskResult";
import { SettingsPanel } from "./components/settings/SettingsPanel";
import { CommandPalette } from "./components/command-palette/CommandPalette";
import { ToastContainer } from "./components/ui/Toast";
import { useStore } from "./store";
import { useKeyboard } from "./hooks/useKeyboard";

export default function App() {
  const {
    loadAll,
    setupEventListener,
    isSettingsOpen,
    setSettingsOpen,
    isCommandPaletteOpen,
    setCommandPaletteOpen,
    activeView,
    compareAgentIds,
    setActiveView,
    // P1-7: task result view
    resultTaskId,
    tasks,
    setResultTask,
  } = useStore();

  // Global keyboard shortcuts
  useKeyboard();

  useEffect(() => {
    // Load initial data
    loadAll();

    // Setup real-time event listener
    let cleanup: (() => void) | null = null;
    setupEventListener().then((unlisten) => {
      cleanup = unlisten;
    });

    return () => {
      cleanup?.();
    };
  }, []);

  return (
    <div className="flex flex-col h-full bg-void text-text-primary overflow-hidden">
      {/* Title Bar */}
      <TitleBar />

      {/* Main Content */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left — Agent Panel (always visible on main view) */}
        {activeView === "main" && <AgentPanel />}

        {/* Center — varies by view */}
        {activeView === "main" && <TaskFlow />}
        {activeView === "agent-config" && <AgentConfig />}
        {activeView === "chat" && <ChatView />}
        {activeView === "agent-detail" && <AgentDetailView />}
        {activeView === "agent-compare" && (
          <AgentComparisonView
            agentIds={compareAgentIds}
            onClose={() => setActiveView("main")}
          />
        )}
        {/* P1-7: Task Result Panel */}
        {activeView === "task-result" && (() => {
          const resultTask = resultTaskId ? tasks.find((t) => t.id === resultTaskId) : null;
          return resultTask ? (
            <TaskResult task={resultTask} onBack={() => setResultTask(null)} />
          ) : null;
        })()}

        {/* Right — Log Panel (always visible on main view) */}
        {activeView === "main" && <LogPanel />}
      </div>

      {/* Status Bar */}
      <StatusBar />

      {/* Overlays */}
      <SettingsPanel isOpen={isSettingsOpen} onClose={() => setSettingsOpen(false)} />
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
      />

      {/* Toasts */}
      <ToastContainer />
    </div>
  );
}
