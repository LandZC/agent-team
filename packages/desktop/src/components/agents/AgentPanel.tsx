import React, { useState } from "react";
import { Plus, Search, ChevronLeft, ChevronRight } from "lucide-react";
import { useStore } from "../../store";
import { AgentRow } from "./AgentRow";
import { CreateAgentModal } from "./CreateAgentModal";
import type { Agent } from "../../types";

export function AgentPanel() {
  const {
    agents,
    tasks,
    selectedAgentId,
    selectAgent,
    isAgentPanelCollapsed,
    toggleAgentPanel,
    setEditingAgent,
    setChatAgent,
    setAgentDetailView,
  } = useStore();

  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [dragOverAgentId, setDragOverAgentId] = useState<string | null>(null);
  const { assignTask } = useStore();

  const filtered = agents.filter(
    (a) =>
      !search ||
      a.name.toLowerCase().includes(search.toLowerCase()) ||
      a.role.toLowerCase().includes(search.toLowerCase())
  );

  const getAgentTask = (agentId: string) => {
    return tasks.find(
      (t) => t.agent_id === agentId && t.status === "in_progress"
    );
  };

  const handleDrop = (e: React.DragEvent, agentId: string) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData("taskId");
    if (taskId) {
      assignTask(taskId, agentId);
    }
    setDragOverAgentId(null);
  };

  const handleDragOver = (e: React.DragEvent, agentId: string) => {
    e.preventDefault();
    setDragOverAgentId(agentId);
  };

  const handleDragLeave = () => {
    setDragOverAgentId(null);
  };

  if (isAgentPanelCollapsed) {
    return (
      <div className="flex flex-col items-center py-3 gap-2 w-14 border-r border-border bg-surface flex-shrink-0">
        <button
          onClick={toggleAgentPanel}
          className="p-1.5 rounded-md text-text-secondary hover:text-text-primary hover:bg-hover transition-all"
          title="Expand agents"
        >
          <ChevronRight size={14} />
        </button>
        <div className="flex flex-col gap-2 mt-2">
          {agents.slice(0, 8).map((agent) => (
            <button
              key={agent.id}
              onClick={() => selectAgent(agent.id)}
              className={`w-8 h-8 rounded-lg flex items-center justify-center text-[13px] font-semibold transition-all ${
                selectedAgentId === agent.id
                  ? "bg-indigo/20 text-indigo-light border border-indigo/30"
                  : "bg-card text-text-secondary hover:bg-hover border border-border"
              }`}
              title={agent.name}
            >
              {agent.name[0].toUpperCase()}
              {/* Status dot */}
              <div
                className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-surface ${
                  agent.status === "working"
                    ? "agent-dot-working"
                    : agent.status === "error"
                    ? "agent-dot-error"
                    : agent.status === "standby"
                    ? "agent-dot-standby"
                    : "agent-dot-idle"
                }`}
              />
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col w-60 border-r border-border bg-surface flex-shrink-0 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-border">
        <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider">
          Agents
        </span>
        <button
          onClick={toggleAgentPanel}
          className="text-text-disabled hover:text-text-secondary transition-colors"
          title="Collapse"
        >
          <ChevronLeft size={14} />
        </button>
      </div>

      {/* Search */}
      <div className="px-2 py-2 border-b border-border">
        <div className="flex items-center gap-2 bg-card border border-border rounded-md px-2 py-1.5">
          <Search size={12} className="text-text-disabled flex-shrink-0" />
          <input
            type="text"
            placeholder="Search agents..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 text-[13px] bg-transparent border-none outline-none text-text-primary placeholder:text-text-disabled"
          />
        </div>
      </div>

      {/* Agent list */}
      <div className="flex-1 overflow-y-auto py-1">
        {filtered.length === 0 ? (
          <div className="px-3 py-4 text-center text-[13px] text-text-disabled">
            {search ? "No agents found" : "No agents yet"}
          </div>
        ) : (
          filtered.map((agent) => (
            <AgentRow
              key={agent.id}
              agent={agent}
              currentTask={getAgentTask(agent.id)}
              isSelected={selectedAgentId === agent.id}
              isDragOver={dragOverAgentId === agent.id}
              onSelect={() => selectAgent(agent.id)}
              onEdit={() => setEditingAgent(agent.id)}
              onChat={() => setChatAgent(agent.id)}
              onDetail={() => setAgentDetailView(agent.id)}
              onDrop={(e) => handleDrop(e, agent.id)}
              onDragOver={(e) => handleDragOver(e, agent.id)}
              onDragLeave={handleDragLeave}
            />
          ))
        )}
      </div>

      {/* Create agent button */}
      <div className="px-2 py-2 border-t border-border">
        <button
          onClick={() => setShowCreate(true)}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-[13px] text-text-secondary hover:text-text-primary hover:bg-hover border border-dashed border-border hover:border-border-active transition-all"
        >
          <Plus size={14} />
          <span>Create Agent</span>
        </button>
      </div>

      <CreateAgentModal isOpen={showCreate} onClose={() => setShowCreate(false)} />
    </div>
  );
}
