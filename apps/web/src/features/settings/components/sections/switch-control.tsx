"use client";

import React from "react";

interface SwitchControlProps {
  id?: string;
  checked: boolean;
  disabled?: boolean;
  label: string;
  onCheckedChange: (next: boolean) => void;
}

export function SwitchControl({
  id,
  checked,
  disabled = false,
  label,
  onCheckedChange,
}: SwitchControlProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)] disabled:opacity-50 ${
        checked
          ? "bg-[var(--accent-cta)] border-[var(--accent-cta)]"
          : "bg-bg-secondary border-border-strong"
      }`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none inline-block h-4 w-4 rounded-full transition-transform ${
          checked
            ? "translate-x-5 bg-[var(--accent-foreground)]"
            : "translate-x-1 bg-text-secondary"
        }`}
      />
    </button>
  );
}
