import React from "react";
import { clsx } from "clsx";

interface ProgressBarProps {
  value?: number; // 0-100, undefined = indeterminate
  variant?: "default" | "success" | "warning" | "error";
  size?: "sm" | "md";
  className?: string;
}

const variantColors = {
  default: "bg-indigo",
  success: "bg-emerald",
  warning: "bg-amber",
  error: "bg-rose",
};

export function ProgressBar({
  value,
  variant = "default",
  size = "sm",
  className,
}: ProgressBarProps) {
  const isIndeterminate = value === undefined;
  const clampedValue = isIndeterminate ? 0 : Math.min(100, Math.max(0, value));

  return (
    <div
      className={clsx(
        "w-full bg-surface rounded-full overflow-hidden",
        size === "sm" ? "h-1" : "h-1.5",
        className
      )}
    >
      {isIndeterminate ? (
        <div
          className={clsx(
            "h-full rounded-full",
            variantColors[variant],
            "animate-pulse w-1/3"
          )}
          style={{
            background: `linear-gradient(90deg, transparent, var(--color-indigo), transparent)`,
            backgroundSize: "200% 100%",
            animation: "shimmer 1.5s infinite",
          }}
        />
      ) : (
        <div
          className={clsx("h-full rounded-full transition-all duration-300", variantColors[variant])}
          style={{ width: `${clampedValue}%` }}
        />
      )}
    </div>
  );
}
