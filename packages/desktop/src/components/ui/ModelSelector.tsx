/**
 * ModelSelector — 模型选择下拉组件
 *
 * 功能：
 * - 显示当前选中的模型
 * - 点击展开按 provider 分组的模型列表
 * - 支持快速切换（类似 Cursor 的模型切换体验）
 * - 显示模型简介（速度、成本、描述）
 */

import React, { useState, useRef, useEffect } from "react";
import { ChevronDown, Zap, DollarSign, CheckCircle2 } from "lucide-react";
import { clsx } from "clsx";
import { useStore } from "../../store";

// ─── 模型数据（与后端 model-catalog.ts 保持同步）─────────────────────────────

interface ModelInfo {
  id: string;
  displayName: string;
  provider: string;
  description: string;
  speed: "fast" | "medium" | "slow";
  cost: "low" | "medium" | "high" | "very-high";
  recommended?: boolean;
}

interface ProviderGroup {
  provider: string;
  displayName: string;
  models: ModelInfo[];
}

// 前端维护的模型目录（与 model-catalog.ts 同步）
const PROVIDER_CATALOG: ProviderGroup[] = [
  {
    provider: "anthropic",
    displayName: "Anthropic",
    models: [
      {
        id: "claude-opus-4-20250514",
        displayName: "Claude Opus 4",
        provider: "anthropic",
        description: "性能最强，推理最深，成本最高",
        speed: "slow",
        cost: "very-high",
      },
      {
        id: "claude-sonnet-4-20250514",
        displayName: "Claude Sonnet 4",
        provider: "anthropic",
        description: "性能与成本的最佳平衡，推荐日常使用",
        speed: "medium",
        cost: "medium",
        recommended: true,
      },
      {
        id: "claude-3-5-sonnet-20241022",
        displayName: "Claude 3.5 Sonnet",
        provider: "anthropic",
        description: "上一代旗舰，稳定可靠",
        speed: "medium",
        cost: "medium",
      },
      {
        id: "claude-haiku-4-5-20251001",
        displayName: "Claude Haiku 4.5",
        provider: "anthropic",
        description: "最快最便宜，适合简单任务",
        speed: "fast",
        cost: "low",
      },
    ],
  },
  {
    provider: "openai",
    displayName: "OpenAI",
    models: [
      {
        id: "gpt-4o",
        displayName: "GPT-4o",
        provider: "openai",
        description: "多模态旗舰，性能卓越",
        speed: "medium",
        cost: "high",
        recommended: true,
      },
      {
        id: "gpt-4o-mini",
        displayName: "GPT-4o Mini",
        provider: "openai",
        description: "轻量版 GPT-4o，高性价比",
        speed: "fast",
        cost: "low",
      },
      {
        id: "o3",
        displayName: "o3",
        provider: "openai",
        description: "最强推理模型，适合极复杂任务",
        speed: "slow",
        cost: "very-high",
      },
    ],
  },
  {
    provider: "deepseek",
    displayName: "DeepSeek",
    models: [
      {
        id: "deepseek-chat",
        displayName: "DeepSeek V3",
        provider: "deepseek",
        description: "强大的通用模型，成本极低",
        speed: "medium",
        cost: "low",
        recommended: true,
      },
      {
        id: "deepseek-reasoner",
        displayName: "DeepSeek R1",
        provider: "deepseek",
        description: "推理增强型，适合复杂逻辑",
        speed: "slow",
        cost: "medium",
      },
    ],
  },
];

// ─── 工具函数 ─────────────────────────────────────────────────────────────────

function speedIcon(speed: ModelInfo["speed"]) {
  switch (speed) {
    case "fast": return "🚀";
    case "medium": return "⚡";
    case "slow": return "🐢";
  }
}

function costColor(cost: ModelInfo["cost"]): string {
  switch (cost) {
    case "low": return "text-emerald";
    case "medium": return "text-amber";
    case "high": return "text-rose/70";
    case "very-high": return "text-rose";
  }
}

function toQualifiedId(provider: string, modelId: string): string {
  return `${provider}/${modelId}`;
}

function getModelDisplayName(qualifiedId: string): string {
  const [provider, ...rest] = qualifiedId.split("/");
  const modelId = rest.join("/");
  for (const group of PROVIDER_CATALOG) {
    if (group.provider === provider) {
      const model = group.models.find((m) => m.id === modelId);
      if (model) return model.displayName;
    }
  }
  // Fallback: 显示 model ID 的最后一段
  return modelId || qualifiedId;
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface ModelSelectorProps {
  /** 当前选中的模型 (qualified ID: provider/model-id) */
  value: string;
  /** 切换模型时的回调 */
  onChange: (qualifiedId: string) => void;
  /** 可用 providers（由设置中的 API Key 决定）*/
  availableProviders?: string[];
  /** 是否精简模式（仅显示名称，不显示详情） */
  compact?: boolean;
  /** 额外的 className */
  className?: string;
}

// ─── ModelSelector 组件 ───────────────────────────────────────────────────────

export function ModelSelector({
  value,
  onChange,
  availableProviders,
  compact = false,
  className,
}: ModelSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // 点击外部关闭
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // 过滤可用的 provider
  const visibleGroups = availableProviders
    ? PROVIDER_CATALOG.filter((g) => availableProviders.includes(g.provider))
    : PROVIDER_CATALOG;

  const displayName = getModelDisplayName(value);

  const handleSelect = (provider: string, modelId: string) => {
    onChange(toQualifiedId(provider, modelId));
    setIsOpen(false);
  };

  return (
    <div ref={ref} className={clsx("relative", className)}>
      {/* Trigger button */}
      <button
        onClick={() => setIsOpen((prev) => !prev)}
        className={clsx(
          "flex items-center gap-1.5 rounded-md transition-all",
          compact
            ? "px-2 py-1 text-[12px] text-text-secondary hover:text-text-primary hover:bg-hover"
            : "px-3 py-1.5 text-[13px] text-text-secondary hover:text-text-primary hover:bg-hover border border-border hover:border-border-active"
        )}
        title={value}
      >
        <span className="font-medium">{displayName}</span>
        <ChevronDown
          size={compact ? 12 : 14}
          className={clsx("transition-transform", isOpen && "rotate-180")}
        />
      </button>

      {/* Dropdown */}
      {isOpen && (
        <div className="absolute z-[200] mt-1 min-w-[280px] bg-surface border border-border rounded-lg shadow-2xl animate-slide-up overflow-hidden">
          {visibleGroups.length === 0 ? (
            <div className="px-4 py-3 text-[13px] text-text-disabled">
              未配置任何 API Key
            </div>
          ) : (
            <div className="max-h-[360px] overflow-y-auto py-1">
              {visibleGroups.map((group, gi) => (
                <div key={group.provider}>
                  {gi > 0 && <div className="h-px bg-border mx-2 my-1" />}
                  {/* Provider header */}
                  <div className="px-3 py-1.5 text-[11px] font-semibold text-text-disabled uppercase tracking-wider">
                    {group.displayName}
                  </div>
                  {/* Models */}
                  {group.models.map((model) => {
                    const qualId = toQualifiedId(model.provider, model.id);
                    const isSelected = qualId === value;
                    return (
                      <button
                        key={model.id}
                        onClick={() => handleSelect(model.provider, model.id)}
                        className={clsx(
                          "w-full flex items-start gap-3 px-3 py-2 text-left transition-colors",
                          isSelected
                            ? "bg-indigo/10 text-text-primary"
                            : "text-text-secondary hover:text-text-primary hover:bg-hover"
                        )}
                      >
                        {/* Check icon */}
                        <div className="mt-0.5 w-4 flex-shrink-0">
                          {isSelected && (
                            <CheckCircle2 size={14} className="text-indigo" />
                          )}
                        </div>

                        {/* Model info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-[13px] font-medium text-text-primary truncate">
                              {model.displayName}
                            </span>
                            {model.recommended && (
                              <span className="text-[10px] px-1.5 py-0.5 bg-indigo/20 text-indigo-light rounded">
                                推荐
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 mt-0.5">
                            <span className="text-[11px] text-text-disabled truncate">
                              {model.description}
                            </span>
                          </div>
                          {!compact && (
                            <div className="flex items-center gap-3 mt-1">
                              <span className="text-[11px] text-text-disabled">
                                {speedIcon(model.speed)} {model.speed === "fast" ? "快速" : model.speed === "medium" ? "中速" : "较慢"}
                              </span>
                              <span className={clsx("text-[11px]", costColor(model.cost))}>
                                $$ {model.cost === "low" ? "低" : model.cost === "medium" ? "中" : model.cost === "high" ? "高" : "很高"}
                              </span>
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── 便捷组件：使用全局 store 的 ModelSelector ────────────────────────────────

/**
 * 连接到全局 store 的模型选择器（用于 TitleBar / 全局状态）
 */
export function GlobalModelSelector({ compact = false }: { compact?: boolean }) {
  const { settings, currentModel, setCurrentModel } = useStore();

  // 根据 API Key 推断可用 providers
  const availableProviders = settings
    ? inferAvailableProviders(settings.api_keys ?? {})
    : undefined;

  return (
    <ModelSelector
      value={currentModel ?? settings?.default_model ?? "anthropic/claude-sonnet-4-20250514"}
      onChange={setCurrentModel}
      availableProviders={availableProviders}
      compact={compact}
    />
  );
}

/**
 * 从 API Keys 配置推断可用的 providers
 */
function inferAvailableProviders(apiKeys: Record<string, string>): string[] {
  const providers: string[] = [];
  if (apiKeys["anthropic"] || apiKeys["ANTHROPIC_API_KEY"]) providers.push("anthropic");
  if (apiKeys["openai"] || apiKeys["OPENAI_API_KEY"]) providers.push("openai");
  if (apiKeys["deepseek"] || apiKeys["DEEPSEEK_API_KEY"]) providers.push("deepseek");
  // 如果没有任何配置，显示全部（降级处理）
  return providers.length > 0 ? providers : ["anthropic", "openai", "deepseek"];
}
