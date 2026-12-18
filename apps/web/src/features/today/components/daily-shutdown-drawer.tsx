"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CheckCircle2, X } from "lucide-react";
import type { DailyGoal, GoalOutcome, Task } from "@repo/types";
import { formatFullDayHeading, formatMinutesCompact } from "../lib/today-plan";

export interface DailyShutdownDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  date: string;
  goals: DailyGoal[];
  tasks: Task[];
  finishedFocusMinutes?: number | null;
  onAssessOutcome: (goalId: string, outcome: GoalOutcome) => Promise<void> | void;
  returnFocusToRef?: React.RefObject<HTMLElement | null>;
}

const OUTCOME_OPTIONS: Array<{
  id: GoalOutcome;
  label: string;
}> = [
  { id: "ACHIEVED", label: "Achieved" },
  { id: "PARTIALLY_ACHIEVED", label: "Partial" },
  { id: "NOT_ACHIEVED", label: "Missed" },
  { id: "NOT_ASSESSED", label: "Unassessed" },
];

export function DailyShutdownDrawer({
  isOpen,
  onClose,
  date,
  goals,
  tasks,
  finishedFocusMinutes = null,
  onAssessOutcome,
  returnFocusToRef,
}: DailyShutdownDrawerProps) {
  const [assessingGoalId, setAssessingGoalId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setError(null);
      window.setTimeout(() => closeBtnRef.current?.focus(), 0);
    }
    if (!isOpen && wasOpenRef.current) {
      window.setTimeout(() => returnFocusToRef?.current?.focus(), 0);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, returnFocusToRef]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const formattedDate = formatFullDayHeading(date);
  const completedCount = tasks.filter((t) => t.status === "done").length;

  const handleSelectOutcome = async (goalId: string, outcome: GoalOutcome) => {
    setAssessingGoalId(goalId);
    setError(null);
    try {
      await onAssessOutcome(goalId, outcome);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save goal outcome. Please retry.",
      );
    } finally {
      setAssessingGoalId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-goals-title"
      className="fixed inset-0 z-50 overflow-hidden"
    >
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
        onClick={onClose}
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex">
        <div className="w-screen max-w-[520px] bg-tasks-card border-l border-tasks-divider shadow-2xl flex flex-col justify-between text-tasks-text">
          {/* Header */}
          <div className="px-6 pt-6 pb-4 border-b border-tasks-divider flex items-start justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <h2
                id="review-goals-title"
                className="text-[22px] leading-[28px] font-semibold tracking-[-0.02em] text-tasks-text"
              >
                Review goals
              </h2>
              <p className="text-[13.5px] leading-[20px] text-tasks-muted truncate">
                {formattedDate}
              </p>
            </div>

            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close Review goals"
              className="h-9 w-9 inline-flex items-center justify-center rounded-[8px] text-tasks-muted hover:text-tasks-text hover:bg-tasks-card-hover/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
            {/* Truthful day context without invented completion rates */}
            <div className="grid grid-cols-2 gap-4 py-3 border-y border-tasks-divider text-[13.5px]">
              <div>
                <p className="text-tasks-muted">Tasks completed</p>
                <p className="mt-0.5 text-[16px] font-semibold tabular-nums text-tasks-text">
                  {completedCount} of {tasks.length}
                </p>
              </div>
              <div>
                <p className="text-tasks-muted">Sessions started today</p>
                <p className="mt-0.5 text-[16px] font-semibold tabular-nums text-tasks-text">
                  {finishedFocusMinutes == null
                    ? "Unavailable"
                    : formatMinutesCompact(finishedFocusMinutes)}
                </p>
              </div>
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-[8px] border border-tasks-late/35 bg-tasks-late/10 px-3 py-2 text-[12.5px] text-tasks-late"
              >
                {error}
              </p>
            )}

            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-[15px] font-semibold text-tasks-text">
                  Goal outcomes
                </h3>
                <p className="text-[12.5px] text-tasks-muted">
                  Completing tasks does not determine whether a goal succeeded. Record your own assessment.
                </p>
              </div>

              {goals.length === 0 ? (
                <p className="text-[13.5px] text-tasks-muted py-4 border-t border-tasks-divider">
                  No goals were set for today.
                </p>
              ) : (
                <div className="divide-y divide-tasks-divider border-y border-tasks-divider">
                  {goals.map((goal, idx) => (
                    <div key={goal.id} className="py-4 space-y-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-5 h-5 rounded-[6px] bg-tasks-sidebar border border-tasks-edge text-[11px] font-mono tabular-nums text-tasks-muted flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="text-[15px] font-medium text-tasks-text break-words">
                          {goal.title}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {OUTCOME_OPTIONS.map((opt) => {
                          const selected =
                            (goal.outcome ?? "NOT_ASSESSED") === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                void handleSelectOutcome(goal.id, opt.id)
                              }
                              disabled={assessingGoalId === goal.id}
                              aria-pressed={selected}
                              className={`h-9 px-2.5 rounded-[8px] border text-[12.5px] font-medium transition-colors duration-150 cursor-pointer ${
                                selected
                                  ? opt.id === "ACHIEVED"
                                    ? "border-tasks-done bg-tasks-done/15 text-tasks-done"
                                    : opt.id === "NOT_ACHIEVED"
                                    ? "border-tasks-late bg-tasks-late/15 text-tasks-late"
                                    : "border-tasks-accent bg-tasks-selected text-tasks-accent"
                                  : "border-tasks-edge bg-tasks-sidebar text-tasks-muted hover:text-tasks-text"
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 pt-2">
              <div className="min-w-0">
                <p className="text-[13.5px] font-medium text-tasks-text">
                  Session reflections
                </p>
                <p className="text-[12px] text-tasks-muted">
                  Review individual block notes and debriefs in Sessions.
                </p>
              </div>
              <Link
                href="/sessions"
                onClick={onClose}
                className="inline-flex items-center gap-1 h-9 px-3 rounded-[8px] border border-tasks-edge bg-tasks-sidebar text-[13px] font-medium text-tasks-text hover:bg-tasks-card-hover/50 shrink-0"
              >
                <span>Sessions</span>
                <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Sticky Footer */}
          <div className="px-6 py-4 border-t border-tasks-divider bg-tasks-card flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[8px] bg-tasks-btn text-tasks-btn-text text-[13.5px] font-semibold hover:opacity-90 cursor-pointer"
            >
              <CheckCircle2 size={15} aria-hidden="true" />
              <span>Done</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
