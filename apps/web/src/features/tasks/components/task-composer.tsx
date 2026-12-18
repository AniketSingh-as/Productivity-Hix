"use client";

import { useState, useEffect, type RefObject } from "react";
import {
  AlignLeft,
  Calendar,
  Clock,
  Flag,
  SlidersHorizontal,
  Target,
  X,
} from "lucide-react";
import {
  resolveProductiveDay,
  resolveTomorrowProductiveDay,
  type TaskPriority,
} from "@repo/types";
import { useCreateTaskMutation } from "../api/mutations";
import { useTodayPlan } from "@features/today/api/queries";
import { PlannedFocusPicker } from "./planned-focus-picker";

export type ComposerScheduleMode = "backlog" | "today" | "tomorrow" | "custom";

export interface TaskComposerProps {
  variant?: "empty" | "inline";
  compact?: boolean;
  defaultScheduleMode?: ComposerScheduleMode;
  defaultDurationMinutes?: number | null;
  autoFocus?: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
  onSuccess?: () => void;
  onCancel?: () => void;
  placeholder?: string;
}

export function TaskComposer({
  variant = "inline",
  compact = false,
  defaultScheduleMode = "backlog",
  defaultDurationMinutes = null,
  autoFocus = false,
  inputRef,
  onSuccess,
  onCancel,
  placeholder,
}: TaskComposerProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [showMore, setShowMore] = useState(false);
  const [priority, setPriority] = useState<TaskPriority>("none");
  const [plannedDurationMinutes, setPlannedDurationMinutes] = useState<number | null>(
    defaultDurationMinutes
  );
  const [goalId, setGoalId] = useState<string>("");
  const [scheduleMode, setScheduleMode] = useState<ComposerScheduleMode>(defaultScheduleMode);
  const [customWorkDate, setCustomWorkDate] = useState<string>(() => resolveTomorrowProductiveDay(new Date()));
  const [deadlineDate, setDeadlineDate] = useState<string>("");
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    setScheduleMode(defaultScheduleMode);
  }, [defaultScheduleMode]);

  useEffect(() => {
    setPlannedDurationMinutes(defaultDurationMinutes);
  }, [defaultDurationMinutes]);

  const { data: plan } = useTodayPlan();
  const goals = plan?.goals ?? [];
  const createTaskMutation = useCreateTaskMutation();

  const todayStr = resolveProductiveDay(new Date());
  const tomorrowStr = resolveTomorrowProductiveDay(new Date());

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || createTaskMutation.isPending) return;

    if (scheduleMode === "custom" && !customWorkDate) {
      setValidationError("Choose a work date or select No date.");
      return;
    }

    setValidationError(null);

    const finalWorkDate =
      scheduleMode === "today"
        ? todayStr
        : scheduleMode === "tomorrow"
        ? tomorrowStr
        : scheduleMode === "custom" && customWorkDate
        ? customWorkDate
        : null;

    const finalDueAt = deadlineDate
      ? new Date(`${deadlineDate}T23:59:59`).toISOString()
      : null;

    createTaskMutation.mutate(
      {
        title: cleanTitle,
        description: description.trim() || null,
        priority,
        plannedDurationMinutes,
        dueAt: finalDueAt,
        goalId: goalId ? goalId : null,
        productiveDate: finalWorkDate,
      },
      {
        onSuccess: () => {
          setTitle("");
          setDescription("");
          setPriority("none");
          setPlannedDurationMinutes(defaultDurationMinutes);
          setGoalId("");
          setScheduleMode(defaultScheduleMode);
          setDeadlineDate("");
          setShowMore(false);
          setValidationError(null);
          inputRef?.current?.focus();
          onSuccess?.();
        },
      }
    );
  };

  const resolvedPlaceholder =
    placeholder ??
    (variant === "empty" ? "What do you want to work on?" : "Add a task...");

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          if (showMore) {
            e.preventDefault();
            setShowMore(false);
          } else if (onCancel) {
            e.preventDefault();
            onCancel();
          }
        }
      }}
      className={
        variant === "empty"
          ? "w-full max-w-[448px] mx-auto space-y-3"
          : "w-full"
      }
    >
      {variant === "empty" && (
        <h2 className="text-[20px] leading-7 font-semibold tracking-tight text-tasks-text">
          Add your first task
        </h2>
      )}

      <div
        className={`rounded-[12px] border bg-tasks-card shadow-[var(--tasks-card-shadow)] transition-colors duration-150 ${
          variant === "empty"
            ? "border-tasks-accent ring-1 ring-tasks-accent/30 p-3.5 space-y-3"
            : "border-tasks-edge focus-within:border-tasks-accent focus-within:ring-1 focus-within:ring-tasks-accent/25 p-3 space-y-2.5"
        }`}
      >
        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="text"
            autoFocus={autoFocus || variant === "empty"}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (validationError) setValidationError(null);
            }}
            placeholder={resolvedPlaceholder}
            aria-label={resolvedPlaceholder}
            className="w-full h-8 bg-transparent text-[14.5px] leading-[21px] font-medium text-tasks-text placeholder:text-tasks-muted outline-none"
          />
          {onCancel && variant === "inline" && (
            <button
              type="button"
              onClick={onCancel}
              aria-label="Close composer"
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-tasks-muted hover:text-tasks-text cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
            >
              <X size={15} />
            </button>
          )}
        </div>

        {(validationError || createTaskMutation.isError) && (
          <p
            role="alert"
            className="text-[12px] text-tasks-late bg-tasks-late/10 border border-tasks-late/30 rounded-md px-2.5 py-1.5"
          >
            {validationError
              ? validationError
              : `Couldn't save that task: ${
                  createTaskMutation.error instanceof Error
                    ? createTaskMutation.error.message
                    : "Something went wrong."
                } Your text is kept — try again.`}
          </p>
        )}

        <div className={`flex flex-wrap items-center justify-between gap-2 pt-1 ${compact ? "gap-1.5" : ""}`}>
          <div className="flex flex-wrap items-center gap-1 text-[13px] leading-[18px] text-tasks-muted min-w-0">
            {/* Work Date selector (truthful default: No date for bare capture) */}
            <div className={`inline-flex items-center gap-1 rounded-md hover:bg-tasks-selected/40 transition-colors ${compact ? "h-7 px-1.5" : "h-8 px-2"}`}>
              <Calendar size={compact ? 13 : 15} className="shrink-0 text-tasks-muted" aria-hidden="true" />
              <select
                value={scheduleMode}
                onChange={(e) => {
                  const mode = e.target.value as ComposerScheduleMode;
                  setScheduleMode(mode);
                  if (mode === "today") setCustomWorkDate(todayStr);
                  else if (mode === "tomorrow") setCustomWorkDate(tomorrowStr);
                }}
                aria-label="Work date"
                className={`bg-transparent text-tasks-text outline-none cursor-pointer [&>option]:bg-tasks-card [&>option]:text-tasks-text ${compact ? "text-[12px]" : "text-[13px]"}`}
              >
                <option value="backlog">No date</option>
                <option value="today">Today</option>
                <option value="tomorrow">Tomorrow</option>
                <option value="custom">Pick date</option>
              </select>
              {scheduleMode === "custom" && (
                <input
                  type="date"
                  value={customWorkDate}
                  onChange={(e) => setCustomWorkDate(e.target.value)}
                  aria-label="Custom work date"
                  className="bg-transparent text-[11px] font-mono tabular-nums text-tasks-text outline-none cursor-pointer pl-0.5 max-w-[106px]"
                />
              )}
            </div>

            {/* Whole-task estimate selector (seamless ghost chip matching date picker) */}
            <div className="inline-flex items-center gap-1">
              <PlannedFocusPicker
                variant="tasks"
                value={plannedDurationMinutes}
                onChange={(mins) => setPlannedDurationMinutes(mins)}
              />
            </div>

            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              aria-expanded={showMore}
              aria-label="More task properties"
              title="More options"
              className={`inline-flex items-center gap-1 rounded-md text-[12px] transition-colors cursor-pointer ${
                compact ? "h-7 px-1.5" : "h-8 px-2"
              } ${
                showMore || deadlineDate || priority !== "none" || goalId || description
                  ? "text-tasks-accent bg-tasks-selected/60"
                  : "text-tasks-muted hover:text-tasks-text hover:bg-tasks-selected/40"
              }`}
            >
              <SlidersHorizontal size={14} aria-hidden="true" />
              {variant !== "empty" && !compact && <span>Options</span>}
            </button>
          </div>

          <button
            type="submit"
            disabled={!title.trim() || createTaskMutation.isPending}
            className={`inline-flex items-center justify-center rounded-lg font-medium bg-tasks-btn text-tasks-btn-text hover:brightness-105 disabled:opacity-80 transition-all duration-150 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent ${
              compact ? "h-7 px-2.5 text-[12px]" : "h-9 px-3.5 text-[13px]"
            }`}
          >
            {createTaskMutation.isPending ? "Saving..." : compact ? "Add" : "Add task"}
          </button>
        </div>

        {showMore && (
          <div className="pt-2.5 border-t border-tasks-divider space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <label className="inline-flex items-center gap-1.5 h-8 px-2 rounded-md border border-tasks-edge bg-tasks-canvas/50 text-tasks-muted">
                <span>Deadline:</span>
                <input
                  type="date"
                  value={deadlineDate}
                  onChange={(e) => setDeadlineDate(e.target.value)}
                  aria-label="Deadline"
                  className="bg-transparent text-tasks-text font-mono tabular-nums outline-none cursor-pointer"
                />
              </label>

              <div className="inline-flex items-center gap-1.5 h-8 px-2 rounded-md border border-tasks-edge bg-tasks-canvas/50">
                <Flag size={12} className="text-tasks-muted shrink-0" aria-hidden="true" />
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  aria-label="Priority"
                  className="bg-transparent text-tasks-text outline-none cursor-pointer [&>option]:bg-tasks-card [&>option]:text-tasks-text"
                >
                  <option value="none">No priority</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>

              {goals.length > 0 && (
                <div className="inline-flex items-center gap-1.5 h-8 px-2 rounded-md border border-tasks-edge bg-tasks-canvas/50">
                  <Target size={12} className="text-tasks-muted shrink-0" aria-hidden="true" />
                  <select
                    value={goalId}
                    onChange={(e) => setGoalId(e.target.value)}
                    aria-label="Daily goal"
                    className="bg-transparent text-tasks-text outline-none max-w-[160px] truncate cursor-pointer [&>option]:bg-tasks-card [&>option]:text-tasks-text"
                  >
                    <option value="">No goal</option>
                    {goals.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <span className="inline-flex items-center gap-1 text-[11px] text-tasks-muted ml-auto">
                <Clock size={11} />
                <span>Defaults: no date, unestimated</span>
              </span>
            </div>

            <div className="flex items-start gap-2">
              <AlignLeft size={14} className="text-tasks-muted mt-2 shrink-0" aria-hidden="true" />
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional notes or context..."
                rows={2}
                className="w-full rounded-md border border-tasks-edge bg-tasks-canvas/50 p-2 text-[13px] text-tasks-text placeholder:text-tasks-muted outline-none focus:border-tasks-accent resize-none leading-relaxed"
              />
            </div>
          </div>
        )}
      </div>
    </form>
  );
}
