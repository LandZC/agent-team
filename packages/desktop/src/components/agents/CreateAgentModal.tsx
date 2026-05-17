import React, { useState } from "react";
import { Modal } from "../ui/Modal";
import { Input, Textarea, Select } from "../ui/Input";
import { Button } from "../ui/Button";
import { useStore } from "../../store";

interface CreateAgentModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const MODEL_OPTIONS = [
  { value: "claude-sonnet-4", label: "Claude Sonnet 4" },
  { value: "claude-opus-4", label: "Claude Opus 4" },
  { value: "gpt-4o", label: "GPT-4o" },
  { value: "gemini-1.5-pro", label: "Gemini 1.5 Pro" },
];

export function CreateAgentModal({ isOpen, onClose }: CreateAgentModalProps) {
  const { createAgent } = useStore();
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    name: "",
    role: "",
    description: "",
    model: "claude-sonnet-4",
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name || !form.role) return;
    setLoading(true);
    try {
      await createAgent(form);
      onClose();
      setForm({ name: "", role: "", description: "", model: "claude-sonnet-4" });
    } catch {
      // Error handled in store
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Create Agent" size="md">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Input
          label="Name"
          value={form.name}
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          placeholder="e.g. Programmer"
          required
        />
        <Input
          label="Role"
          value={form.role}
          onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
          placeholder="e.g. programmer"
          required
        />
        <Textarea
          label="Description"
          value={form.description}
          onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          placeholder="What does this agent do?"
          rows={3}
        />
        <Select
          label="Model"
          value={form.model}
          onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
          options={MODEL_OPTIONS}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={loading || !form.name || !form.role}>
            {loading ? "Creating..." : "Create Agent"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
