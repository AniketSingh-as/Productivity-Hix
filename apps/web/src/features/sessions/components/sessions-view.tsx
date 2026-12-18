"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CircleDot, History as HistoryIcon, Maximize2, Minimize2 } from "lucide-react";
import type { Task } from "@repo/types";
import {
  ConfirmDiscardModal,
  FocusReflectionModal,
  TaskDetailDrawer,
  useTasksList,
} from "@features/tasks";
import { useUserPreferences } from "@features/settings";
import { buildTodayWorklist, resolveTodayContext, useTodayPlan } from "@features/today";
import { useActiveFocusSession } from "../hooks/use-active-focus-session";
import { useSessionsList } from "../api/queries";
import { resolveSessionDateRange } from "../lib/date-range";
import { resolveSessionFilters } from "../lib/session-filters";
import {
  readStoredFocusTaskId,
  validateStoredFocusTaskId,
  writeStoredFocusTaskId,
} from "../lib/focus-selection-storage";
import type {
  SessionHistoryView as HistoryOrganization,
  SessionLinkedFilter,
  SessionListFilters,
  SessionRangePreset,
} from "../types";
import { SessionFocusWorkspace, type SetupMode } from "./session-focus-workspace";
import { SessionHistoryView } from "./session-history-view";

export type SessionsTab = "focus" | "history";

export function SessionsView() {
  const [activeTab, setActiveTab] = useState<SessionsTab>("focus");
  const [setupMode, setSetupMode] = useState<SetupMode>("task");
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [independentTopic, setIndependentTopic] = useState("");
  const [hideDistractions, setHideDistractions] = useState(false);

  const [showDiscardModal, setShowDiscardModal] = useState(false);
  const [reflectionSession, setReflectionSession] = useState<{
    id: string;
    taskId?: string | null;
    taskTitle?: string | null;
    durationSeconds?: number | null;
  } | null>(null);
  const [drawerTask, setDrawerTask] = useState<Task | null>(null);

  // History controls (preserving existing defaults unless user changes them)
  const [rangePreset, setRangePreset] = useState<SessionRangePreset>("30d");
  const [historyView, setHistoryView] = useState<HistoryOrganization>("by-task");
  const [historyTaskId, setHistoryTaskId] = useState("all");
  const [linkedFilter, setLinkedFilter] = useState<SessionLinkedFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [customDraft, setCustomDraft] = useState({ from: "", to: "" });
  const [customApplied, setCustomApplied] = useState<{ from: string; to: string } | null>(null);
  const [customError, setCustomError] = useState<string | null>(null);
  const [focusedHistorySessionId, setFocusedHistorySessionId] = useState<string | null>(null);

  const restoredSelectionRef = useRef(false);
  const urlHydratedRef = useRef(false);
  const hideDistractionsBtnRef = useRef<HTMLButtonElement | null>(null);

  // Authoritative user timezone & boundary
  const prefsQuery = useUserPreferences();
  const todayCtx = useMemo(
    () => resolveTodayContext(prefsQuery.data),
    [prefsQuery.data],
  );
  const groupingTimezone = prefsQuery.data?.timezone ?? undefined;
  const groupingBoundary = prefsQuery.data?.dayBoundary ?? undefined;

  // Authoritative active focus session controller (GET /api/sessions/active)
  const focus = useActiveFocusSession();

  // Today plan + Tasks list (for Choose work & goal dots)
  const planQuery = useTodayPlan(todayCtx.targetDate, {
    timezone: todayCtx.timezone,
    boundary: todayCtx.boundary,
    enabled: prefsQuery.data !== undefined || prefsQuery.isError,
  });
  const tasksQuery = useTasksList();
  const tasks = tasksQuery.data ?? [];

  const worklist = useMemo(
    () =>
      buildTodayWorklist({
        targetDate: todayCtx.targetDate,
        dayOptions: todayCtx.dayOptions,
        plan: planQuery.data,
        tasks: tasksQuery.data,
        sessions: undefined,
        activeSession: focus.session,
      }),
    [
      todayCtx.targetDate,
      todayCtx.dayOptions,
      planQuery.data,
      tasksQuery.data,
      focus.session,
    ],
  );

  // Deep link hydration: /sessions?taskId=<id> or /sessions?sessionId=<id>
  useEffect(() => {
    if (urlHydratedRef.current || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const paramTaskId = params.get("taskId");
    const paramSessionId = params.get("sessionId");

    if (paramSessionId) {
      urlHydratedRef.current = true;
      if (focus.session && focus.session.id === paramSessionId) {
        setActiveTab("focus");
      } else {
        setFocusedHistorySessionId(paramSessionId);
        setHistoryView("timeline");
        setActiveTab("history");
      }
      return;
    }

    if (paramTaskId && tasksQuery.isSuccess) {
      urlHydratedRef.current = true;
      const found = tasks.find((t) => t.id === paramTaskId);
      if (found) {
        setSetupMode("task");
        setSelectedTaskId(found.id);
        writeStoredFocusTaskId(found.id);
      }
    }
  }, [focus.session, tasksQuery.isSuccess, tasks]);

  // Restore temporary sessionStorage selection once after tasks resolve cleanly
  useEffect(() => {
    if (
      restoredSelectionRef.current ||
      !tasksQuery.isSuccess ||
      focus.status === "active"
    ) {
      return;
    }
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("taskId") || params.get("sessionId")) {
        restoredSelectionRef.current = true;
        return;
      }
    }
    restoredSelectionRef.current = true;
    const stored = readStoredFocusTaskId();
    if (!stored) return;
    const openIds = new Set(
      tasks
        .filter((t) => t.status !== "done" && t.status !== "cancelled")
        .map((t) => t.id),
    );
    const valid = validateStoredFocusTaskId(stored, openIds);
    if (!valid) {
      writeStoredFocusTaskId(null);
      return;
    }
    setSelectedTaskId(valid);
  }, [tasksQuery.isSuccess, tasks, focus.status]);

  // Recent sessions on Focus tab (independent of History tab filter selection)
  const recentFilters = useMemo<SessionListFilters>(
    () => ({ rangePreset: "30d", limit: 50 }),
    [],
  );
  const recentSessionsQuery = useSessionsList(recentFilters);
  const recentSessions = recentSessionsQuery.data ?? [];
  const recentUncertain = recentSessions.length >= 50;

  // Filtered History query
  const effectivePreset: SessionRangePreset =
    rangePreset === "custom" && !customApplied ? "30d" : rangePreset;
  const activeHistoryFilters = useMemo<SessionListFilters>(
    () =>
      resolveSessionFilters({
        rangePreset: effectivePreset,
        selectedTaskId: historyTaskId,
        linkedFilter,
        searchQuery,
        customFrom: customApplied?.from ?? "",
        customTo: customApplied?.to ?? "",
        timezone: groupingTimezone,
        boundary: groupingBoundary,
      }),
    [
      effectivePreset,
      historyTaskId,
      linkedFilter,
      searchQuery,
      customApplied,
      groupingTimezone,
      groupingBoundary,
    ],
  );
  const historyQuery = useSessionsList(activeHistoryFilters);
  const historySessions = historyQuery.data ?? [];

  // Optional 7-day presence rhythm query (only enabled when viewing History)
  const rhythmRange = useMemo(
    () =>
      resolveSessionDateRange("7d", {
        timezone: groupingTimezone,
        boundary: groupingBoundary,
      }),
    [groupingTimezone, groupingBoundary],
  );
  const rhythmFilters = useMemo<SessionListFilters>(
    () => ({
      limit: 200,
      ...(rhythmRange.from ? { from: rhythmRange.from } : {}),
      ...(rhythmRange.to ? { to: rhythmRange.to } : {}),
    }),
    [rhythmRange],
  );
  const rhythmQuery = useSessionsList(rhythmFilters);

  // Escape exits Hide distractions and returns focus cleanly to the button
  useEffect(() => {
    if (!hideDistractions) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setHideDistractions(false);
        window.setTimeout(() => hideDistractionsBtnRef.current?.focus(), 0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hideDistractions]);

  // Turn off Hide distractions automatically once session finishes or is discarded
  useEffect(() => {
    if (hideDistractions && focus.status !== "active") {
      setHideDistractions(false);
    }
  }, [hideDistractions, focus.status]);

  const handleSelectTaskId = (id: string | null) => {
    setSelectedTaskId(id);
    writeStoredFocusTaskId(id);
  };

  const handleStartTaskFocus = async (
    taskId: string,
    durationMinutes: number | null,
  ) => {
    await focus.startFocus({ kind: "task", taskId }, durationMinutes);
  };

  const handleStartIndependentFocus = async (
    topic: string,
    durationMinutes: number | null,
  ) => {
    await focus.startFocus({ kind: "independent", topic }, durationMinutes);
  };

  const handleFinishSession = async () => {
    const finished = await focus.finishFocus();
    if (finished) {
      setSelectedTaskId(null);
      setIndependentTopic("");
      setSetupMode("task");
      setHideDistractions(false);
      setReflectionSession({
        id: finished.id,
        taskId: finished.taskId ?? null,
        taskTitle: finished.taskTitle ?? finished.notes ?? null,
        durationSeconds: finished.durationSeconds ?? 0,
      });
    }
  };

  const handleConfirmDiscard = async () => {
    const ok = await focus.discardFocus();
    if (ok) {
      setShowDiscardModal(false);
      setHideDistractions(false);
      setSelectedTaskId(null);
    }
  };

  const handleApplyCustomRange = () => {
    setCustomError(null);
    if (!customDraft.from || !customDraft.to) {
      setCustomError("Choose both From and To dates.");
      return;
    }
    if (customDraft.from > customDraft.to) {
      setCustomError("From date must not be after To date.");
      return;
    }
    setCustomApplied({ from: customDraft.from, to: customDraft.to });
  };

  const handleResetFilters = () => {
    setRangePreset("30d");
    setHistoryTaskId("all");
    setLinkedFilter("all");
    setSearchQuery("");
    setCustomDraft({ from: "", to: "" });
    setCustomApplied(null);
    setCustomError(null);
  };

  const activeSessionName =
    focus.session?.taskTitle ?? focus.session?.notes ?? "this focus session";

  const showHideDistractions =
    focus.status === "active" && activeTab === "focus";

  return (
    <div
      className={
        hideDistractions
          ? "fixed inset-0 z-40 overflow-y-auto bg-tasks-canvas text-tasks-text px-4 sm:px-6 lg:px-8 pt-6 pb-10"
          : "min-h-[calc(100dvh-3.5rem)] lg:min-h-dvh w-full bg-tasks-canvas text-tasks-text px-4 sm:px-6 lg:px-8 pt-6 sm:pt-7 pb-10"
      }
    >
      {hideDistractions ? (
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={() => {
              setHideDistractions(false);
              window.setTimeout(() => hideDistractionsBtnRef.current?.focus(), 0);
            }}
            className="inline-flex items-center gap-2 min-h-[40px] px-3.5 rounded-[8px] border border-tasks-edge bg-tasks-card text-[13.5px] font-medium text-tasks-text hover:bg-tasks-card-hover/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
          >
            <Minimize2 size={15} aria-hidden="true" />
            <span>Show navigation</span>
          </button>
        </div>
      ) : (
        <>
          {/* Row 1: Compact Heading + Hide distractions when live */}
          <header className="flex items-center justify-between gap-3">
            <h1 className="text-[28px] leading-[34px] font-semibold tracking-[-0.025em] text-tasks-text">
              Sessions
            </h1>

            {showHideDistractions && (
              <button
                ref={hideDistractionsBtnRef}
                type="button"
                onClick={() => setHideDistractions(true)}
                aria-label="Hide distractions"
                className="inline-flex items-center gap-2 min-h-[36px] px-2.5 sm:px-3 rounded-[8px] text-[13.5px] font-medium text-tasks-muted hover:text-tasks-text hover:bg-tasks-card-hover/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
              >
                <Maximize2 size={15} aria-hidden="true" />
                <span className="hidden sm:inline">Hide distractions</span>
              </button>
            )}
          </header>

          {/* Row 2: Focus | History tabs */}
          <div className="mt-4 flex items-center justify-between border-b border-tasks-divider">
            <nav aria-label="Sessions views" className="flex items-center gap-6 -mb-px">
              <button
                type="button"
                onClick={() => setActiveTab("focus")}
                aria-current={activeTab === "focus" ? "page" : undefined}
                className={`inline-flex items-center gap-2 pb-2.5 text-[14px] leading-[20px] font-medium border-b-2 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent ${
                  activeTab === "focus"
                    ? "border-tasks-accent text-tasks-text"
                    : "border-transparent text-tasks-muted hover:text-tasks-text"
                }`}
              >
                <CircleDot size={15} aria-hidden="true" />
                <span>Focus</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("history")}
                aria-current={activeTab === "history" ? "page" : undefined}
                className={`inline-flex items-center gap-2 pb-2.5 text-[14px] leading-[20px] font-medium border-b-2 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent ${
                  activeTab === "history"
                    ? "border-tasks-accent text-tasks-text"
                    : "border-transparent text-tasks-muted hover:text-tasks-text"
                }`}
              >
                <HistoryIcon size={15} aria-hidden="true" />
                <span>History</span>
              </button>
            </nav>
          </div>
        </>
      )}

      {/* Workspace Body */}
      <div className="mt-6">
        {activeTab === "focus" || hideDistractions ? (
          <SessionFocusWorkspace
            focus={focus}
            worklist={worklist}
            allTasks={tasks}
            recentSessions={recentSessions}
            todaySessionsUncertain={recentUncertain}
            isLoadingTasks={tasksQuery.isLoading}
            isLoadingRecent={recentSessionsQuery.isLoading}
            setupMode={setupMode}
            selectedTaskId={selectedTaskId}
            independentTopic={independentTopic}
            onSetupModeChange={setSetupMode}
            onSelectTaskId={handleSelectTaskId}
            onIndependentTopicChange={setIndependentTopic}
            onStartTaskFocus={handleStartTaskFocus}
            onStartIndependentFocus={handleStartIndependentFocus}
            onFinishSession={handleFinishSession}
            onRequestDiscard={() => setShowDiscardModal(true)}
            onOpenTaskDetails={(t) => setDrawerTask(t)}
            onViewHistory={(sessId) => {
              setFocusedHistorySessionId(sessId ?? null);
              setActiveTab("history");
              if (sessId) setHistoryView("timeline");
            }}
          />
        ) : (
          <SessionHistoryView
            sessions={historySessions}
            rhythmSessions={rhythmQuery.data ?? []}
            tasks={tasks}
            activeFilters={activeHistoryFilters}
            rangePreset={rangePreset}
            historyView={historyView}
            selectedTaskId={historyTaskId}
            linkedFilter={linkedFilter}
            searchQuery={searchQuery}
            customDraft={customDraft}
            customApplied={customApplied}
            customError={customError}
            groupingTimezone={groupingTimezone}
            groupingBoundary={groupingBoundary}
            isLoadingSessions={historyQuery.isLoading}
            isErrorSessions={historyQuery.isError}
            isLoadingRhythm={rhythmQuery.isLoading}
            initialExpandedSessionId={focusedHistorySessionId}
            focus={focus}
            onRangePresetChange={setRangePreset}
            onHistoryViewChange={setHistoryView}
            onSelectedTaskChange={setHistoryTaskId}
            onLinkedFilterChange={setLinkedFilter}
            onSearchQueryChange={setSearchQuery}
            onCustomDraftChange={(d) => {
              setCustomDraft(d);
              setCustomError(null);
            }}
            onApplyCustomRange={handleApplyCustomRange}
            onResetFilters={handleResetFilters}
            onRetrySessions={() => void historyQuery.refetch()}
            onReturnToFocus={() => setActiveTab("focus")}
            onStartFirstSession={() => setActiveTab("focus")}
            onInspectTask={(t) => setDrawerTask(t)}
            onOpenReflection={(s) =>
              setReflectionSession({
                id: s.id,
                taskId: s.taskId ?? null,
                taskTitle: s.taskTitle ?? s.notes ?? null,
                durationSeconds: s.durationSeconds ?? 0,
              })
            }
          />
        )}
      </div>

      <FocusReflectionModal
        isOpen={Boolean(reflectionSession)}
        onClose={() => setReflectionSession(null)}
        session={reflectionSession}
      />

      <ConfirmDiscardModal
        isOpen={showDiscardModal}
        onConfirm={() => void handleConfirmDiscard()}
        onCancel={() => setShowDiscardModal(false)}
        isPending={focus.isPending}
        title={`Discard "${activeSessionName}"?`}
        description="The active session and its elapsed time will be permanently removed. This cannot be undone."
      />

      <TaskDetailDrawer
        task={drawerTask}
        onClose={() => setDrawerTask(null)}
      />
    </div>
  );
}
