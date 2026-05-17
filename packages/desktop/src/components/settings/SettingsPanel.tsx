import React, { useState, useEffect } from "react";
import { X, Sun, Moon, Save, Key } from "lucide-react";
import { clsx } from "clsx";
import { Select } from "../ui/Input";
import { Button } from "../ui/Button";
import { useStore } from "../../store";
import { ModelSelector } from "../ui/ModelSelector";
import type { Settings } from "../../types";

interface SettingsPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

// 模型选项已由 ModelSelector 组件接管，不需要这里的静态列表

const LOG_LEVEL_OPTIONS = [
  { value: "debug", label: "Debug" },
  { value: "info", label: "Info" },
  { value: "warn", label: "Warning" },
  { value: "error", label: "Error" },
];

const SHORTCUT_GROUPS = [
  {
    title: "Navigation",
    shortcuts: [
      { label: "Command Palette", key: "Ctrl+K" },
      { label: "New Task", key: "Ctrl+N" },
      { label: "Settings", key: "Ctrl+," },
      { label: "Switch Project", key: "Ctrl+Tab" },
    ],
  },
  {
    title: "Panels",
    shortcuts: [
      { label: "Focus Agent List", key: "Ctrl+1" },
      { label: "Focus Task Flow", key: "Ctrl+2" },
      { label: "Focus Live Output", key: "Ctrl+3" },
      { label: "Fullscreen Log", key: "Ctrl+L" },
    ],
  },
  {
    title: "Actions",
    shortcuts: [
      { label: "Send Task", key: "Ctrl+Enter" },
      { label: "Close Modal", key: "Esc" },
      { label: "Search", key: "Ctrl+F" },
    ],
  },
];

export function SettingsPanel({ isOpen, onClose }: SettingsPanelProps) {
  const { settings, saveSettings, theme, setTheme } = useStore();
  const [form, setForm] = useState<Settings>({
    theme: "dark",
    default_model: "anthropic/claude-sonnet-4-20250514",
    api_key: "",
    log_level: "info",
    auto_assign: true,
    api_keys: {},
  });
  const [activeSection, setActiveSection] = useState("general");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (settings) {
      setForm(settings);
    }
  }, [settings]);

  const handleSave = async () => {
    setLoading(true);
    try {
      await saveSettings(form);
      onClose();
    } catch {
      //
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-[900] bg-void/50 backdrop-blur-sm animate-fade-in"
          onClick={onClose}
        />
      )}

      {/* Drawer */}
      <div
        className={clsx(
          "fixed top-0 right-0 h-full w-[480px] bg-surface border-l border-border z-[901]",
          "flex flex-col shadow-2xl transition-transform duration-300 ease-out",
          isOpen ? "translate-x-0" : "translate-x-full"
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <h2 className="text-[16px] font-semibold text-text-primary">Settings</h2>
          <button
            onClick={onClose}
            className="text-text-disabled hover:text-text-secondary transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 px-4 py-2 border-b border-border">
          {["general", "model", "shortcuts", "advanced"].map((s) => (
            <button
              key={s}
              onClick={() => setActiveSection(s)}
              className={clsx(
                "px-3 py-1.5 rounded-md text-[13px] font-medium capitalize transition-all",
                activeSection === s
                  ? "bg-hover text-text-primary"
                  : "text-text-secondary hover:text-text-primary hover:bg-hover/50"
              )}
            >
              {s}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeSection === "general" && (
            <div className="flex flex-col gap-6">
              {/* Theme */}
              <div>
                <label className="text-[12px] font-medium text-text-secondary uppercase tracking-wide block mb-2">
                  Theme
                </label>
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setForm((f) => ({ ...f, theme: "dark" }));
                      setTheme("dark");
                    }}
                    className={clsx(
                      "flex items-center gap-2 px-4 py-2 rounded-md border text-[13px] transition-all",
                      form.theme === "dark"
                        ? "border-indigo bg-indigo/10 text-indigo-light"
                        : "border-border bg-card text-text-secondary hover:border-border-active"
                    )}
                  >
                    <Moon size={14} />
                    Dark
                  </button>
                  <button
                    onClick={() => {
                      setForm((f) => ({ ...f, theme: "light" }));
                      setTheme("light");
                    }}
                    className={clsx(
                      "flex items-center gap-2 px-4 py-2 rounded-md border text-[13px] transition-all",
                      form.theme === "light"
                        ? "border-indigo bg-indigo/10 text-indigo-light"
                        : "border-border bg-card text-text-secondary hover:border-border-active"
                    )}
                  >
                    <Sun size={14} />
                    Light
                  </button>
                </div>
              </div>

              {/* Auto-assign */}
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[14px] font-medium text-text-primary">Auto-assign Tasks</p>
                  <p className="text-[12px] text-text-secondary mt-0.5">
                    Automatically assign tasks to available agents
                  </p>
                </div>
                <button
                  onClick={() => setForm((f) => ({ ...f, auto_assign: !f.auto_assign }))}
                  className={clsx(
                    "w-10 h-6 rounded-full transition-colors",
                    form.auto_assign ? "bg-indigo" : "bg-border"
                  )}
                >
                  <div
                    className={clsx(
                      "w-4 h-4 bg-white rounded-full shadow transition-transform mx-1",
                      form.auto_assign ? "translate-x-4" : "translate-x-0"
                    )}
                  />
                </button>
              </div>
            </div>
          )}

          {activeSection === "model" && (
            <div className="flex flex-col gap-6">
              {/* 默认模型选择器 */}
              <div>
                <label className="text-[12px] font-medium text-text-secondary uppercase tracking-wide block mb-2">
                  Default Model
                </label>
                <ModelSelector
                  value={form.default_model || "anthropic/claude-sonnet-4-20250514"}
                  onChange={(id) => setForm((f) => ({ ...f, default_model: id }))}
                />
                <p className="text-[11px] text-text-disabled mt-1.5">
                  所有任务将默认使用此模型（可在创建任务时覆盖）
                </p>
              </div>

              {/* API Keys 配置 — 多 provider */}
              <div>
                <label className="text-[12px] font-medium text-text-secondary uppercase tracking-wide block mb-3">
                  API Keys
                </label>
                <div className="flex flex-col gap-3">
                  {[
                    { provider: "anthropic", label: "Anthropic", placeholder: "sk-ant-..." },
                    { provider: "openai", label: "OpenAI", placeholder: "sk-..." },
                    { provider: "deepseek", label: "DeepSeek", placeholder: "sk-..." },
                  ].map(({ provider, label, placeholder }) => (
                    <div key={provider}>
                      <div className="flex items-center gap-2 mb-1.5">
                        <Key size={12} className="text-text-disabled" />
                        <span className="text-[12px] font-medium text-text-secondary">{label}</span>
                        {(form.api_keys?.[provider] || (provider === "anthropic" && form.api_key)) && (
                          <span className="text-[10px] px-1.5 py-0.5 bg-emerald/20 text-emerald rounded">
                            已配置
                          </span>
                        )}
                      </div>
                      <input
                        type="password"
                        value={form.api_keys?.[provider] || (provider === "anthropic" ? form.api_key : "")}
                        onChange={(e) => {
                          const val = e.target.value;
                          setForm((f) => ({
                            ...f,
                            api_keys: { ...(f.api_keys ?? {}), [provider]: val },
                            // 向后兼容：anthropic key 同时写入 api_key
                            ...(provider === "anthropic" ? { api_key: val } : {}),
                          }));
                        }}
                        placeholder={placeholder}
                        className="w-full bg-card border border-border hover:border-border-active focus:border-indigo rounded-md px-3 py-2 text-[13px] text-text-primary placeholder:text-text-disabled outline-none transition-colors font-mono"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeSection === "shortcuts" && (
            <div className="flex flex-col gap-6">
              {SHORTCUT_GROUPS.map((group) => (
                <div key={group.title}>
                  <h3 className="text-[12px] font-semibold text-text-secondary uppercase tracking-wider mb-3">
                    {group.title}
                  </h3>
                  <div className="flex flex-col gap-2">
                    {group.shortcuts.map((sc) => (
                      <div
                        key={sc.label}
                        className="flex items-center justify-between py-2 border-b border-border/50 last:border-0"
                      >
                        <span className="text-[13px] text-text-secondary">{sc.label}</span>
                        <kbd className="px-2 py-1 bg-card border border-border rounded text-[11px] font-mono text-text-secondary">
                          {sc.key}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeSection === "advanced" && (
            <div className="flex flex-col gap-6">
              <Select
                label="Log Level"
                value={form.log_level}
                onChange={(e) => setForm((f) => ({ ...f, log_level: e.target.value as Settings["log_level"] }))}
                options={LOG_LEVEL_OPTIONS}
              />
              <div>
                <label className="text-[12px] font-medium text-text-secondary uppercase tracking-wide block mb-1">
                  Session Storage
                </label>
                <p className="text-[13px] text-text-disabled font-mono">~/.agentic-os/</p>
              </div>
              <div className="pt-2">
                <button
                  className="text-[13px] text-sky hover:text-sky/80 transition-colors"
                  onClick={() => {
                    // Would open DevTools
                  }}
                >
                  Open Developer Tools
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-border">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSave} disabled={loading}>
            <Save size={14} />
            {loading ? "Saving..." : "Save Settings"}
          </Button>
        </div>
      </div>
    </>
  );
}
