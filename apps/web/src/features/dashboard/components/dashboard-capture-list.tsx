"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Check, ChevronRight, Plus } from "lucide-react";
import type { Task } from "@repo/types";

interface InlineTaskCaptureProps {
  targetDate: string;
  placeholder?: string;
  isSubmitting: boolean;
  onCreateTask: (input: { title: string; productiveDate: string }) => Promise<unknown>;
  trailingLink?: React.ReactNode;
}

/**
 * Inline Today task capture following TickTick immediacy while preserving
 * productiveDate only (never inventing a deadline) and retaining draft text
 * across retries and background updates.
 */
export function InlineTaskCapture({
  targetDate,
  placeholder = "Add a task",
  isSubmitting,
  onCreateTask,
  trailingLink,
}: InlineTaskCaptureProps) {
  const [title, setTitle] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const submitDraft = async () => {
    const trimmed = title.trim();
    if (!trimmed || isSubmitting) return;
    setErrorMessage(null);
    try {
      await onCreateTask({
        title: trimmed,
        productiveDate: targetDate,
      });
      setTitle("");
    } catch (err) {
      setErrorMessage(
        err instanceof Error && err.message
          ? err.message
          : "Could not save task. Your draft is preserved.",
      );
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitDraft();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      setTitle("");
      setErrorMessage(null);
      e.currentTarget.blur();
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <form onSubmit={handleSubmit} className="flex-1 min-w-0">
          <div className="flex items-center gap-2.5 h-10 px-3 rounded-[8px] border border-border-default bg-bg-card focus-within:border-[var(--accent-default)] transition-colors">
            <Plus className="w-4 h-4 text-text-muted shrink-0" aria-hidden="true" />
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              onKeyDown={handleKeyDown}
              placeholder={placeholder}
              aria-label={placeholder}
              disabled={isSubmitting}
              className="w-full bg-transparent text-[14px] text-text-primary placeholder:text-text-muted focus:outline-none disabled:opacity-60"
            />
            {title.trim().length > 0 && (
              <button
                type="submit"
                disabled={isSubmitting}
                className="text-[12px] font-medium px-2 py-1 rounded-[6px] text-[var(--accent-default)] hover:bg-bg-secondary shrink-0 disabled:opacity-60"
              >
                {isSubmitting ? "Saving…" : "Add"}
              </button>
            )}
          </div>
        </form>
        {trailingLink && <div className="shrink-0">{trailingLink}</div>}
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-[var(--color-danger)] px-1"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => void submitDraft()}
            disabled={isSubmitting || title.trim().length === 0}
            className="font-medium underline hover:opacity-80 disabled:opacity-50"
          >
            Retry
          </button>
        </div>
      )}
    </div>
  );
}

interface DashboardAlsoPlannedSectionProps {
  tasks: Task[];
  targetDate: string;
  isCreating: boolean;
  updatingTaskId: string | null;
  tasksError: boolean;
  onRetryTasks: () => void;
  onCompleteTask: (task: Task) => void;
  onCreateTask: (input: { title: string; productiveDate: string }) => Promise<unknown>;
}

export function DashboardAlsoPlannedSection({
  tasks,
  targetDate,
  isCreating,
  updatingTaskId,
  tasksError,
  onRetryTasks,
  onCompleteTask,
  onCreateTask,
}: DashboardAlsoPlannedSectionProps) {
  const visibleTasks = tasks.slice(0, 2);
  const overflowCount = Math.max(0, tasks.length - visibleTasks.length);

  return (
    <section aria-labelledby="home-also-planned-heading" className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2
          id="home-also-planned-heading"
          className="text-[18px] font-semibold tracking-tight text-text-primary"
        >
          Also planned
        </h2>
        <Link
          href="/today"
          className="sm:hidden text-[13px] font-medium text-[var(--accent-default)] hover:underline"
        >
          Open Today
        </Link>
      </div>

      {tasksError && visibleTasks.length === 0 ? (
        <div className="py-3 border-t border-border-subtle flex items-center justify-between gap-3 text-[13px] text-text-secondary">
          <span>Unable to load planned tasks.</span>
          <button
            type="button"
            onClick={onRetryTasks}
            className="font-medium text-[var(--accent-default)] hover:underline"
          >
            Retry
          </button>
        </div>
      ) : visibleTasks.length > 0 ? (
        <div className="divide-y divide-border-subtle border-b border-border-subtle">
          {visibleTasks.map((task) => {
            const isUpdating = updatingTaskId === task.id;
            const taskHref = `/tasks?taskId=${encodeURIComponent(task.id)}`;
            return (
              <div
                key={task.id}
                className="flex items-center justify-between gap-3 py-3 min-h-[52px]"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onCompleteTask(task)}
                    disabled={isUpdating}
                    aria-label={`Complete "${task.title}"`}
                    className="mt-0.5 w-5 h-5 rounded-[6px] border border-border-strong hover:border-[var(--accent-default)] flex items-center justify-center shrink-0 text-transparent hover:text-text-secondary transition-colors disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={taskHref}
                      className="block text-[14px] font-medium text-text-primary hover:text-[var(--accent-default)] truncate"
                    >
                      {task.title}
                    </Link>
                    {task.goalTitle && (
                      <p className="text-[13px] text-text-secondary truncate mt-0.5">
                        {task.goalTitle}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {typeof task.plannedDurationMinutes === "number" &&
                    task.plannedDurationMinutes > 0 && (
                      <span className="text-[13px] text-text-secondary tabular-nums font-mono">
                        {task.plannedDurationMinutes} min
                      </span>
                    )}
                  <Link
                    href={taskHref}
                    aria-label={`Open "${task.title}"`}
                    className="p-1.5 rounded-[6px] text-text-muted hover:text-text-primary hover:bg-bg-secondary transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-[13px] text-text-secondary py-1">
          No additional tasks queued for today.
        </p>
      )}

      {overflowCount > 0 && (
        <div>
          <Link
            href="/today"
            className="text-[13px] font-medium text-text-secondary hover:text-text-primary transition-colors"
          >
            +{overflowCount} more in Today
          </Link>
        </div>
      )}

      <InlineTaskCapture
        targetDate={targetDate}
        placeholder="Add a task"
        isSubmitting={isCreating}
        onCreateTask={onCreateTask}
      />
    </section>
  );
}
