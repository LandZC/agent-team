import React from "react";
import { clsx } from "clsx";

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export function Input({ label, error, className, ...props }: InputProps) {
  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label className="text-[12px] font-medium text-text-secondary uppercase tracking-wide">
          {label}
        </label>
      )}
      <input
        className={clsx(
          "bg-card border rounded-md px-3 py-2 text-[14px] text-text-primary",
          "placeholder:text-text-disabled transition-colors duration-150",
          "focus:outline-none focus:border-indigo",
          error ? "border-rose" : "border-border hover:border-border-active",
          className
        )}
        {...props}
      />
      {error && <span className="text-[12px] text-rose">{error}</span>}
    </div>
  );
}

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export function Textarea({ label, error, className, ...props }: TextareaProps) {
  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label className="text-[12px] font-medium text-text-secondary uppercase tracking-wide">
          {label}
        </label>
      )}
      <textarea
        className={clsx(
          "bg-card border rounded-md px-3 py-2 text-[14px] text-text-primary resize-none",
          "placeholder:text-text-disabled transition-colors duration-150",
          "focus:outline-none focus:border-indigo",
          error ? "border-rose" : "border-border hover:border-border-active",
          className
        )}
        {...props}
      />
      {error && <span className="text-[12px] text-rose">{error}</span>}
    </div>
  );
}

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: { value: string; label: string }[];
}

export function Select({ label, options, className, ...props }: SelectProps) {
  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label className="text-[12px] font-medium text-text-secondary uppercase tracking-wide">
          {label}
        </label>
      )}
      <select
        className={clsx(
          "bg-card border border-border hover:border-border-active rounded-md px-3 py-2",
          "text-[14px] text-text-primary transition-colors duration-150",
          "focus:outline-none focus:border-indigo",
          "[&>option]:bg-card [&>option]:text-text-primary",
          className
        )}
        {...props}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
