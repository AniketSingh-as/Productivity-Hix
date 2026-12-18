"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  ChevronDown,
  ChevronRight,
  ListTodo,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
} from "lucide-react";
import type { GoalOutcome, Task, TaskPriority } from "@repo/types";
import {
  ConfirmDiscardModal,
  FloatingMenu,
  FocusReflectionModal,
  ScheduleDayPicker,
  TaskDetailDrawer,
  useCreateTaskMutation,
  useDeleteTaskMutation,
  useTasksList,
  useUpdateTaskMutation,
} from "@features/tasks";
import { useActiveFocusSession, useSessionsList } from "@features/sessions";
import { useUserPreferences } from "@features/settings";
import { useTodayPlan } from "../api/queries";
import { useSavePlan, useUpdateGoalOutcome } from "../api/mutations";
import {
  buildTodayWorklist,
  formatFullDayHeading,
  formatMinutesCompact,
  resolveTodayContext,
  type GoalColorRole,
} from "../lib/today-plan";
import { buildScheduledBlocks } from "../lib/today-schedule";
import { GOAL_PALETTE_CLASSES } from "../lib/today-theme";
import { DailyShutdownDrawer } from "./daily-shutdown-drawer";
import { PlanTodayDrawer } from "./plan-today-drawer";
import { TodayContextRail, TodayMobileFocusBar } from "./today-context-rail";
import { TodayInlineComposer } from "./today-inline-composer";
import { TodayScheduleView } from "./today-schedule-view";
import { TodayTaskRow } from "./today-task-row";

export type TodayTab = "plan" | "schedule";

export function TodayView() {
  const [activeTab, setActiveTab] = useState<TodayTab>("plan");
  const [showPlanDrawer, setShowPlanDrawer] = useState(false);
  const [showReviewDrawer, setShowReviewDrawer] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);
  const [isAddingTask, setIsAddingTask] = useState(false);
  const [addingGoalId, setAddingGoalId] = useState<string>("");
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [pickingDateTask, setPickingDateTask] = useState<Task | null>(null);
  const [showDiscardModal, setShowDiscardModal] = useState(false);
  const [reflectionSession, setReflectionSession] = useState<{
    id: string;
    taskId?: string | null;
    taskTitle?: string | null;
    durationSeconds?: number | null;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const editPlanBtnRef = useRef<HTMLButtonElement | null>(null);
  const reviewGoalsBtnRef = useRef<HTMLButtonElement | null>(null);

  // Authoritative user timezone + productive-day boundary preferences
  const prefsQuery = useUserPreferences();
  const prefsSettled = prefsQuery.data !== undefined || prefsQuery.isError;
  const todayCtx = useMemo(
    () => resolveTodayContext(prefsQuery.data),
    [prefsQuery.data],
  );

  // Primary data sources (resolved after preferences are known)
  const planQuery = useTodayPlan(todayCtx.targetDate, {
    timezone: todayCtx.timezone,
    boundary: todayCtx.boundary,
    enabled: prefsSettled,
  });
  const tasksQuery = useTasksList();
  const sessionsQuery = useSessionsList();
  const focus = useActiveFocusSession();

  // Mutations
  const createTaskMutation = useCreateTaskMutation();
  const updateTaskMutation = useUpdateTaskMutation();
  const deleteTaskMutation = useDeleteTaskMutation();
  const savePlanMutation = useSavePlan();
  const updateOutcomeMutation = useUpdateGoalOutcome();

  const worklist = useMemo(
    () =>
      buildTodayWorklist({
        targetDate: todayCtx.targetDate,
        dayOptions: todayCtx.dayOptions,
        plan: planQuery.data,
        tasks: tasksQuery.data,
        sessions: sessionsQuery.data,
        activeSession: focus.session,
      }),
    [
      todayCtx.targetDate,
      todayCtx.dayOptions,
      planQuery.data,
      tasksQuery.data,
      sessionsQuery.data,
      focus.session,
    ],
  );

  const scheduleSummary = useMemo(
    () =>
      buildScheduledBlocks({
        tasks: worklist.openOrderedTasks,
        targetDate: worklist.targetDate,
        dayOptions: worklist.dayOptions,
        goalColorMap: worklist.goalColorMap,
      }),
    [
      worklist.openOrderedTasks,
      worklist.targetDate,
      worklist.dayOptions,
      worklist.goalColorMap,
    ],
  );

  const activeGoals = useMemo(
    () => worklist.goalGroups.map((g) => g.goal),
    [worklist.goalGroups],
  );

  // Keep inspector synced with latest task snapshot from worklist/tasks
  const selectedTaskResolved = useMemo(() => {
    if (!editingTask) return null;
    return (
      (tasksQuery.data ?? []).find((t) => t.id === editingTask.id) ?? editingTask
    );
  }, [editingTask, tasksQuery.data]);

  const fullDateHeading = formatFullDayHeading(todayCtx.targetDate);
  const mobileDateHeading = useMemo(() => {
    const [y, m, d] = todayCtx.targetDate.split("-").map(Number);
    if (!y || !m || !d) return fullDateHeading;
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    return dt.toLocaleDateString("en-US", {
      weekday: "short",
      day: "numeric",
      month: "long",
      timeZone: "UTC",
    });
  }, [todayCtx.targetDate, fullDateHeading]);

  const isInitialLoading =
    !prefsSettled ||
    (planQuery.isLoading && planQuery.data === undefined) ||
    (tasksQuery.isLoading && tasksQuery.data === undefined);

  const isBlockingError =
    (planQuery.isError && planQuery.data === undefined) ||
    (tasksQuery.isError && tasksQuery.data === undefined);

  const hasBackgroundSyncError =
    !isBlockingError && (planQuery.isError || tasksQuery.isError);

  const handleCreateTask = useCallback(
    async (input: {
      title: string;
      plannedDurationMinutes: number | null;
      dueAt: string | null;
      goalId: string | null;
      priority: TaskPriority;
      productiveDate: string;
    }) => {
      setActionError(null);
      await createTaskMutation.mutateAsync({
        title: input.title,
        plannedDurationMinutes: input.plannedDurationMinutes,
        dueAt: input.dueAt,
        goalId: input.goalId,
        priority: input.priority,
        productiveDate: input.productiveDate,
      });
    },
    [createTaskMutation],
  );

  const handleToggleDone = useCallback(
    async (task: Task) => {
      setActionError(null);
      const nextStatus = task.status === "done" ? "todo" : "done";
      try {
        await updateTaskMutation.mutateAsync({
          id: task.id,
          input: { status: nextStatus },
        });
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : "Could not update task status.",
        );
      }
    },
    [updateTaskMutation],
  );

  const handleReschedule = useCallback(
    async (task: Task, dateKey: string | null) => {
      setActionError(null);
      const clearsScheduleTime =
        task.plannedStart && dateKey !== todayCtx.targetDate;
      try {
        await updateTaskMutation.mutateAsync({
          id: task.id,
          input: {
            productiveDate: dateKey,
            ...(clearsScheduleTime ? { plannedStart: null } : {}),
          },
        });
      } catch (err) {
        setActionError(
          err instanceof Error
            ? err.message
            : "Could not reschedule task. Previous date preserved.",
        );
      }
    },
    [todayCtx.targetDate, updateTaskMutation],
  );

  const handleUpdateScheduleTask = useCallback(
    async (
      task: Task,
      patch: {
        productiveDate?: string | null;
        plannedStart?: string | null;
        plannedDurationMinutes?: number | null;
      },
    ): Promise<Task> => {
      setActionError(null);
      return updateTaskMutation.mutateAsync({
        id: task.id,
        input: patch,
      });
    },
    [updateTaskMutation],
  );

  const handleDeleteTask = useCallback(
    async (task: Task) => {
      setActionError(null);
      try {
        await deleteTaskMutation.mutateAsync(task.id);
        if (editingTask?.id === task.id) setEditingTask(null);
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : "Could not delete task.",
        );
      }
    },
    [deleteTaskMutation, editingTask?.id],
  );

  const handleRollOverAllOverdue = useCallback(async () => {
    setActionError(null);
    for (const item of worklist.overdueCarryover) {
      await updateTaskMutation.mutateAsync({
        id: item.task.id,
        input: {
          productiveDate: todayCtx.targetDate,
          ...(item.task.plannedStart ? { plannedStart: null } : {}),
        },
      });
    }
  }, [todayCtx.targetDate, updateTaskMutation, worklist.overdueCarryover]);

  const handleStartTaskFocus = useCallback(
    async (task: Task) => {
      // Explicit Start without a target picker persists targetDurationMinutes: null
      await focus.startFocus({ kind: "task", taskId: task.id }, null);
    },
    [focus],
  );

  const handleFinishSession = useCallback(async () => {
    const finished = await focus.finishFocus();
    if (finished) {
      setReflectionSession({
        id: finished.id,
        taskId: finished.taskId ?? null,
        taskTitle: finished.taskTitle ?? finished.notes ?? null,
        durationSeconds: finished.durationSeconds ?? 0,
      });
    }
  }, [focus]);

  const handleConfirmDiscard = useCallback(async () => {
    const ok = await focus.discardFocus();
    if (ok) setShowDiscardModal(false);
  }, [focus]);

  const showHeaderPlanActions =
    !isInitialLoading &&
    (!worklist.isGenuinelyEmpty || activeGoals.length > 0 || activeTab === "schedule");

  return (
    <div className="min-h-[calc(100dvh-3.5rem)] lg:min-h-dvh w-full bg-tasks-canvas text-tasks-text px-4 sm:px-6 lg:px-8 pt-6 sm:pt-7 pb-10">
      {/* Row 1: Compact Header (Heading + Date left, Review goals + Edit plan right) */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3.5 min-w-0">
          <h1 className="text-[28px] leading-[34px] font-semibold tracking-[-0.025em] text-tasks-text">
            Today
          </h1>
          <span className="hidden sm:inline text-[14px] leading-[20px] text-tasks-muted">
            {fullDateHeading}
          </span>
        </div>

        {showHeaderPlanActions && (
          <div className="flex items-center gap-4 shrink-0">
            <button
              ref={reviewGoalsBtnRef}
              type="button"
              onClick={() => setShowReviewDrawer(true)}
              className="hidden sm:inline-flex items-center text-[13.5px] font-medium text-tasks-muted hover:text-tasks-text transition-colors duration-150 cursor-pointer py-1.5 rounded-[6px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
            >
              Review goals
            </button>

            <button
              ref={editPlanBtnRef}
              type="button"
              onClick={() => setShowPlanDrawer(true)}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-[8px] border border-tasks-edge bg-tasks-card text-[13.5px] font-medium text-tasks-text hover:bg-tasks-card-hover/50 shadow-[var(--tasks-card-shadow)] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
            >
              <Pencil size={14} aria-hidden="true" />
              <span>Edit plan</span>
            </button>
          </div>
        )}
      </header>

      {/* Mobile date + Review goals row (< 640px) */}
      <div className="sm:hidden mt-1.5 flex items-center justify-between gap-2 text-[13px]">
        <span className="text-tasks-muted">{mobileDateHeading}</span>
        {showHeaderPlanActions && (
          <button
            type="button"
            onClick={() => setShowReviewDrawer(true)}
            className="font-medium text-tasks-accent hover:underline cursor-pointer"
          >
            Review goals
          </button>
        )}
      </div>

      {/* Row 2: Plan / Schedule Tab Bar + Schedule Totals */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-tasks-divider">
        <nav aria-label="Today views" className="flex items-center gap-6 -mb-px">
          <button
            type="button"
            onClick={() => setActiveTab("plan")}
            aria-current={activeTab === "plan" ? "page" : undefined}
            className={`inline-flex items-center gap-2 pb-2.5 text-[14px] leading-[20px] font-medium border-b-2 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent ${
              activeTab === "plan"
                ? "border-tasks-accent text-tasks-text"
                : "border-transparent text-tasks-muted hover:text-tasks-text"
            }`}
          >
            <ListTodo size={15} aria-hidden="true" />
            <span>Plan</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("schedule")}
            aria-current={activeTab === "schedule" ? "page" : undefined}
            className={`inline-flex items-center gap-2 pb-2.5 text-[14px] leading-[20px] font-medium border-b-2 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent ${
              activeTab === "schedule"
                ? "border-tasks-accent text-tasks-text"
                : "border-transparent text-tasks-muted hover:text-tasks-text"
            }`}
          >
            <Calendar size={15} aria-hidden="true" />
            <span>Schedule</span>
          </button>
        </nav>

        {activeTab === "schedule" && !worklist.isGenuinelyEmpty && (
          <p className="pb-2.5 text-[13px] text-tasks-muted tabular-nums">
            {formatMinutesCompact(scheduleSummary.totals.openMinutes)} open ·{" "}
            {formatMinutesCompact(scheduleSummary.totals.scheduledMinutes)} scheduled ·{" "}
            {formatMinutesCompact(scheduleSummary.totals.unplacedMinutes)} unplaced
          </p>
        )}
      </div>

      {/* Transient / background sync alerts (never hide loaded worklist) */}
      {(hasBackgroundSyncError || actionError) && (
        <div
          role="alert"
          className="mt-4 rounded-[8px] border border-tasks-late/35 bg-tasks-late/10 px-3.5 py-2.5 text-[13px] text-tasks-late flex items-center justify-between gap-3"
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle size={14} aria-hidden="true" />
            <span>
              {actionError ??
                "Background refresh failed. Showing your latest loaded data."}
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              setActionError(null);
              void planQuery.refetch();
              void tasksQuery.refetch();
            }}
            className="inline-flex items-center gap-1 font-medium underline cursor-pointer shrink-0"
          >
            <RefreshCw size={12} aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Main workspace body */}
      <div className="mt-6">
        {isInitialLoading ? (
          <div className="space-y-4 max-w-3xl" aria-busy="true" aria-label="Loading Today workspace">
            <div className="h-6 w-48 rounded bg-tasks-card animate-pulse" />
            <div className="h-14 w-full rounded-[8px] bg-tasks-card animate-pulse" />
            <div className="h-14 w-full rounded-[8px] bg-tasks-card animate-pulse" />
          </div>
        ) : isBlockingError ? (
          <div
            role="alert"
            className="max-w-lg rounded-[10px] border border-tasks-edge bg-tasks-card p-5 space-y-3"
          >
            <p className="text-[15px] font-semibold text-tasks-text">
              Unable to load Today&apos;s plan
            </p>
            <p className="text-[13.5px] text-tasks-muted">
              Check your connection or API server and retry.
            </p>
            <button
              type="button"
              onClick={() => {
                void planQuery.refetch();
                void tasksQuery.refetch();
              }}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[8px] bg-tasks-btn text-tasks-btn-text text-[13.5px] font-semibold cursor-pointer"
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        ) : worklist.isGenuinelyEmpty && activeTab === "plan" ? (
          <div className="py-12 sm:py-20">
            <TodayInlineComposer
              variant="empty"
              targetDate={worklist.targetDate}
              dayOptions={worklist.dayOptions}
              goals={activeGoals}
              onCreateTask={handleCreateTask}
              onCreateGoal={() => setShowPlanDrawer(true)}
            />
          </div>
        ) : activeTab === "schedule" ? (
          <TodayScheduleView
            worklist={worklist}
            goals={activeGoals}
            onToggleDone={handleToggleDone}
            onOpenTask={(t) => setEditingTask(t)}
            onUpdateTask={handleUpdateScheduleTask}
            onCreateTask={handleCreateTask}
            onOpenDatePicker={(t) => setPickingDateTask(t)}
          />
        ) : (
          /* PLAN VIEW */
          <div>
            {/* Mobile slim focus + open estimates bar (< 900px) */}
            <TodayMobileFocusBar
              workload={worklist.workload}
              focus={focus}
              allTasks={tasksQuery.data ?? []}
              onFinishSession={() => void handleFinishSession()}
              onRequestDiscardSession={() => setShowDiscardModal(true)}
            />

            <div className="mt-4 min-[900px]:mt-0 flex flex-col min-[900px]:flex-row items-start gap-7 min-[900px]:gap-8">
              {/* Dominant Primary Worklist */}
              <div className="w-full flex-1 min-w-0 space-y-7">
                {/* 1. Saved Today Goals (in saved order, including empty goals) */}
                {worklist.goalGroups.map((group) => (
                  <PlanGoalSection
                    key={group.goal.id}
                    title={group.goal.title}
                    colorRole={group.colorRole}
                    openEstimatedMinutes={group.openEstimatedMinutes}
                    outcome={group.goal.outcome ?? null}
                    onAddTaskHere={() => {
                      setAddingGoalId(group.goal.id);
                      setIsAddingTask(true);
                    }}
                    onEditPlan={() => setShowPlanDrawer(true)}
                    onReviewGoals={() => setShowReviewDrawer(true)}
                  >
                    {group.tasks.length === 0 ? (
                      <p className="py-3 text-[13.5px] text-tasks-muted border-b border-tasks-divider">
                        No open tasks under this goal yet.
                      </p>
                    ) : (
                      group.tasks.map((task) => (
                        <TodayTaskRow
                          key={task.id}
                          task={task}
                          targetDate={worklist.targetDate}
                          dayOptions={worklist.dayOptions}
                          focusStatus={focus.status}
                          isFocusingThisTask={focus.session?.taskId === task.id}
                          isSuggested={
                            focus.status === "idle" &&
                            worklist.suggestedNext?.task.id === task.id
                          }
                          goalColorRole={group.colorRole}
                          onToggleDone={handleToggleDone}
                          onOpenTask={(t) => setEditingTask(t)}
                          onStartFocus={(t) => void handleStartTaskFocus(t)}
                          onScheduleTime={() => setActiveTab("schedule")}
                          onReschedule={(t, dateKey) => void handleReschedule(t, dateKey)}
                          onOpenDatePicker={(t) => setPickingDateTask(t)}
                          onDeleteTask={(t) => void handleDeleteTask(t)}
                        />
                      ))
                    )}
                  </PlanGoalSection>
                ))}

                {/* 2. Continuing Goals from earlier plans */}
                {worklist.continuingGoalGroups.map((group) => (
                  <PlanGoalSection
                    key={group.goalId}
                    title={group.goalTitle}
                    subtitle="Continuing goal"
                    colorRole={group.colorRole}
                    openEstimatedMinutes={group.openEstimatedMinutes}
                    onAddTaskHere={() => {
                      setAddingGoalId(group.goalId);
                      setIsAddingTask(true);
                    }}
                    onEditPlan={() => setShowPlanDrawer(true)}
                  >
                    {group.tasks.map((task) => (
                      <TodayTaskRow
                        key={task.id}
                        task={task}
                        targetDate={worklist.targetDate}
                        dayOptions={worklist.dayOptions}
                        focusStatus={focus.status}
                        isFocusingThisTask={focus.session?.taskId === task.id}
                        isSuggested={
                          focus.status === "idle" &&
                          worklist.suggestedNext?.task.id === task.id
                        }
                        goalColorRole={group.colorRole}
                        onToggleDone={handleToggleDone}
                        onOpenTask={(t) => setEditingTask(t)}
                        onStartFocus={(t) => void handleStartTaskFocus(t)}
                        onSetDuration={(t, plannedDurationMinutes) =>
                          void updateTaskMutation.mutateAsync({
                            id: t.id,
                            input: { plannedDurationMinutes },
                          })
                        }
                        onScheduleTime={() => setActiveTab("schedule")}
                        onReschedule={(t, dateKey) => void handleReschedule(t, dateKey)}
                        onOpenDatePicker={(t) => setPickingDateTask(t)}
                        onDeleteTask={(t) => void handleDeleteTask(t)}
                      />
                    ))}
                  </PlanGoalSection>
                ))}

                {/* 3. Independent "Other tasks" (omitted if count is 0 unless adding inline) */}
                {(worklist.otherTasks.length > 0 || worklist.goalGroups.length > 0) && (
                  <PlanGoalSection
                    title="Other tasks"
                    colorRole="teal"
                    openEstimatedMinutes={worklist.otherEstimatedMinutes}
                    onAddTaskHere={() => {
                      setAddingGoalId("");
                      setIsAddingTask(true);
                    }}
                    onEditPlan={() => setShowPlanDrawer(true)}
                    hideEmptyDivider={worklist.otherTasks.length === 0}
                  >
                    {worklist.otherTasks.map((task) => (
                      <TodayTaskRow
                        key={task.id}
                        task={task}
                        targetDate={worklist.targetDate}
                        dayOptions={worklist.dayOptions}
                        focusStatus={focus.status}
                        isFocusingThisTask={focus.session?.taskId === task.id}
                        isSuggested={
                          focus.status === "idle" &&
                          worklist.suggestedNext?.task.id === task.id
                        }
                        onToggleDone={handleToggleDone}
                        onOpenTask={(t) => setEditingTask(t)}
                        onStartFocus={(t) => void handleStartTaskFocus(t)}
                        onSetDuration={(t, plannedDurationMinutes) =>
                          void updateTaskMutation.mutateAsync({
                            id: t.id,
                            input: { plannedDurationMinutes },
                          })
                        }
                        onScheduleTime={() => setActiveTab("schedule")}
                        onReschedule={(t, dateKey) => void handleReschedule(t, dateKey)}
                        onOpenDatePicker={(t) => setPickingDateTask(t)}
                        onDeleteTask={(t) => void handleDeleteTask(t)}
                      />
                    ))}
                  </PlanGoalSection>
                )}

                {/* 4. Context-only tasks (due today or active from another date — visibly separated) */}
                {worklist.contextOnlyItems.length > 0 && (
                  <PlanGoalSection
                    title="Due today or in focus"
                    colorRole="other"
                    openEstimatedMinutes={0}
                  >
                    {worklist.contextOnlyItems.map(({ task, reason }) => (
                      <TodayTaskRow
                        key={task.id}
                        task={task}
                        targetDate={worklist.targetDate}
                        dayOptions={worklist.dayOptions}
                        focusStatus={focus.status}
                        isFocusingThisTask={focus.session?.taskId === task.id}
                        contextReason={reason}
                        onToggleDone={handleToggleDone}
                        onOpenTask={(t) => setEditingTask(t)}
                        onStartFocus={(t) => void handleStartTaskFocus(t)}
                        onSetDuration={(t, plannedDurationMinutes) =>
                          void updateTaskMutation.mutateAsync({
                            id: t.id,
                            input: { plannedDurationMinutes },
                          })
                        }
                        onScheduleTime={() => setActiveTab("schedule")}
                        onReschedule={(t, dateKey) => void handleReschedule(t, dateKey)}
                        onOpenDatePicker={(t) => setPickingDateTask(t)}
                        onDeleteTask={(t) => void handleDeleteTask(t)}
                      />
                    ))}
                  </PlanGoalSection>
                )}

                {/* Inline + Add a task */}
                <div>
                  {isAddingTask ? (
                    <TodayInlineComposer
                      variant="inline"
                      targetDate={worklist.targetDate}
                      dayOptions={worklist.dayOptions}
                      goals={activeGoals}
                      defaultGoalId={addingGoalId}
                      autoFocus
                      onCreateTask={async (input) => {
                        await handleCreateTask(input);
                        setIsAddingTask(false);
                        setAddingGoalId("");
                      }}
                      onCancel={() => {
                        setIsAddingTask(false);
                        setAddingGoalId("");
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setAddingGoalId("");
                        setIsAddingTask(true);
                      }}
                      className="inline-flex items-center gap-2 h-10 px-1 text-[14px] font-medium text-tasks-accent hover:underline cursor-pointer rounded-[8px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
                    >
                      <Plus size={15} aria-hidden="true" />
                      <span>Add a task</span>
                    </button>
                  )}
                </div>

                {/* Collapsed Completed disclosure */}
                {worklist.completedTasks.length > 0 && (
                  <section className="pt-2 border-t border-tasks-divider">
                    <button
                      type="button"
                      onClick={() => setShowCompleted((v) => !v)}
                      aria-expanded={showCompleted}
                      className="w-full flex items-center justify-between py-2.5 text-[14px] font-medium text-tasks-muted hover:text-tasks-text transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent rounded"
                    >
                      <span className="inline-flex items-center gap-2.5">
                        {showCompleted ? (
                          <ChevronDown size={15} aria-hidden="true" />
                        ) : (
                          <ChevronRight size={15} aria-hidden="true" />
                        )}
                        <span>Completed</span>
                        <span className="tabular-nums text-tasks-muted">
                          {worklist.completedTasks.length}
                        </span>
                      </span>
                      {worklist.completedTasks.length > 0 && (
                        <span className="min-[900px]:hidden">
                          <ChevronRight size={15} aria-hidden="true" />
                        </span>
                      )}
                    </button>

                    {showCompleted && (
                      <div className="pt-1">
                        {worklist.completedTasks.map((task) => (
                          <TodayTaskRow
                            key={task.id}
                            task={task}
                            targetDate={worklist.targetDate}
                            dayOptions={worklist.dayOptions}
                            focusStatus={focus.status}
                            isFocusingThisTask={false}
                            goalColorRole={
                              task.goalId
                                ? worklist.goalColorMap[task.goalId] ?? "other"
                                : undefined
                            }
                            showGoalMeta
                            onToggleDone={handleToggleDone}
                            onOpenTask={(t) => setEditingTask(t)}
                            onStartFocus={(t) => void handleStartTaskFocus(t)}
                            onReschedule={(t, dateKey) => void handleReschedule(t, dateKey)}
                            onOpenDatePicker={(t) => setPickingDateTask(t)}
                            onDeleteTask={(t) => void handleDeleteTask(t)}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                )}
              </div>

              {/* Right Context Rail (310-336px desktop; stacked below list on < 900px) */}
              <TodayContextRail
                targetDate={worklist.targetDate}
                workload={worklist.workload}
                suggestedNext={worklist.suggestedNext}
                overdueCarryover={worklist.overdueCarryover}
                focus={focus}
                allTasks={tasksQuery.data ?? []}
                isLoadingSessions={sessionsQuery.isLoading}
                onOpenTask={(t) => setEditingTask(t)}
                onFinishSession={() => void handleFinishSession()}
                onRequestDiscardSession={() => setShowDiscardModal(true)}
                onRescheduleTask={(t, dateKey) => void handleReschedule(t, dateKey)}
                onOpenDatePicker={(t) => setPickingDateTask(t)}
                onRollOverAllOverdue={handleRollOverAllOverdue}
              />
            </div>
          </div>
        )}
      </div>

      {/* Drawers & Modals */}
      <TaskDetailDrawer
        task={selectedTaskResolved}
        onClose={() => setEditingTask(null)}
      />

      <PlanTodayDrawer
        isOpen={showPlanDrawer}
        onClose={() => setShowPlanDrawer(false)}
        date={todayCtx.targetDate}
        goals={activeGoals}
        tasks={tasksQuery.data ?? []}
        returnFocusToRef={editPlanBtnRef}
        onRefetchPlan={() => planQuery.refetch()}
        onSavePlan={async (updatedGoals) => {
          await savePlanMutation.mutateAsync({
            date: todayCtx.targetDate,
            goals: updatedGoals,
          });
        }}
      />

      <DailyShutdownDrawer
        isOpen={showReviewDrawer}
        onClose={() => setShowReviewDrawer(false)}
        date={todayCtx.targetDate}
        goals={activeGoals}
        tasks={worklist.openOrderedTasks.concat(worklist.completedTasks)}
        finishedFocusMinutes={worklist.workload.finishedFocusMinutes}
        returnFocusToRef={reviewGoalsBtnRef}
        onAssessOutcome={async (goalId, outcome) => {
          await updateOutcomeMutation.mutateAsync({ goalId, outcome });
        }}
      />

      <ConfirmDiscardModal
        isOpen={showDiscardModal}
        isPending={focus.isPending}
        onConfirm={() => void handleConfirmDiscard()}
        onCancel={() => setShowDiscardModal(false)}
      />

      <FocusReflectionModal
        isOpen={Boolean(reflectionSession)}
        onClose={() => setReflectionSession(null)}
        session={reflectionSession}
      />

      {pickingDateTask && (
        <ScheduleDayPicker
          isOpen
          taskTitle={pickingDateTask.title}
          targetDate={todayCtx.targetDate}
          onPick={(dateKey) => {
            const target = pickingDateTask;
            setPickingDateTask(null);
            void handleReschedule(target, dateKey);
          }}
          onCancel={() => setPickingDateTask(null)}
        />
      )}
    </div>
  );
}

function PlanGoalSection({
  title,
  subtitle,
  colorRole,
  openEstimatedMinutes,
  outcome,
  onAddTaskHere,
  onEditPlan,
  onReviewGoals,
  hideEmptyDivider = false,
  children,
}: {
  title: string;
  subtitle?: string;
  colorRole: GoalColorRole;
  openEstimatedMinutes: number;
  outcome?: GoalOutcome | null;
  onAddTaskHere?: () => void;
  onEditPlan?: () => void;
  onReviewGoals?: () => void;
  hideEmptyDivider?: boolean;
  children: React.ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const palette = GOAL_PALETTE_CLASSES[colorRole];

  const outcomeLabel =
    outcome === "ACHIEVED"
      ? "Achieved"
      : outcome === "PARTIALLY_ACHIEVED"
      ? "Partial"
      : outcome === "NOT_ACHIEVED"
      ? "Missed"
      : null;

  return (
    <section className="space-y-0.5">
      <div
        className={`flex items-center justify-between gap-3 pb-2.5 ${
          hideEmptyDivider ? "" : "border-b border-tasks-divider"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${palette.dot}`}
            aria-hidden="true"
          />
          <h2 className="text-[16px] leading-[22px] font-semibold text-tasks-text truncate">
            {title}
          </h2>
          {subtitle && (
            <span className="text-[12px] text-tasks-muted shrink-0">
              {subtitle}
            </span>
          )}
          {outcomeLabel && (
            <span className="text-[11.5px] font-medium px-2 py-0.5 rounded-[6px] bg-tasks-selected text-tasks-accent shrink-0">
              {outcomeLabel}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {openEstimatedMinutes > 0 && (
            <span className="text-[13px] font-medium tabular-nums text-tasks-muted">
              {formatMinutesCompact(openEstimatedMinutes)}
            </span>
          )}

          {(onAddTaskHere || onEditPlan || onReviewGoals) && (
            <>
              <button
                ref={menuBtnRef}
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label={`Options for ${title}`}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="h-8 w-8 inline-flex items-center justify-center rounded-[8px] text-tasks-muted hover:text-tasks-text hover:bg-tasks-card-hover/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
              >
                <MoreHorizontal size={15} aria-hidden="true" />
              </button>

              <FloatingMenu
                open={menuOpen}
                anchorRef={menuBtnRef}
                onClose={() => setMenuOpen(false)}
                align="right"
              >
                <div role="menu" aria-label={`Options for ${title}`} className="min-w-[175px] py-1 text-[13px] text-tasks-text">
                  {onAddTaskHere && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onAddTaskHere();
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-tasks-card-hover flex items-center gap-2 cursor-pointer text-tasks-accent"
                    >
                      <Plus size={14} aria-hidden="true" />
                      <span>Add task</span>
                    </button>
                  )}
                  {onEditPlan && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onEditPlan();
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-tasks-card-hover flex items-center gap-2 cursor-pointer"
                    >
                      <Pencil size={14} aria-hidden="true" />
                      <span>Edit plan</span>
                    </button>
                  )}
                  {onReviewGoals && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onReviewGoals();
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-tasks-card-hover flex items-center gap-2 cursor-pointer"
                    >
                      <span>Review outcome</span>
                    </button>
                  )}
                </div>
              </FloatingMenu>
            </>
          )}
        </div>
      </div>

      <div>{children}</div>
    </section>
  );
}
