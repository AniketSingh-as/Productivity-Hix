"use client";

import React, { useEffect, useState } from "react";
import {
  Play,
  Pause,
  CheckCircle2,
  ChevronRight,
  Target,
  Clock,
  Radio,
  Trash2,
} from "lucide-react";
import type { Task } from "@repo/types";
import { PlannedFocusPicker } from "@features/tasks/components/planned-focus-picker";
import type { FocusTarget } from "../lib/focus-target";

export interface CurrentFocusCardProps {
  isActive?: boolean;
  isPaused?: boolean;
  isPending?: boolean;
  activeSessionTitle?: string | null;
  activeSessionGoalTitle?: string | null;
  activeSessionTargetMinutes?: number | null;
  activeSessionTaskId?: string | null;
  /** Explicit focus target chosen by the user. Null = nothing chosen yet (independent draft). */
  focusTarget?: FocusTarget | null;
  /** Authoritative task object for a task target, resolved from query data by the parent. */
  focusTask?: Task | null;
  availableTasks?: Task[];
  elapsedSeconds?: number;
  observedApplication?: string;
  observedDomain?: string;
  observedTitle?: string;
  onTargetChange?: (target: FocusTarget | null) => void;
  onStartFocus?: (target: FocusTarget, durationMinutes: number | null) => void;
  onPause?: () => void;
  onResume?: () => void;
  onComplete?: () => void;
  onDiscard?: () => void;
  className?: string;
}

function formatElapsed(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
  }
  return `${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
}

export function CurrentFocusCard({
  isActive = false,
  isPaused = false,
  isPending = false,
  activeSessionTitle,
  activeSessionGoalTitle,
  activeSessionTargetMinutes,
  activeSessionTaskId,
  focusTarget = null,
  focusTask = null,
  availableTasks = [],
  elapsedSeconds = 0,
  observedApplication,
  observedDomain,
  observedTitle,
  onTargetChange,
  onStartFocus,
  onPause,
  onResume,
  onComplete,
  onDiscard,
  className = "",
}: CurrentFocusCardProps) {
  const [isChoosing, setIsChoosing] = useState(false);
  const [customTopic, setCustomTopic] = useState(
    focusTarget?.kind === "independent" ? focusTarget.topic : ""
  );
  const [selectedDuration, setSelectedDuration] = useState<number | null>(null);

  // Keep the session-target picker aligned with the chosen target: a task
  // target suggests the task's planned minutes (null when the task has no
  // estimate — open-ended target, not a silent 25m). Reset on target switch.
  // This is a visible input default, never a hidden persisted fallback.
  const targetIdentity =
    focusTarget?.kind === "task" ? `task:${focusTarget.taskId}` : "independent";
  useEffect(() => {
    if (focusTarget?.kind === "task" && focusTask) {
      setSelectedDuration(focusTask.plannedDurationMinutes ?? null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetIdentity]);

  const incompleteTasks = availableTasks.filter(
    (t) => t.status !== "done" && t.status !== "cancelled"
  );

  // 1. ACTIVE OR PAUSED SESSION STATE (four elements: status → hero timer →
  // target benchmark → controls; telemetry is a quiet footnote, never a claim)
  if (isActive || isPaused) {
    const title = activeSessionTitle ?? "Deliberate Focus Session";
    const goalTitle = activeSessionGoalTitle ?? null;
    const targetMins = activeSessionTargetMinutes ?? null;
    const targetSeconds = targetMins ? targetMins * 60 : 0;
    const isOvertime = targetSeconds > 0 && elapsedSeconds > targetSeconds;

    // Target line reads "36m of 50m · +4m over" — plain variance wording,
    // never a judgment. An open-ended session states exactly that.
    const targetCaption = (() => {
      if (isPaused) {
        return targetMins != null ? `Paused · target ${targetMins}m` : "Paused";
      }
      if (targetMins == null) return "Open-ended · no target";
      const elapsedMins = Math.max(0, Math.floor(elapsedSeconds / 60));
      const devMins = Math.round(Math.abs(elapsedSeconds - targetSeconds) / 60);
      if (isOvertime) return `${elapsedMins}m of ${targetMins}m · +${devMins}m over`;
      return `${elapsedMins}m of ${targetMins}m · ${devMins}m left`;
    })();

    const progressPercent = targetSeconds > 0
      ? Math.min(100, Math.round((elapsedSeconds / targetSeconds) * 100))
      : 0;

    const observedContext = observedDomain
      ? `${observedApplication || "Browser"} · ${observedDomain}`
      : observedTitle
      ? `${observedApplication || "Desktop"} · ${observedTitle}`
      : observedApplication;

    return (
      <div
        className={`rounded-xl border border-[var(--border-strong)] bg-[var(--surface-2)] p-5 sm:p-6 space-y-5 shadow-xs relative transition-all duration-300 ${
          isPaused
            ? "ring-1 ring-amber-500/30"
            : "ring-1 ring-[var(--color-truth-intention)]/40 shadow-[0_0_16px_rgba(59,130,246,0.12)]"
        } ${className}`}
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          {/* Status → title → observed footnote */}
          <div className="min-w-0 space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold uppercase tracking-wide border ${
                  isPaused
                    ? "bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400"
                    : "bg-[var(--surface-3)] border-[var(--border-subtle)] text-[var(--text-primary)]"
                }`}
              >
                <span className="relative flex h-2 w-2">
                  {!isPaused && (
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--color-truth-intention)] opacity-75" />
                  )}
                  <span
                    className={`relative inline-flex rounded-full h-2 w-2 ${
                      isPaused ? "bg-amber-500" : "bg-[var(--color-truth-intention)]"
                    }`}
                  />
                </span>
                {isPaused ? "Focus paused" : "Focus session"}
              </span>
              {goalTitle && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded bg-[var(--surface-3)] text-[var(--text-secondary)] border border-[var(--border-subtle)] max-w-[220px]">
                  <Target size={10} className="shrink-0 text-[var(--text-tertiary)]" />
                  <span className="truncate">{goalTitle}</span>
                </span>
              )}
              {!activeSessionTaskId && (
                <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-tertiary)] bg-[var(--surface-3)] border border-[var(--border-subtle)] px-1.5 py-0.5 rounded">
                  Independent
                </span>
              )}
            </div>
            <h2 className="text-xl sm:text-2xl font-semibold text-[var(--text-primary)] tracking-tight truncate">
              {title}
            </h2>
            {observedContext && (
              <p className="flex items-center gap-1.5 text-xs text-[var(--text-tertiary)] max-w-md">
                <Radio size={11} className="text-[var(--color-truth-observation)] animate-pulse shrink-0" />
                <span className="truncate">Observed: {observedContext}</span>
              </p>
            )}
          </div>

          {/* Hero timer */}
          <div className="shrink-0 sm:text-right">
            <span
              className={`text-[11px] font-mono block mb-1 ${
                isPaused
                  ? "text-amber-500"
                  : isOvertime
                  ? "text-[var(--color-warning)]"
                  : "text-[var(--text-tertiary)]"
              }`}
            >
              {targetCaption}
            </span>
            <div
              className={`text-3xl sm:text-4xl font-semibold font-mono tabular-nums tracking-tight ${
                isPaused
                  ? "text-amber-500"
                  : isOvertime
                  ? "text-[var(--color-warning)]"
                  : "text-[var(--text-primary)]"
              }`}
            >
              {formatElapsed(elapsedSeconds)}
            </div>
          </div>
        </div>

        {/* Target benchmark bar */}
        {targetSeconds > 0 && (
          <div className="w-full bg-[var(--surface-3)] h-1.5 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ease-out ${
                isPaused
                  ? "bg-amber-500/70"
                  : isOvertime
                  ? "bg-[var(--color-warning)]"
                  : "bg-[var(--color-truth-intention)]"
              }`}
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        )}

        {/* Controls */}
        <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--border-subtle)] flex-wrap">
          {onDiscard && (
            <button
              type="button"
              onClick={onDiscard}
              disabled={isPending}
              className="inline-flex items-center gap-1.5 text-xs text-[var(--text-tertiary)] hover:text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/30 px-2.5 py-1.5 rounded-md transition-colors cursor-pointer"
              title="Discard this session (removes it permanently)"
            >
              <Trash2 size={12} />
              <span>Discard</span>
            </button>
          )}

          <div className="flex items-center gap-2">
            {onPause && (
              <button
                type="button"
                onClick={isPaused ? onResume : onPause}
                disabled={isPending}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] hover:text-white bg-[var(--surface-4)] border border-[var(--border-strong)] hover:border-[var(--text-muted)] px-3.5 py-2 rounded-md transition-colors cursor-pointer shadow-xs"
              >
                {isPaused ? <Play size={12} className="fill-current" /> : <Pause size={12} />}
                <span>{isPaused ? "Resume" : "Pause"}</span>
              </button>
            )}
            {onComplete && (
              <button
                type="button"
                onClick={onComplete}
                disabled={isPending}
                className="inline-flex items-center gap-1.5 text-xs font-semibold bg-[var(--text-primary)] hover:opacity-90 text-[var(--surface-0)] px-4 py-2 rounded-md transition-opacity cursor-pointer shadow-xs"
              >
                <CheckCircle2 size={13} />
                <span>Complete focus</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Target chooser: explicit task vs independent choice. Cancel exists ONLY here.
  if (isChoosing) {
    return (
      <div
        className={`rounded-xl border border-border-subtle bg-bg-card p-5 sm:p-6 space-y-4 shadow-2xs ${className}`}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-text-primary">
            Choose a focus target
          </span>
          <button
            type="button"
            onClick={() => setIsChoosing(false)}
            className="text-xs text-text-muted hover:text-text-primary transition-colors cursor-pointer px-2 py-1 rounded-md hover:bg-bg-secondary"
          >
            Cancel
          </button>
        </div>

        <div className="space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-text-muted px-1 pb-1">
            Tasks
          </div>
          {incompleteTasks.length === 0 ? (
            <p className="text-xs text-text-muted px-1 py-2">
              No uncompleted tasks. Create a task first, or start an independent block below.
            </p>
          ) : (
            <div className="rounded-lg border border-border-subtle bg-bg-secondary/20 divide-y divide-border-subtle overflow-hidden max-h-56 overflow-y-auto">
              {incompleteTasks.slice(0, 8).map((task) => {
                const isCurrent =
                  focusTarget?.kind === "task" && focusTarget.taskId === task.id;
                return (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => {
                      onTargetChange?.({ kind: "task", taskId: task.id });
                      setIsChoosing(false);
                    }}
                    aria-pressed={isCurrent}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 hover:bg-bg-secondary/60 focus-visible:bg-bg-secondary/60 focus-visible:outline-none cursor-pointer transition-colors text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className={`h-3.5 w-3.5 rounded-full border shrink-0 flex items-center justify-center ${
                          isCurrent ? "border-text-primary" : "border-border-strong"
                        }`}
                      >
                        {isCurrent && <span className="h-1.5 w-1.5 rounded-full bg-text-primary" />}
                      </span>
                      <span className="text-xs font-medium text-text-primary truncate">
                        {task.title}
                      </span>
                      {task.goalTitle && (
                        <span className="text-[10px] text-text-muted bg-bg-secondary px-1.5 py-0.5 rounded border border-border-subtle truncate max-w-[140px]">
                          {task.goalTitle}
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-mono text-text-muted shrink-0 ml-3">
                      {task.plannedDurationMinutes != null
                        ? `${task.plannedDurationMinutes}m`
                        : "No estimate"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-border-subtle">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-text-muted px-1 pb-1">
            Independent
          </div>
          <button
            type="button"
            onClick={() => {
              onTargetChange?.({ kind: "independent", topic: customTopic });
              setIsChoosing(false);
            }}
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-border-subtle bg-bg-secondary/20 hover:bg-bg-secondary/60 focus-visible:outline focus-visible:outline-1 focus-visible:outline-border-strong cursor-pointer transition-colors text-left"
          >
            <span className="text-xs font-medium text-text-primary">
              Focus on something else — an unlinked block
            </span>
            <ChevronRight size={13} className="text-text-muted" />
          </button>
        </div>
      </div>
    );
  }

  // 2. TASK TARGET CHOSEN — ready to focus. No X: use "Switch task →".
  if (focusTarget?.kind === "task") {
    if (!focusTask) {
      return (
        <div
          className={`rounded-xl border border-border-subtle bg-bg-card p-6 space-y-3 ${className}`}
        >
          <p className="text-xs text-text-muted">
            The linked task is no longer available. Choose another target to continue.
          </p>
          <button
            type="button"
            onClick={() => setIsChoosing(true)}
            className="inline-flex items-center gap-1 text-xs text-text-primary hover:underline cursor-pointer"
          >
            <span>Select focus target</span>
            <ChevronRight size={13} />
          </button>
        </div>
      );
    }

    return (
      <div
        className={`rounded-xl border border-border-subtle bg-bg-card p-5 sm:p-6 space-y-4 shadow-2xs ${className}`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-2 h-2 rounded-full bg-text-primary" />
            <span className="text-xs font-medium text-text-muted">
              Ready to focus
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsChoosing(true)}
            className="inline-flex items-center gap-0.5 text-xs text-text-muted hover:text-text-primary transition-colors cursor-pointer px-2 py-1 rounded-md hover:bg-bg-secondary"
          >
            <span>Switch task</span>
            <ChevronRight size={13} />
          </button>
        </div>

        <div className="space-y-1.5">
          <h2 className="text-lg sm:text-xl font-semibold text-text-primary tracking-tight">
            {focusTask.title}
          </h2>
          {/* Metadata: at most two chips — the goal, the task-level estimate */}
          <div className="flex items-center gap-3 text-xs text-text-muted flex-wrap">
            {focusTask.goalTitle ? (
              <span className="flex items-center gap-1 text-text-secondary">
                <Target size={11} className="text-text-muted" />
                <span className="truncate max-w-[260px]">{focusTask.goalTitle}</span>
              </span>
            ) : (
              <span>Independent Task</span>
            )}
            <span className="flex items-center gap-1 font-mono">
              <Clock size={11} />
              <span>
                {focusTask.plannedDurationMinutes != null
                  ? `${focusTask.plannedDurationMinutes}m planned for the whole task`
                  : "No plan set — session stays open-ended"}
              </span>
            </span>
          </div>
        </div>

        <div className="pt-3 border-t border-border-subtle flex items-center justify-between gap-3 flex-wrap">
          <span className="text-xs text-text-muted flex items-center gap-2">
            Session target:
            <PlannedFocusPicker
              value={selectedDuration}
              onChange={setSelectedDuration}
              disabled={isPending}
            />
          </span>
          <button
            type="button"
            onClick={() => onStartFocus?.(focusTarget, selectedDuration)}
            disabled={isPending}
            className="inline-flex items-center gap-1.5 rounded-md bg-text-primary hover:opacity-90 text-bg-default text-xs font-medium px-4 py-2 transition-opacity cursor-pointer shadow-xs focus-visible:outline focus-visible:outline-1 focus-visible:outline-border-strong"
          >
            <Play size={11} className="fill-current" />
            <span>{selectedDuration != null ? `Start focus (${selectedDuration}m)` : "Start focus"}</span>
          </button>
        </div>
      </div>
    );
  }

  // 3. INDEPENDENT FOCUS (default when nothing is chosen)
  return (
    <div
      className={`rounded-xl border border-border-subtle bg-bg-card p-5 sm:p-6 space-y-4 shadow-2xs ${className}`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-text-muted" />
          <span className="text-xs font-medium text-text-muted">
            Independent Focus
          </span>
        </div>
        <button
          type="button"
          onClick={() => setIsChoosing(true)}
          className="inline-flex items-center gap-0.5 text-xs text-text-muted hover:text-text-primary transition-colors cursor-pointer px-2 py-1 rounded-md hover:bg-bg-secondary"
        >
          <span>Choose a task instead</span>
          <ChevronRight size={13} />
        </button>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <input
          type="text"
          value={customTopic}
          onChange={(e) => {
            setCustomTopic(e.target.value);
            onTargetChange?.({ kind: "independent", topic: e.target.value });
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && customTopic.trim()) {
              onStartFocus?.(
                { kind: "independent", topic: customTopic },
                selectedDuration
              );
            }
          }}
          placeholder="What are you focusing on? (e.g. Code review, Deep study)"
          className="flex-1 bg-bg-secondary/60 border border-border-subtle focus:border-border-strong text-text-primary placeholder:text-text-muted px-3.5 py-2 rounded-md text-xs outline-none transition-colors"
        />
        <div className="flex items-center gap-1.5 self-end sm:self-auto shrink-0">
          <PlannedFocusPicker
            value={selectedDuration}
            onChange={setSelectedDuration}
            disabled={isPending}
          />
          <button
            type="button"
            onClick={() => {
              onStartFocus?.(
                { kind: "independent", topic: customTopic },
                selectedDuration
              );
            }}
            disabled={isPending || !customTopic.trim()}
            className="inline-flex items-center gap-1.5 rounded-md bg-text-primary hover:opacity-90 text-bg-default text-xs font-medium px-4 py-2 transition-opacity cursor-pointer shadow-xs shrink-0 disabled:opacity-40 focus-visible:outline focus-visible:outline-1 focus-visible:outline-border-strong"
          >
            <Play size={11} className="fill-current" />
            <span>Start focus</span>
          </button>
        </div>
      </div>
      <p className="text-[11px] text-text-muted">
        Not linked to any task. It will appear in history as an independent block.
      </p>
    </div>
  );
}
