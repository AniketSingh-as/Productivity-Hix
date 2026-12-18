import { useEffect, useMemo, useState } from "react";
import type { Task, WorkSession } from "@repo/types";
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Pause,
  Play,
  RefreshCw,
  Shield,
  Square,
  Trash2,
} from "lucide-react";
import {
  apiClient,
  ExtensionApiError,
  type ExtensionStatus,
  getFocusGuardConfig,
  updateFocusGuardConfig,
} from "../../api/client";
import {
  computeSessionElapsedSeconds,
  type FocusDebriefContext,
  formatDurationCompact,
  formatElapsedClock,
  openWebDestination,
  selectFocusPickerTasks,
  validateCustomFocusMinutes,
} from "../lib/today-selector";

export interface FocusTabProps {
  webUrl: string;
  status?: ExtensionStatus | null;
  tasksQuery: UseQueryResult<Task[]>;
  todayOrderedTasks: Task[];
  activeSessionQuery: UseQueryResult<WorkSession | null>;
  handoffTaskId: string | null | undefined;
  onClearHandoff: () => void;
  onStartReflect: (ctx: FocusDebriefContext) => void;
  onNavigateToday: () => void;
}

export function FocusTab({
  webUrl,
  status,
  tasksQuery,
  todayOrderedTasks,
  activeSessionQuery,
  handoffTaskId,
  onClearHandoff,
  onStartReflect,
  onNavigateToday,
}: FocusTabProps) {
  const queryClient = useQueryClient();
  const activeSession = activeSessionQuery.data ?? null;

  const pickerTasks = useMemo(
    () =>
      selectFocusPickerTasks({
        tasks: tasksQuery.data,
        todayTasks: todayOrderedTasks,
      }),
    [tasksQuery.data, todayOrderedTasks],
  );

  // Explicit choice: "" means independent focus; non-empty is a task ID.
  const [selectedTaskId, setSelectedTaskId] = useState<string>("");
  const [missingHandoffId, setMissingHandoffId] = useState<string | null>(null);
  const [preset, setPreset] = useState<25 | 50 | "custom">(25);
  const [customDraft, setCustomDraft] = useState("45");
  const [actionError, setActionError] = useState<string | null>(null);
  const [conflictNotice, setConflictNotice] = useState<string | null>(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [finishedWrapUp, setFinishedWrapUp] = useState<{
    session: WorkSession;
    taskTitle: string | null;
    elapsedSeconds: number;
  } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const focusGuardQuery = useQuery({
    queryKey: ["focus-guard-config"],
    queryFn: getFocusGuardConfig,
  });

  // Hydrate explicit task handoff once tasks are available; never fall back silently if task vanished.
  useEffect(() => {
    if (handoffTaskId === undefined) return;
    if (handoffTaskId === null) {
      setSelectedTaskId("");
      setMissingHandoffId(null);
      onClearHandoff();
      return;
    }
    if (!tasksQuery.data) return;

    const match = tasksQuery.data.find(
      (task) => task.id === handoffTaskId && task.status !== "done" && task.status !== "cancelled",
    );
    if (match) {
      setSelectedTaskId(match.id);
      setMissingHandoffId(null);
    } else {
      setSelectedTaskId("");
      setMissingHandoffId(handoffTaskId);
    }
    onClearHandoff();
  }, [handoffTaskId, tasksQuery.data, onClearHandoff]);

  useEffect(() => {
    if (!activeSession || activeSession.isPaused) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activeSession]);

  const invalidateSessions = () => {
    void queryClient.invalidateQueries({ queryKey: ["active-session"] });
    void queryClient.invalidateQueries({ queryKey: ["sessions"] });
    void queryClient.invalidateQueries({ queryKey: ["tasks"] });
  };

  const selectedTask = useMemo(() => {
    if (activeSession?.taskId) {
      return tasksQuery.data?.find((t) => t.id === activeSession.taskId) ?? null;
    }
    if (!selectedTaskId) return null;
    return pickerTasks.find((t) => t.id === selectedTaskId) ?? null;
  }, [activeSession?.taskId, pickerTasks, selectedTaskId, tasksQuery.data]);

  const customValidMinutes = validateCustomFocusMinutes(customDraft);
  const chosenDurationMinutes = preset === "custom" ? customValidMinutes : preset;

  const start = useMutation({
    mutationFn: async () => {
      if (chosenDurationMinutes == null) {
        throw new Error("Enter a valid custom duration between 1 and 720 minutes.");
      }
      const tid = selectedTaskId || null;
      const session = await apiClient.startSession(tid, chosenDurationMinutes);
      if (tid) {
        await apiClient.updateTask(tid, { status: "in_progress" }).catch(() => {});
      }
      return session;
    },
    onSuccess: (session) => {
      setActionError(null);
      setConflictNotice(null);
      setFinishedWrapUp(null);
      queryClient.setQueryData(["active-session"], session);
      if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
        chrome.runtime.sendMessage({ type: "session:started_local", session }).catch(() => {});
      }
      invalidateSessions();
    },
    onError: async (err) => {
      if (err instanceof ExtensionApiError && err.status === 409) {
        setActionError(null);
        try {
          const existing = await apiClient.getActiveSession();
          queryClient.setQueryData(["active-session"], existing);
          setConflictNotice("A focus session is already active on your account; synced here.");
        } catch {
          setActionError("A session is already active. Retry syncing session state.");
        }
        invalidateSessions();
        return;
      }
      setActionError(err instanceof Error ? err.message : "Could not start focus session.");
    },
  });

  const pause = useMutation({
    mutationFn: () => {
      if (!activeSession) throw new Error("No active session");
      return apiClient.pauseSession(activeSession.id);
    },
    onSuccess: (session) => {
      setActionError(null);
      queryClient.setQueryData(["active-session"], session);
      if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
        chrome.runtime.sendMessage({ type: "session:paused_local", session }).catch(() => {});
      }
      invalidateSessions();
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Could not pause session.");
    },
  });

  const resume = useMutation({
    mutationFn: () => {
      if (!activeSession) throw new Error("No active session");
      return apiClient.resumeSession(activeSession.id);
    },
    onSuccess: (session) => {
      setActionError(null);
      queryClient.setQueryData(["active-session"], session);
      if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
        chrome.runtime.sendMessage({ type: "session:resumed_local", session }).catch(() => {});
      }
      invalidateSessions();
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Could not resume session.");
    },
  });

  const finish = useMutation({
    mutationFn: async () => {
      if (!activeSession) throw new Error("No active session");
      const id = activeSession.id;
      const elapsedSnapshot = computeSessionElapsedSeconds(activeSession, Date.now());
      if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
        await chrome.runtime.sendMessage({ type: "session:ending_local", sessionId: id }).catch(() => {});
      }
      try {
        const ended = await apiClient.finishSession(id);
        if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
          void chrome.runtime.sendMessage({ type: "session:ended_local", sessionId: id }).catch(() => {});
        }
        return { ended, elapsedSnapshot };
      } catch (err) {
        if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
          void chrome.runtime
            .sendMessage({ type: "session:end_failed_local", sessionId: id })
            .catch(() => {});
        }
        throw err;
      }
    },
    onSuccess: ({ ended, elapsedSnapshot }) => {
      setActionError(null);
      queryClient.setQueryData(["active-session"], null);
      setFinishedWrapUp({
        session: ended,
        taskTitle: selectedTask?.title ?? null,
        elapsedSeconds: ended.durationSeconds ?? elapsedSnapshot,
      });
      invalidateSessions();
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Could not finish session.");
    },
  });

  const discard = useMutation({
    mutationFn: async () => {
      if (!activeSession) throw new Error("No active session");
      const id = activeSession.id;
      await apiClient.deleteSession(id);
      if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
        void chrome.runtime.sendMessage({ type: "session:ended_local", sessionId: id }).catch(() => {});
      }
    },
    onSuccess: () => {
      setActionError(null);
      setShowDiscardConfirm(false);
      queryClient.setQueryData(["active-session"], null);
      invalidateSessions();
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Could not discard session.");
    },
  });

  const markFinishedTaskDone = useMutation({
    mutationFn: (taskId: string) => apiClient.updateTask(taskId, { status: "done" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      setFinishedWrapUp(null);
      onNavigateToday();
    },
  });

  const toggleFocusGuard = useMutation({
    mutationFn: (enabled: boolean) => updateFocusGuardConfig({ enabled }),
    onSuccess: (res) => {
      queryClient.setQueryData(["focus-guard-config"], res.config);
    },
  });

  const elapsedSeconds = computeSessionElapsedSeconds(activeSession, nowMs);
  const targetMinutes = activeSession?.targetDurationMinutes ?? null;
  const remainingSeconds = targetMinutes != null ? targetMinutes * 60 - elapsedSeconds : null;
  const isTargetReached = remainingSeconds !== null && remainingSeconds <= 0;

  if (finishedWrapUp) {
    const { session, taskTitle, elapsedSeconds: finishedSec } = finishedWrapUp;
    return (
      <main className="content">
        <div className="view-header">
          <div>
            <h1 className="view-title">Session finished</h1>
            <p className="view-subtitle">
              Saved {formatDurationCompact(finishedSec)}
              {taskTitle ? ` · ${taskTitle}` : " · Independent focus"}
            </p>
          </div>
          <button
            type="button"
            className="text-button"
            onClick={() =>
              openWebDestination(webUrl, `/sessions?sessionId=${encodeURIComponent(session.id)}`)
            }
          >
            <span>Open Sessions</span>
            <ArrowUpRight size={13} aria-hidden="true" />
          </button>
        </div>

        <section className="focus-card">
          <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
            Your focus session has ended. Linked tasks are left open unless you mark them done.
          </p>

          <button
            type="button"
            className="primary-button full"
            onClick={() => {
              const endedAt = session.endedAt ?? new Date().toISOString();
              setFinishedWrapUp(null);
              onStartReflect({
                workSessionId: session.id,
                taskId: session.taskId ?? null,
                startedAt: session.startedAt,
                endedAt,
              });
            }}
          >
            <CheckCircle2 size={14} aria-hidden="true" />
            <span>Check in on this block</span>
          </button>

          {session.taskId ? (
            <button
              type="button"
              className="secondary-button full"
              onClick={() => markFinishedTaskDone.mutate(session.taskId!)}
              disabled={markFinishedTaskDone.isPending}
            >
              {markFinishedTaskDone.isPending ? "Updating task..." : `Mark "${taskTitle ?? "task"}" done`}
            </button>
          ) : null}

          <button
            type="button"
            className="ghost-button full"
            onClick={() => {
              setFinishedWrapUp(null);
            }}
          >
            Done
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="content">
      <div className="view-header">
        <div>
          <h1 className="view-title">{activeSession ? "Focus session" : "Start focus"}</h1>
          <p className="view-subtitle">
            {activeSession
              ? activeSession.isPaused
                ? "Paused · server state synced"
                : "Running · continues when popup closes"
              : "Explicit timed work block"}
          </p>
        </div>
        <button
          type="button"
          className="text-button"
          onClick={() =>
            openWebDestination(
              webUrl,
              activeSession ? `/sessions?sessionId=${encodeURIComponent(activeSession.id)}` : "/sessions",
            )
          }
        >
          <span>Open Sessions</span>
          <ArrowUpRight size={13} aria-hidden="true" />
        </button>
      </div>

      {conflictNotice ? (
        <div className="banner" role="status">
          <span>{conflictNotice}</span>
        </div>
      ) : null}

      {actionError ? (
        <div className="banner error" role="alert">
          <span>{actionError}</span>
        </div>
      ) : null}

      {activeSessionQuery.isLoading && activeSession === null ? (
        <section className="focus-card">
          <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
            Checking for an active session...
          </p>
        </section>
      ) : activeSessionQuery.isError && !activeSession ? (
        <section className="focus-card" role="alert">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <AlertTriangle size={16} color="var(--warning)" aria-hidden="true" />
            <strong style={{ fontSize: 14 }}>Could not check active session</strong>
          </div>
          <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>
            Starting is paused until server session state can be verified so duplicate sessions are prevented.
          </p>
          <button
            type="button"
            className="secondary-button full"
            onClick={() => void activeSessionQuery.refetch()}
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>Retry</span>
          </button>
        </section>
      ) : activeSession ? (
        <>
          <section className="focus-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span
                className="task-row-title title-clamp-2"
                title={selectedTask?.title ?? "Independent focus session"}
                style={{ fontWeight: 600 }}
              >
                {selectedTask?.title ?? "Independent focus session"}
              </span>
              <span
                className={`status-pill ${
                  activeSession.isPaused ? "warn" : isTargetReached ? "muted" : "good"
                }`}
              >
                {activeSession.isPaused ? "Paused" : isTargetReached ? "Target reached" : "Running"}
              </span>
            </div>

            <div className="focus-timer-box">
              <div className="timer-digits">{formatElapsedClock(elapsedSeconds)}</div>
              <div className="task-meta-line">
                {targetMinutes != null && remainingSeconds !== null
                  ? remainingSeconds >= 0
                    ? `Target ${targetMinutes}m · ${formatDurationCompact(remainingSeconds)} left`
                    : `Target ${targetMinutes}m · +${formatDurationCompact(-remainingSeconds)} past target`
                  : "Open-ended · no target set"}
              </div>
            </div>

            {focusGuardQuery.data?.enabled ? (
              <div className="banner">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Shield size={14} aria-hidden="true" />
                  Focus Guard allows {focusGuardQuery.data.limit} tabs
                </span>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => toggleFocusGuard.mutate(false)}
                  disabled={toggleFocusGuard.isPending}
                >
                  Turn off
                </button>
              </div>
            ) : null}

            <div style={{ display: "flex", gap: 8 }}>
              {activeSession.isPaused ? (
                <button
                  type="button"
                  className="primary-button"
                  style={{ flex: 1 }}
                  onClick={() => resume.mutate()}
                  disabled={resume.isPending || finish.isPending}
                >
                  <Play size={14} fill="currentColor" aria-hidden="true" />
                  <span>{resume.isPending ? "Resuming..." : "Resume"}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="secondary-button"
                  style={{ flex: 1 }}
                  onClick={() => pause.mutate()}
                  disabled={pause.isPending || finish.isPending}
                >
                  <Pause size={14} aria-hidden="true" />
                  <span>{pause.isPending ? "Pausing..." : "Pause"}</span>
                </button>
              )}

              <button
                type="button"
                className="primary-button"
                style={{ flex: 1 }}
                onClick={() => finish.mutate()}
                disabled={finish.isPending}
              >
                <Square size={13} fill="currentColor" aria-hidden="true" />
                <span>{finish.isPending ? "Finishing..." : "Finish"}</span>
              </button>
            </div>

            <button
              type="button"
              className="ghost-button full"
              onClick={() => setShowDiscardConfirm(true)}
              style={{ color: "var(--danger)" }}
            >
              <Trash2 size={13} aria-hidden="true" />
              <span>Discard session</span>
            </button>
          </section>
        </>
      ) : (
        <section className="focus-card">
          {missingHandoffId ? (
            <div className="banner warn" role="alert">
              <span>
                The selected task is no longer available. Choose another task or independent focus below.
              </span>
            </div>
          ) : null}

          <div>
            <label htmlFor="focus-task-select" className="field-label">
              Work item
            </label>
            <select
              id="focus-task-select"
              className="select-input"
              value={selectedTaskId}
              onChange={(event) => {
                setSelectedTaskId(event.target.value);
                setMissingHandoffId(null);
              }}
            >
              <option value="">Independent focus (no linked task)</option>
              {pickerTasks.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.title}
                </option>
              ))}
            </select>
            {selectedTask?.plannedDurationMinutes != null &&
            selectedTask.plannedDurationMinutes > 0 ? (
              <span className="muted-label" style={{ display: "block", marginTop: 4 }}>
                Task estimate: {selectedTask.plannedDurationMinutes}m (block timer stays independent)
              </span>
            ) : null}
          </div>

          <div>
            <span className="field-label">Focus block length</span>
            <div className="preset-group">
              <button
                type="button"
                className={`switch-btn ${preset === 25 ? "is-active" : ""}`}
                onClick={() => setPreset(25)}
              >
                25 min
              </button>
              <button
                type="button"
                className={`switch-btn ${preset === 50 ? "is-active" : ""}`}
                onClick={() => setPreset(50)}
              >
                50 min
              </button>
              <button
                type="button"
                className={`switch-btn ${preset === "custom" ? "is-active" : ""}`}
                onClick={() => setPreset("custom")}
              >
                Custom
              </button>
            </div>

            {preset === "custom" ? (
              <div style={{ marginTop: 8 }}>
                <label htmlFor="custom-focus-mins" className="muted-label" style={{ display: "block", marginBottom: 4 }}>
                  Minutes (1–720)
                </label>
                <input
                  id="custom-focus-mins"
                  type="number"
                  min={1}
                  max={720}
                  step={1}
                  className="text-input"
                  value={customDraft}
                  onChange={(event) => setCustomDraft(event.target.value)}
                />
                {customValidMinutes == null ? (
                  <span style={{ display: "block", marginTop: 4, fontSize: 12, color: "var(--danger)" }}>
                    Enter a whole number between 1 and 720 minutes.
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: 10,
              paddingTop: 8,
              borderTop: "1px solid var(--border-subtle)",
            }}
          >
            <div className="setting-copy">
              <strong>Focus Guard</strong>
              <span>
                {focusGuardQuery.data
                  ? `Allows ${focusGuardQuery.data.limit} tabs during active focus; checks open tab URLs to park extra tabs.`
                  : "Limits distracting open tabs during active focus."}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(focusGuardQuery.data?.enabled)}
              aria-label="Toggle Focus Guard"
              className={`toggle ${focusGuardQuery.data?.enabled ? "on" : ""}`}
              onClick={() => toggleFocusGuard.mutate(!(focusGuardQuery.data?.enabled ?? false))}
              disabled={toggleFocusGuard.isPending}
            >
              <span className="toggle-thumb" />
            </button>
          </div>

          <p style={{ margin: 0, fontSize: 12, color: "var(--text-muted)" }}>
            Starting saves a manual focus session on your account.{" "}
            {status?.trackingPaused ? "Browser recording is currently paused, and timers still work." : ""}
          </p>

          <button
            type="button"
            className="primary-button full"
            onClick={() => start.mutate()}
            disabled={
              start.isPending ||
              chosenDurationMinutes == null ||
              Boolean(missingHandoffId)
            }
          >
            <Play size={14} fill="currentColor" aria-hidden="true" />
            <span>
              {start.isPending
                ? "Starting..."
                : chosenDurationMinutes != null
                  ? `Start ${chosenDurationMinutes}m focus`
                  : "Enter valid duration"}
            </span>
          </button>
        </section>
      )}

      {showDiscardConfirm && activeSession ? (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="discard-session-title">
          <div className="modal-card">
            <h3 id="discard-session-title" style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
              Discard focus session?
            </h3>
            <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
              This deletes the active session and its elapsed time. Parked Focus Guard tabs will be restored cleanly.
            </p>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="secondary-button"
                style={{ flex: 1 }}
                onClick={() => setShowDiscardConfirm(false)}
                disabled={discard.isPending}
              >
                Keep working
              </button>
              <button
                type="button"
                className="danger-button"
                style={{ flex: 1 }}
                onClick={() => discard.mutate()}
                disabled={discard.isPending}
              >
                {discard.isPending ? "Discarding..." : "Discard"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
