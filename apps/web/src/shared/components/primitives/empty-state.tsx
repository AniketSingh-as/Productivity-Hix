"use client";

import React from "react";
import { LucideIcon } from "lucide-react";

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className = "",
}: EmptyStateProps) {
  return (
    <div
      role="region"
      aria-label={title}
      className={`flex flex-col items-center justify-center p-8 md:p-10 text-center rounded-[var(--radius-md)] border border-border-default bg-bg-card transition-colors duration-150 ${className}`}
    >
      {Icon && (
        <div className="w-10 h-10 rounded-[var(--radius-sm)] bg-bg-secondary border border-border-default flex items-center justify-center mb-3 text-text-tertiary">
          <Icon className="w-5 h-5" aria-hidden="true" />
        </div>
      )}
      <h3 className="text-sm font-medium text-text-primary mb-1">
        {title}
      </h3>
      <p className="text-xs text-text-secondary max-w-sm leading-relaxed mb-4">
        {description}
      </p>
      {action && <div className="flex items-center gap-2">{action}</div>}
    </div>
  );
}
