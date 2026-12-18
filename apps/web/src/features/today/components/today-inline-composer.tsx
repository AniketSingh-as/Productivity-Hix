"use client";

import { useRef, useState } from "react";
import { Calendar, Flag, Target, X } from "lucide-react";
import type { DailyGoal, ProductiveDayOptions, TaskPriority } from "@repo/types";
import { resolveProductiveDay } from "@repo/types";
import { PlannedFocusPicker } from "@features/tasks";

export interface TodayInlineComposerProps {
  variant?: "empty" | "inline";
  targetDate: string;
  dayOptions: Required<ProductiveDayOptions>;
  goals: DailyGoal[];
  defaultGoalId?: string;
  initialShowGoalPicker?: boolean;
  onCreateTask: (input: {
    title: string;
    plannedDurationMinutes: number | null;
    dueAt: string | null;
    goalId: string | null;
    priority: TaskPriority;
    productiveDate: string;
  }) => Promise<void>;
  onCreateGoal?: () => void;
  onCancel?: () => void;
  autoFocus?: boolean;
}

export function TodayInlineComposer({
  variant = "inline",
  targetDate,
  dayOptions,
  goals,
  defaultGoalId = "",
  onCreateTask,
  onCreateGoal,
  onCancel,
  autoFocus = false,
}: TodayInlineComposerProps) {
  const [title, setTitle] = useState("");
  // Matches POST /api/tasks real server default (plannedDurationMinutes: null = unestimated)
  const [durationMinutes, setDurationMinutes] = useState<number | null>(null);
  const [deadlineDate, setDeadlineDate] = useState<string>("");
  const [goalId, setGoalId] = useState<string>(defaultGoalId);
  const [priority, setPriority] = useState<TaskPriority>("none");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const deadlineInputRef = useRef<HTMLInputElement | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || submittingRef.current || isSubmitting) return;

    submittingRef.current = true;
    setIsSubmitting(true);
    setError(null);
    try {
      const resolvedDeadline = deadlineDate
        ? new Date(`${deadlineDate}T23:59:59`).toISOString()
        : null;
      await onCreateTask({
        title: cleanTitle,
        plannedDurationMinutes:
          durationMinutes != null && durationMinutes > 0 ? durationMinutes : null,
        dueAt: resolvedDeadline,
        goalId: goalId ? goalId : null,
        priority,
        productiveDate: targetDate,
      });
      // Reset fields cleanly ONLY after confirmed success
      setTitle("");
      setDurationMinutes(null);
      setDeadlineDate("");
      setGoalId(defaultGoalId);
      setPriority("none");
      inputRef.current?.focus();
    } catch (err) {
      // Preserve all user draft values on failure
      setError(
        err instanceof Error
          ? err.message
          : "Could not save task. Your draft is preserved.",
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const todayDisplay = resolveProductiveDay(new Date(), dayOptions);

  if (variant === "empty") {
    return (
      <div className="w-full max-w-[448px] mx-auto flex flex-col items-center text-center">
        <div
          className="mb-4 text-tasks-accent"
          aria-hidden="true"
        >
          <Calendar size={28} strokeWidth={1.75} />
        </div>
        <h2 className="text-[22px] leading-[28px] font-semibold tracking-[-0.02em] text-tasks-text">
          What do you want to get done?
        </h2>
        <p className="mt-1.5 text-[14px] leading-[20px] text-tasks-muted">
          Start with a task or group your work under a goal.
        </p>

        <form
          onSubmit={handleSubmit}
          className="mt-6 w-full rounded-[12px] border border-tasks-edge bg-tasks-card p-3.5 text-left shadow-[var(--tasks-card-shadow)] focus-within:border-tasks-accent transition-colors duration-150 space-y-3"
        >
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="h-[18px] w-[18px] rounded-[5px] border-[1.5px] border-tasks-checkbox shrink-0"
            />
            <input
              ref={inputRef}
              type="text"
              autoFocus={autoFocus}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Add a task for today"
              aria-label="Add a task for today"
              className="w-full h-8 bg-transparent text-[15px] leading-[22px] font-medium text-tasks-text placeholder:text-tasks-muted outline-none"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="text-[12px] text-tasks-late bg-tasks-late/10 border border-tasks-late/30 rounded-md px-2.5 py-1.5"
            >
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <PlannedFocusPicker
                value={durationMinutes}
                onChange={setDurationMinutes}
                variant="tasks"
              />

              <div className="relative inline-flex items-center">
                <label className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[8px] border border-tasks-edge bg-tasks-card hover:bg-tasks-card-hover/40 text-[13px] text-tasks-muted hover:text-tasks-text cursor-pointer transition-colors duration-150">
                  <Calendar size={14} className="shrink-0" aria-hidden="true" />
                  <span>{deadlineDate ? deadlineDate : "No deadline"}</span>
                  <input
                    ref={deadlineInputRef}
                    type="date"
                    min={todayDisplay}
                    value={deadlineDate}
                    onChange={(e) => setDeadlineDate(e.target.value)}
                    aria-label="Deadline date"
                    className="sr-only"
                    onClick={(e) => {
                      const el = e.currentTarget as HTMLInputElement & { showPicker?: () => void };
                      if (typeof el.showPicker === "function") {
                        try {
                          el.showPicker();
                        } catch {}
                      }
                    }}
                  />
                </label>
                {deadlineDate && (
                  <button
                    type="button"
                    onClick={() => setDeadlineDate("")}
                    aria-label="Clear deadline"
                    className="ml-1 h-7 w-7 inline-flex items-center justify-center rounded-md text-tasks-muted hover:text-tasks-text cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={!title.trim() || isSubmitting}
              className="h-9 px-4 rounded-[8px] bg-tasks-btn text-tasks-btn-text text-[13.5px] font-semibold hover:opacity-90 disabled:opacity-45 transition-opacity duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
            >
              {isSubmitting ? "Adding..." : "Add task"}
            </button>
          </div>
        </form>

        {onCreateGoal && (
          <button
            type="button"
            onClick={onCreateGoal}
            className="mt-5 inline-flex items-center gap-1.5 text-[14px] font-medium text-tasks-accent hover:underline cursor-pointer min-h-[44px] px-3 rounded-[8px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
          >
            <span aria-hidden="true">+</span>
            <span>Create a goal</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={(e) => {
        if (e.key === "Escape" && onCancel) {
          e.preventDefault();
          onCancel();
        }
      }}
      className="rounded-[10px] border border-tasks-edge bg-tasks-card p-3 space-y-2.5 shadow-[var(--tasks-card-shadow)] focus-within:border-tasks-accent transition-colors duration-150"
    >
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="h-[18px] w-[18px] rounded-[5px] border-[1.5px] border-tasks-checkbox shrink-0"
        />
        <input
          ref={inputRef}
          type="text"
          autoFocus={autoFocus}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            if (error) setError(null);
          }}
          placeholder="Add a task for today"
          aria-label="Add a task for today"
          className="flex-1 min-w-0 h-8 bg-transparent text-[14.5px] leading-[21px] font-medium text-tasks-text placeholder:text-tasks-muted outline-none"
        />
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel adding task"
            className="h-8 w-8 inline-flex items-center justify-center rounded-md text-tasks-muted hover:text-tasks-text cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
          >
            <X size={15} />
          </button>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="text-[12px] text-tasks-late bg-tasks-late/10 border border-tasks-late/30 rounded-md px-2.5 py-1.5"
        >
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <PlannedFocusPicker
            value={durationMinutes}
            onChange={setDurationMinutes}
            variant="tasks"
          />

          <div className="inline-flex items-center gap-1">
            <label className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[8px] border border-tasks-edge bg-tasks-card text-[12.5px] text-tasks-muted hover:text-tasks-text cursor-pointer">
              <Calendar size={13} aria-hidden="true" />
              <span>{deadlineDate ? deadlineDate : "No deadline"}</span>
              <input
                type="date"
                min={todayDisplay}
                value={deadlineDate}
                onChange={(e) => setDeadlineDate(e.target.value)}
                aria-label="Deadline date"
                className="sr-only"
                onClick={(e) => {
                  const el = e.currentTarget as HTMLInputElement & { showPicker?: () => void };
                  if (typeof el.showPicker === "function") {
                    try {
                      el.showPicker();
                    } catch {}
                  }
                }}
              />
            </label>
            {deadlineDate && (
              <button
                type="button"
                onClick={() => setDeadlineDate("")}
                aria-label="Clear deadline"
                className="h-7 w-7 inline-flex items-center justify-center rounded-md text-tasks-muted hover:text-tasks-text cursor-pointer"
              >
                <X size={12} />
              </button>
            )}
          </div>

          {goals.length > 0 && (
            <div className="inline-flex items-center gap-1 h-8 px-2 rounded-[8px] border border-tasks-edge bg-tasks-card text-[12.5px] text-tasks-muted">
              <Target size={13} aria-hidden="true" />
              <select
                value={goalId}
                onChange={(e) => setGoalId(e.target.value)}
                aria-label="Assign to goal"
                className="bg-transparent text-tasks-text outline-none cursor-pointer max-w-[160px]"
              >
                <option value="" className="bg-tasks-card text-tasks-text">
                  Other tasks
                </option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id} className="bg-tasks-card text-tasks-text">
                    {g.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={() =>
              setPriority((p) => (p === "high" ? "none" : "high"))
            }
            aria-pressed={priority === "high"}
            aria-label="Toggle high priority"
            className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-[8px] border text-[12.5px] cursor-pointer transition-colors duration-150 ${
              priority === "high"
                ? "border-tasks-late/50 bg-tasks-late/10 text-tasks-late font-medium"
                : "border-tasks-edge bg-tasks-card text-tasks-muted hover:text-tasks-text"
            }`}
          >
            <Flag size={13} aria-hidden="true" />
            <span>{priority === "high" ? "High priority" : "Priority"}</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="h-8 px-3 rounded-[8px] text-[13px] font-medium text-tasks-muted hover:text-tasks-text cursor-pointer"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={!title.trim() || isSubmitting}
            className="h-8 px-3.5 rounded-[8px] bg-tasks-btn text-tasks-btn-text text-[13px] font-semibold hover:opacity-90 disabled:opacity-45 transition-opacity duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
          >
            {isSubmitting ? "Adding..." : "Add task"}
          </button>
        </div>
      </div>
    </form>
  );
}
