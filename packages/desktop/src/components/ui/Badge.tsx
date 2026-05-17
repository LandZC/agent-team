import React from "react";
import { clsx } from "clsx";

interface BadgeProps {
  variant?: "default" | "success" | "warning" | "error" | "info" | "muted";
  children: React.ReactNode;
  className?: string;
}

const variantClasses = {
  default: "bg-indigo/20 text-indigo-light border border-indigo/30",
  success: "bg-emerald/10 text-emerald border border-emerald/20",
  warning: "bg-amber/10 text-amber border border-amber/20",
  error: "bg-rose/10 text-rose border border-rose/20",
  info: "bg-sky/10 text-sky border border-sky/20",
  muted: "bg-card text-text-secondary border border-border",
};

export function Badge({ variant = "default", children, className }: BadgeProps) {
  return (
    <span
      className={clsx(
        "inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wide",
        variantClasses[variant],
        className
      )}
    >
      {children}
    </span>
  );
}
