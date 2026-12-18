"use client";

import React from "react";
import { Clock } from "lucide-react";
import type { Task } from "@repo/types";

export interface CapacityGaugeProps {
  tasks: Task[];
  recordedFocusMinutes?: number | null;
  className?: string;
}

function formatHoursMinutes(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/**
 * Honest workload summary over open tasks for the day: sums only
 * user-stated estimates (`plannedDurationMinutes != null`), reports
 * estimate coverage (`estimated of total`), and shows recorded intentional
 * focus separately without inventing a fixed daily capacity ceiling.
 */
export function CapacityGauge({
  tasks,
  recordedFocusMinutes = null,
  className = "",
}: CapacityGaugeProps) {
  const openTasks = tasks.filter(
    (t) => t.status !== "done" && t.status !== "cancelled"
  );
  const estimatedTasks = openTasks.filter(
    (t) => t.plannedDurationMinutes != null && t.plannedDurationMinutes > 0
  );
  const plannedMinutes = estimatedTasks.reduce(
    (sum, t) => sum + (t.plannedDurationMinutes ?? 0),
    0
  );

  return (
    <div
      className={`rounded-[var(--radius-md)] border border-border-default bg-bg-card px-3.5 py-3 space-y-2 ${className}`}
    >
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-medium text-text-secondary">
          <Clock size={13} className="text-text-muted shrink-0" />
          <span>Planned workload (open tasks)</span>
        </span>
        <span className="font-mono tabular-nums text-[12px] text-text-primary font-semibold">
          {openTasks.length === 0
            ? "No open tasks"
            : estimatedTasks.length > 0
            ? `~${formatHoursMinutes(plannedMinutes)}`
            : "Unestimated"}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 text-[12px] text-text-muted">
        <span className="tabular-nums">
          {openTasks.length === 0
            ? "0 tasks pending"
            : `${estimatedTasks.length} of ${openTasks.length} open ${
                openTasks.length === 1 ? "task" : "tasks"
              } estimated`}
        </span>
        {recordedFocusMinutes != null && (
          <span className="font-mono tabular-nums text-text-secondary">
            {formatHoursMinutes(recordedFocusMinutes)} recorded focus
          </span>
        )}
      </div>
    </div>
  );
}
