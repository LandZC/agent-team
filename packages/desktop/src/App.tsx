import React, { useEffect } from "react";
import { TitleBar } from "./components/layout/TitleBar";
import { StatusBar } from "./components/layout/StatusBar";
import { AgentPanel } from "./components/agents/AgentPanel";
import { TaskFlow } from "./components/tasks/TaskFlow";
import { LiveOutput } from "./components/logs/LiveOutput";
import { AgentConfig } from "./components/agents/AgentConfig";
import { ChatView } from "./components/agents/ChatView";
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

        {/* Right — Live Output (always visible on main view) */}
        {activeView === "main" && <LiveOutput />}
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
