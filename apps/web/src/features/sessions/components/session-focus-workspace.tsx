"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronRight,
  Pencil,
  Play,
  Pause,
  RefreshCw,
  Search,
  Square,
} from "lucide-react";
import type { Task, WorkSession } from "@repo/types";
import { resolveProductiveDay } from "@repo/types";
import { formatPlannedDuration } from "@features/tasks";
import { GOAL_PALETTE_CLASSES, type TodayWorklist } from "@features/today";
import type { ActiveFocusController } from "../hooks/use-active-focus-session";
import { formatSessionDuration } from "../lib/duration";
import {
  describeLiveTargetProgress,
  formatLiveSessionClock,
  resolveSelectedLengthMinutes,
  type SessionLengthPreset,
} from "../lib/session-length";
import { SessionLengthSelector } from "./session-length-selector";

export type SetupMode = "task" | "independent";

export interface SessionFocusWorkspaceProps {
  focus: ActiveFocusController;
  worklist: TodayWorklist;
  allTasks: Task[];
  recentSessions: WorkSession[];
  todaySessionsUncertain?: boolean;
  isLoadingTasks: boolean;
  isLoadingRecent: boolean;
  setupMode: SetupMode;
  selectedTaskId: string | null;
  independentTopic: string;
  onSetupModeChange: (mode: SetupMode) => void;
  onSelectTaskId: (taskId: string | null) => void;
  onIndependentTopicChange: (topic: string) => void;
  onStartTaskFocus: (taskId: string, durationMinutes: number | null) => Promise<void>;
  onStartIndependentFocus: (topic: string, durationMinutes: number | null) => Promise<void>;
  onFinishSession: () => Promise<void>;
  onRequestDiscard: () => void;
  onOpenTaskDetails: (task: Task) => void;
  onViewHistory: (sessionId?: string) => void;
}

function formatZonedSpan(startedAt: string, endedAt: string | null, timezone?: string): string {
  try {
    const opts: Intl.DateTimeFormatOptions = {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      ...(timezone ? { timeZone: timezone } : {}),
    };
    const start = new Intl.DateTimeFormat("en-GB", opts).format(new Date(startedAt));
    const end = endedAt
      ? new Intl.DateTimeFormat("en-GB", opts).format(new Date(endedAt))
      : "Now";
    return `${start} – ${end}`;
  } catch {
    return "—";
  }
}

export function SessionFocusWorkspace({
  focus,
  worklist,
  allTasks,
  recentSessions,
  todaySessionsUncertain = false,
  isLoadingTasks,
  isLoadingRecent,
  setupMode,
  selectedTaskId,
  independentTopic,
  onSetupModeChange,
  onSelectTaskId,
  onIndependentTopicChange,
  onStartTaskFocus,
  onStartIndependentFocus,
  onFinishSession,
  onRequestDiscard,
  onOpenTaskDetails,
  onViewHistory,
}: SessionFocusWorkspaceProps) {
  const [taskSearch, setTaskSearch] = useState("");
  const [lengthPreset, setLengthPreset] = useState<SessionLengthPreset>("open-ended");
  const [customMinutes, setCustomMinutes] = useState("");
  const [highlightedIdx, setHighlightedIdx] = useState<number>(-1);
  const [announcement, setAnnouncement] = useState("");

  const listboxId = useId();
  const setupSectionRef = useRef<HTMLDivElement | null>(null);

  const openTasks = useMemo(
    () =>
      allTasks.filter((t) => t.status !== "done" && t.status !== "cancelled"),
    [allTasks],
  );

  // Ordered Today open task IDs + fast lookup
  const todayOpenIds = useMemo(
    () => new Set(worklist.openOrderedTasks.map((t) => t.id)),
    [worklist.openOrderedTasks],
  );

  const otherOpenTasks = useMemo(
    () => openTasks.filter((t) => !todayOpenIds.has(t.id)),
    [openTasks, todayOpenIds],
  );

  const filteredTasks = useMemo(() => {
    const q = taskSearch.trim().toLowerCase();
    const combined = [...worklist.openOrderedTasks, ...otherOpenTasks];
    if (!q) return combined;
    return combined.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.goalTitle ?? "").toLowerCase().includes(q) ||
        (t.description ?? "").toLowerCase().includes(q),
    );
  }, [worklist.openOrderedTasks, otherOpenTasks, taskSearch]);

  const selectedTask = useMemo(
    () => (selectedTaskId ? openTasks.find((t) => t.id === selectedTaskId) ?? null : null),
    [openTasks, selectedTaskId],
  );

  const lengthResolution = useMemo(
    () => resolveSelectedLengthMinutes(lengthPreset, customMinutes),
    [lengthPreset, customMinutes],
  );

  const topicTooLong = independentTopic.trim().length > 2000;

  // Live milestone announcement ONLY on state transitions (never every second)
  const activeSession = focus.session;
  const targetProgress = describeLiveTargetProgress(
    activeSession?.targetDurationMinutes,
    focus.elapsedSeconds,
  );
  const milestoneKey =
    focus.status === "active"
      ? `${activeSession?.id}:${focus.isPaused ? "paused" : "running"}:${targetProgress.milestone}`
      : "idle";
  const prevMilestoneRef = useRef(milestoneKey);

  useEffect(() => {
    if (prevMilestoneRef.current === milestoneKey) return;
    prevMilestoneRef.current = milestoneKey;
    if (focus.status !== "active") {
      setAnnouncement("");
      return;
    }
    if (targetProgress.milestone === "reached") {
      setAnnouncement("Target reached.");
    } else if (focus.isPaused) {
      setAnnouncement("Focus session paused.");
    } else {
      setAnnouncement("Focus session active.");
    }
  }, [focus.isPaused, focus.status, milestoneKey, targetProgress.milestone]);

  // Verified finished recent sessions (up to 2)
  const finishedRecent = useMemo(
    () => recentSessions.filter((s) => Boolean(s.endedAt)).slice(0, 2),
    [recentSessions],
  );

  const todayFinishedSummary = useMemo(() => {
    if (todaySessionsUncertain || isLoadingRecent) return null;
    const endedToday = recentSessions.filter(
      (s) =>
        Boolean(s.endedAt) &&
        resolveProductiveDay(s.startedAt, worklist.dayOptions) === worklist.targetDate,
    );
    if (endedToday.length === 0) return null;
    const secs = endedToday.reduce(
      (acc, s) => acc + Math.max(0, s.durationSeconds ?? 0),
      0,
    );
    return secs > 0 ? formatSessionDuration(secs) : null;
  }, [
    isLoadingRecent,
    recentSessions,
    todaySessionsUncertain,
    worklist.dayOptions,
    worklist.targetDate,
  ]);

  const handleSelectTaskFromList = (task: Task) => {
    onSelectTaskId(task.id);
    if (typeof window !== "undefined" && window.innerWidth < 900) {
      window.setTimeout(() => {
        setupSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 40);
    }
  };

  // ============================================================================
  // STATE 1: RUNNING / PAUSED LIVE SESSION
  // ============================================================================
  if (focus.status === "active" && activeSession) {
    const linkedTask = activeSession.taskId
      ? allTasks.find((t) => t.id === activeSession.taskId) ?? null
      : null;
    const title =
      activeSession.taskTitle ??
      linkedTask?.title ??
      activeSession.notes ??
      "Independent focus";
    const subtitle =
      activeSession.taskId != null
        ? activeSession.goalTitle ?? linkedTask?.goalTitle ?? null
        : "Independent block";

    const clockText = formatLiveSessionClock(focus.elapsedSeconds);
    const hasHours = focus.elapsedSeconds >= 3600;

    return (
      <div className="py-10 sm:py-16">
        <div aria-live="polite" className="sr-only">
          {announcement}
        </div>

        <div className="max-w-[520px] mx-auto text-center space-y-6">
          {/* Status badge */}
          <div className="inline-flex items-center gap-2 text-[14px] font-medium">
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                focus.isPaused ? "bg-tasks-muted" : "bg-tasks-done"
              }`}
            />
            <span className={focus.isPaused ? "text-tasks-muted" : "text-tasks-done"}>
              {focus.isPaused ? "Paused" : "Focusing"}
            </span>
          </div>

          {/* Title & optional Goal / Independent caption */}
          <div className="space-y-1.5">
            <h2 className="text-[24px] sm:text-[26px] leading-[32px] font-semibold tracking-[-0.02em] text-tasks-text break-words">
              {title}
            </h2>
            {subtitle && (
              <p className="text-[14.5px] leading-[20px] text-tasks-muted">
                {subtitle}
              </p>
            )}
          </div>

          {/* Hero timer — tabular, still, non-live-region to avoid noisy announcements */}
          <div className="pt-2 pb-1">
            <time
              role="timer"
              aria-label="Elapsed focus time"
              className={`block font-mono tabular-nums font-semibold tracking-[-0.03em] text-tasks-text leading-none ${
                hasHours
                  ? "text-[44px] sm:text-[62px]"
                  : "text-[58px] sm:text-[78px]"
              }`}
            >
              {clockText}
            </time>
          </div>

          {/* Optional single 5px target benchmark line + neutral target caption */}
          {targetProgress.hasTarget && (
            <div className="max-w-[380px] mx-auto space-y-3">
              <div className="h-[5px] w-full rounded-full bg-tasks-divider overflow-hidden">
                <div
                  style={{ width: `${targetProgress.progressPercent}%` }}
                  className={`h-full rounded-full transition-[width] duration-300 ${
                    focus.isPaused ? "bg-tasks-muted" : "bg-tasks-btn"
                  }`}
                />
              </div>
              {targetProgress.caption && (
                <p className="text-[13.5px] text-tasks-muted tabular-nums">
                  {targetProgress.caption}
                </p>
              )}
            </div>
          )}

          {/* Error / Partial status sync recovery */}
          {focus.error && (
            <div
              role="alert"
              className="rounded-[8px] border border-tasks-late/35 bg-tasks-late/10 px-3.5 py-2.5 text-[13px] text-tasks-late space-y-1.5 text-left"
            >
              <p>{focus.error}</p>
              {focus.partialStatusTaskId && (
                <button
                  type="button"
                  onClick={() => void focus.retryTaskInProgress()}
                  disabled={focus.isPending}
                  className="inline-flex items-center gap-1 font-medium underline cursor-pointer"
                >
                  <RefreshCw size={12} aria-hidden="true" />
                  <span>Retry marking task in progress</span>
                </button>
              )}
            </div>
          )}

          {focus.isStaleError && (
            <p className="text-[12px] text-tasks-late">
              Background refresh failed — showing latest verified session state.
            </p>
          )}

          {/* Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-3">
            {focus.isPaused ? (
              <button
                type="button"
                onClick={() => void focus.resumeFocus()}
                disabled={focus.isPending}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 rounded-[10px] bg-tasks-btn text-tasks-btn-text text-[14.5px] font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
              >
                <Play size={15} aria-hidden="true" />
                <span>Resume</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void focus.pauseFocus()}
                disabled={focus.isPending}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 rounded-[10px] bg-tasks-btn text-tasks-btn-text text-[14.5px] font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
              >
                <Pause size={15} aria-hidden="true" />
                <span>Pause</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void onFinishSession()}
              disabled={focus.isPending}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-[10px] border border-tasks-edge bg-tasks-card text-[14.5px] font-medium text-tasks-text hover:bg-tasks-card-hover/40 disabled:opacity-50 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
            >
              <Square size={14} aria-hidden="true" />
              <span>Finish session</span>
            </button>
          </div>

          <div>
            <button
              type="button"
              onClick={onRequestDiscard}
              disabled={focus.isPending}
              className="min-h-[44px] px-4 rounded-[8px] text-[13.5px] text-tasks-muted hover:text-tasks-late transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
            >
              Discard session
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // STATE 2: DEDICATED INDEPENDENT TOPIC SETUP (only when idle & independent mode)
  // ============================================================================
  if (focus.status === "idle" && setupMode === "independent") {
    return (
      <div className="py-8 sm:py-14 space-y-12">
        <div className="max-w-[540px] mx-auto space-y-6">
          <h2 className="text-[24px] leading-[30px] font-semibold tracking-[-0.02em] text-tasks-text text-center">
            What do you want to focus on?
          </h2>

          {/* Task | Independent toggle */}
          <div
            role="tablist"
            aria-label="Focus target type"
            className="grid grid-cols-2 p-1 rounded-[10px] border border-tasks-edge bg-tasks-sidebar"
          >
            <button
              type="button"
              role="tab"
              aria-selected={false}
              onClick={() => onSetupModeChange("task")}
              className="h-9 rounded-[7px] text-[14px] font-medium text-tasks-muted hover:text-tasks-text transition-colors duration-150 cursor-pointer"
            >
              Task
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={true}
              className="h-9 rounded-[7px] text-[14px] font-medium bg-tasks-selected text-tasks-accent shadow-2xs cursor-pointer"
            >
              Independent
            </button>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="independent-topic-input"
              className="text-[13.5px] font-medium text-tasks-muted block"
            >
              Topic
            </label>
            <input
              id="independent-topic-input"
              type="text"
              value={independentTopic}
              onChange={(e) => onIndependentTopicChange(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  lengthResolution.ready &&
                  !topicTooLong &&
                  !focus.isPending
                ) {
                  e.preventDefault();
                  void onStartIndependentFocus(
                    independentTopic,
                    lengthResolution.minutes,
                  );
                }
              }}
              placeholder="What are you working on? (optional)"
              className="w-full h-11 px-3.5 rounded-[8px] border border-tasks-edge bg-tasks-card text-[15px] text-tasks-text placeholder:text-tasks-muted outline-none focus:border-tasks-accent"
            />
            {topicTooLong && (
              <p role="alert" className="text-[12px] text-tasks-late">
                Topic must be 2,000 characters or fewer.
              </p>
            )}
          </div>

          <SessionLengthSelector
            preset={lengthPreset}
            customMinutes={customMinutes}
            disabled={focus.isPending}
            onPresetChange={setLengthPreset}
            onCustomChange={setCustomMinutes}
          />

          {focus.error && (
            <p role="alert" className="text-[12.5px] text-tasks-late">
              {focus.error}
            </p>
          )}

          <button
            type="button"
            disabled={!lengthResolution.ready || topicTooLong || focus.isPending}
            onClick={() =>
              void onStartIndependentFocus(
                independentTopic,
                lengthResolution.minutes,
              )
            }
            className="w-full h-11 rounded-[10px] bg-tasks-btn text-tasks-btn-text text-[14.5px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-45 transition-opacity duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
          >
            <Play size={15} aria-hidden="true" />
            <span>{focus.isPending ? "Starting..." : "Start focus"}</span>
          </button>
        </div>

        <RecentSessionsFooter
          finishedRecent={finishedRecent}
          todayTotalLabel={todayFinishedSummary}
          timezone={worklist.dayOptions.timezone}
          onViewHistory={onViewHistory}
        />
      </div>
    );
  }

  // ============================================================================
  // STATE 3: OVERVIEW / RESTORING / ERROR (Choose work left + Setup/Status right)
  // ============================================================================
  const todayTasksToRender = taskSearch.trim()
    ? filteredTasks
    : worklist.openOrderedTasks;
  const extraTasksToRender = taskSearch.trim() ? [] : otherOpenTasks;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 min-[900px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-8 items-start">
        {/* LEFT COLUMN: Choose work (usable even during active-session restoration) */}
        <section className="space-y-4 min-w-0">
          <h2 className="text-[18px] leading-[24px] font-semibold text-tasks-text">
            Choose work
          </h2>

          <div className="relative">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-tasks-muted pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              role="combobox"
              aria-label="Search all open tasks"
              aria-expanded={filteredTasks.length > 0}
              aria-controls={listboxId}
              aria-activedescendant={
                highlightedIdx >= 0 && filteredTasks[highlightedIdx]
                  ? `session-task-opt-${filteredTasks[highlightedIdx].id}`
                  : undefined
              }
              value={taskSearch}
              onChange={(e) => {
                setTaskSearch(e.target.value);
                setHighlightedIdx(-1);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setHighlightedIdx((prev) =>
                    filteredTasks.length === 0
                      ? -1
                      : Math.min(filteredTasks.length - 1, prev + 1),
                  );
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setHighlightedIdx((prev) => Math.max(0, prev - 1));
                } else if (e.key === "Enter" && highlightedIdx >= 0 && filteredTasks[highlightedIdx]) {
                  e.preventDefault();
                  handleSelectTaskFromList(filteredTasks[highlightedIdx]);
                } else if (e.key === "Escape") {
                  setTaskSearch("");
                  setHighlightedIdx(-1);
                }
              }}
              placeholder="Search all open tasks"
              className="w-full h-10 pl-10 pr-3.5 rounded-[8px] border border-tasks-edge bg-tasks-card text-[14px] text-tasks-text placeholder:text-tasks-muted outline-none focus:border-tasks-accent"
            />
          </div>

          <div
            id={listboxId}
            role="listbox"
            aria-label="Open tasks"
            className="space-y-4 max-h-[380px] overflow-y-auto pr-1"
          >
            {isLoadingTasks && openTasks.length === 0 ? (
              <p className="py-4 text-[13.5px] text-tasks-muted">
                Loading open tasks...
              </p>
            ) : openTasks.length === 0 ? (
              <div className="py-4 space-y-2 text-[13.5px] text-tasks-muted">
                <p>No open tasks right now. You can start an independent focus block below.</p>
                <div className="flex items-center gap-4 text-[13px]">
                  <Link href="/today" className="text-tasks-accent hover:underline">
                    Plan in Today →
                  </Link>
                  <Link href="/tasks" className="text-tasks-accent hover:underline">
                    Capture in Tasks →
                  </Link>
                </div>
              </div>
            ) : filteredTasks.length === 0 ? (
              <p className="py-4 text-[13.5px] text-tasks-muted">
                No matching open tasks for &ldquo;{taskSearch}&rdquo;.
              </p>
            ) : (
              <>
                {todayTasksToRender.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between px-3 text-[12.5px] font-medium text-tasks-muted">
                      <span>{taskSearch.trim() ? "Matching open tasks" : "Planned today"}</span>
                      <div className="flex items-center gap-2.5">
                        <span>Estimate</span>
                        <span className="w-4 shrink-0" aria-hidden="true" />
                      </div>
                    </div>

                    <div className="space-y-0.5">
                      {todayTasksToRender.map((task) => {
                        const globalIdx = filteredTasks.findIndex((f) => f.id === task.id);
                        return (
                          <SelectableTaskOptionRow
                            key={task.id}
                            id={`session-task-opt-${task.id}`}
                            task={task}
                            selected={selectedTask?.id === task.id}
                            highlighted={globalIdx === highlightedIdx}
                            colorRole={
                              task.goalId
                                ? worklist.goalColorMap[task.goalId] ?? "teal"
                                : "teal"
                            }
                            onSelect={() => handleSelectTaskFromList(task)}
                          />
                        );
                      })}
                    </div>
                  </div>
                )}

                {extraTasksToRender.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-tasks-divider">
                    <div className="flex items-center justify-between px-3 text-[12.5px] font-medium text-tasks-muted">
                      <span>All other open tasks</span>
                      <div className="flex items-center gap-2.5">
                        <span>Estimate</span>
                        <span className="w-4 shrink-0" aria-hidden="true" />
                      </div>
                    </div>
                    <div className="space-y-0.5">
                      {extraTasksToRender.map((task) => {
                        const globalIdx = filteredTasks.findIndex((f) => f.id === task.id);
                        return (
                          <SelectableTaskOptionRow
                            key={task.id}
                            id={`session-task-opt-${task.id}`}
                            task={task}
                            selected={selectedTask?.id === task.id}
                            highlighted={globalIdx === highlightedIdx}
                            colorRole="other"
                            onSelect={() => handleSelectTaskFromList(task)}
                          />
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="pt-3 border-t border-tasks-divider">
            <button
              type="button"
              onClick={() => onSetupModeChange("independent")}
              className="inline-flex items-center gap-2 text-[14px] font-medium text-tasks-accent hover:underline cursor-pointer py-1 rounded-[6px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
            >
              <Pencil size={14} aria-hidden="true" />
              <span>Start with an independent topic</span>
            </button>
          </div>
        </section>

        {/* RIGHT COLUMN: Checking / Error / Draft Session setup */}
        <section
          ref={setupSectionRef}
          aria-label="Session setup"
          className="min-w-0 min-[900px]:border-l min-[900px]:border-tasks-divider min-[900px]:pl-8 space-y-6"
        >
          {focus.status === "loading" ? (
            <div className="space-y-5" role="status" aria-label="Checking for an active session">
              <h2 className="text-[18px] leading-[24px] font-semibold text-tasks-text">
                Checking for an active session...
              </h2>
              <div className="space-y-3 pt-1">
                <div className="h-3.5 w-3/5 rounded-full bg-tasks-edge/70 animate-pulse" />
                <div className="h-3.5 w-4/5 rounded-full bg-tasks-edge/70 animate-pulse" />
                <div className="h-3.5 w-1/2 rounded-full bg-tasks-edge/70 animate-pulse" />
              </div>
            </div>
          ) : focus.status === "error" ? (
            <div className="space-y-3" role="alert">
              <h2 className="text-[18px] leading-[24px] font-semibold text-tasks-text">
                Session setup unavailable
              </h2>
              <p className="text-[13.5px] text-tasks-muted inline-flex items-center gap-2">
                <AlertTriangle size={14} className="text-tasks-late shrink-0" aria-hidden="true" />
                <span>Could not verify whether a focus session is active.</span>
              </p>
              <div>
                <button
                  type="button"
                  onClick={() => void focus.refetchActive()}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[8px] border border-tasks-edge bg-tasks-card text-[13.5px] font-medium text-tasks-text hover:bg-tasks-card-hover/50 cursor-pointer"
                >
                  <RefreshCw size={13} aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <h2 className="text-[18px] leading-[24px] font-semibold text-tasks-text">
                Session setup
              </h2>

              {selectedTask ? (
                <div className="space-y-6">
                  <div className="space-y-1.5">
                    <h3 className="text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-tasks-text break-words">
                      {selectedTask.title}
                    </h3>
                    <p className="text-[13.5px] leading-[20px] text-tasks-muted">
                      {[
                        selectedTask.goalTitle ?? null,
                        selectedTask.plannedDurationMinutes != null &&
                        selectedTask.plannedDurationMinutes > 0
                          ? `${formatPlannedDuration(
                              selectedTask.plannedDurationMinutes,
                            )} task estimate`
                          : "No task estimate",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>

                  <SessionLengthSelector
                    preset={lengthPreset}
                    customMinutes={customMinutes}
                    disabled={focus.isPending}
                    onPresetChange={setLengthPreset}
                    onCustomChange={setCustomMinutes}
                  />

                  {focus.error && (
                    <p role="alert" className="text-[12.5px] text-tasks-late">
                      {focus.error}
                    </p>
                  )}

                  <div className="space-y-3">
                    <button
                      type="button"
                      disabled={!lengthResolution.ready || focus.isPending}
                      onClick={() =>
                        void onStartTaskFocus(
                          selectedTask.id,
                          lengthResolution.minutes,
                        )
                      }
                      className="w-full h-11 rounded-[10px] bg-tasks-btn text-tasks-btn-text text-[14.5px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-45 transition-opacity duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
                    >
                      <Play size={15} aria-hidden="true" />
                      <span>{focus.isPending ? "Starting..." : "Start focus"}</span>
                    </button>

                    <div className="text-center">
                      <button
                        type="button"
                        onClick={() => onOpenTaskDetails(selectedTask)}
                        className="text-[13.5px] font-medium text-tasks-accent hover:underline py-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent rounded"
                      >
                        Open task without a timer
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-[14px] leading-[21px] text-tasks-muted">
                    Select an open task to prepare a focused block, or start with an independent topic without linking a task.
                  </p>
                  <button
                    type="button"
                    onClick={() => onSetupModeChange("independent")}
                    className="inline-flex items-center gap-2 h-10 px-4 rounded-[8px] border border-tasks-edge bg-tasks-card text-[13.5px] font-medium text-tasks-text hover:bg-tasks-card-hover/50 cursor-pointer"
                  >
                    <Pencil size={14} aria-hidden="true" />
                    <span>Use an independent topic</span>
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      <RecentSessionsFooter
        finishedRecent={finishedRecent}
        todayTotalLabel={todayFinishedSummary}
        timezone={worklist.dayOptions.timezone}
        onViewHistory={onViewHistory}
      />
    </div>
  );
}

function SelectableTaskOptionRow({
  id,
  task,
  selected,
  highlighted,
  colorRole,
  onSelect,
}: {
  id: string;
  task: Task;
  selected: boolean;
  highlighted: boolean;
  colorRole: keyof typeof GOAL_PALETTE_CLASSES;
  onSelect: () => void;
}) {
  const palette = GOAL_PALETTE_CLASSES[colorRole];
  const est =
    task.plannedDurationMinutes != null && task.plannedDurationMinutes > 0
      ? formatPlannedDuration(task.plannedDurationMinutes)
      : null;

  return (
    <button
      id={id}
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onSelect}
      className={`w-full min-h-[46px] px-3 py-2 rounded-[8px] flex items-center justify-between gap-3 text-left transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent ${
        selected
          ? "bg-tasks-today"
          : highlighted
          ? "bg-tasks-card-hover/60"
          : "hover:bg-tasks-card-hover/40"
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <span
          className={`h-2 w-2 rounded-full shrink-0 ${palette.dot}`}
          aria-hidden="true"
        />
        <span className="text-[14.5px] leading-[20px] font-medium text-tasks-text truncate">
          {task.title}
        </span>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {est && (
          <span className="text-[13px] tabular-nums text-tasks-muted">{est}</span>
        )}
        <span className="w-4 flex items-center justify-center text-tasks-accent">
          {selected && <Check size={14} strokeWidth={2.5} aria-hidden="true" />}
        </span>
      </div>
    </button>
  );
}

function RecentSessionsFooter({
  finishedRecent,
  todayTotalLabel,
  timezone,
  onViewHistory,
}: {
  finishedRecent: WorkSession[];
  todayTotalLabel: string | null;
  timezone?: string;
  onViewHistory: (sessionId?: string) => void;
}) {
  return (
    <section className="pt-5 border-t border-tasks-divider space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h2 className="text-[15px] leading-[22px] font-semibold text-tasks-text">
            Recent sessions
          </h2>
          {todayTotalLabel && (
            <span className="text-[13px] text-tasks-muted tabular-nums">
              Today · {todayTotalLabel}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => onViewHistory()}
          className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-tasks-accent hover:underline cursor-pointer"
        >
          <span>View history</span>
          <ArrowRight size={14} aria-hidden="true" />
        </button>
      </div>

      {finishedRecent.length === 0 ? (
        <p className="text-[13.5px] text-tasks-muted">
          No finished sessions recorded yet.
        </p>
      ) : (
        <div className="divide-y divide-tasks-divider border-t border-tasks-divider">
          {finishedRecent.map((s) => {
            const title = s.taskTitle ?? s.notes ?? "Independent focus block";
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onViewHistory(s.id)}
                className="w-[calc(100%+1rem)] min-h-[48px] py-2 flex items-center justify-between gap-3 text-left hover:bg-tasks-card-hover/40 -mx-2 px-2 rounded-[8px] transition-colors duration-150 cursor-pointer"
              >
                <div className="flex items-center gap-4 min-w-0 flex-1">
                  <span className="w-[96px] shrink-0 text-[13px] tabular-nums text-tasks-muted">
                    {formatZonedSpan(s.startedAt, s.endedAt, timezone)}
                  </span>
                  <span className="text-[14.5px] font-medium text-tasks-text truncate">
                    {title}
                  </span>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-[13.5px] font-medium tabular-nums text-tasks-text">
                    {formatSessionDuration(s.durationSeconds)}
                  </span>
                  <ChevronRight size={14} className="text-tasks-muted" aria-hidden="true" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
