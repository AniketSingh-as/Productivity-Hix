import { type FormEvent, useEffect, useRef, useState } from "react";
import type { ActivitySummary, DayPlanResponse, Task, WorkSession } from "@repo/types";
import { useMutation, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Calendar,
  Check,
  MessageSquare,
  Play,
  Plus,
  RefreshCw,
} from "lucide-react";
import { apiClient, type ExtensionStatus } from "../../api/client";
import {
  computeSessionElapsedSeconds,
  type ExtensionTodayContext,
  type ExtensionTodaySelection,
  formatDurationCompact,
  formatElapsedClock,
  getObservedSecondsFromSummary,
  openWebDestination,
} from "../lib/today-selector";

export interface TodayTabProps {
  webUrl: string;
  context: ExtensionTodayContext;
  selection: ExtensionTodaySelection;
  tasksQuery: UseQueryResult<Task[]>;
  todayPlanQuery: UseQueryResult<DayPlanResponse | null>;
  summaryQuery: UseQueryResult<ActivitySummary>;
  activeSession: WorkSession | null | undefined;
  status?: ExtensionStatus | null;
  dueRecallCount: number;
  onOpenFocusTab: (taskId: string | null) => void;
  onOpenReviewTab: () => void;
  onOpenCheckIn: () => void;
  onOpenTomorrowPlan: () => void;
  onOpenOutcomeReview: () => void;
}

export function TodayTab({
  webUrl,
  context,
  selection,
  tasksQuery,
  todayPlanQuery,
  summaryQuery,
  activeSession,
  status,
  dueRecallCount,
  onOpenFocusTab,
  onOpenReviewTab,
  onOpenCheckIn,
  onOpenTomorrowPlan,
  onOpenOutcomeReview,
}: TodayTabProps) {
  const queryClient = useQueryClient();
  const [composerOpen, setComposerOpen] = useState(false);
  const [draftTitle, setDraftTitle] = useState("");
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const captureInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!activeSession || activeSession.isPaused) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activeSession]);

  useEffect(() => {
    if (composerOpen) {
      captureInputRef.current?.focus();
    }
  }, [composerOpen]);

  const completeTask = useMutation({
    mutationFn: (taskId: string) => apiClient.updateTask(taskId, { status: "done" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
  });

  const createTask = useMutation({
    mutationFn: (title: string) =>
      apiClient.createTask({
        title,
        productiveDate: context.targetDate,
        priority: "none",
      }),
    onSuccess: () => {
      setDraftTitle("");
      setCaptureError(null);
      setComposerOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
    onError: (err) => {
      setCaptureError(err instanceof Error ? err.message : "Could not add task. Try again.");
    },
  });

  const handleCreateSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = draftTitle.trim();
    if (!trimmed) {
      setCaptureError("Enter a task title first.");
      return;
    }
    setCaptureError(null);
    createTask.mutate(trimmed);
  };

  const activeTaskTitle = activeSession?.taskId
    ? tasksQuery.data?.find((t) => t.id === activeSession.taskId)?.title ?? "Linked task"
    : "Independent focus session";

  const activeElapsed = activeSession ? computeSessionElapsedSeconds(activeSession, nowMs) : 0;
  const observedSeconds = getObservedSecondsFromSummary(summaryQuery.data);
  const hasCachedTasks = Array.isArray(tasksQuery.data);
  const hasTodayGoals = (todayPlanQuery.data?.goals?.length ?? 0) > 0;
  const openCount = selection.allEligibleTasks.length;

  return (
    <>
      <main className="content">
        <div className="view-header">
          <div>
            <h1 className="view-title">{context.dateLabel}</h1>
            <p className="view-subtitle">
              {tasksQuery.isLoading && !hasCachedTasks
                ? "Loading today's work..."
                : `${openCount} planned · ${selection.completedTodayCount} done today`}
            </p>
          </div>
          <button
            type="button"
            className="text-button"
            onClick={() => openWebDestination(webUrl, "/today")}
          >
            <span>Open Today</span>
            <ArrowUpRight size={13} aria-hidden="true" />
          </button>
        </div>

        {tasksQuery.isError && hasCachedTasks ? (
          <div className="banner warn" role="status">
            <span>Showing cached tasks · Refresh failed</span>
            <button
              type="button"
              className="text-button"
              onClick={() => void tasksQuery.refetch()}
            >
              <RefreshCw size={12} aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        ) : null}

        {tasksQuery.isError && !hasCachedTasks ? (
          <section className="surface-card" role="alert">
            <p style={{ margin: "0 0 8px", fontSize: 13, color: "var(--text-secondary)" }}>
              Could not load today&apos;s tasks from the API.
            </p>
            <button
              type="button"
              className="secondary-button"
              onClick={() => void tasksQuery.refetch()}
            >
              <RefreshCw size={13} aria-hidden="true" />
              <span>Retry</span>
            </button>
          </section>
        ) : null}

        {activeSession ? (
          <section className="lead-task-card" aria-label="Active focus session">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span className={`status-pill ${activeSession.isPaused ? "warn" : "good"}`}>
                <span className="live-dot" aria-hidden="true" />
                {activeSession.isPaused ? "Paused focus" : "Focusing now"}
              </span>
              <span
                className="task-meta-line"
                style={{ fontWeight: 600, color: "var(--text-primary)" }}
              >
                {formatElapsedClock(activeElapsed)}
              </span>
            </div>
            <div className="task-row-title title-clamp-2" title={activeTaskTitle}>
              {activeTaskTitle}
            </div>
            <button
              type="button"
              className="primary-button full"
              onClick={() => onOpenFocusTab(activeSession.taskId ?? null)}
            >
              <Play size={13} fill="currentColor" aria-hidden="true" />
              <span>{activeSession.isPaused ? "Resume focus" : "Open focus"}</span>
            </button>
          </section>
        ) : null}

        {tasksQuery.isLoading && !hasCachedTasks ? (
          <section className="surface-card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="skeleton" style={{ width: "36%" }} />
            <div className="skeleton" style={{ width: "85%", height: 18 }} />
            <div className="skeleton" style={{ width: "52%" }} />
          </section>
        ) : null}

        {!tasksQuery.isLoading && selection.leadTask && !activeSession ? (
          <section className="lead-task-card" aria-label="Up next">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span className="section-kicker">Up next</span>
              {selection.leadTask.plannedDurationMinutes != null &&
              selection.leadTask.plannedDurationMinutes > 0 ? (
                <span className="task-meta-line">{selection.leadTask.plannedDurationMinutes}m planned</span>
              ) : null}
            </div>

            <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
              <button
                type="button"
                className="check-circle"
                onClick={() => completeTask.mutate(selection.leadTask!.id)}
                disabled={completeTask.isPending}
                aria-label={`Mark "${selection.leadTask.title}" complete`}
                title="Mark complete"
              >
                <Check size={12} aria-hidden="true" />
              </button>
              <div className="task-row-title title-clamp-2" title={selection.leadTask.title}>
                {selection.leadTask.title}
              </div>
            </div>

            <button
              type="button"
              className="primary-button full"
              onClick={() => onOpenFocusTab(selection.leadTask!.id)}
            >
              <Play size={13} fill="currentColor" aria-hidden="true" />
              <span>Focus</span>
            </button>
          </section>
        ) : null}

        {!tasksQuery.isLoading && selection.secondaryTasks.length > 0 ? (
          <section className="task-list-card" aria-label="Next in queue">
            {selection.secondaryTasks.map((task) => (
              <div key={task.id} className="task-row">
                <button
                  type="button"
                  className="check-circle"
                  onClick={() => completeTask.mutate(task.id)}
                  disabled={completeTask.isPending}
                  aria-label={`Mark "${task.title}" complete`}
                  title="Mark complete"
                >
                  <Check size={12} aria-hidden="true" />
                </button>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="task-row-title title-clamp-2" title={task.title}>
                    {task.title}
                  </div>
                  {task.plannedDurationMinutes != null && task.plannedDurationMinutes > 0 ? (
                    <div className="task-meta-line">{task.plannedDurationMinutes}m</div>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="secondary-button"
                  style={{ minHeight: 32, padding: "4px 10px" }}
                  onClick={() => onOpenFocusTab(task.id)}
                  aria-label={`Focus on "${task.title}"`}
                >
                  Focus
                </button>
              </div>
            ))}
          </section>
        ) : null}

        {!tasksQuery.isLoading && !tasksQuery.isError && !selection.leadTask && !activeSession ? (
          <section className="surface-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div>
              <strong style={{ display: "block", fontSize: 14, color: "var(--text-primary)" }}>
                No tasks planned for today
              </strong>
              <span className="muted-label">
                Capture a task below or start an independent focus block.
              </span>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="primary-button"
                style={{ flex: 1 }}
                onClick={() => setComposerOpen(true)}
              >
                <Plus size={14} aria-hidden="true" />
                <span>Add a task</span>
              </button>
              <button
                type="button"
                className="secondary-button"
                style={{ flex: 1 }}
                onClick={() => onOpenFocusTab(null)}
              >
                <Play size={13} aria-hidden="true" />
                <span>Start focus</span>
              </button>
            </div>
          </section>
        ) : null}

        {composerOpen ? (
          <form
            onSubmit={handleCreateSubmit}
            className="surface-card"
            style={{ display: "flex", flexDirection: "column", gap: 8 }}
          >
            <label htmlFor="today-quick-add" className="field-label" style={{ marginBottom: 0 }}>
              Add to today ({context.targetDate})
            </label>
            <input
              ref={captureInputRef}
              id="today-quick-add"
              type="text"
              className="text-input"
              value={draftTitle}
              onChange={(event) => {
                setDraftTitle(event.target.value);
                if (captureError) setCaptureError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  setComposerOpen(false);
                }
              }}
              placeholder="What do you want to work on?"
              disabled={createTask.isPending}
            />
            {captureError ? <div className="banner error">{captureError}</div> : null}
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="secondary-button"
                style={{ flex: 1 }}
                onClick={() => setComposerOpen(false)}
                disabled={createTask.isPending}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="primary-button"
                style={{ flex: 1 }}
                disabled={createTask.isPending}
              >
                {createTask.isPending ? "Saving..." : "Add task"}
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            className="secondary-button full"
            onClick={() => setComposerOpen(true)}
            style={{ justifyContent: "flex-start" }}
          >
            <Plus size={14} aria-hidden="true" />
            <span>Add a task</span>
          </button>
        )}

        <section className="metric-grid" aria-label="Today summary">
          <div className="metric-card">
            <strong>
              {summaryQuery.isError && !summaryQuery.data
                ? "Unavailable"
                : formatDurationCompact(observedSeconds)}
            </strong>
            <span>
              {status?.trackingPaused
                ? "Observed today (paused)"
                : summaryQuery.isError
                  ? "Observed today (offline)"
                  : "Observed today"}
            </span>
          </div>
          <button
            type="button"
            className="metric-card"
            onClick={onOpenReviewTab}
            style={{ textAlign: "left" }}
          >
            <strong>{dueRecallCount}</strong>
            <span>{dueRecallCount === 1 ? "Recall due" : "Recalls due"}</span>
          </button>
        </section>

        {hasTodayGoals ? (
          <button type="button" className="text-button" onClick={onOpenOutcomeReview} style={{ alignSelf: "flex-start" }}>
            Review today&apos;s {todayPlanQuery.data?.goals.length} goals
          </button>
        ) : null}
      </main>

      <footer className="sticky-footer">
        <button type="button" className="secondary-button" style={{ flex: 1 }} onClick={onOpenCheckIn}>
          <MessageSquare size={14} aria-hidden="true" />
          <span>Check in</span>
        </button>
        <button type="button" className="secondary-button" style={{ flex: 1 }} onClick={onOpenTomorrowPlan}>
          <Calendar size={14} aria-hidden="true" />
          <span>Plan tomorrow</span>
        </button>
      </footer>
    </>
  );
}
