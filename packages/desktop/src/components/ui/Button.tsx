import React from "react";
import { clsx } from "clsx";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "icon";
  size?: "sm" | "md" | "lg";
  children: React.ReactNode;
}

const variantClasses = {
  primary:
    "bg-indigo hover:bg-indigo-dark text-white border border-indigo/50 shadow-sm",
  secondary:
    "bg-card hover:bg-hover text-text-primary border border-border hover:border-border-active",
  ghost: "bg-transparent hover:bg-hover text-text-secondary hover:text-text-primary border border-transparent",
  danger:
    "bg-rose/10 hover:bg-rose/20 text-rose border border-rose/30",
  icon: "bg-transparent hover:bg-hover text-text-secondary hover:text-text-primary border border-transparent p-0",
};

const sizeClasses = {
  sm: "px-3 py-1.5 text-[13px] h-7",
  md: "px-4 py-2 text-[14px] h-9",
  lg: "px-5 py-2.5 text-[14px] h-10",
};

export function Button({
  variant = "secondary",
  size = "md",
  children,
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      className={clsx(
        "inline-flex items-center gap-2 rounded-md font-medium transition-all duration-150",
        "disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo",
        variant !== "icon" && sizeClasses[size],
        variantClasses[variant],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}
