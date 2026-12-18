"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart2,
  Calendar,
  Check,
  ChevronRight,
  MoreHorizontal,
  Pause,
  Play,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { Task } from "@repo/types";
import { FloatingMenu, resolveRescheduleDate } from "@features/tasks";
import type { ActiveFocusController } from "@features/sessions";
import {
  formatMinutesCompact,
  formatShortMonthDay,
  type SuggestedNextTask,
  type TodayCarryoverItem,
  type TodayWorkloadSummary,
} from "../lib/today-plan";

export interface TodayContextRailProps {
  targetDate: string;
  workload: TodayWorkloadSummary;
  suggestedNext: SuggestedNextTask | null;
  overdueCarryover: TodayCarryoverItem[];
  focus: ActiveFocusController;
  allTasks: Task[];
  isLoadingSessions?: boolean;
  onOpenTask: (task: Task) => void;
  onFinishSession: () => void;
  onRequestDiscardSession: () => void;
  onRescheduleTask: (task: Task, dateKey: string | null) => void;
  onOpenDatePicker: (task: Task) => void;
  onRollOverAllOverdue: () => Promise<void> | void;
}

export function formatTimerClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function TodayContextRail({
  targetDate,
  workload,
  suggestedNext,
  overdueCarryover,
  focus,
  allTasks,
  isLoadingSessions = false,
  onOpenTask,
  onFinishSession,
  onRequestDiscardSession,
  onRescheduleTask,
  onOpenDatePicker,
  onRollOverAllOverdue,
}: TodayContextRailProps) {
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);
  const sessionMenuRef = useRef<HTMLButtonElement | null>(null);
  const [showAllCarryover, setShowAllCarryover] = useState(false);
  const [rollingAll, setRollingAll] = useState(false);

  const activeSession = focus.session;
  const activeTask =
    activeSession?.taskId != null
      ? allTasks.find((t) => t.id === activeSession.taskId) ?? null
      : null;

  const sessionTitle =
    activeTask?.title ??
    activeSession?.taskTitle ??
    activeSession?.notes ??
    "Independent focus session";

  const visibleCarryover = showAllCarryover
    ? overdueCarryover
    : overdueCarryover.slice(0, 2);

  const handleMoveAll = async () => {
    if (rollingAll) return;
    setRollingAll(true);
    try {
      await onRollOverAllOverdue();
    } finally {
      setRollingAll(false);
    }
  };

  return (
    <aside
      aria-label="Today's workload and context"
      className="w-full min-[900px]:w-[310px] xl:w-[336px] shrink-0 min-[900px]:border-l min-[900px]:border-tasks-divider min-[900px]:pl-7 space-y-6"
    >
      {/* 1. Today's workload */}
      <section className="space-y-3">
        <h2 className="text-[15px] leading-[22px] font-semibold text-tasks-text">
          Today&apos;s workload
        </h2>

        <div className="space-y-2.5 text-[14px] leading-[20px]">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-tasks-muted">Open estimates</span>
            <span className="font-medium tabular-nums text-tasks-text">
              {workload.openPlannedCount === 0
                ? "0m"
                : workload.estimatedOpenCount > 0
                ? formatMinutesCompact(workload.openEstimatedMinutes)
                : "Unestimated"}
            </span>
          </div>
          {workload.unestimatedOpenCount > 0 && workload.estimatedOpenCount > 0 && (
            <p className="text-[12px] text-tasks-muted tabular-nums -mt-1.5">
              {workload.unestimatedOpenCount} open{" "}
              {workload.unestimatedOpenCount === 1 ? "task" : "tasks"} without estimate
            </p>
          )}

          <div className="flex items-baseline justify-between gap-3">
            <span
              className="text-tasks-muted"
              title="Full active duration of finished focus sessions started on this productive day (excludes live sessions)."
            >
              Sessions started today
            </span>
            <span className="font-medium tabular-nums text-tasks-text">
              {isLoadingSessions && workload.finishedFocusMinutes == null
                ? "Checking..."
                : workload.finishedFocusMinutes == null
                ? "Unavailable"
                : formatMinutesCompact(workload.finishedFocusMinutes)}
            </span>
          </div>
          {workload.sessionsCoverageUncertain && (
            <p className="text-[11.5px] text-tasks-muted -mt-1.5">
              Based on the most recent 50 sessions.
            </p>
          )}
        </div>
      </section>

      {/* 2. Authoritative Live Focus OR Deterministic Suggested Next */}
      {(focus.status !== "idle" || suggestedNext !== null) && (
        <section className="pt-5 border-t border-tasks-divider space-y-3">
          {focus.error && (
            <div
              role="alert"
              className="rounded-[8px] border border-tasks-late/30 bg-tasks-late/10 px-2.5 py-2 text-[12px] text-tasks-late space-y-1.5"
            >
              <p>{focus.error}</p>
              {focus.partialStatusTaskId && (
                <button
                  type="button"
                  onClick={() => void focus.retryTaskInProgress()}
                  disabled={focus.isPending}
                  className="inline-flex items-center gap-1 font-medium underline cursor-pointer"
                >
                  <RefreshCw size={11} aria-hidden="true" />
                  <span>Retry marking task in progress</span>
                </button>
              )}
            </div>
          )}

          {focus.status === "loading" ? (
            <p className="text-[13px] text-tasks-muted">Checking active focus...</p>
          ) : focus.status === "error" ? (
            <div className="space-y-2">
              <p className="text-[13px] text-tasks-muted">
                Could not verify active focus state.
              </p>
              <button
                type="button"
                onClick={() => void focus.refetchActive()}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[8px] border border-tasks-edge bg-tasks-card text-[13px] font-medium text-tasks-text hover:bg-tasks-card-hover/50 cursor-pointer"
              >
                <RefreshCw size={13} aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          ) : focus.status === "active" && activeSession ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-[13.5px] font-medium text-tasks-text">
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full shrink-0 ${
                      focus.isPaused ? "bg-tasks-late" : "bg-tasks-done"
                    }`}
                  />
                  <span>{focus.isPaused ? "Focus paused" : "Focus in progress"}</span>
                </div>

                <button
                  ref={sessionMenuRef}
                  type="button"
                  onClick={() => setSessionMenuOpen((v) => !v)}
                  aria-label="Active session options"
                  aria-expanded={sessionMenuOpen}
                  aria-haspopup="menu"
                  className="h-8 w-8 inline-flex items-center justify-center rounded-[8px] text-tasks-muted hover:text-tasks-text hover:bg-tasks-card-hover/50 cursor-pointer"
                >
                  <MoreHorizontal size={15} aria-hidden="true" />
                </button>
              </div>

              <p className="text-[14.5px] leading-[21px] font-medium text-tasks-text break-words">
                {sessionTitle}
              </p>

              <div className="flex items-baseline gap-2">
                <span className="font-mono text-[30px] leading-[34px] font-semibold tabular-nums tracking-tight text-tasks-accent">
                  {formatTimerClock(focus.elapsedSeconds)}
                </span>
                {activeSession.targetDurationMinutes != null &&
                  activeSession.targetDurationMinutes > 0 && (
                    <span className="text-[14px] text-tasks-muted tabular-nums">
                      of {formatMinutesCompact(activeSession.targetDurationMinutes)}
                    </span>
                  )}
              </div>

              {focus.isStaleError && (
                <p className="text-[11.5px] text-tasks-late">
                  Showing last known session; background sync failed.
                </p>
              )}

              <div className="flex items-center gap-3 pt-0.5 flex-wrap">
                {focus.isPaused ? (
                  <button
                    type="button"
                    onClick={() => void focus.resumeFocus()}
                    disabled={focus.isPending}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-[8px] border border-tasks-edge bg-tasks-card text-[13.5px] font-medium text-tasks-text hover:bg-tasks-card-hover/50 cursor-pointer disabled:opacity-50"
                  >
                    <Play size={13} aria-hidden="true" />
                    <span>Resume</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void focus.pauseFocus()}
                    disabled={focus.isPending}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-[8px] border border-tasks-edge bg-tasks-card text-[13.5px] font-medium text-tasks-text hover:bg-tasks-card-hover/50 cursor-pointer disabled:opacity-50"
                  >
                    <Pause size={13} aria-hidden="true" />
                    <span>Pause</span>
                  </button>
                )}

                <Link
                  href="/sessions"
                  className="inline-flex items-center gap-1 text-[13.5px] font-medium text-tasks-accent hover:underline py-1.5"
                >
                  <span>Open session</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>

              <FloatingMenu
                open={sessionMenuOpen}
                anchorRef={sessionMenuRef}
                onClose={() => setSessionMenuOpen(false)}
                align="right"
              >
                <div role="menu" aria-label="Session controls" className="min-w-[180px] py-1.5 text-[13px] text-tasks-text">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setSessionMenuOpen(false);
                      onFinishSession();
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-tasks-card-hover flex items-center gap-2 cursor-pointer text-tasks-done"
                  >
                    <Check size={14} aria-hidden="true" />
                    <span>Finish session</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setSessionMenuOpen(false);
                      onRequestDiscardSession();
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-tasks-late/10 flex items-center gap-2 cursor-pointer text-tasks-late"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>Discard session</span>
                  </button>
                </div>
              </FloatingMenu>
            </div>
          ) : suggestedNext ? (
            <div className="space-y-2">
              <h2 className="text-[15px] leading-[22px] font-semibold text-tasks-text">
                Suggested next
              </h2>
              <div className="space-y-1">
                <p className="text-[14.5px] leading-[21px] font-medium text-tasks-text break-words">
                  {suggestedNext.task.title}
                </p>
                <p className="text-[13px] leading-[18px] text-tasks-muted">
                  {suggestedNext.reason}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenTask(suggestedNext.task)}
                className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-tasks-accent hover:underline cursor-pointer pt-1"
              >
                <span>Open task</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </section>
      )}

      {/* 3. Carryover queue */}
      {overdueCarryover.length > 0 && (
        <section className="pt-5 border-t border-tasks-divider space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] leading-[22px] font-semibold text-tasks-text tabular-nums">
              Carryover{" "}
              <span className="font-normal text-tasks-muted ml-1">
                {overdueCarryover.length}
              </span>
            </h2>
            {showAllCarryover && (
              <button
                type="button"
                onClick={handleMoveAll}
                disabled={rollingAll}
                className="text-[12.5px] font-medium text-tasks-accent hover:underline cursor-pointer disabled:opacity-50"
              >
                {rollingAll ? "Moving..." : "Move all to Today"}
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            {visibleCarryover.map((item) => (
              <CarryoverItemRow
                key={item.task.id}
                item={item}
                targetDate={targetDate}
                onRescheduleTask={onRescheduleTask}
                onOpenDatePicker={onOpenDatePicker}
                onOpenTask={onOpenTask}
              />
            ))}
          </div>

          <div className="flex items-center justify-between gap-3 pt-0.5">
            <button
              type="button"
              onClick={() => setShowAllCarryover((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-tasks-accent hover:underline cursor-pointer"
            >
              <span>{showAllCarryover ? "Collapse list" : "Review tasks"}</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
            {showAllCarryover && (
              <Link
                href="/tasks"
                className="text-[12.5px] text-tasks-muted hover:text-tasks-text"
              >
                All in Tasks
              </Link>
            )}
          </div>
        </section>
      )}
    </aside>
  );
}

function CarryoverItemRow({
  item,
  targetDate,
  onRescheduleTask,
  onOpenDatePicker,
  onOpenTask,
}: {
  item: TodayCarryoverItem;
  targetDate: string;
  onRescheduleTask: (task: Task, dateKey: string | null) => void;
  onOpenDatePicker: (task: Task) => void;
  onOpenTask: (task: Task) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const tomorrowKey = resolveRescheduleDate("tomorrow", targetDate);
  const dateLabel = formatShortMonthDay(item.dateKey);

  return (
    <div className="flex items-center justify-between gap-2 text-[13.5px] leading-[20px]">
      <button
        type="button"
        onClick={() => onOpenTask(item.task)}
        className="text-left text-tasks-text hover:text-tasks-accent truncate min-w-0 flex-1 cursor-pointer"
        title={`${item.task.title} — ${
          item.reason === "deadline" ? "Missed deadline" : "Missed planned date"
        }`}
      >
        {item.task.title}
      </button>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          ref={btnRef}
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label={`Reschedule ${item.task.title} (${
            item.reason === "deadline" ? `Due ${dateLabel}` : `Planned ${dateLabel}`
          })`}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          className="text-[12.5px] font-medium tabular-nums text-tasks-late hover:underline cursor-pointer px-1 py-0.5 rounded"
          title={item.reason === "deadline" ? `Deadline: ${dateLabel}` : `Planned: ${dateLabel}`}
        >
          {item.reason === "deadline" ? `Due ${dateLabel}` : dateLabel}
        </button>
      </div>

      <FloatingMenu
        open={menuOpen}
        anchorRef={btnRef}
        onClose={() => setMenuOpen(false)}
        align="right"
      >
        <div role="menu" aria-label={`Move ${item.task.title}`} className="min-w-[180px] py-1.5 text-[13px] text-tasks-text">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              onRescheduleTask(item.task, targetDate);
            }}
            className="w-full px-3 py-2 text-left hover:bg-tasks-card-hover flex items-center gap-2 cursor-pointer text-tasks-accent"
          >
            <Calendar size={14} aria-hidden="true" />
            <span>Move to today</span>
          </button>
          {tomorrowKey && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onRescheduleTask(item.task, tomorrowKey);
              }}
              className="w-full px-3 py-2 text-left hover:bg-tasks-card-hover flex items-center gap-2 cursor-pointer"
            >
              <Calendar size={14} aria-hidden="true" />
              <span>Move to tomorrow</span>
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              onOpenDatePicker(item.task);
            }}
            className="w-full px-3 py-2 text-left hover:bg-tasks-card-hover flex items-center gap-2 cursor-pointer"
          >
            <Calendar size={14} aria-hidden="true" />
            <span>Choose date...</span>
          </button>
        </div>
      </FloatingMenu>
    </div>
  );
}

/**
 * Slim responsive focus + workload strip rendered near the top of /today
 * when viewport width < 900px (matches Today-Mobile dark/light targets).
 */
export function TodayMobileFocusBar({
  workload,
  focus,
  allTasks,
  onFinishSession,
  onRequestDiscardSession,
}: {
  workload: TodayWorkloadSummary;
  focus: ActiveFocusController;
  allTasks: Task[];
  onFinishSession: () => void;
  onRequestDiscardSession: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLButtonElement | null>(null);
  const activeSession = focus.session;
  const activeTask =
    activeSession?.taskId != null
      ? allTasks.find((t) => t.id === activeSession.taskId) ?? null
      : null;
  const sessionTitle =
    activeTask?.title ??
    activeSession?.taskTitle ??
    activeSession?.notes ??
    "Independent focus session";

  return (
    <div className="min-[900px]:hidden space-y-3 pb-4 border-b border-tasks-divider">
      <div className="flex items-center justify-between gap-2 text-[14px]">
        <span className="text-tasks-muted">Open estimates</span>
        <span className="font-semibold tabular-nums text-tasks-text">
          {workload.openPlannedCount === 0
            ? "0m"
            : workload.estimatedOpenCount > 0
            ? formatMinutesCompact(workload.openEstimatedMinutes)
            : "Unestimated"}
        </span>
      </div>

      {focus.status === "loading" ? (
        <p className="text-[13px] text-tasks-muted">Checking active focus...</p>
      ) : focus.status === "error" ? (
        <div className="flex items-center justify-between gap-2 text-[13px] text-tasks-late">
          <span>Active focus unavailable</span>
          <button
            type="button"
            onClick={() => void focus.refetchActive()}
            className="underline font-medium cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : focus.status === "active" && activeSession ? (
        <div className="rounded-[10px] bg-tasks-today border border-tasks-accent/25 px-3.5 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-tasks-accent tabular-nums">
              <BarChart2 size={13} aria-hidden="true" />
              <span>
                {focus.isPaused ? "Paused" : "Focusing"} ·{" "}
                {formatTimerClock(focus.elapsedSeconds)}
                {activeSession.targetDurationMinutes != null &&
                activeSession.targetDurationMinutes > 0
                  ? ` / ${formatMinutesCompact(activeSession.targetDurationMinutes)}`
                  : ""}
              </span>
            </div>
            <p className="text-[14px] font-medium text-tasks-text truncate">
              {sessionTitle}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() =>
                void (focus.isPaused ? focus.resumeFocus() : focus.pauseFocus())
              }
              disabled={focus.isPending}
              aria-label={focus.isPaused ? "Resume focus" : "Pause focus"}
              className="h-9 w-9 inline-flex items-center justify-center rounded-[8px] border border-tasks-edge bg-tasks-card text-tasks-text cursor-pointer"
            >
              {focus.isPaused ? <Play size={14} /> : <Pause size={14} />}
            </button>
            <button
              ref={menuRef}
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Mobile session actions"
              className="h-9 w-9 inline-flex items-center justify-center rounded-[8px] text-tasks-muted hover:text-tasks-text cursor-pointer"
            >
              <MoreHorizontal size={16} />
            </button>
            <Link
              href="/sessions"
              aria-label="Open full session view"
              className="h-9 w-9 inline-flex items-center justify-center rounded-[8px] text-tasks-muted hover:text-tasks-text"
            >
              <ChevronRight size={16} />
            </Link>
          </div>

          <FloatingMenu
            open={menuOpen}
            anchorRef={menuRef}
            onClose={() => setMenuOpen(false)}
            align="right"
          >
            <div role="menu" className="min-w-[170px] py-1 text-[13px]">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onFinishSession();
                }}
                className="w-full px-3 py-2 text-left hover:bg-tasks-card-hover text-tasks-done cursor-pointer"
              >
                Finish session
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onRequestDiscardSession();
                }}
                className="w-full px-3 py-2 text-left hover:bg-tasks-late/10 text-tasks-late cursor-pointer"
              >
                Discard session
              </button>
            </div>
          </FloatingMenu>
        </div>
      ) : null}
    </div>
  );
}
