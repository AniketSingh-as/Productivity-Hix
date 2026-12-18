"use client";

import React from "react";
import { Loader2 } from "lucide-react";

interface LoadingStateProps {
  label?: string;
  className?: string;
}

export function LoadingState({
  label = "Loading data...",
  className = "",
}: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center p-10 text-center rounded-[var(--radius-md)] border border-border-default bg-bg-card ${className}`}
    >
      <Loader2
        className="w-5 h-5 animate-spin text-text-tertiary mb-3"
        aria-hidden="true"
      />
      <span className="text-xs text-text-secondary font-mono">
        {label}
      </span>
    </div>
  );
}
