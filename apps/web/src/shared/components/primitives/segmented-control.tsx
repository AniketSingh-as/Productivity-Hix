"use client";

import type { ReactNode } from "react";

/**
 * Segmented control: one row, one active segment. Used for view toggles,
 * filter pills and range selections so every surface shares the same
 * switching grammar.
 */

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  /** Live count rendered as a mono suffix when provided. */
  count?: number;
  /** "attention" renders the count amber (a signal to look, never a failure). */
  tone?: "normal" | "attention";
  /** Pre-sized leading icon (size 13). */
  icon?: ReactNode;
}

interface SegmentedControlProps<T extends string> {
  value: T;
  onChange: (id: T) => void;
  options: Array<SegmentedOption<T>>;
  ariaLabel: string;
  className?: string;
}

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  className = "",
}: SegmentedControlProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`bg-bg-secondary p-1 rounded-[var(--radius-md)] border border-border-default inline-flex items-center gap-0.5 overflow-x-auto max-w-full ${className}`}
    >
      {options.map((opt) => {
        const isActive = value === opt.id;
        const attention = opt.tone === "attention" && (opt.count ?? 0) > 0;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(opt.id)}
            className={`px-3 min-h-[32px] py-1 rounded-[var(--radius-sm)] text-xs font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-default ${
              isActive
                ? "bg-bg-card text-text-primary border border-border-default font-semibold"
                : `border border-transparent ${
                    attention
                      ? "text-warning hover:opacity-90"
                      : "text-text-secondary hover:text-text-primary"
                  }`
            }`}
          >
            {opt.icon}
            <span>{opt.label}</span>
            {opt.count != null && (
              <span
                className={`text-[11px] font-mono tabular-nums px-1.5 rounded-[var(--radius-xs)] ${
                  attention
                    ? "bg-warning/15 text-warning font-semibold"
                    : isActive
                    ? "text-text-secondary"
                    : "text-text-tertiary"
                }`}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
