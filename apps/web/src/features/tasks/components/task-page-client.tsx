"use client";

import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  History,
  Kanban,
  List,
  ListFilter,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import { resolveProductiveDay, type Task, type TaskPriority } from "@repo/types";
import {
  compareByEffectiveDateAsc,
  isBacklogTask,
  isOverdueTask,
  isTodayTask,
  isUpcomingTask,
  resolveTargetDate,
} from "../lib/task-scopes";
import type { BoardColumnId } from "../lib/board";
import {
  buildHistoryGroups,
  formatHistoryDayLabel,
  historyEligibleTasks,
  sumSessionSecondsForDay,
  type HistoryFilter,
} from "../lib/task-history";
import { useTasksList } from "../api/queries";
import { useSessionsList } from "@features/sessions/api/queries";
import { useTodayPlan } from "@features/today/api/queries";
import { useUpdateTaskMutation } from "../api/mutations";
import { useStartTaskSessionMutation } from "@features/sessions/api/mutations";
import { ActiveSessionBanner } from "./active-session-banner";
import { FloatingMenu } from "./floating-menu";
import { TaskComposer } from "./task-composer";
import { TaskItem } from "./task-item";
import { TaskDetailDrawer } from "./task-detail-drawer";
import { TaskBoard } from "./board/task-board";

export type TasksMainView = "board" | "list" | "history";
export type ListSmartScope = "today" | "overdue" | "upcoming" | "backlog";
export type PriorityFilter = "all" | TaskPriority;

function formatHoursMinutes(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function TaskPageClient() {
  const tasksQuery = useTasksList();
  const { data: sessions = [] } = useSessionsList();
  const { data: todayPlan } = useTodayPlan();
  const updateTaskMutation = useUpdateTaskMutation();
  const startSessionMutation = useStartTaskSessionMutation();

  // Single view owner: Board | List | History
  const [mainView, setMainView] = useState<TasksMainView>("board");
  const [listScope, setListScope] = useState<ListSmartScope>("today");
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [headerComposerOpen, setHeaderComposerOpen] = useState(false);
  const [addingBoardLane, setAddingBoardLane] = useState<BoardColumnId | null>(null);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [showCompleted, setShowCompleted] = useState(false);
  const [visibleHistoryDays, setVisibleHistoryDays] = useState(14);
  const [isXlDesktop, setIsXlDesktop] = useState(false);

  const restoredRef = useRef(false);
  const urlTaskHandledRef = useRef(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const inlineComposerInputRef = useRef<HTMLInputElement | null>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const filterBtnRef = useRef<HTMLButtonElement | null>(null);

  // Deep link handler: /tasks?taskId=<id> or /tasks?task=<id> opens that exact task in inspector
  useEffect(() => {
    if (urlTaskHandledRef.current || !tasksQuery.isSuccess || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const linkedTaskId = params.get("taskId") ?? params.get("task");
    if (!linkedTaskId) {
      urlTaskHandledRef.current = true;
      return;
    }
    urlTaskHandledRef.current = true;
    const found = tasksQuery.data?.find((t) => t.id === linkedTaskId);
    if (found) {
      setSelectedTask(found);
    }
  }, [tasksQuery.isSuccess, tasksQuery.data]);

  // Restore saved view preference once without remounting parent
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("phix.tasks.mainView");
      if (saved === "board" || saved === "list" || saved === "history") {
        setMainView(saved);
      }
    } catch {}
  }, []);

  const selectMainView = useCallback((next: TasksMainView) => {
    if (next === "history") setVisibleHistoryDays(14);
    setMainView(next);
    setHeaderComposerOpen(false);
    setAddingBoardLane(null);
    try {
      window.localStorage.setItem("phix.tasks.mainView", next);
    } catch {}
  }, []);

  // Global "/" search shortcut — strictly ignored while typing in fields
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          target.isContentEditable
        ) {
          return;
        }
      }
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1280px)");
    const update = () => setIsXlDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const openInspector = useCallback((task: Task) => {
    if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
      lastTriggerRef.current = document.activeElement;
    }
    setSelectedTask(task);
  }, []);

  const closeInspector = useCallback(() => {
    setSelectedTask(null);
    const trigger = lastTriggerRef.current;
    if (trigger && trigger.isConnected) {
      requestAnimationFrame(() => trigger.focus());
    }
  }, []);

  // Flash-free query resolution:
  // Only show initial skeleton when data is unresolved AND no error occurred yet.
  // Keep last resolved array (including []) continuously through background refetches.
  const hasResolvedTasks = tasksQuery.data !== undefined;
  const tasks = useMemo(() => tasksQuery.data ?? [], [tasksQuery.data]);
  const isInitialLoading = !hasResolvedTasks && !tasksQuery.isError && tasksQuery.isPending;
  const isInitialError = !hasResolvedTasks && tasksQuery.isError;
  const isRefreshError = hasResolvedTasks && tasksQuery.isError;

  const localTodayDate = resolveProductiveDay(new Date());
  const todayDate = resolveTargetDate(todayPlan?.date, localTodayDate);
  const todayGoalIds = useMemo(
    () => new Set((todayPlan?.goals ?? []).map((g) => g.id)),
    [todayPlan]
  );

  const activeSelectedTask = useMemo(() => {
    if (!selectedTask) return null;
    return tasks.find((t) => t.id === selectedTask.id) ?? selectedTask;
  }, [tasks, selectedTask]);

  const hasActiveFilter = searchQuery.trim().length > 0 || priorityFilter !== "all";

  const clearFilters = useCallback(() => {
    setSearchQuery("");
    setPriorityFilter("all");
  }, []);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (priorityFilter !== "all" && (t.priority || "none") !== priorityFilter) {
        return false;
      }
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.description ?? "").toLowerCase().includes(q) ||
        (t.goalTitle ?? "").toLowerCase().includes(q)
      );
    });
  }, [tasks, searchQuery, priorityFilter]);

  const overdueTasks = useMemo(
    () => filteredTasks.filter((t) => isOverdueTask(t, todayDate, todayGoalIds)),
    [filteredTasks, todayDate, todayGoalIds]
  );

  const todayTasks = useMemo(
    () =>
      filteredTasks.filter(
        (t) => t.status !== "cancelled" && isTodayTask(t, todayDate, todayGoalIds)
      ),
    [filteredTasks, todayDate, todayGoalIds]
  );

  const {
    inProgressTasks,
    highPriorityTasks,
    otherTodayTasks,
    completedTodayTasks,
  } = useMemo(() => {
    const inProgress: Task[] = [];
    const high: Task[] = [];
    const other: Task[] = [];
    const completed: Task[] = [];
    const seen = new Set<string>();

    for (const t of todayTasks) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      if (t.status === "done") completed.push(t);
      else if (t.hasActiveSession || t.status === "in_progress") inProgress.push(t);
      else if (t.priority === "high") high.push(t);
      else other.push(t);
    }
    return {
      inProgressTasks: inProgress,
      highPriorityTasks: high,
      otherTodayTasks: other,
      completedTodayTasks: completed,
    };
  }, [todayTasks]);

  const upcomingTasks = useMemo(
    () =>
      filteredTasks
        .filter((t) => isUpcomingTask(t, todayDate, todayGoalIds))
        .sort(compareByEffectiveDateAsc),
    [filteredTasks, todayDate, todayGoalIds]
  );

  const backlogTasks = useMemo(
    () => filteredTasks.filter((t) => isBacklogTask(t, todayDate, todayGoalIds)),
    [filteredTasks, todayDate, todayGoalIds]
  );

  const todayOpenCount = inProgressTasks.length + highPriorityTasks.length + otherTodayTasks.length;

  const todayInlineSummary = useMemo(() => {
    const open = [...inProgressTasks, ...highPriorityTasks, ...otherTodayTasks];
    const estimated = open.filter((t) => t.plannedDurationMinutes != null);
    const plannedMins = estimated.reduce(
      (sum, t) => sum + (t.plannedDurationMinutes as number),
      0
    );
    const focusedMins = Math.round(sumSessionSecondsForDay(sessions, todayDate) / 60);
    const parts: string[] = [];
    if (open.length > 0 && estimated.length > 0) {
      parts.push(`${formatHoursMinutes(plannedMins)} planned (${estimated.length}/${open.length})`);
    }
    if (focusedMins > 0) {
      parts.push(`${formatHoursMinutes(focusedMins)} focused`);
    }
    return parts.join(" · ");
  }, [inProgressTasks, highPriorityTasks, otherTodayTasks, sessions, todayDate]);

  const historyEligible = useMemo(
    () => historyEligibleTasks(filteredTasks, todayDate),
    [filteredTasks, todayDate]
  );
  const historyGroups = useMemo(() => {
    const groups = buildHistoryGroups(filteredTasks, todayDate, historyFilter, sessions);
    return groups.map((g) => ({ ...g, label: formatHistoryDayLabel(g.date, todayDate) }));
  }, [filteredTasks, todayDate, historyFilter, sessions]);
  const visibleHistoryGroups = useMemo(
    () => historyGroups.slice(0, visibleHistoryDays),
    [historyGroups, visibleHistoryDays]
  );

  const historyTotalCount = historyEligible.length;
  const historyCompletedCount = historyEligible.filter((t) => t.status === "done").length;
  const historyMissedCount = historyEligible.filter(
    (t) => t.status !== "done" && t.status !== "cancelled"
  ).length;

  const handleToggleDone = useCallback(
    (task: Task) => {
      const nextStatus = task.status === "done" ? "todo" : "done";
      updateTaskMutation.mutate({
        id: task.id,
        input: { status: nextStatus },
      });
    },
    [updateTaskMutation]
  );

  const handleStartFocus = useCallback(
    (task: Task) => {
      startSessionMutation.mutate(task.id);
    },
    [startSessionMutation]
  );

  const handleRescheduleToToday = useCallback(
    (task: Task) => {
      updateTaskMutation.mutate({
        id: task.id,
        input: { productiveDate: todayDate },
      });
    },
    [updateTaskMutation, todayDate]
  );

  const handleRescheduleAllOverdue = useCallback(() => {
    for (const t of overdueTasks) {
      updateTaskMutation.mutate({
        id: t.id,
        input: { productiveDate: todayDate },
      });
    }
  }, [overdueTasks, updateTaskMutation, todayDate]);

  // Empty workspace composer (Board view + 0 total tasks + no filter) hides duplicate header CTA
  const isGenuineEmptyWorkspace =
    hasResolvedTasks && tasks.length === 0 && !hasActiveFilter;
  const showHeaderAddButton = !(mainView === "board" && isGenuineEmptyWorkspace);

  const listScopeTabs: Array<{ id: ListSmartScope; label: string; count: number }> = [
    { id: "today", label: "Today", count: todayOpenCount },
    { id: "overdue", label: "Overdue", count: overdueTasks.length },
    { id: "upcoming", label: "Upcoming", count: upcomingTasks.length },
    { id: "backlog", label: "Backlog", count: backlogTasks.length },
  ];

  const renderListGroup = (title: string, items: Task[], onReschedule?: (t: Task) => void) => {
    if (items.length === 0) return null;
    return (
      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[14px] font-semibold text-tasks-text">{title}</h2>
          <span className="text-[13px] font-medium tabular-nums text-tasks-muted">
            {items.length}
          </span>
        </div>
        <div className="divide-y divide-tasks-divider rounded-[10px] border border-tasks-edge bg-tasks-card overflow-hidden">
          {items.map((task) => (
            <TaskItem
              key={task.id}
              task={task}
              selected={activeSelectedTask?.id === task.id}
              onSelect={openInspector}
              onRescheduleToday={onReschedule}
            />
          ))}
        </div>
      </section>
    );
  };

  return (
    <div className="min-h-[calc(100dvh-3.5rem)] lg:min-h-dvh w-full bg-tasks-canvas text-tasks-text px-4 sm:px-6 lg:px-8 pt-7 pb-10">
      {/* Row 1: Compact Heading + Search (/) + Add task */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] leading-[34px] font-semibold tracking-tight text-tasks-text">
          Tasks
        </h1>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="relative flex items-center">
            <Search
              size={16}
              className="absolute left-3 text-tasks-muted pointer-events-none"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks"
              aria-label="Search tasks"
              aria-keyshortcuts="/"
              className="h-9 w-48 sm:w-56 pl-9 pr-8 rounded-lg border border-tasks-edge bg-tasks-card text-[13px] text-tasks-text placeholder:text-tasks-muted hover:border-tasks-accent/50 focus:outline-none focus:border-tasks-accent focus:ring-2 focus:ring-tasks-accent/20 transition-all duration-150"
            />
            {!searchQuery && (
              <kbd
                aria-hidden="true"
                className="pointer-events-none absolute right-2.5 px-1.5 py-0.5 rounded border border-tasks-edge text-[11px] font-mono text-tasks-muted leading-none"
              >
                /
              </kbd>
            )}
          </div>

          {showHeaderAddButton && (
            <button
              type="button"
              onClick={() => {
                if (mainView === "list") {
                  setHeaderComposerOpen(true);
                  requestAnimationFrame(() => inlineComposerInputRef.current?.focus());
                } else if (mainView === "board") {
                  setHeaderComposerOpen((v) => !v);
                  setAddingBoardLane(null);
                  requestAnimationFrame(() => inlineComposerInputRef.current?.focus());
                } else {
                  setHeaderComposerOpen((v) => !v);
                  requestAnimationFrame(() => inlineComposerInputRef.current?.focus());
                }
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-[13px] font-medium bg-tasks-btn text-tasks-btn-text hover:brightness-105 transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
            >
              <Plus size={16} aria-hidden="true" />
              <span>Add task</span>
            </button>
          )}
        </div>
      </header>

      {/* Row 2: Board | List | History tabs (2px active underline) + Filter right */}
      <div className="mt-5 border-b border-tasks-divider flex items-center justify-between gap-4">
        <nav aria-label="Task views" className="flex items-center gap-6">
          {(
            [
              { id: "board", label: "Board", Icon: Kanban },
              { id: "list", label: "List", Icon: List },
              { id: "history", label: "History", Icon: History },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = mainView === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => selectMainView(id)}
                aria-current={active ? "page" : undefined}
                className={`inline-flex items-center gap-2 pb-2.5 pt-1 text-[14px] font-medium border-b-2 -mb-px transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent ${
                  active
                    ? "border-tasks-accent text-tasks-text font-semibold"
                    : "border-transparent text-tasks-muted hover:text-tasks-text"
                }`}
              >
                <Icon size={16} className={active ? "text-tasks-accent" : ""} aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="relative pb-2">
          <button
            ref={filterBtnRef}
            type="button"
            onClick={() => setFilterOpen((v) => !v)}
            aria-expanded={filterOpen}
            aria-haspopup="menu"
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent ${
              priorityFilter !== "all"
                ? "text-tasks-accent bg-tasks-selected"
                : "text-tasks-muted hover:bg-tasks-selected/60 hover:text-tasks-text"
            }`}
          >
            <ListFilter size={16} aria-hidden="true" />
            <span>Filter</span>
            {priorityFilter !== "all" && (
              <span className="text-[11px] capitalize">· {priorityFilter}</span>
            )}
          </button>

          <FloatingMenu
            open={filterOpen}
            anchorRef={filterBtnRef}
            onClose={() => setFilterOpen(false)}
            align="right"
            estimatedHeight={220}
          >
            <div
              role="menu"
              aria-label="Filter tasks by priority"
              className="w-44 rounded-[10px] border border-tasks-edge bg-tasks-card shadow-lg py-1 text-[13px]"
            >
              <div className="px-3 py-1 text-[11px] font-medium text-tasks-muted">
                Priority
              </div>
              {(
                [
                  ["all", "All priorities"],
                  ["high", "High"],
                  ["medium", "Medium"],
                  ["low", "Low"],
                  ["none", "None"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={priorityFilter === value}
                  onClick={() => {
                    setPriorityFilter(value);
                    setFilterOpen(false);
                  }}
                  className="w-full flex items-center justify-between px-3 py-1.5 text-left text-tasks-text hover:bg-tasks-card-hover cursor-pointer"
                >
                  <span>{label}</span>
                  {priorityFilter === value && <Check size={14} className="text-tasks-accent" />}
                </button>
              ))}
            </div>
          </FloatingMenu>
        </div>
      </div>

      {/* Refresh Error (Board stays visible; non-blocking retry) */}
      {isRefreshError && (
        <div
          role="alert"
          className="mt-4 rounded-[10px] border border-tasks-late/40 bg-tasks-late/10 px-3.5 py-2 text-[13px] text-tasks-late flex items-center justify-between gap-2"
        >
          <span>Could not refresh tasks — showing last loaded list.</span>
          <button
            type="button"
            onClick={() => void tasksQuery.refetch()}
            className="inline-flex items-center gap-1 font-medium underline cursor-pointer shrink-0"
          >
            <RefreshCw size={13} />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Main Content Area (lanes start ~y=175 on populated desktop) */}
      <div className="mt-8 flex items-start gap-6 min-w-0">
        <div className="min-w-0 flex-1 space-y-5">
          {/* Active Session Banner */}
          <ActiveSessionBanner
            sessions={sessions}
            tasks={tasks}
            onSelectTask={openInspector}
          />

          {/* Header-triggered Inline Composer (for populated Board or History) */}
          {headerComposerOpen && !isGenuineEmptyWorkspace && (
            <div className="max-w-xl">
              <TaskComposer
                variant="inline"
                autoFocus
                inputRef={inlineComposerInputRef}
                defaultScheduleMode={mainView === "list" && listScope === "today" ? "today" : "backlog"}
                onCancel={() => setHeaderComposerOpen(false)}
              />
            </div>
          )}

          {isInitialLoading ? (
            <div
              role="status"
              aria-label="Loading tasks"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-5"
            >
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="space-y-3">
                  <div className="h-5 w-24 rounded bg-tasks-card" />
                  <div className="h-24 rounded-[10px] border border-tasks-edge bg-tasks-card" />
                </div>
              ))}
            </div>
          ) : isInitialError ? (
            <div
              role="alert"
              className="max-w-md mx-auto mt-10 rounded-[12px] border border-tasks-edge bg-tasks-card p-6 text-center space-y-3"
            >
              <h2 className="text-[16px] font-semibold text-tasks-text">
                Unable to load tasks
              </h2>
              <p className="text-[13px] text-tasks-muted">
                {tasksQuery.error instanceof Error
                  ? tasksQuery.error.message
                  : "Check your connection or sign in, then try again."}
              </p>
              <button
                type="button"
                onClick={() => void tasksQuery.refetch()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-[13px] font-medium bg-tasks-btn text-tasks-btn-text hover:opacity-90 cursor-pointer"
              >
                <RefreshCw size={14} />
                <span>Retry</span>
              </button>
            </div>
          ) : hasActiveFilter && filteredTasks.length === 0 && tasks.length > 0 ? (
            <div className="max-w-md mx-auto mt-10 rounded-[12px] border border-tasks-edge bg-tasks-card p-6 text-center space-y-3">
              <h2 className="text-[16px] font-semibold text-tasks-text">
                No matching tasks
              </h2>
              <p className="text-[13px] text-tasks-muted">
                No tasks matched your current search or priority filter.
              </p>
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-[13px] font-medium bg-tasks-btn text-tasks-btn-text hover:opacity-90 cursor-pointer"
              >
                Clear filters
              </button>
            </div>
          ) : mainView === "board" ? (
            <div className="space-y-12">
              <TaskBoard
                tasks={filteredTasks}
                sessions={sessions}
                targetDate={todayDate}
                todayGoalIds={todayGoalIds}
                selectedTaskId={activeSelectedTask?.id ?? null}
                isWorkspaceEmpty={isGenuineEmptyWorkspace}
                addingLane={addingBoardLane}
                onStartAddForLane={(col) => {
                  setHeaderComposerOpen(false);
                  setAddingBoardLane(col);
                }}
                onCloseAddLane={() => setAddingBoardLane(null)}
                onOpenTask={openInspector}
                onToggleDone={handleToggleDone}
                onStartFocus={handleStartFocus}
                onOpenHistory={() => selectMainView("history")}
              />

              {isGenuineEmptyWorkspace && !addingBoardLane && (
                <div className="pt-2">
                  <TaskComposer
                    variant="empty"
                    defaultScheduleMode="today"
                    defaultDurationMinutes={30}
                    autoFocus
                    inputRef={inlineComposerInputRef}
                  />
                </div>
              )}
            </div>
          ) : mainView === "list" ? (
            <div className="space-y-5">
              {/* Smart-list scope pills + inline scoped effort summary */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <nav aria-label="List scopes" className="flex items-center gap-1.5 flex-wrap">
                  {listScopeTabs.map((tab) => {
                    const active = listScope === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setListScope(tab.id)}
                        className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent ${
                          active
                            ? "bg-tasks-selected text-tasks-accent font-semibold"
                            : "text-tasks-muted hover:text-tasks-text hover:bg-tasks-card"
                        }`}
                      >
                        <span>{tab.label}</span>
                        <span className="tabular-nums opacity-80">{tab.count}</span>
                      </button>
                    );
                  })}
                </nav>

                {listScope === "today" && todayInlineSummary && (
                  <span className="text-[12px] font-mono tabular-nums text-tasks-muted">
                    {todayInlineSummary}
                  </span>
                )}
              </div>

              {/* Reusable Inline Capture in List view */}
              {!headerComposerOpen && (
                <TaskComposer
                  variant="inline"
                  inputRef={inlineComposerInputRef}
                  defaultScheduleMode={listScope === "today" ? "today" : "backlog"}
                />
              )}

              {listScope === "today" ? (
                todayTasks.length === 0 ? (
                  <p className="py-8 text-center text-[13px] text-tasks-muted">
                    No tasks scheduled or due for today.
                  </p>
                ) : (
                  <div className="space-y-6">
                    {renderListGroup("In progress", inProgressTasks)}
                    {renderListGroup("High priority", highPriorityTasks)}
                    {renderListGroup("Other", otherTodayTasks)}

                    {completedTodayTasks.length > 0 && (
                      <section className="space-y-2">
                        <button
                          type="button"
                          onClick={() => setShowCompleted((v) => !v)}
                          aria-expanded={showCompleted}
                          className="w-full flex items-center justify-between px-1 py-1 text-[13px] font-semibold text-tasks-muted hover:text-tasks-text transition-colors cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            {showCompleted ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                            <span>Completed ({completedTodayTasks.length})</span>
                          </span>
                          <span className="text-[12px] font-normal">
                            {showCompleted ? "Hide" : "Expand"}
                          </span>
                        </button>

                        {showCompleted && (
                          <div className="divide-y divide-tasks-divider rounded-[10px] border border-tasks-edge bg-tasks-card overflow-hidden">
                            {completedTodayTasks.map((task) => (
                              <TaskItem
                                key={task.id}
                                task={task}
                                selected={activeSelectedTask?.id === task.id}
                                onSelect={openInspector}
                              />
                            ))}
                          </div>
                        )}
                      </section>
                    )}
                  </div>
                )
              ) : listScope === "overdue" ? (
                <div className="space-y-3">
                  {overdueTasks.length > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] text-tasks-muted">
                        Missed work from earlier days
                      </span>
                      <button
                        type="button"
                        onClick={handleRescheduleAllOverdue}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-tasks-edge bg-tasks-card text-[12px] font-medium text-tasks-text hover:border-tasks-accent cursor-pointer"
                      >
                        <Calendar size={13} />
                        <span>Move all to Today</span>
                      </button>
                    </div>
                  )}

                  {overdueTasks.length === 0 ? (
                    <p className="py-8 text-center text-[13px] text-tasks-muted">
                      Nothing overdue.
                    </p>
                  ) : (
                    <div className="divide-y divide-tasks-divider rounded-[10px] border border-tasks-edge bg-tasks-card overflow-hidden">
                      {overdueTasks.map((task) => (
                        <TaskItem
                          key={task.id}
                          task={task}
                          selected={activeSelectedTask?.id === task.id}
                          onSelect={openInspector}
                          onRescheduleToday={handleRescheduleToToday}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ) : listScope === "upcoming" ? (
                upcomingTasks.length === 0 ? (
                  <p className="py-8 text-center text-[13px] text-tasks-muted">
                    No upcoming tasks scheduled ahead.
                  </p>
                ) : (
                  <div className="divide-y divide-tasks-divider rounded-[10px] border border-tasks-edge bg-tasks-card overflow-hidden">
                    {upcomingTasks.map((task) => (
                      <TaskItem
                        key={task.id}
                        task={task}
                        selected={activeSelectedTask?.id === task.id}
                        onSelect={openInspector}
                        onRescheduleToday={handleRescheduleToToday}
                      />
                    ))}
                  </div>
                )
              ) : backlogTasks.length === 0 ? (
                <p className="py-8 text-center text-[13px] text-tasks-muted">
                  Backlog is empty — all open tasks have a date.
                </p>
              ) : (
                <div className="divide-y divide-tasks-divider rounded-[10px] border border-tasks-edge bg-tasks-card overflow-hidden">
                  {backlogTasks.map((task) => (
                    <TaskItem
                      key={task.id}
                      task={task}
                      selected={activeSelectedTask?.id === task.id}
                      onSelect={openInspector}
                      onRescheduleToday={handleRescheduleToToday}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* History Logbook View */
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] text-tasks-muted">
                  Chronological record of planned work, completions, and missed days.
                </p>
                <div className="inline-flex items-center gap-1 rounded-lg border border-tasks-edge bg-tasks-card p-1 text-[12px]">
                  {(
                    [
                      ["all", "All", historyTotalCount],
                      ["completed", "Completed", historyCompletedCount],
                      ["missed", "Missed", historyMissedCount],
                    ] as const
                  ).map(([id, label, count]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setVisibleHistoryDays(14);
                        setHistoryFilter(id);
                      }}
                      className={`h-7 px-2.5 rounded-md font-medium transition-colors cursor-pointer ${
                        historyFilter === id
                          ? "bg-tasks-selected text-tasks-accent"
                          : "text-tasks-muted hover:text-tasks-text"
                      }`}
                    >
                      {label} <span className="tabular-nums opacity-80">{count}</span>
                    </button>
                  ))}
                </div>
              </div>

              {historyGroups.length === 0 ? (
                <p className="py-8 text-center text-[13px] text-tasks-muted">
                  No history records found.
                </p>
              ) : (
                <div className="space-y-5">
                  {visibleHistoryGroups.map((group) => (
                    <section key={group.date} className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[13px]">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-tasks-text" suppressHydrationWarning>
                            {group.label}
                          </span>
                          {group.isToday && (
                            <span className="px-1.5 py-0.5 rounded text-[11px] font-medium bg-tasks-selected text-tasks-accent">
                              Current
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 font-mono tabular-nums text-[12px] text-tasks-muted">
                          {group.actualMins > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Clock size={12} />
                              {formatHoursMinutes(group.actualMins)} focused
                            </span>
                          )}
                          <span>
                            {group.completedCount}/{group.totalCount} done
                          </span>
                        </div>
                      </div>

                      <div className="divide-y divide-tasks-divider rounded-[10px] border border-tasks-edge bg-tasks-card overflow-hidden">
                        {group.tasks.map((task) => (
                          <TaskItem
                            key={task.id}
                            task={task}
                            selected={activeSelectedTask?.id === task.id}
                            onSelect={openInspector}
                            onRescheduleToday={
                              group.isPast ? handleRescheduleToToday : undefined
                            }
                          />
                        ))}
                      </div>
                    </section>
                  ))}

                  {historyGroups.length > visibleHistoryDays && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        onClick={() => setVisibleHistoryDays((n) => n + 14)}
                        className="h-9 px-4 rounded-lg border border-tasks-edge bg-tasks-card text-[13px] font-medium text-tasks-text hover:border-tasks-accent cursor-pointer"
                      >
                        Show Earlier Days ({historyGroups.length - visibleHistoryDays} remaining)
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Desktop Inline Task Inspector (380px) for List/History ONLY on selection */}
        {isXlDesktop && mainView !== "board" && activeSelectedTask && (
          <div className="w-[380px] shrink-0 sticky top-4 max-h-[calc(100vh-3rem)] overflow-hidden rounded-[10px] border border-tasks-edge shadow-[var(--tasks-card-shadow)]">
            <TaskDetailDrawer
              mode="inline"
              task={activeSelectedTask}
              onClose={closeInspector}
            />
          </div>
        )}
      </div>

      {/* Sleek slide-over corner inspector on Board view or < xl viewports */}
      {(!isXlDesktop || mainView === "board") && (
        <TaskDetailDrawer
          mode="overlay"
          task={activeSelectedTask}
          onClose={closeInspector}
        />
      )}
    </div>
  );
}
