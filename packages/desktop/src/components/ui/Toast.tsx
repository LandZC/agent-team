import React from "react";
import { clsx } from "clsx";
import { CheckCircle, XCircle, AlertTriangle, Info, X } from "lucide-react";
import { useStore, type Toast } from "../../store";

const icons = {
  success: CheckCircle,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

const colorClasses = {
  success: "border-emerald/30 bg-emerald/5 text-emerald",
  error: "border-rose/30 bg-rose/5 text-rose",
  warning: "border-amber/30 bg-amber/5 text-amber",
  info: "border-sky/30 bg-sky/5 text-sky",
};

function ToastItem({ toast }: { toast: Toast }) {
  const removeToast = useStore((s) => s.removeToast);
  const Icon = icons[toast.type];

  return (
    <div
      className={clsx(
        "flex items-start gap-3 px-4 py-3 rounded-lg border backdrop-blur-sm",
        "animate-slide-up shadow-lg w-72",
        "bg-card",
        colorClasses[toast.type]
      )}
    >
      <Icon size={16} className="mt-0.5 flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-medium text-text-primary">{toast.title}</p>
        {toast.message && (
          <p className="text-[12px] text-text-secondary mt-0.5 truncate">{toast.message}</p>
        )}
      </div>
      <button
        onClick={() => removeToast(toast.id)}
        className="text-text-disabled hover:text-text-secondary transition-colors flex-shrink-0"
      >
        <X size={14} />
      </button>
    </div>
  );
}

export function ToastContainer() {
  const toasts = useStore((s) => s.toasts);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-10 right-4 z-[9999] flex flex-col gap-2 pointer-events-none">
      {toasts.map((toast) => (
        <div key={toast.id} className="pointer-events-auto">
          <ToastItem toast={toast} />
        </div>
      ))}
    </div>
  );
}
