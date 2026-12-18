"use client";

import React from "react";
import Link from "next/link";
import type { Task } from "@repo/types";
import type { ActionableQueueItem } from "@features/today";
import {
  formatElapsedClock,
  type ActiveFocusController,
} from "@features/sessions";
import type { OpenEstimateSummary } from "../lib/home-metrics";
import { InlineTaskCapture } from "./dashboard-capture-list";

interface DashboardLeadZoneProps {
  focus: ActiveFocusController;
  linkedTask: Task | null;
  leadingItem: ActionableQueueItem | null;
  openEstimateSummary: OpenEstimateSummary;
  completedTodayCount: number;
  targetDate: string;
  tasksResolved: boolean;
  tasksError: boolean;
  planResolved: boolean;
  planError: boolean;
  isFirstUse: boolean;
  isCreatingTask: boolean;
  onRetryTasks: () => void;
  onRetryPlan: () => void;
  onCreateTask: (input: { title: string; productiveDate: string }) => Promise<unknown>;
}

export function DashboardLeadZone({
  focus,
  linkedTask,
  leadingItem,
  openEstimateSummary,
  completedTodayCount,
  targetDate,
  tasksResolved,
  tasksError,
  planResolved,
  planError,
  isFirstUse,
  isCreatingTask,
  onRetryTasks,
  onRetryPlan,
  onCreateTask,
}: DashboardLeadZoneProps) {
  // 1. Authoritative running or paused session always wins the lead slot
  if (focus.status === "active" && focus.session) {
    const session = focus.session;
    const isPaused = focus.isPaused;
    const title =
      linkedTask?.title ??
      (session.notes && session.notes.trim().length > 0
        ? session.notes.trim()
        : "Independent focus session");

    const metaParts: string[] = [];
    if (linkedTask?.goalTitle?.trim()) metaParts.push(linkedTask.goalTitle.trim());
    if (typeof session.targetDurationMinutes === "number" && session.targetDurationMinutes > 0) {
      metaParts.push(`${session.targetDurationMinutes} min focus session`);
    } else {
      metaParts.push("Open-ended focus session");
    }
    if (!session.taskId) metaParts.push("Independent");

    const sessionHref = `/sessions?sessionId=${encodeURIComponent(session.id)}`;

    return (
      <section aria-label="Current session" className="py-7 sm:py-8">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-6">
          <div className="space-y-2.5 min-w-0 max-w-2xl">
            <p className="text-[13px] font-medium text-[var(--accent-default)]">
              {isPaused ? "Session paused" : "Session in progress"}
            </p>
            <h2 className="text-[32px] sm:text-[36px] leading-[1.15] font-semibold tracking-tight text-text-primary line-clamp-2">
              {title}
            </h2>
            <p className="text-[13px] text-text-secondary">
              {metaParts.join(" · ")}
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              {isPaused ? (
                <>
                  <button
                    type="button"
                    onClick={() => void focus.resumeFocus()}
                    disabled={focus.isPending}
                    className="inline-flex items-center justify-center rounded-[8px] px-4 py-2 text-[14px] font-medium bg-[var(--accent-cta)] text-[var(--accent-foreground)] hover:opacity-90 disabled:opacity-60"
                  >
                    Resume session
                  </button>
                  <Link
                    href={sessionHref}
                    className="inline-flex items-center justify-center rounded-[8px] px-2 py-2 text-[14px] font-medium text-[var(--accent-default)] hover:underline"
                  >
                    Open session
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    href={sessionHref}
                    className="inline-flex items-center justify-center rounded-[8px] px-4 py-2 text-[14px] font-medium bg-[var(--accent-cta)] text-[var(--accent-foreground)] hover:opacity-90"
                  >
                    Open session
                  </Link>
                  <button
                    type="button"
                    onClick={() => void focus.pauseFocus()}
                    disabled={focus.isPending}
                    className="inline-flex items-center justify-center rounded-[8px] px-2 py-2 text-[14px] font-medium text-[var(--accent-default)] hover:underline disabled:opacity-60"
                  >
                    Pause
                  </button>
                </>
              )}
            </div>

            {focus.error && (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-3 pt-1 text-[13px] text-[var(--color-danger)]"
              >
                <span>{focus.error}</span>
                {focus.partialStatusTaskId && (
                  <button
                    type="button"
                    onClick={() => void focus.retryTaskInProgress()}
                    className="font-medium underline"
                  >
                    Retry task update
                  </button>
                )}
              </div>
            )}

            {focus.isStaleError && (
              <div className="flex items-center gap-2 text-[13px] text-text-secondary pt-1">
                <span>Session state may be out of date.</span>
                <button
                  type="button"
                  onClick={() => void focus.refetchActive()}
                  className="text-[var(--accent-default)] font-medium hover:underline"
                >
                  Retry
                </button>
              </div>
            )}
          </div>

          <div className="sm:text-right shrink-0 space-y-1">
            <div
              className="text-[32px] sm:text-[36px] leading-[1.15] font-semibold tracking-tight text-text-primary font-mono tabular-nums"
              data-testid="home-session-elapsed"
            >
              {formatElapsedClock(focus.elapsedSeconds)}
            </div>
            <p className="text-[13px] text-text-secondary">elapsed</p>
          </div>
        </div>
      </section>
    );
  }

  // 2. Unresolved active session check (never offer blind Start Focus CTA)
  if (focus.status === "error") {
    return (
      <section aria-label="Session check failed" className="py-7 sm:py-8">
        <div className="space-y-2.5 max-w-2xl" role="alert">
          <p className="text-[13px] font-medium text-[var(--color-danger)]">
            Focus session
          </p>
          <h2 className="text-[32px] sm:text-[36px] leading-[1.15] font-semibold tracking-tight text-text-primary">
            Can&apos;t check your session
          </h2>
          <p className="text-[14px] text-text-secondary">
            Session check failed before starting a timer. You can retry checking or keep opening tasks below.
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => void focus.refetchActive()}
              className="inline-flex items-center justify-center rounded-[8px] px-4 py-2 text-[14px] font-medium bg-[var(--accent-cta)] text-[var(--accent-foreground)] hover:opacity-90"
            >
              Retry
            </button>
            <Link
              href="/sessions"
              className="text-[14px] font-medium text-[var(--accent-default)] hover:underline"
            >
              Open Sessions
            </Link>
          </div>
        </div>
      </section>
    );
  }

  if (focus.status === "loading") {
    return (
      <section aria-label="Checking session" className="py-7 sm:py-8">
        <div className="space-y-2">
          <p className="text-[13px] font-medium text-text-secondary">Focus session</p>
          <p className="text-[20px] font-semibold text-text-primary">
            Checking your session…
          </p>
          <p className="text-[13px] text-text-secondary">
            Tasks below stay available while session status loads.
          </p>
        </div>
      </section>
    );
  }

  // 3. Tasks/plan error when unresolved
  if ((tasksError && !tasksResolved) || (planError && !planResolved && !tasksResolved)) {
    return (
      <section aria-label="Unable to load plan" className="py-7 sm:py-8">
        <div className="space-y-2.5 max-w-2xl" role="alert">
          <p className="text-[13px] font-medium text-text-secondary">Today&apos;s plan</p>
          <h2 className="text-[32px] sm:text-[36px] leading-[1.15] font-semibold tracking-tight text-text-primary">
            Unable to load today&apos;s plan
          </h2>
          <p className="text-[14px] text-text-secondary">
            Retry loading tasks and plan details. Recent computer activity below remains separate.
          </p>
          <div className="pt-2 flex items-center gap-4">
            <button
              type="button"
              onClick={() => {
                if (tasksError) onRetryTasks();
                if (planError) onRetryPlan();
              }}
              className="inline-flex items-center justify-center rounded-[8px] px-4 py-2 text-[14px] font-medium bg-[var(--accent-cta)] text-[var(--accent-foreground)] hover:opacity-90"
            >
              Retry
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!tasksResolved || !planResolved) {
    return (
      <section aria-label="Loading plan" className="py-7 sm:py-8">
        <div className="space-y-2">
          <p className="text-[13px] font-medium text-text-secondary">Today&apos;s plan</p>
          <p className="text-[20px] font-semibold text-text-primary">
            Loading today&apos;s plan…
          </p>
        </div>
      </section>
    );
  }

  // 4. Normal Return: Leading actionable task
  if (leadingItem) {
    const task = leadingItem.task;
    const taskHref = `/tasks?taskId=${encodeURIComponent(task.id)}`;
    const sessionSetupHref = `/sessions?taskId=${encodeURIComponent(task.id)}`;

    return (
      <section aria-label="Up next" className="py-7 sm:py-8">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-6">
          <div className="space-y-2.5 min-w-0 max-w-2xl">
            <p className="text-[13px] font-medium text-text-secondary">Up next</p>
            <h2 className="text-[32px] sm:text-[36px] leading-[1.15] font-semibold tracking-tight text-text-primary line-clamp-2">
              {task.title}
            </h2>
            <p className="text-[13px] text-text-secondary">{leadingItem.reason}</p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                href={taskHref}
                className="inline-flex items-center justify-center rounded-[8px] px-4 py-2 text-[14px] font-medium bg-[var(--accent-cta)] text-[var(--accent-foreground)] hover:opacity-90"
              >
                Open task
              </Link>
              <Link
                href={sessionSetupHref}
                className="inline-flex items-center justify-center rounded-[8px] px-2 py-2 text-[14px] font-medium text-[var(--accent-default)] hover:underline"
              >
                Focus options
              </Link>
            </div>
          </div>

          <div className="sm:text-right shrink-0 space-y-1">
            <div
              className="text-[32px] sm:text-[36px] leading-[1.15] font-semibold tracking-tight text-text-primary font-mono tabular-nums"
              data-testid="home-open-estimates-total"
            >
              {openEstimateSummary.formattedTotal ?? "—"}
            </div>
            <p className="text-[13px] text-text-secondary">
              {openEstimateSummary.coverageLabel}
            </p>
            <p className="text-[13px] text-text-secondary">
              {completedTodayCount} {completedTodayCount === 1 ? "task" : "tasks"} completed today
            </p>
          </div>
        </div>
      </section>
    );
  }

  // 5. All planned work completed for today
  if (completedTodayCount > 0) {
    return (
      <section aria-label="Planned work completed" className="py-7 sm:py-8">
        <div className="space-y-4 max-w-2xl">
          <div className="space-y-2">
            <p className="text-[13px] font-medium text-[var(--color-truth-observation)]">
              Today complete
            </p>
            <h2 className="text-[32px] sm:text-[36px] leading-[1.15] font-semibold tracking-tight text-text-primary">
              All planned work is done
            </h2>
            <p className="text-[14px] text-text-secondary">
              {completedTodayCount} {completedTodayCount === 1 ? "task" : "tasks"} completed today. Add another task if more work comes up.
            </p>
          </div>
          <InlineTaskCapture
            targetDate={targetDate}
            placeholder="Add a task for today"
            isSubmitting={isCreatingTask}
            onCreateTask={onCreateTask}
            trailingLink={
              <Link
                href="/tasks"
                className="text-[14px] font-medium text-[var(--accent-default)] hover:underline whitespace-nowrap"
              >
                Choose from Tasks
              </Link>
            }
          />
        </div>
      </section>
    );
  }

  // 6. Genuine first-use vs returning empty plan
  if (isFirstUse) {
    return (
      <section aria-label="Welcome" className="py-7 sm:py-8">
        <div className="space-y-4 max-w-2xl">
          <div className="space-y-2">
            <p className="text-[13px] font-medium text-text-secondary">
              Welcome to ProductiveHix
            </p>
            <h2 className="text-[32px] sm:text-[36px] leading-[1.15] font-semibold tracking-tight text-text-primary">
              Start with one task
            </h2>
            <p className="text-[14px] text-text-secondary">
              You can also explore the app without connecting a device.
            </p>
          </div>
          <InlineTaskCapture
            targetDate={targetDate}
            placeholder="Add a task for today"
            isSubmitting={isCreatingTask}
            onCreateTask={onCreateTask}
            trailingLink={
              <Link
                href="/today"
                className="text-[14px] font-medium text-[var(--accent-default)] hover:underline whitespace-nowrap"
              >
                Explore Today
              </Link>
            }
          />
        </div>
      </section>
    );
  }

  return (
    <section aria-label="No tasks planned" className="py-7 sm:py-8">
      <div className="space-y-4 max-w-2xl">
        <div className="space-y-2">
          <p className="text-[13px] font-medium text-text-secondary">
            No tasks planned
          </p>
          <h2 className="text-[32px] sm:text-[36px] leading-[1.15] font-semibold tracking-tight text-text-primary">
            What would you like to do next?
          </h2>
          <p className="text-[14px] text-text-secondary">
            Add something here, or choose a task you already saved.
          </p>
        </div>
        <InlineTaskCapture
          targetDate={targetDate}
          placeholder="Add a task for today"
          isSubmitting={isCreatingTask}
          onCreateTask={onCreateTask}
          trailingLink={
            <Link
              href="/tasks"
              className="text-[14px] font-medium text-[var(--accent-default)] hover:underline whitespace-nowrap"
            >
              Choose from Tasks
            </Link>
          }
        />
      </div>
    </section>
  );
}
