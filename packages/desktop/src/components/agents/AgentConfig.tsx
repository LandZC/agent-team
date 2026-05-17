import React, { useState, useEffect } from "react";
import { ArrowLeft, Save, X } from "lucide-react";
import { Input, Textarea, Select } from "../ui/Input";
import { Button } from "../ui/Button";
import { Badge } from "../ui/Badge";
import { useStore } from "../../store";

const MODEL_OPTIONS = [
  { value: "claude-sonnet-4", label: "Claude Sonnet 4" },
  { value: "claude-opus-4", label: "Claude Opus 4" },
  { value: "gpt-4o", label: "GPT-4o" },
  { value: "gemini-1.5-pro", label: "Gemini 1.5 Pro" },
];

export function AgentConfig() {
  const { agents, editingAgentId, setEditingAgent, updateAgent } = useStore();
  const agent = agents.find((a) => a.id === editingAgentId);

  const [form, setForm] = useState({
    name: "",
    role: "",
    description: "",
    model: "claude-sonnet-4",
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (agent) {
      setForm({
        name: agent.name,
        role: agent.role,
        description: agent.description,
        model: agent.model,
      });
    }
  }, [agent]);

  if (!agent) {
    return (
      <div className="flex-1 flex items-center justify-center text-text-secondary">
        Agent not found
      </div>
    );
  }

  const handleSave = async () => {
    setLoading(true);
    try {
      await updateAgent({ id: agent.id, ...form });
      setEditingAgent(null);
    } catch {
      // Error handled in store
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-void">
      {/* Header */}
      <div className="flex items-center gap-3 px-6 py-4 border-b border-border bg-surface">
        <button
          onClick={() => setEditingAgent(null)}
          className="flex items-center gap-2 text-text-secondary hover:text-text-primary transition-colors"
        >
          <ArrowLeft size={16} />
          <span className="text-[14px]">Back to Task Board</span>
        </button>
        <div className="h-4 w-px bg-border" />
        <h1 className="text-[16px] font-semibold text-text-primary">
          Agent Config — {agent.name}
        </h1>
        <Badge variant={agent.status === "working" ? "warning" : "success"} className="ml-auto">
          {agent.status}
        </Badge>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-2xl mx-auto flex flex-col gap-6">
          {/* Basic Info */}
          <section className="bg-card rounded-lg border border-border p-5">
            <h2 className="text-[14px] font-semibold text-text-primary mb-4">Basic Info</h2>
            <div className="flex flex-col gap-4">
              <div className="text-[12px] text-text-disabled">
                <span className="text-text-secondary">ID:</span> {agent.id}
              </div>
              <Input
                label="Display Name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Agent display name"
              />
              <Input
                label="Role"
                value={form.role}
                onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
                placeholder="Agent role identifier"
              />
              <Textarea
                label="Description"
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="What does this agent do?"
                rows={3}
              />
            </div>
          </section>

          {/* Model & Permissions */}
          <section className="bg-card rounded-lg border border-border p-5">
            <h2 className="text-[14px] font-semibold text-text-primary mb-4">
              Permissions & Model
            </h2>
            <div className="flex flex-col gap-4">
              <Select
                label="Model"
                value={form.model}
                onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
                options={MODEL_OPTIONS}
              />

              <div>
                <label className="text-[12px] font-medium text-text-secondary uppercase tracking-wide">
                  Tool Permissions
                </label>
                <div className="flex flex-wrap gap-2 mt-2">
                  {["read", "write", "bash", "web", "image"].map((tool) => (
                    <label key={tool} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        defaultChecked={tool === "read" || tool === "write"}
                        className="w-4 h-4 rounded border-border bg-card accent-indigo"
                      />
                      <span className="text-[13px] text-text-secondary">{tool}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[12px] font-medium text-text-secondary uppercase tracking-wide">
                  Directory Access
                </label>
                <div className="mt-2 rounded-md border border-border overflow-hidden">
                  {[
                    { path: ".aiworkspace/**", access: "read/write" },
                    { path: "workspace/**", access: "read only" },
                    { path: "project/**", access: "read only" },
                  ].map((item, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between px-3 py-2 text-[13px] border-b border-border last:border-b-0"
                    >
                      <code className="font-mono text-indigo-light">{item.path}</code>
                      <span className="text-text-secondary text-[12px]">{item.access}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Skills */}
          <section className="bg-card rounded-lg border border-border p-5">
            <h2 className="text-[14px] font-semibold text-text-primary mb-4">Skills</h2>
            <div className="text-[13px] text-text-disabled italic">
              No skills configured. Skills management coming soon.
            </div>
            <button className="mt-3 text-[13px] text-indigo-light hover:text-indigo transition-colors">
              + Add Skill
            </button>
          </section>

          {/* SOUL.md */}
          <section className="bg-card rounded-lg border border-border p-5">
            <h2 className="text-[14px] font-semibold text-text-primary mb-4">SOUL.md</h2>
            <div className="bg-surface rounded-md border border-border p-4 font-mono text-[13px] text-text-secondary min-h-[120px] leading-relaxed">
              <div className="text-text-disabled italic">
                # SOUL.md — {agent.name}
                <br />
                <br />
                Agent personality configuration would be edited here.
                <br />
                Monaco Editor integration coming soon.
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Footer actions */}
      <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-border bg-surface">
        <Button variant="ghost" onClick={() => setEditingAgent(null)}>
          Cancel
        </Button>
        <Button variant="primary" onClick={handleSave} disabled={loading}>
          <Save size={14} />
          {loading ? "Saving..." : "Save Config"}
        </Button>
      </div>
    </div>
  );
}
