"use client";

import {
  parseCustomSessionMinutes,
  type SessionLengthPreset,
} from "../lib/session-length";

export interface SessionLengthSelectorProps {
  preset: SessionLengthPreset;
  customMinutes: string;
  disabled?: boolean;
  onPresetChange: (preset: SessionLengthPreset) => void;
  onCustomChange: (raw: string) => void;
}

const LENGTH_OPTIONS: Array<{ id: SessionLengthPreset; label: string }> = [
  { id: "open-ended", label: "Open-ended" },
  { id: "15", label: "15m" },
  { id: "25", label: "25m" },
  { id: "50", label: "50m" },
  { id: "custom", label: "Custom" },
];

export function SessionLengthSelector({
  preset,
  customMinutes,
  disabled = false,
  onPresetChange,
  onCustomChange,
}: SessionLengthSelectorProps) {
  const customStatus =
    preset === "custom" ? parseCustomSessionMinutes(customMinutes) : null;

  return (
    <div className="space-y-2.5">
      <span className="text-[13.5px] font-medium text-tasks-text block">
        Session length
      </span>

      <div
        role="radiogroup"
        aria-label="Session length"
        className="flex flex-wrap items-center gap-2"
      >
        {LENGTH_OPTIONS.map((opt) => {
          const selected = preset === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              onClick={() => onPresetChange(opt.id)}
              className={`min-h-[40px] px-3.5 rounded-[8px] border text-[13.5px] font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent ${
                selected
                  ? "border-tasks-accent bg-tasks-selected text-tasks-accent"
                  : "border-tasks-edge bg-tasks-card text-tasks-text hover:bg-tasks-card-hover/40"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {preset === "custom" && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center gap-2">
            <label htmlFor="custom-session-minutes" className="sr-only">
              Custom session length in minutes (1 to 720)
            </label>
            <input
              id="custom-session-minutes"
              type="text"
              inputMode="numeric"
              value={customMinutes}
              disabled={disabled}
              onChange={(e) => onCustomChange(e.target.value)}
              placeholder="Minutes (1–720)"
              className="w-40 h-10 px-3 rounded-[8px] border border-tasks-edge bg-tasks-card text-[14px] text-tasks-text placeholder:text-tasks-muted tabular-nums outline-none focus:border-tasks-accent"
            />
            <span className="text-[13px] text-tasks-muted">minutes</span>
          </div>
          {customStatus && !customStatus.valid && (
            <p role="alert" className="text-[12px] text-tasks-late">
              {customStatus.error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
