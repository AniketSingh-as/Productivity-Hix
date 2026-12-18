"use client";

import { useEffect, useMemo, useState } from "react";
import { Calendar1 } from "lucide-react";
import { Kicker } from "@shared/components/primitives/panel";
import { shortDayLabel } from "@features/tasks/lib/board";

/**
 * Pick-a-day popover for a drag onto the Upcoming column (P04: the system
 * never invents a schedule date silently). Cancelling reverts the drag —
 * no PATCH is produced by a cancelled drop.
 */
export interface ScheduleDayPickerProps {
  isOpen: boolean;
  taskTitle: string | null;
  targetDate: string;
  /** Resolve with the chosen YYYY-MM-DD productive-day key. */
  onPick: (dateKey: string) => void;
  onCancel: () => void;
}

/** The 7 calendar days after targetDate, ascending. */
export function upcomingDayOptions(targetDate: string, count = 7): string[] {
  const out: string[] = [];
  for (let i = 1; i <= count; i += 1) {
    const d = new Date(`${targetDate}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

export function ScheduleDayPicker({
  isOpen,
  taskTitle,
  targetDate,
  onPick,
  onCancel,
}: ScheduleDayPickerProps) {
  const options = useMemo(() => upcomingDayOptions(targetDate), [targetDate]);
  const [custom, setCustom] = useState("");

  useEffect(() => {
    if (!isOpen) setCustom("");
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Choose a day for the moved task"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="rounded-xl border border-border-default bg-bg-card shadow-lg w-full max-w-sm overflow-hidden">
        <div className="px-4 pt-4 pb-2 space-y-1">
          <Kicker tone="muted" icon={<Calendar1 size={10} aria-hidden="true" />}>
            Schedule to day
          </Kicker>
          <p className="text-sm font-semibold tracking-tight text-text-primary truncate">
            {taskTitle}
          </p>
          <p className="text-[11px] text-text-muted">
            Pick the day this task should be worked on. The deadline stays unchanged.
          </p>
        </div>

        <div className="px-4 pb-4 pt-1 grid grid-cols-4 sm:grid-cols-4 gap-1.5">
          {options.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => onPick(key)}
              className={`rounded-lg border px-2 py-2 text-[11px] font-mono transition-colors cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-border-strong ${
                key === targetDate
                  ? "border-border-strong bg-bg-secondary text-text-primary"
                  : "border-border-subtle text-text-secondary hover:border-border-hover hover:text-text-primary"
              }`}
            >
              {shortDayLabel(key, targetDate)}
            </button>
          ))}
        </div>

        <div className="border-t border-border-subtle bg-bg-secondary/40 px-4 py-3 flex items-center gap-2">
          <label htmlFor="schedule-custom-day" className="text-[11px] text-text-muted shrink-0">
            Further ahead:
          </label>
          <input
            id="schedule-custom-day"
            type="date"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            className="flex-1 rounded-lg border border-border-subtle bg-bg-card px-2 py-1 text-xs font-mono text-text-primary focus:border-border-hover focus:outline-none"
          />
          <button
            type="button"
            disabled={!custom}
            onClick={() => custom && onPick(custom)}
            className="px-2.5 py-1 rounded-md bg-text-primary hover:opacity-90 disabled:hover:opacity-100 disabled:opacity-40 text-bg-default text-[11px] font-medium transition-opacity cursor-pointer disabled:cursor-not-allowed"
          >
            Move
          </button>
        </div>
      </div>
    </div>
  );
}
