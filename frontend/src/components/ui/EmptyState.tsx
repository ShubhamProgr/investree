"use client";

import { ArrowRight, Plus } from "lucide-react";

interface EmptyStateProps {
  title: string;
  description?: string;
  actionLabel?: string;
  actionIcon?: React.ComponentType<{ size?: number }>;
  onAction?: () => void;
  className?: string;
}

export default function EmptyState({
  title,
  description,
  actionLabel,
  actionIcon: ActionIcon,
  onAction,
  className,
}: EmptyStateProps) {
  return (
    <div className={`flex flex-col items-center justify-center py-12 text-center ${className || ""}`}>
      <div className="w-16 h-16 rounded-2xl border border-[rgba(148,163,184,0.2)] bg-[rgba(148,163,184,0.05)] flex items-center justify-center text-muted mb-4">
        {ActionIcon ? <ActionIcon size={24} /> : <Plus size={24} />}
      </div>
      <h3 className="text-sm font-semibold text-text">{title}</h3>
      {description && (
        <p className="mt-2 text-xs text-muted max-w-xs leading-relaxed">{description}</p>
      )}
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          className="mt-6 btn primary text-xs px-4 py-2 flex items-center gap-2"
        >
          <Plus size={14} strokeWidth={2} />
          {actionLabel}
        </button>
      )}
    </div>
  );
}
