"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Clock,
  Filter,
  History as HistoryIcon,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Search,
} from "lucide-react";
import type { Task, WorkSession } from "@repo/types";
import { resolveProductiveDay } from "@repo/types";
import { FloatingMenu } from "@features/tasks";
import type { ActiveFocusController } from "../hooks/use-active-focus-session";
import { useSessionsObserved } from "../api/queries";
import { lastProductiveDays, resolveSessionDateRange, shiftDay } from "../lib/date-range";
import {
  describeSessionSpan,
  formatSessionDuration,
  formatSessionDurationExact,
  formatTargetVariance,
} from "../lib/duration";
import { formatLiveSessionClock } from "../lib/session-length";
import { sessionFiltersDifferFromDefaults } from "../lib/session-filters";
import {
  groupSessionsByDay,
  groupSessionsByTask,
  sessionDayKey,
} from "../lib/session-groups";
import type {
  SessionHistoryView as HistoryOrganization,
  SessionLinkedFilter,
  SessionListFilters,
  SessionObservedSummary,
  SessionRangePreset,
} from "../types";

export interface SessionHistoryViewProps {
  sessions: WorkSession[];
  rhythmSessions: WorkSession[];
  tasks: Task[];
  activeFilters: SessionListFilters;
  rangePreset: SessionRangePreset;
  historyView: HistoryOrganization;
  selectedTaskId: string;
  linkedFilter: SessionLinkedFilter;
  searchQuery: string;
  customDraft: { from: string; to: string };
  customApplied: { from: string; to: string } | null;
  customError: string | null;
  groupingTimezone?: string;
  groupingBoundary?: string;
  isLoadingSessions: boolean;
  isErrorSessions: boolean;
  isLoadingRhythm: boolean;
  initialExpandedSessionId?: string | null;
  focus: ActiveFocusController;
  onRangePresetChange: (preset: SessionRangePreset) => void;
  onHistoryViewChange: (view: HistoryOrganization) => void;
  onSelectedTaskChange: (taskId: string) => void;
  onLinkedFilterChange: (linked: SessionLinkedFilter) => void;
  onSearchQueryChange: (q: string) => void;
  onCustomDraftChange: (draft: { from: string; to: string }) => void;
  onApplyCustomRange: () => void;
  onResetFilters: () => void;
  onRetrySessions: () => void;
  onReturnToFocus: () => void;
  onStartFirstSession: () => void;
  onInspectTask: (task: Task) => void;
  onOpenReflection: (session: WorkSession) => void;
}

const RANGE_LABELS: Record<SessionRangePreset, string> = {
  today: "Today",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  custom: "Custom range",
  all: "All time",
};

const RANGE_ORDER: SessionRangePreset[] = ["today", "7d", "30d", "90d", "custom", "all"];

export function SessionHistoryView({
  sessions,
  rhythmSessions,
  tasks,
  activeFilters,
  rangePreset,
  historyView,
  selectedTaskId,
  linkedFilter,
  searchQuery,
  customDraft,
  customApplied,
  customError,
  groupingTimezone,
  groupingBoundary,
  isLoadingSessions,
  isErrorSessions,
  isLoadingRhythm,
  initialExpandedSessionId = null,
  focus,
  onRangePresetChange,
  onHistoryViewChange,
  onSelectedTaskChange,
  onLinkedFilterChange,
  onSearchQueryChange,
  onCustomDraftChange,
  onApplyCustomRange,
  onResetFilters,
  onRetrySessions,
  onReturnToFocus,
  onStartFirstSession,
  onInspectTask,
  onOpenReflection,
}: SessionHistoryViewProps) {
  const [rangeMenuOpen, setRangeMenuOpen] = useState(false);
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [showRhythmDisclosure, setShowRhythmDisclosure] = useState(false);
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(
    initialExpandedSessionId,
  );
  const [collapsedTaskGroups, setCollapsedTaskGroups] = useState<Set<string> | null>(null);
  const [visibleDaysCount, setVisibleDaysCount] = useState(15);
  const [visibleGroupsCount, setVisibleGroupsCount] = useState(20);

  const rangeBtnRef = useRef<HTMLButtonElement | null>(null);
  const filterBtnRef = useRef<HTMLButtonElement | null>(null);

  const groupingOptions = useMemo(
    () => ({ timezone: groupingTimezone, boundary: groupingBoundary }),
    [groupingTimezone, groupingBoundary],
  );

  // Include finished sessions ONLY for group totals and finished summary counts
  const finishedSessions = useMemo(
    () => sessions.filter((s) => Boolean(s.endedAt)),
    [sessions],
  );

  const finishedTotalSeconds = useMemo(
    () =>
      finishedSessions.reduce(
        (acc, s) => acc + Math.max(0, s.durationSeconds ?? 0),
        0,
      ),
    [finishedSessions],
  );

  const avgBlockLabel = useMemo(() => {
    if (finishedSessions.length === 0) return "—";
    return formatSessionDuration(
      Math.floor(finishedTotalSeconds / finishedSessions.length),
    );
  }, [finishedSessions.length, finishedTotalSeconds]);

  const linkedCount = useMemo(
    () => finishedSessions.filter((s) => Boolean(s.taskId)).length,
    [finishedSessions],
  );

  const limitCap = activeFilters.limit ?? 200;
  const isCapped = sessions.length >= limitCap;

  const formatDayHeader = (dayKey: string): string => {
    const tz =
      groupingTimezone ??
      (typeof Intl !== "undefined"
        ? Intl.DateTimeFormat().resolvedOptions().timeZone
        : "UTC");
    const boundary = groupingBoundary ?? "00:00";
    const todayKey = resolveProductiveDay(new Date(), { timezone: tz, boundary });
    const yesterdayKey = shiftDay(todayKey, -1);
    const [y, m, d] = dayKey.split("-").map(Number);
    if (!y || !m || !d) return dayKey;
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    if (dayKey === todayKey) {
      return `Today, ${dt.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      })}`;
    }
    if (dayKey === yesterdayKey) {
      return `Yesterday, ${dt.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      })}`;
    }
    return dt.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });
  };

  // Chronological day groups strictly over finished records (totalSecs === sum of rendered rows)
  const timelineGroups = useMemo(
    () =>
      groupSessionsByDay(finishedSessions, groupingOptions).map((g) => ({
        ...g,
        label: formatDayHeader(g.dayKey),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [finishedSessions, groupingTimezone, groupingBoundary],
  );

  const taskGroups = useMemo(
    () => groupSessionsByTask(finishedSessions, tasks, groupingOptions),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [finishedSessions, tasks, groupingTimezone, groupingBoundary],
  );

  const visibleTimelineGroups = useMemo(
    () => timelineGroups.slice(0, visibleDaysCount),
    [timelineGroups, visibleDaysCount],
  );

  const visibleTaskGroups = useMemo(
    () => taskGroups.slice(0, visibleGroupsCount),
    [taskGroups, visibleGroupsCount],
  );

  // Batch observed metadata for ALL currently visible finished rows (>50 chunked cleanly)
  const visibleSessionIds = useMemo(() => {
    const rows =
      historyView === "timeline"
        ? visibleTimelineGroups.flatMap((g) => g.sessions)
        : visibleTaskGroups.flatMap((g) => g.sessions);
    return Array.from(new Set(rows.map((s) => s.id)));
  }, [historyView, visibleTimelineGroups, visibleTaskGroups]);

  const observedQuery = useSessionsObserved(visibleSessionIds);
  const observedMap = observedQuery.data;

  // Optional 7-day presence rhythm inside disclosure (never a streak)
  const rhythmDays = useMemo(
    () => lastProductiveDays(7, groupingOptions),
    [groupingOptions],
  );
  const rhythmStats = useMemo(() => {
    const ended = rhythmSessions.filter((s) => Boolean(s.endedAt));
    const daySet = new Set(ended.map((s) => sessionDayKey(s.startedAt, groupingOptions)));
    return {
      daySet,
      focusDays: daySet.size,
      sessionCount: ended.length,
      totalSecs: ended.reduce((acc, s) => acc + Math.max(0, s.durationSeconds ?? 0), 0),
    };
  }, [rhythmSessions, groupingOptions]);

  const hasActiveFilters = sessionFiltersDifferFromDefaults({
    rangePreset,
    selectedTaskId,
    linkedFilter,
    searchQuery,
    customFrom: customApplied?.from ?? "",
    customTo: customApplied?.to ?? "",
  });

  const isGroupCollapsed = (key: string): boolean => {
    if (collapsedTaskGroups == null) return true;
    return collapsedTaskGroups.has(key);
  };

  const toggleGroupCollapsed = (key: string) => {
    setCollapsedTaskGroups((prev) => {
      const base = prev ?? new Set(taskGroups.map((g) => g.key));
      const next = new Set(base);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // Used only to validate date label formatting cleanly when customApplied exists
  void resolveSessionDateRange;

  return (
    <div className="space-y-6">
      {/* Compact active session return strip when browsing History */}
      {focus.status === "active" && focus.session && (
        <div className="rounded-[10px] bg-tasks-today border border-tasks-accent/25 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0 text-[13.5px]">
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${
                focus.isPaused ? "bg-tasks-muted" : "bg-tasks-done"
              }`}
              aria-hidden="true"
            />
            <span className="font-medium text-tasks-text truncate">
              {focus.isPaused ? "Paused" : "Focusing"} ·{" "}
              {focus.session.taskTitle ?? focus.session.notes ?? "Focus block"}
            </span>
            <span className="font-mono tabular-nums text-tasks-accent shrink-0">
              {formatLiveSessionClock(focus.elapsedSeconds)}
            </span>
          </div>
          <button
            type="button"
            onClick={onReturnToFocus}
            className="inline-flex items-center gap-1 text-[13px] font-medium text-tasks-accent hover:underline cursor-pointer shrink-0"
          >
            <span>Return to focus</span>
            <ArrowRight size={13} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Top History toolbar (matches Sessions-History PNG) */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-3 flex-wrap">
            <button
              ref={rangeBtnRef}
              type="button"
              onClick={() => setRangeMenuOpen((v) => !v)}
              aria-expanded={rangeMenuOpen}
              aria-haspopup="menu"
              aria-label="Date range"
              className="inline-flex items-center gap-1.5 text-[20px] leading-[26px] font-semibold tracking-[-0.015em] text-tasks-text hover:text-tasks-accent cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent rounded"
            >
              <span>{RANGE_LABELS[rangePreset]}</span>
              <ChevronDown size={16} className="text-tasks-muted" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setShowRhythmDisclosure((v) => !v)}
              aria-expanded={showRhythmDisclosure}
              className="text-[12.5px] font-medium text-tasks-muted hover:text-tasks-text underline-offset-4 hover:underline cursor-pointer"
            >
              {showRhythmDisclosure ? "Hide summary & rhythm" : "Summary & rhythm"}
            </button>
          </div>

          <FloatingMenu
            open={rangeMenuOpen}
            anchorRef={rangeBtnRef}
            onClose={() => setRangeMenuOpen(false)}
            align="left"
          >
            <div role="menu" aria-label="Choose date range" className="min-w-[175px] py-1 text-[13px] text-tasks-text">
              {RANGE_ORDER.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  role="menuitemradio"
                  aria-checked={rangePreset === preset}
                  onClick={() => {
                    setRangeMenuOpen(false);
                    onRangePresetChange(preset);
                    setVisibleDaysCount(15);
                    setVisibleGroupsCount(20);
                  }}
                  className={`w-full px-3 py-2 text-left hover:bg-tasks-card-hover cursor-pointer flex items-center justify-between ${
                    rangePreset === preset ? "text-tasks-accent font-medium" : ""
                  }`}
                >
                  <span>{RANGE_LABELS[preset]}</span>
                  {rangePreset === preset && <span aria-hidden="true">✓</span>}
                </button>
              ))}
            </div>
          </FloatingMenu>

          <p className="text-[13.5px] leading-[18px] text-tasks-muted tabular-nums">
            {isLoadingSessions && finishedSessions.length === 0 ? (
              "Loading history..."
            ) : (
              <>
                {formatSessionDuration(finishedTotalSeconds)} focused ·{" "}
                {finishedSessions.length} finished{" "}
                {finishedSessions.length === 1 ? "session" : "sessions"}
                {isCapped && ` · Showing first ${limitCap} records`}
              </>
            )}
          </p>
        </div>

        {/* Right controls: Search + Filter + Chronological | By task */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex items-center">
            <Search
              size={14}
              className="absolute left-3 text-tasks-muted pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Search sessions"
              aria-label="Search sessions"
              className="w-48 sm:w-56 h-9 pl-9 pr-3 rounded-[8px] border border-tasks-edge bg-tasks-card text-[13.5px] text-tasks-text placeholder:text-tasks-muted outline-none focus:border-tasks-accent"
            />
          </div>

          <button
            ref={filterBtnRef}
            type="button"
            onClick={() => setFilterMenuOpen((v) => !v)}
            aria-expanded={filterMenuOpen}
            aria-haspopup="dialog"
            className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-[8px] border text-[13.5px] font-medium cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent ${
              linkedFilter !== "all" || selectedTaskId !== "all"
                ? "border-tasks-accent bg-tasks-selected text-tasks-accent"
                : "border-tasks-edge bg-tasks-card text-tasks-text hover:bg-tasks-card-hover/40"
            }`}
          >
            <Filter size={14} aria-hidden="true" />
            <span>Filter</span>
          </button>

          <FloatingMenu
            open={filterMenuOpen}
            anchorRef={filterBtnRef}
            onClose={() => setFilterMenuOpen(false)}
            align="right"
          >
            <div className="w-64 p-3.5 space-y-3 text-[13px] text-tasks-text">
              <div className="space-y-1">
                <label
                  htmlFor="history-kind-filter"
                  className="text-[12px] font-medium text-tasks-muted block"
                >
                  Session kind
                </label>
                <select
                  id="history-kind-filter"
                  value={linkedFilter}
                  onChange={(e) =>
                    onLinkedFilterChange(e.target.value as SessionLinkedFilter)
                  }
                  className="w-full h-9 px-2.5 rounded-[8px] border border-tasks-edge bg-tasks-sidebar text-[13px] text-tasks-text outline-none"
                >
                  <option value="all">All sessions</option>
                  <option value="linked">Task-linked only</option>
                  <option value="independent">Independent only</option>
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="history-task-filter"
                  className="text-[12px] font-medium text-tasks-muted block"
                >
                  Task
                </label>
                <select
                  id="history-task-filter"
                  value={selectedTaskId}
                  onChange={(e) => onSelectedTaskChange(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-[8px] border border-tasks-edge bg-tasks-sidebar text-[13px] text-tasks-text outline-none"
                >
                  <option value="all">All tasks</option>
                  {tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    onResetFilters();
                    setFilterMenuOpen(false);
                  }}
                  className="w-full h-8 rounded-[6px] border border-tasks-edge text-[12.5px] font-medium text-tasks-accent hover:bg-tasks-card-hover cursor-pointer"
                >
                  Reset filters
                </button>
              )}
            </div>
          </FloatingMenu>

          <div
            role="group"
            aria-label="History grouping"
            className="inline-flex h-9 p-0.5 rounded-[8px] border border-tasks-edge bg-tasks-card"
          >
            <button
              type="button"
              onClick={() => onHistoryViewChange("timeline")}
              aria-pressed={historyView === "timeline"}
              className={`px-3 rounded-[6px] text-[13px] font-medium transition-colors duration-150 cursor-pointer ${
                historyView === "timeline"
                  ? "bg-tasks-selected text-tasks-accent"
                  : "text-tasks-muted hover:text-tasks-text"
              }`}
            >
              Chronological
            </button>
            <button
              type="button"
              onClick={() => onHistoryViewChange("by-task")}
              aria-pressed={historyView === "by-task"}
              className={`px-3 rounded-[6px] text-[13px] font-medium transition-colors duration-150 cursor-pointer ${
                historyView === "by-task"
                  ? "bg-tasks-selected text-tasks-accent"
                  : "text-tasks-muted hover:text-tasks-text"
              }`}
            >
              By task
            </button>
          </div>
        </div>
      </div>

      {/* Custom range inputs when Custom range active */}
      {rangePreset === "custom" && (
        <div className="rounded-[10px] border border-tasks-edge bg-tasks-card px-4 py-3 flex flex-wrap items-end gap-3 text-[13px]">
          <label className="space-y-1">
            <span className="text-[12px] text-tasks-muted block">From</span>
            <input
              type="date"
              value={customDraft.from}
              max={customDraft.to || undefined}
              onChange={(e) =>
                onCustomDraftChange({ ...customDraft, from: e.target.value })
              }
              className="h-9 px-2.5 rounded-[8px] border border-tasks-edge bg-tasks-sidebar text-tasks-text outline-none"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[12px] text-tasks-muted block">To</span>
            <input
              type="date"
              value={customDraft.to}
              min={customDraft.from || undefined}
              onChange={(e) =>
                onCustomDraftChange({ ...customDraft, to: e.target.value })
              }
              className="h-9 px-2.5 rounded-[8px] border border-tasks-edge bg-tasks-sidebar text-tasks-text outline-none"
            />
          </label>
          <button
            type="button"
            onClick={onApplyCustomRange}
            className="h-9 px-4 rounded-[8px] bg-tasks-btn text-tasks-btn-text font-semibold cursor-pointer"
          >
            Apply
          </button>
          {customApplied && (
            <span className="text-[12px] font-mono text-tasks-muted pb-1.5">
              {customApplied.from} → {customApplied.to}
            </span>
          )}
          {customError && (
            <span role="alert" className="text-[12px] text-tasks-late pb-1.5">
              {customError}
            </span>
          )}
        </div>
      )}

      {/* Active filter quick reset bar */}
      {hasActiveFilters && (
        <div className="flex items-center justify-between gap-2 text-[12.5px] text-tasks-muted">
          <span>Filters active</span>
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center gap-1 text-tasks-accent hover:underline cursor-pointer"
          >
            <RotateCcw size={12} aria-hidden="true" />
            <span>Clear filters</span>
          </button>
        </div>
      )}

      {/* Optional Summary & 7-day presence rhythm inside disclosure */}
      {showRhythmDisclosure && (
        <div className="rounded-[10px] border border-tasks-edge bg-tasks-card p-4 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-[13.5px]">
            <div>
              <p className="text-tasks-muted">Finished sessions</p>
              <p className="text-[16px] font-semibold tabular-nums text-tasks-text">
                {finishedSessions.length}
              </p>
            </div>
            <div>
              <p className="text-tasks-muted">Focused time</p>
              <p className="text-[16px] font-semibold tabular-nums text-tasks-text">
                {formatSessionDuration(finishedTotalSeconds)}
              </p>
            </div>
            <div>
              <p className="text-tasks-muted">Average block</p>
              <p className="text-[16px] font-semibold tabular-nums text-tasks-text">
                {avgBlockLabel}
              </p>
            </div>
            <div>
              <p className="text-tasks-muted">Task-linked</p>
              <p className="text-[16px] font-semibold tabular-nums text-tasks-text">
                {linkedCount}
              </p>
            </div>
          </div>

          {!isLoadingRhythm && (
            <div className="pt-3 border-t border-tasks-divider flex flex-wrap items-center justify-between gap-3 text-[13px]">
              <div>
                <span className="font-medium text-tasks-text">7-day focus rhythm</span>
                <span className="text-tasks-muted ml-2">
                  Presence per productive day — a gap breaks nothing.
                </span>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2" aria-label="7-day presence">
                  {rhythmDays.map((day) => {
                    const active = rhythmStats.daySet.has(day);
                    return (
                      <div key={day} className="flex flex-col items-center gap-1" title={day}>
                        <span className="text-[10px] font-mono text-tasks-muted">
                          {format(new Date(`${day}T12:00:00`), "EEEEE")}
                        </span>
                        <span
                          className={`h-2 w-2 rounded-full ${
                            active ? "bg-tasks-accent" : "bg-tasks-divider"
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
                <span className="text-[12.5px] text-tasks-muted tabular-nums">
                  {rhythmStats.focusDays}d · {formatSessionDuration(rhythmStats.totalSecs)}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Error banner (preserves loaded data when refetch fails) */}
      {isErrorSessions && (
        <div
          role="alert"
          className="rounded-[8px] border border-tasks-late/35 bg-tasks-late/10 px-4 py-2.5 text-[13px] text-tasks-late flex items-center justify-between gap-3"
        >
          <span>Could not load session history.</span>
          <button
            type="button"
            onClick={onRetrySessions}
            className="inline-flex items-center gap-1 font-medium underline cursor-pointer shrink-0"
          >
            <RefreshCw size={12} aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Body */}
      {isLoadingSessions && finishedSessions.length === 0 ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading session history">
          <div className="h-5 w-36 rounded bg-tasks-card animate-pulse" />
          <div className="h-12 w-full rounded bg-tasks-card animate-pulse" />
          <div className="h-12 w-full rounded bg-tasks-card animate-pulse" />
        </div>
      ) : finishedSessions.length === 0 ? (
        <div className="py-12 text-center space-y-3 border-t border-tasks-divider">
          <p className="text-[15px] font-medium text-tasks-text">
            {hasActiveFilters ? "No sessions match these filters" : "No focus sessions yet"}
          </p>
          <p className="text-[13.5px] text-tasks-muted">
            {hasActiveFilters
              ? "Adjust your date range, task filter, or search query."
              : "Start a deliberate focus block when you want an explicit record of a work period."}
          </p>
          <div>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={onResetFilters}
                className="h-9 px-4 rounded-[8px] border border-tasks-edge bg-tasks-card text-[13.5px] font-medium text-tasks-text cursor-pointer"
              >
                Clear filters
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartFirstSession}
                className="h-9 px-4 rounded-[8px] bg-tasks-btn text-tasks-btn-text text-[13.5px] font-semibold cursor-pointer"
              >
                Start a session
              </button>
            )}
          </div>
        </div>
      ) : historyView === "timeline" ? (
        <div className="space-y-8">
          {visibleTimelineGroups.map((group) => (
            <section key={group.dayKey} className="space-y-2">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-[15px] leading-[22px] font-semibold text-tasks-text">
                  {group.label}
                </h2>
                <span
                  className="text-[13.5px] font-medium tabular-nums text-tasks-muted"
                  title={formatSessionDurationExact(group.totalSecs)}
                >
                  {formatSessionDuration(group.totalSecs)}
                </span>
              </div>

              <div className="border-t border-tasks-divider divide-y divide-tasks-divider">
                {group.sessions.map((sess) => (
                  <HistorySessionRow
                    key={sess.id}
                    sess={sess}
                    tasks={tasks}
                    dayKey={group.dayKey}
                    timezone={groupingTimezone}
                    expanded={expandedSessionId === sess.id}
                    onToggleExpand={() =>
                      setExpandedSessionId((cur) => (cur === sess.id ? null : sess.id))
                    }
                    observation={observedMap?.[sess.id] ?? null}
                    observationLoaded={observedMap !== undefined}
                    onInspectTask={onInspectTask}
                    onOpenReflection={onOpenReflection}
                  />
                ))}
              </div>
            </section>
          ))}

          {timelineGroups.length > visibleDaysCount && (
            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => setVisibleDaysCount((v) => v + 15)}
                className="inline-flex items-center gap-2 h-9 px-4 rounded-[8px] border border-tasks-edge bg-tasks-card text-[13px] font-medium text-tasks-text hover:bg-tasks-card-hover/50 cursor-pointer"
              >
                <Clock size={13} aria-hidden="true" />
                <span>
                  Show earlier days ({timelineGroups.length - visibleDaysCount} remaining)
                </span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {visibleTaskGroups.map((group) => {
            const collapsed = isGroupCollapsed(group.key);
            const linkedTask = group.taskId
              ? tasks.find((t) => t.id === group.taskId) ?? null
              : null;
            const varianceLabel =
              group.varianceSecs == null
                ? null
                : group.varianceSecs === 0
                ? "on target"
                : `${group.varianceSecs > 0 ? "+" : ""}${Math.round(group.varianceSecs / 60)}m`;

            return (
              <div key={group.key} className="border-t border-tasks-divider pt-3">
                <button
                  type="button"
                  onClick={() => toggleGroupCollapsed(group.key)}
                  aria-expanded={!collapsed}
                  className="w-full py-2 flex items-center justify-between gap-3 text-left hover:bg-tasks-card-hover/35 -mx-2 px-2 rounded-[8px] cursor-pointer"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-[15px] font-medium text-tasks-text truncate">
                      {group.title}
                    </p>
                    <p className="text-[12.5px] text-tasks-muted tabular-nums">
                      {group.sessionCount} {group.sessionCount === 1 ? "session" : "sessions"}
                      {group.goalTitle ? ` · ${group.goalTitle}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-[13px] tabular-nums text-tasks-muted">
                    {varianceLabel && <span>{varianceLabel}</span>}
                    <span className="font-medium text-tasks-text">
                      {formatSessionDuration(group.totalActualSecs)}
                    </span>
                    <ChevronDown
                      size={14}
                      className={`transition-transform duration-150 ${
                        collapsed ? "" : "rotate-180"
                      }`}
                      aria-hidden="true"
                    />
                  </div>
                </button>

                {!collapsed && (
                  <div className="mt-1 divide-y divide-tasks-divider border-t border-tasks-divider pl-2">
                    {group.sessions.map((sess) => {
                      const dKey = sessionDayKey(sess.startedAt, groupingOptions);
                      return (
                        <HistorySessionRow
                          key={sess.id}
                          sess={sess}
                          tasks={tasks}
                          dayKey={dKey}
                          timezone={groupingTimezone}
                          expanded={expandedSessionId === sess.id}
                          onToggleExpand={() =>
                            setExpandedSessionId((cur) =>
                              cur === sess.id ? null : sess.id,
                            )
                          }
                          observation={observedMap?.[sess.id] ?? null}
                          observationLoaded={observedMap !== undefined}
                          onInspectTask={onInspectTask}
                          onOpenReflection={onOpenReflection}
                        />
                      );
                    })}
                    {linkedTask && (
                      <button
                        type="button"
                        onClick={() => onInspectTask(linkedTask)}
                        className="w-full py-2.5 text-[12.5px] font-medium text-tasks-accent hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <span>Inspect task</span>
                        <ArrowRight size={12} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {taskGroups.length > visibleGroupsCount && (
            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => setVisibleGroupsCount((v) => v + 20)}
                className="inline-flex items-center gap-2 h-9 px-4 rounded-[8px] border border-tasks-edge bg-tasks-card text-[13px] font-medium text-tasks-text cursor-pointer"
              >
                <span>
                  Show more groups ({taskGroups.length - visibleGroupsCount} remaining)
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function formatZonedTimeRange(
  startedAt: string,
  endedAt: string | null,
  timezone?: string,
): string {
  try {
    const opts: Intl.DateTimeFormatOptions = {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      ...(timezone ? { timeZone: timezone } : {}),
    };
    const startStr = new Intl.DateTimeFormat("en-GB", opts).format(new Date(startedAt));
    if (!endedAt) return `${startStr} – Running`;
    const endStr = new Intl.DateTimeFormat("en-GB", opts).format(new Date(endedAt));
    return `${startStr} – ${endStr}`;
  } catch {
    return "—";
  }
}

function HistorySessionRow({
  sess,
  tasks,
  dayKey,
  timezone,
  expanded,
  onToggleExpand,
  observation,
  observationLoaded,
  onInspectTask,
  onOpenReflection,
}: {
  sess: WorkSession;
  tasks: Task[];
  dayKey: string;
  timezone?: string;
  expanded: boolean;
  onToggleExpand: () => void;
  observation: SessionObservedSummary | null;
  observationLoaded: boolean;
  onInspectTask: (task: Task) => void;
  onOpenReflection: (session: WorkSession) => void;
}) {
  const linkedTask = sess.taskId ? tasks.find((t) => t.id === sess.taskId) ?? null : null;
  const title =
    sess.taskTitle ?? linkedTask?.title ?? sess.notes ?? "Independent focus block";
  const span = describeSessionSpan(sess.startedAt, sess.endedAt, sess.durationSeconds);
  const timeRange = formatZonedTimeRange(sess.startedAt, sess.endedAt, timezone);
  const activeLabel = formatSessionDuration(span.activeDurationSeconds);
  const variance =
    sess.targetDurationMinutes != null
      ? formatTargetVariance(span.activeDurationSeconds, sess.targetDurationMinutes)
      : null;

  return (
    <div>
      <button
        type="button"
        onClick={onToggleExpand}
        aria-expanded={expanded}
        className="w-full min-h-[54px] py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 text-left hover:bg-tasks-card-hover/40 -mx-2 px-2 rounded-[8px] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
      >
        <div className="flex items-center gap-4 min-w-0 flex-1">
          <span className="w-[96px] shrink-0 text-[13px] tabular-nums text-tasks-muted">
            {timeRange}
          </span>
          <span className="text-[14.5px] font-medium text-tasks-text truncate min-w-0">
            {title}
          </span>
        </div>

        <div className="flex items-center gap-5 shrink-0 text-[13px]">
          {sess.hasReflection && (
            <span className="inline-flex items-center gap-1.5 text-tasks-muted">
              <HistoryIcon size={13} aria-hidden="true" />
              <span>Reflection</span>
            </span>
          )}

          <span className="w-[82px] text-right tabular-nums text-tasks-muted">
            {sess.targetDurationMinutes != null
              ? `${sess.targetDurationMinutes}m target`
              : "Open-ended"}
          </span>

          <span className="w-[46px] text-right font-semibold tabular-nums text-tasks-text">
            {activeLabel}
          </span>

          <ChevronRight
            size={14}
            className={`text-tasks-muted transition-transform duration-150 ${
              expanded ? "rotate-90" : ""
            }`}
            aria-hidden="true"
          />
        </div>
      </button>

      {expanded && (
        <div className="mb-3 ml-2 sm:ml-[112px] rounded-[8px] border border-tasks-divider bg-tasks-card/60 px-4 py-3 text-[12.5px] text-tasks-muted space-y-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
            <span>
              Active:{" "}
              <strong className="font-medium text-tasks-text">
                {formatSessionDurationExact(span.activeDurationSeconds)}
              </strong>
            </span>
            {span.wallDurationSeconds != null && (
              <span>
                Elapsed span: {formatSessionDurationExact(span.wallDurationSeconds)}
              </span>
            )}
            {span.hasMeaningfulPause && (
              <span>
                Paused: {formatSessionDurationExact(span.pausedDurationSeconds)}
              </span>
            )}
            {variance && <span>Variance: {variance}</span>}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              Observed:{" "}
              {!observationLoaded
                ? "Checking..."
                : observation && (observation.apps.length > 0 || observation.observedSeconds > 0)
                ? `${observation.apps.join(", ") || "Device activity"} (${formatSessionDuration(
                    observation.observedSeconds,
                  )})`
                : "Unavailable"}
            </span>
          </div>

          {sess.notes && sess.notes !== title && (
            <p className="italic text-tasks-muted">&ldquo;{sess.notes}&rdquo;</p>
          )}

          <div className="flex flex-wrap items-center gap-4 pt-1">
            {linkedTask && (
              <button
                type="button"
                onClick={() => onInspectTask(linkedTask)}
                className="inline-flex items-center gap-1 font-medium text-tasks-accent hover:underline cursor-pointer"
              >
                <span>Open task details</span>
                <ArrowRight size={12} aria-hidden="true" />
              </button>
            )}
            {!sess.hasReflection && sess.endedAt && (
              <button
                type="button"
                onClick={() => onOpenReflection(sess)}
                className="inline-flex items-center gap-1 font-medium text-tasks-accent hover:underline cursor-pointer"
              >
                <MessageSquare size={12} aria-hidden="true" />
                <span>Add reflection</span>
              </button>
            )}
            <Link
              href={`/timeline?date=${dayKey}`}
              className="inline-flex items-center gap-1 text-tasks-muted hover:text-tasks-text"
            >
              <span>Inspect timeline</span>
              <ArrowRight size={12} aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
