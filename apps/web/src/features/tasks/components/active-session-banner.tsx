"use client";

import { useEffect, useState, useRef } from "react";
import { Square, ExternalLink, Pause, Play, Trash2 } from "lucide-react";
import type { Task, WorkSession } from "@repo/types";
import {
  useEndTaskSessionMutation,
  usePauseSessionMutation,
  useResumeSessionMutation,
  useDeleteSessionMutation,
} from "@features/sessions/api/mutations";
import { resolveSessionTargetState } from "@features/sessions/lib/session-target";
import { ConfirmDiscardModal } from "./confirm-discard-modal";
import { FocusReflectionModal } from "./focus-reflection-modal";

interface ActiveSessionBannerProps {
  sessions: WorkSession[];
  tasks: Task[];
  onSelectTask?: (task: Task) => void;
}

export function ActiveSessionBanner({ sessions, tasks, onSelectTask }: ActiveSessionBannerProps) {
  const activeSession = sessions.find((s) => !s.endedAt);
  const endSessionMutation = useEndTaskSessionMutation();
  const pauseSessionMutation = usePauseSessionMutation();
  const resumeSessionMutation = useResumeSessionMutation();
  const deleteSessionMutation = useDeleteSessionMutation();

  const [now, setNow] = useState(Date.now());
  const [showDiscardModal, setShowDiscardModal] = useState(false);
  const [reflectionSession, setReflectionSession] = useState<{
    id: string;
    taskId?: string | null;
    taskTitle?: string | null;
    durationSeconds?: number | null;
  } | null>(null);
  const hasNotifiedTargetRef = useRef<string | null>(null);

  useEffect(() => {
    if (!activeSession) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [activeSession]);

  const linkedTask = activeSession ? tasks.find((t) => t.id === activeSession.taskId) : undefined;
  const isPaused = Boolean(activeSession?.isPaused);
  const baseDuration = activeSession?.durationSeconds ?? 0;

  const startMs = Date.parse(activeSession?.lastResumedAt ?? activeSession?.startedAt ?? "");
  const currentSegment = !isPaused && Number.isFinite(startMs)
    ? Math.max(0, Math.floor((now - startMs) / 1000))
    : 0;
  const elapsedSeconds = !activeSession ? 0 : baseDuration + currentSegment;

  // Target comes ONLY from the persisted session record. A task's planned
  // duration estimates the whole task (a different concept), so it is never
  // used as a focus-block target; a session started without a target is
  // open-ended: no countdown, no overtime, no notification.
  const target = resolveSessionTargetState(activeSession?.targetDurationMinutes, elapsedSeconds);

  // Fire Web Desktop Notification when the PERSISTED target is reached
  // (called unconditionally to satisfy Rules of Hooks). Open-ended sessions
  // never notify.
  useEffect(() => {
    if (!activeSession || isPaused || target.remainingSeconds == null) return;
    if (target.remainingSeconds > 0) return;
    if (hasNotifiedTargetRef.current === activeSession.id) return;

    hasNotifiedTargetRef.current = activeSession.id;
    if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
      const title = linkedTask ? linkedTask.title : activeSession.taskTitle || "Focus Block";
      try {
        new Notification("Focus Target Reached!", {
          body: `Completed planned ${target.targetMinutes}m on "${title}". Continue in flow or wrap up & reflect.`,
          icon: "/icon.png",
        });
      } catch {}
    }
  }, [activeSession, isPaused, target.remainingSeconds, target.targetMinutes, linkedTask]);

  if (!activeSession) return null;

  const formatTimer = (seconds: number) => {
    const s = Math.abs(seconds);
    const hours = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (hours > 0) {
      return `${hours}:${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
    }
    return `${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
  };

  // Target line in the console grammar: "36m of 50m · +4m over" — plain
  // variance wording, never a judgment. Overtime derived only while an
  // actual target exists (see resolveSessionTargetState).
  const overtimeSeconds = target.targetSeconds != null ? elapsedSeconds - target.targetSeconds : 0;
  const elapsedMinutes = Math.max(0, Math.floor(elapsedSeconds / 60));
  const targetCaption = isPaused
    ? target.targetMinutes != null
      ? `Paused · target ${target.targetMinutes}m`
      : "Paused · open-ended"
    : target.isOvertime
    ? `${elapsedMinutes}m of ${target.targetMinutes}m · +${formatTimer(overtimeSeconds)} over`
    : target.targetMinutes != null
    ? `${elapsedMinutes}m of ${target.targetMinutes}m`
    : "Open-ended · no target";

  const handleDiscard = () => {
    setShowDiscardModal(true);
  };

  return (
    <div className="rounded-[10px] border border-tasks-edge bg-tasks-card p-3.5 sm:p-4">
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold uppercase tracking-wide border ${
                isPaused
                  ? "bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400"
                  : "bg-bg-card border-border-subtle text-text-primary"
              }`}
            >
              <span className="relative flex h-2 w-2">
                {!isPaused && (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-text-primary opacity-75" />
                )}
                <span
                  className={`relative inline-flex rounded-full h-2 w-2 ${
                    isPaused ? "bg-amber-500" : "bg-text-primary"
                  }`}
                />
              </span>
              {isPaused ? "Focus paused" : "Focus session"}
            </span>
            {!linkedTask && !activeSession.taskId && (
              <span className="text-[10px] font-mono uppercase tracking-wider text-text-muted bg-bg-card border border-border-subtle px-1.5 py-0.5 rounded">
                Independent
              </span>
            )}
          </div>

          <h3 className="text-lg sm:text-xl font-semibold text-text-primary tracking-tight truncate max-w-md">
            {linkedTask ? linkedTask.title : activeSession.taskTitle || "Active Focus Session"}
          </h3>
        </div>

        {/* Hero timer + control row */}
        <div className="shrink-0 lg:text-right space-y-2.5">
          <div>
            <span
              className={`text-[11px] font-mono block mb-0.5 ${
                isPaused ? "text-amber-500" : target.isOvertime ? "text-amber-400" : "text-text-muted"
              }`}
            >
              {targetCaption}
            </span>
            <div
              className={`font-mono text-2xl sm:text-3xl font-semibold tabular-nums tracking-tight ${
                isPaused ? "text-amber-500" : target.isOvertime ? "text-amber-400" : "text-text-primary"
              }`}
            >
              {formatTimer(elapsedSeconds)}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap lg:justify-end">
            {isPaused ? (
              <button
                onClick={() => resumeSessionMutation.mutate(activeSession.id)}
                disabled={resumeSessionMutation.isPending}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-xs font-medium text-amber-600 dark:text-amber-400 hover:bg-amber-500/25 transition-colors cursor-pointer"
                title="Resume session"
              >
                <Play size={12} className="fill-current" />
                <span>Resume</span>
              </button>
            ) : (
              <button
                onClick={() => pauseSessionMutation.mutate(activeSession.id)}
                disabled={pauseSessionMutation.isPending}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border-subtle bg-bg-card text-xs font-medium text-text-primary hover:border-border-hover transition-colors cursor-pointer"
                title="Pause session"
              >
                <Pause size={12} />
                <span>Pause</span>
              </button>
            )}

            {linkedTask && onSelectTask && (
              <button
                onClick={() => onSelectTask(linkedTask)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-border-subtle bg-bg-card text-xs font-medium text-text-secondary hover:text-text-primary hover:border-border-hover transition-colors cursor-pointer"
              >
                <ExternalLink size={12} />
                Details
              </button>
            )}

            <button
              onClick={() => {
                const sess = activeSession;
                endSessionMutation.mutate(sess.id, {
                  onSuccess: () => {
                    setReflectionSession({
                      id: sess.id,
                      taskId: sess.taskId,
                      taskTitle: linkedTask?.title || sess.taskTitle,
                      durationSeconds: elapsedSeconds,
                    });
                  },
                });
              }}
              disabled={endSessionMutation.isPending}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-text-primary hover:opacity-90 text-bg-default text-xs font-medium transition-opacity cursor-pointer"
            >
              <Square size={12} />
              {endSessionMutation.isPending ? "Ending..." : "End"}
            </button>

            <button
              onClick={handleDiscard}
              disabled={deleteSessionMutation.isPending}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-text-muted hover:text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/30 transition-colors cursor-pointer"
              title="Discard session"
            >
              <Trash2 size={12} />
              <span className="sr-only sm:not-sr-only sm:inline text-[11px]">Discard</span>
            </button>
          </div>
        </div>
      </div>

      {/* Target benchmark bar */}
      {target.targetSeconds != null && (
        <div className="mt-3 w-full bg-bg-tertiary h-1.5 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ease-out ${
              isPaused ? "bg-amber-500/70" : "bg-text-primary"
            }`}
            style={{
              width: `${Math.min(
                100,
                Math.round((elapsedSeconds / target.targetSeconds) * 100)
              )}%`,
            }}
          />
        </div>
      )}

      <ConfirmDiscardModal
        isOpen={showDiscardModal}
        onConfirm={() => {
          deleteSessionMutation.mutate(activeSession.id);
          setShowDiscardModal(false);
        }}
        onCancel={() => setShowDiscardModal(false)}
        isPending={deleteSessionMutation.isPending}
      />

      <FocusReflectionModal
        isOpen={Boolean(reflectionSession)}
        onClose={() => setReflectionSession(null)}
        session={reflectionSession}
      />
    </div>
  );
}
