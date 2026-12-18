"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CalendarClock,
  Check,
  GripVertical,
  MoreHorizontal,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import type { DailyGoal, ProductiveDayOptions, Task, TaskPriority } from "@repo/types";
import {
  FloatingMenu,
  PlannedFocusPicker,
  formatPlannedDuration,
  resolveRescheduleDate,
} from "@features/tasks";
import {
  formatMinutesCompact,
  type TodayWorklist,
} from "../lib/today-plan";
import {
  buildDayGridHours,
  buildScheduledBlocks,
  clockStringToOffset,
  evaluatePlacement,
  formatOffsetClock,
  resolvePlannedStartOffset,
  snapOffsetMinutes,
  type ScheduledDayBlock,
} from "../lib/today-schedule";
import { GOAL_PALETTE_CLASSES } from "../lib/today-theme";
import { TodayInlineComposer } from "./today-inline-composer";

const HOUR_HEIGHT = 60; // 1px per minute for exact proportional block heights

export interface TodayScheduleViewProps {
  worklist: TodayWorklist;
  goals: DailyGoal[];
  onToggleDone: (task: Task) => void;
  onOpenTask: (task: Task) => void;
  onUpdateTask: (
    task: Task,
    patch: {
      productiveDate?: string | null;
      plannedStart?: string | null;
      plannedDurationMinutes?: number | null;
    },
  ) => Promise<Task>;
  onCreateTask: (input: {
    title: string;
    plannedDurationMinutes: number | null;
    dueAt: string | null;
    goalId: string | null;
    priority: TaskPriority;
    productiveDate: string;
  }) => Promise<void>;
  onOpenDatePicker: (task: Task) => void;
}

interface PendingTimeConfig {
  task: Task;
  offsetMinutes: number;
  estimateOverride: number | null;
  confirmUncommitted?: boolean;
  confirmConflict?: {
    overlappingTitles: string[];
    passesDeadline: boolean;
    wallClockShifted: boolean;
    crossesDayEnd: boolean;
  } | null;
}

function generateQuarterHourOptions(boundary?: string): Array<{ offset: number; label: string }> {
  const opts: Array<{ offset: number; label: string }> = [];
  for (let m = 0; m < 1440; m += 15) {
    opts.push({ offset: m, label: formatOffsetClock(m, boundary) });
  }
  return opts;
}

export function TodayScheduleView({
  worklist,
  goals,
  onToggleDone,
  onOpenTask,
  onUpdateTask,
  onCreateTask,
  onOpenDatePicker,
}: TodayScheduleViewProps) {
  const { targetDate, dayOptions, goalColorMap, openOrderedTasks } = worklist;
  const [isAddingTask, setIsAddingTask] = useState(false);
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [hoverOffsetMinutes, setHoverOffsetMinutes] = useState<number | null>(null);
  const [dropTomorrowActive, setDropTomorrowActive] = useState(false);
  const [showTomorrowPicker, setShowTomorrowPicker] = useState(false);
  const [pendingConfig, setPendingConfig] = useState<PendingTimeConfig | null>(null);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [isSavingTime, setIsSavingTime] = useState(false);
  const [undoEntry, setUndoEntry] = useState<{
    task: Task;
    prevStart: string | null;
    prevDate: string | null;
    label: string;
  } | null>(null);

  const gridScrollRef = useRef<HTMLDivElement | null>(null);
  const gridInnerRef = useRef<HTMLDivElement | null>(null);
  const didInitialScrollRef = useRef(false);

  const scheduled = useMemo(
    () =>
      buildScheduledBlocks({
        tasks: openOrderedTasks,
        targetDate,
        dayOptions,
        goalColorMap,
      }),
    [openOrderedTasks, targetDate, dayOptions, goalColorMap],
  );

  const hourRows = useMemo(
    () => buildDayGridHours(dayOptions.boundary),
    [dayOptions.boundary],
  );
  const quarterOptions = useMemo(
    () => generateQuarterHourOptions(dayOptions.boundary),
    [dayOptions.boundary],
  );

  // Scroll day grid once on mount to earliest block or 09:00
  useEffect(() => {
    if (didInitialScrollRef.current) return;
    const container = gridScrollRef.current;
    if (!container) return;
    const firstBlock = scheduled.blocks[0];
    const defaultOffset = clockStringToOffset("09:00", dayOptions.boundary) ?? 9 * 60;
    const anchorOffset = firstBlock
      ? Math.max(0, firstBlock.startMinuteOffset - 60)
      : defaultOffset;
    container.scrollTop = Math.max(0, (anchorOffset / 60) * HOUR_HEIGHT - 14);
    didInitialScrollRef.current = true;
  }, [scheduled.blocks, dayOptions.boundary]);

  const browserTz =
    typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";
  const tzLabel =
    dayOptions.timezone === browserTz && dayOptions.boundary === "00:00"
      ? "Local time"
      : `${dayOptions.timezone}${
          dayOptions.boundary !== "00:00" ? ` · ${dayOptions.boundary} boundary` : ""
        }`;

  const draggingTask = draggingTaskId
    ? openOrderedTasks.find((t) => t.id === draggingTaskId) ?? null
    : null;

  const commitTimePlacement = async (
    task: Task,
    offsetMinutes: number,
    estimateMinutes: number,
    options?: { forceConflict?: boolean; acceptScheduleToday?: boolean },
  ) => {
    setScheduleError(null);
    const effectiveTask: Task = {
      ...task,
      plannedDurationMinutes: estimateMinutes,
    };

    const isUncommitted = task.productiveDate !== targetDate;
    if (isUncommitted && !options?.acceptScheduleToday) {
      setPendingConfig({
        task,
        offsetMinutes,
        estimateOverride: estimateMinutes,
        confirmUncommitted: true,
        confirmConflict: null,
      });
      return;
    }

    const evaluation = evaluatePlacement({
      task: effectiveTask,
      candidateStartOffset: offsetMinutes,
      targetDate,
      dayOptions,
      existingBlocks: scheduled.blocks,
    });

    if (
      !options?.forceConflict &&
      (evaluation.overlappingBlocks.length > 0 ||
        evaluation.passesDeadline ||
        evaluation.wallClockInvalidOrShifted ||
        evaluation.crossesDayEnd)
    ) {
      setPendingConfig({
        task,
        offsetMinutes,
        estimateOverride: estimateMinutes,
        confirmUncommitted: false,
        confirmConflict: {
          overlappingTitles: evaluation.overlappingBlocks.map(
            (b) => `${b.task.title} (${b.startTimeLabel}–${b.endTimeLabel})`,
          ),
          passesDeadline: evaluation.passesDeadline,
          wallClockShifted: evaluation.wallClockInvalidOrShifted,
          crossesDayEnd: evaluation.crossesDayEnd,
        },
      });
      return;
    }

    setIsSavingTime(true);
    try {
      const updated = await onUpdateTask(task, {
        plannedStart: evaluation.isoStart,
        ...(task.plannedDurationMinutes !== estimateMinutes
          ? { plannedDurationMinutes: estimateMinutes }
          : {}),
        ...(isUncommitted ? { productiveDate: targetDate } : {}),
      });
      setUndoEntry({
        task: updated,
        prevStart: task.plannedStart ?? null,
        prevDate: task.productiveDate ?? null,
        label: `Scheduled "${task.title}" at ${evaluation.startClock}`,
      });
      setPendingConfig(null);
    } catch (err) {
      setScheduleError(
        err instanceof Error
          ? err.message
          : "Could not save schedule time. Your previous placement is unchanged.",
      );
    } finally {
      setIsSavingTime(false);
    }
  };

  const openSetTimeModal = (task: Task, suggestedOffset?: number) => {
    setScheduleError(null);
    const existingOffset = resolvePlannedStartOffset(
      task.plannedStart,
      targetDate,
      dayOptions,
    );
    const fallbackOffset =
      clockStringToOffset("09:00", dayOptions.boundary) ?? 9 * 60;
    const offsetMinutes =
      suggestedOffset ?? existingOffset ?? fallbackOffset;
    const initialEst =
      task.plannedDurationMinutes != null && task.plannedDurationMinutes > 0
        ? task.plannedDurationMinutes
        : null;

    setPendingConfig({
      task,
      offsetMinutes,
      estimateOverride: initialEst,
      confirmUncommitted: false,
      confirmConflict: null,
    });
  };

  const handleGridDrop = (clientY: number, taskId: string) => {
    const inner = gridInnerRef.current;
    const task = openOrderedTasks.find((t) => t.id === taskId);
    setDraggingTaskId(null);
    setHoverOffsetMinutes(null);
    if (!inner || !task) return;

    const rect = inner.getBoundingClientRect();
    const relY = Math.max(0, Math.min(rect.height - 1, clientY - rect.top));
    const snapped = snapOffsetMinutes((relY / HOUR_HEIGHT) * 60);

    if (
      task.plannedDurationMinutes == null ||
      task.plannedDurationMinutes <= 0
    ) {
      openSetTimeModal(task, snapped);
      return;
    }

    void commitTimePlacement(task, snapped, task.plannedDurationMinutes);
  };

  const handleMoveToTomorrow = async (task: Task) => {
    const tomorrowKey = resolveRescheduleDate("tomorrow", targetDate);
    if (!tomorrowKey) return;
    setScheduleError(null);
    try {
      await onUpdateTask(task, {
        productiveDate: tomorrowKey,
        plannedStart: null, // clear obsolete clock time on day move; preserve dueAt
      });
      setShowTomorrowPicker(false);
    } catch (err) {
      setScheduleError(
        err instanceof Error ? err.message : "Could not move task to tomorrow.",
      );
    }
  };

  const handleUndo = async () => {
    if (!undoEntry) return;
    const { task, prevStart, prevDate } = undoEntry;
    setScheduleError(null);
    try {
      if (prevStart) {
        const prevOffset = resolvePlannedStartOffset(
          prevStart,
          prevDate ?? targetDate,
          dayOptions,
        );
        if (prevOffset != null) {
          const check = evaluatePlacement({
            task,
            candidateStartOffset: prevOffset,
            targetDate: prevDate ?? targetDate,
            dayOptions,
            existingBlocks: scheduled.blocks,
          });
          if (check.overlappingBlocks.length > 0) {
            setScheduleError(
              `Undo paused: slot ${check.startClock} now overlaps "${check.overlappingBlocks[0].task.title}". Use Set time to choose a slot.`,
            );
            setUndoEntry(null);
            return;
          }
        }
      }
      await onUpdateTask(task, {
        plannedStart: prevStart,
        productiveDate: prevDate,
      });
      setUndoEntry(null);
    } catch (err) {
      setScheduleError(
        err instanceof Error ? err.message : "Could not undo move.",
      );
    }
  };

  const renderGroup = (
    key: string,
    title: string,
    colorRole: keyof typeof GOAL_PALETTE_CLASSES,
    openMins: number,
    tasks: Task[],
  ) => {
    const palette = GOAL_PALETTE_CLASSES[colorRole];
    return (
      <section key={key} className="space-y-1">
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-tasks-divider">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`h-2 w-2 rounded-full shrink-0 ${palette.dot}`} aria-hidden="true" />
            <h3 className="text-[15px] leading-[22px] font-semibold text-tasks-text truncate">
              {title}
            </h3>
          </div>
          {openMins > 0 && (
            <span className="text-[13px] tabular-nums text-tasks-muted shrink-0">
              {formatMinutesCompact(openMins)}
            </span>
          )}
        </div>

        {tasks.length === 0 ? (
          <p className="py-2 text-[13px] text-tasks-muted">No open tasks for this goal.</p>
        ) : (
          <div className="divide-y divide-tasks-divider">
            {tasks.map((task) => (
              <ScheduleLeftTaskRow
                key={task.id}
                task={task}
                targetDate={targetDate}
                dayOptions={dayOptions}
                isStaleTime={scheduled.staleOrOtherDayTaskIds.has(task.id)}
                onToggleDone={onToggleDone}
                onOpenTask={onOpenTask}
                onDragStart={() => setDraggingTaskId(task.id)}
                onDragEnd={() => {
                  setDraggingTaskId(null);
                  setHoverOffsetMinutes(null);
                }}
                onOpenSetTime={() => openSetTimeModal(task)}
                onRemoveTime={() =>
                  void onUpdateTask(task, { plannedStart: null })
                }
                onMoveTomorrow={() => void handleMoveToTomorrow(task)}
                onOpenDatePicker={onOpenDatePicker}
              />
            ))}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="space-y-4">
      {(scheduleError || undoEntry) && (
        <div
          role={scheduleError ? "alert" : "status"}
          className={`rounded-[8px] border px-3.5 py-2.5 text-[13px] flex flex-wrap items-center justify-between gap-2 ${
            scheduleError
              ? "border-tasks-late/35 bg-tasks-late/10 text-tasks-late"
              : "border-tasks-edge bg-tasks-card text-tasks-text"
          }`}
        >
          <span>{scheduleError ?? undoEntry?.label}</span>
          <div className="flex items-center gap-2">
            {undoEntry && !scheduleError && (
              <button
                type="button"
                onClick={() => void handleUndo()}
                className="inline-flex items-center gap-1 font-medium text-tasks-accent hover:underline cursor-pointer"
              >
                <RotateCcw size={13} aria-hidden="true" />
                <span>Undo</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setScheduleError(null);
                setUndoEntry(null);
              }}
              aria-label="Dismiss message"
              className="text-tasks-muted hover:text-tasks-text cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 min-[900px]:grid-cols-[minmax(0,48fr)_minmax(0,52fr)] gap-8 items-start">
        {/* LEFT COLUMN (48%): Today's tasks */}
        <div className="space-y-5 min-w-0">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[18px] leading-[24px] font-semibold text-tasks-text">
                Today&apos;s tasks
              </h2>
              <p className="mt-1 text-[13px] leading-[18px] text-tasks-muted">
                Drag a task to a time or choose Set time from its row.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsAddingTask((v) => !v)}
              aria-label="Add task for today"
              className="h-9 w-9 inline-flex items-center justify-center rounded-[8px] text-tasks-accent hover:bg-tasks-selected/60 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
            >
              <Plus size={18} aria-hidden="true" />
            </button>
          </div>

          {isAddingTask && (
            <TodayInlineComposer
              variant="inline"
              targetDate={targetDate}
              dayOptions={dayOptions}
              goals={goals}
              autoFocus
              onCreateTask={async (input) => {
                await onCreateTask(input);
                setIsAddingTask(false);
              }}
              onCancel={() => setIsAddingTask(false)}
            />
          )}

          <div className="space-y-6">
            {worklist.goalGroups.map((g) =>
              renderGroup(g.goal.id, g.goal.title, g.colorRole, g.openEstimatedMinutes, g.tasks),
            )}
            {worklist.continuingGoalGroups.map((g) =>
              renderGroup(g.goalId, g.goalTitle, g.colorRole, g.openEstimatedMinutes, g.tasks),
            )}
            {worklist.otherTasks.length > 0 &&
              renderGroup(
                "other-tasks",
                "Other tasks",
                "teal",
                worklist.otherEstimatedMinutes,
                worklist.otherTasks,
              )}
            {worklist.contextOnlyItems.length > 0 &&
              renderGroup(
                "due-or-focus",
                "Due today or in focus",
                "other",
                0,
                worklist.contextOnlyItems.map((i) => i.task),
              )}
          </div>

          {/* Move to tomorrow target */}
          {openOrderedTasks.length > 0 && (
            <div className="pt-2 space-y-2">
              <button
                type="button"
                onClick={() => setShowTomorrowPicker((v) => !v)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropTomorrowActive(true);
                }}
                onDragLeave={() => setDropTomorrowActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDropTomorrowActive(false);
                  const id = e.dataTransfer.getData("text/plain") || draggingTaskId;
                  const task = openOrderedTasks.find((t) => t.id === id);
                  if (task) void handleMoveToTomorrow(task);
                }}
                className={`w-full rounded-[10px] border px-4 py-3 flex items-center justify-between text-[14px] font-medium transition-colors duration-150 cursor-pointer ${
                  dropTomorrowActive
                    ? "border-tasks-accent bg-tasks-selected text-tasks-accent"
                    : "border-tasks-edge bg-tasks-card/40 text-tasks-text hover:border-tasks-accent"
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Calendar size={16} className="text-tasks-muted" aria-hidden="true" />
                  <span>Move to tomorrow</span>
                </span>
                <ArrowRight size={15} className="text-tasks-muted" aria-hidden="true" />
              </button>

              {showTomorrowPicker && (
                <div className="rounded-[10px] border border-tasks-edge bg-tasks-card p-3 space-y-2">
                  <p className="text-[12.5px] text-tasks-muted">
                    Choose a task to move to tomorrow (preserves any deadline):
                  </p>
                  <div className="divide-y divide-tasks-divider max-h-48 overflow-y-auto">
                    {openOrderedTasks.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => void handleMoveToTomorrow(t)}
                        className="w-full py-2 px-1 text-left text-[13.5px] text-tasks-text hover:text-tasks-accent flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="truncate">{t.title}</span>
                        <span className="text-[12px] text-tasks-accent shrink-0">Move →</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN (52%): Day schedule */}
        <div className="space-y-4 min-w-0 min-[900px]:border-l min-[900px]:border-tasks-divider min-[900px]:pl-7">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-[18px] leading-[24px] font-semibold text-tasks-text">
              Day schedule
            </h2>
            <span className="text-[13px] text-tasks-muted shrink-0">{tzLabel}</span>
          </div>

          {/* Mobile (< 900px) chronological agenda */}
          <div className="min-[900px]:hidden space-y-2">
            {scheduled.blocks.length === 0 ? (
              <p className="text-[13.5px] text-tasks-muted py-4 border-y border-tasks-divider">
                No tasks scheduled here yet. Choose Set time on any task above.
              </p>
            ) : (
              <div className="space-y-2">
                {scheduled.blocks.map((block) => {
                  const palette = GOAL_PALETTE_CLASSES[block.colorRole];
                  return (
                    <button
                      key={block.task.id}
                      type="button"
                      onClick={() => openSetTimeModal(block.task, block.startMinuteOffset)}
                      className={`w-full text-left rounded-[8px] px-3.5 py-2.5 flex items-center justify-between gap-3 border-l-[3px] ${palette.blockBg} border-l-current cursor-pointer`}
                    >
                      <div className="min-w-0">
                        <p className={`text-[14px] font-medium truncate ${palette.blockInk}`}>
                          {block.task.title}
                        </p>
                        {block.conflictTaskIds.length > 0 && (
                          <p className="text-[11.5px] text-tasks-late">Overlaps another block</p>
                        )}
                      </div>
                      <span className={`text-[12.5px] font-medium tabular-nums shrink-0 ${palette.blockInk}`}>
                        {block.startTimeLabel} – {block.endTimeLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Desktop (>= 900px) 24-hour day grid */}
          <div
            ref={gridScrollRef}
            className="hidden min-[900px]:block max-h-[640px] overflow-y-auto pr-1"
          >
            <div
              ref={gridInnerRef}
              onDragOver={(e) => {
                e.preventDefault();
                const inner = gridInnerRef.current;
                if (!inner) return;
                const rect = inner.getBoundingClientRect();
                const relY = Math.max(0, Math.min(rect.height - 1, e.clientY - rect.top));
                setHoverOffsetMinutes(snapOffsetMinutes((relY / HOUR_HEIGHT) * 60));
              }}
              onDragLeave={() => setHoverOffsetMinutes(null)}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData("text/plain") || draggingTaskId;
                if (id) handleGridDrop(e.clientY, id);
              }}
              style={{ height: `${24 * HOUR_HEIGHT}px` }}
              className="relative select-none"
            >
              {/* Hourly lines */}
              {hourRows.map((hr) => (
                <div
                  key={hr.hourIndex}
                  style={{ top: `${hr.hourIndex * HOUR_HEIGHT}px`, height: `${HOUR_HEIGHT}px` }}
                  title="No tasks scheduled here"
                  aria-label={`${hr.label}: No tasks scheduled here`}
                  className="group/hour absolute inset-x-0 flex items-start"
                >
                  <span
                    className={`w-12 text-[12px] font-normal tabular-nums text-tasks-muted shrink-0 ${
                      hr.hourIndex === 0 ? "mt-0.5" : "-mt-2"
                    }`}
                  >
                    {hr.label}
                  </span>
                  <div className="flex-1 h-full border-t border-tasks-divider relative">
                    <span className="opacity-0 group-hover/hour:opacity-100 transition-opacity duration-150 pointer-events-none absolute left-2 top-1 text-[11px] text-tasks-muted">
                      No tasks scheduled here
                    </span>
                  </div>
                </div>
              ))}

              {/* Drag preview ghost */}
              {hoverOffsetMinutes !== null && draggingTask && (
                <div
                  style={{
                    top: `${(hoverOffsetMinutes / 60) * HOUR_HEIGHT}px`,
                    height: `${Math.max(
                      24,
                      ((draggingTask.plannedDurationMinutes &&
                      draggingTask.plannedDurationMinutes > 0
                        ? draggingTask.plannedDurationMinutes
                        : 30) /
                        60) *
                        HOUR_HEIGHT,
                    )}px`,
                    left: "3.5rem",
                    right: "0.25rem",
                  }}
                  className="absolute z-20 pointer-events-none rounded-[8px] border border-dashed border-tasks-accent bg-tasks-selected/85 px-3 py-1 flex items-center justify-between text-[12.5px] font-medium text-tasks-accent"
                >
                  <span className="truncate">{draggingTask.title}</span>
                  <span className="tabular-nums shrink-0 ml-2">
                    {formatOffsetClock(hoverOffsetMinutes, dayOptions.boundary)} –{" "}
                    {formatOffsetClock(
                      hoverOffsetMinutes +
                        (draggingTask.plannedDurationMinutes &&
                        draggingTask.plannedDurationMinutes > 0
                          ? draggingTask.plannedDurationMinutes
                          : 30),
                      dayOptions.boundary,
                    )}
                  </span>
                </div>
              )}

              {/* Scheduled blocks */}
              {scheduled.blocks.map((block) => {
                const palette = GOAL_PALETTE_CLASSES[block.colorRole];
                const exactHeight = (block.durationMinutes / 60) * HOUR_HEIGHT;
                const isCompact = exactHeight < 38;
                const hasConflict = block.conflictTaskIds.length > 0;
                const conflictIndex = hasConflict
                  ? Math.min(
                      1,
                      block.conflictTaskIds.filter((id) => id < block.task.id).length,
                    )
                  : 0;

                return (
                  <button
                    key={block.task.id}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", block.task.id);
                      e.dataTransfer.effectAllowed = "move";
                      setDraggingTaskId(block.task.id);
                    }}
                    onDragEnd={() => {
                      setDraggingTaskId(null);
                      setHoverOffsetMinutes(null);
                    }}
                    onClick={() => openSetTimeModal(block.task, block.startMinuteOffset)}
                    title={`${block.task.title} · ${block.startTimeLabel} – ${block.endTimeLabel}${
                      hasConflict ? " (Overlaps another scheduled block)" : ""
                    }${block.passesDeadline ? " (Ends after deadline)" : ""}`}
                    style={{
                      top: `${(block.startMinuteOffset / 60) * HOUR_HEIGHT}px`,
                      height: `${Math.max(15, exactHeight)}px`,
                      left: hasConflict ? `calc(3.5rem + ${conflictIndex * 46}%)` : "3.5rem",
                      right: hasConflict && conflictIndex === 0 ? "48%" : "0.25rem",
                    }}
                    className={`absolute z-10 overflow-hidden rounded-[8px] text-left flex cursor-pointer transition-opacity duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent ${palette.blockBg}`}
                  >
                    <span className={`w-[3px] shrink-0 self-stretch ${palette.blockBar}`} />
                    <span
                      className={`flex-1 min-w-0 px-3 flex ${
                        isCompact
                          ? "items-center justify-between gap-2 py-0.5"
                          : "items-start justify-between gap-3 py-2"
                      }`}
                    >
                      <span
                        className={`text-[13.5px] leading-[18px] font-medium truncate ${palette.blockInk}`}
                      >
                        {block.task.title}
                      </span>
                      <span
                        className={`text-[12px] leading-[18px] font-medium tabular-nums shrink-0 ${palette.blockInk}`}
                      >
                        {block.startTimeLabel} – {block.endTimeLabel}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Time Picker / Confirmation Dialog */}
      {pendingConfig && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Schedule time for ${pendingConfig.task.title}`}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !isSavingTime) {
              setPendingConfig(null);
            }
          }}
        >
          <div className="w-full max-w-md rounded-[12px] border border-tasks-edge bg-tasks-card p-5 shadow-2xl space-y-4 text-tasks-text">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[12px] font-medium text-tasks-muted">
                  Schedule block
                </p>
                <h3 className="text-[16px] font-semibold text-tasks-text truncate">
                  {pendingConfig.task.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingConfig(null)}
                aria-label="Close time picker"
                className="h-8 w-8 inline-flex items-center justify-center rounded-[8px] text-tasks-muted hover:text-tasks-text cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {pendingConfig.confirmUncommitted && (
              <div className="rounded-[8px] border border-tasks-accent/35 bg-tasks-selected/60 p-3 text-[13px] space-y-1.5">
                <p className="font-medium text-tasks-text">
                  Add to today&apos;s plan before scheduling?
                </p>
                <p className="text-[12.5px] text-tasks-muted">
                  This task is not yet committed to {targetDate}. Placing it on today&apos;s timeline updates its planned date to Today while preserving any deadline.
                </p>
              </div>
            )}

            {pendingConfig.confirmConflict && (
              <div
                role="alert"
                className="rounded-[8px] border border-tasks-late/40 bg-tasks-late/10 p-3 text-[12.5px] text-tasks-late space-y-1"
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle size={14} aria-hidden="true" />
                  <span>Schedule conflict detected</span>
                </div>
                {pendingConfig.confirmConflict.overlappingTitles.length > 0 && (
                  <p>
                    Overlaps with:{" "}
                    {pendingConfig.confirmConflict.overlappingTitles.join(", ")}
                  </p>
                )}
                {pendingConfig.confirmConflict.passesDeadline && (
                  <p>This block ends after the task&apos;s deadline.</p>
                )}
                {pendingConfig.confirmConflict.crossesDayEnd && (
                  <p>This block extends past the end of the productive day.</p>
                )}
                {pendingConfig.confirmConflict.wallClockShifted && (
                  <p>Local wall clock shifts across a timezone transition.</p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="schedule-start-select"
                  className="text-[12.5px] font-medium text-tasks-muted block"
                >
                  Start time ({tzLabel})
                </label>
                <select
                  id="schedule-start-select"
                  value={pendingConfig.offsetMinutes}
                  onChange={(e) =>
                    setPendingConfig((prev) =>
                      prev
                        ? {
                            ...prev,
                            offsetMinutes: Number.parseInt(e.target.value, 10),
                            confirmConflict: null,
                          }
                        : null,
                    )
                  }
                  className="w-full h-9 px-2.5 rounded-[8px] border border-tasks-edge bg-tasks-sidebar text-[13.5px] text-tasks-text tabular-nums outline-none focus:border-tasks-accent"
                >
                  {quarterOptions.map((o) => (
                    <option key={o.offset} value={o.offset}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <span className="text-[12.5px] font-medium text-tasks-muted block">
                  Task estimate
                </span>
                <PlannedFocusPicker
                  value={pendingConfig.estimateOverride}
                  onChange={(mins) =>
                    setPendingConfig((prev) =>
                      prev
                        ? {
                            ...prev,
                            estimateOverride: mins,
                            confirmConflict: null,
                          }
                        : null,
                    )
                  }
                  variant="tasks"
                />
              </div>
            </div>

            {pendingConfig.estimateOverride != null &&
              pendingConfig.estimateOverride > 0 && (
                <p className="text-[13px] text-tasks-muted tabular-nums">
                  Proposed slot:{" "}
                  <span className="font-medium text-tasks-text">
                    {formatOffsetClock(
                      pendingConfig.offsetMinutes,
                      dayOptions.boundary,
                    )}{" "}
                    –{" "}
                    {formatOffsetClock(
                      pendingConfig.offsetMinutes + pendingConfig.estimateOverride,
                      dayOptions.boundary,
                    )}
                  </span>
                </p>
              )}

            {(!pendingConfig.estimateOverride ||
              pendingConfig.estimateOverride <= 0) && (
              <p className="text-[12.5px] text-tasks-late">
                Choose a positive estimate before placing this block on the timeline.
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-tasks-divider">
              <div>
                {pendingConfig.task.plannedStart && (
                  <button
                    type="button"
                    disabled={isSavingTime}
                    onClick={async () => {
                      setIsSavingTime(true);
                      try {
                        await onUpdateTask(pendingConfig.task, {
                          plannedStart: null,
                        });
                        setPendingConfig(null);
                      } finally {
                        setIsSavingTime(false);
                      }
                    }}
                    className="h-9 px-3 rounded-[8px] text-[13px] text-tasks-late hover:bg-tasks-late/10 cursor-pointer"
                  >
                    Remove time
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPendingConfig(null)}
                  disabled={isSavingTime}
                  className="h-9 px-3.5 rounded-[8px] text-[13px] font-medium text-tasks-muted hover:text-tasks-text cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    isSavingTime ||
                    !pendingConfig.estimateOverride ||
                    pendingConfig.estimateOverride <= 0
                  }
                  onClick={() => {
                    if (
                      !pendingConfig.estimateOverride ||
                      pendingConfig.estimateOverride <= 0
                    ) {
                      return;
                    }
                    void commitTimePlacement(
                      pendingConfig.task,
                      pendingConfig.offsetMinutes,
                      pendingConfig.estimateOverride,
                      {
                        acceptScheduleToday: Boolean(
                          pendingConfig.confirmUncommitted,
                        ),
                        forceConflict: Boolean(pendingConfig.confirmConflict),
                      },
                    );
                  }}
                  className="h-9 px-4 rounded-[8px] bg-tasks-btn text-tasks-btn-text text-[13.5px] font-semibold hover:opacity-90 disabled:opacity-45 cursor-pointer"
                >
                  {pendingConfig.confirmConflict
                    ? "Place anyway"
                    : pendingConfig.confirmUncommitted
                    ? "Schedule for today"
                    : "Save time"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ScheduleLeftTaskRow({
  task,
  targetDate,
  dayOptions,
  isStaleTime,
  onToggleDone,
  onOpenTask,
  onDragStart,
  onDragEnd,
  onOpenSetTime,
  onRemoveTime,
  onMoveTomorrow,
  onOpenDatePicker,
}: {
  task: Task;
  targetDate: string;
  dayOptions: Required<ProductiveDayOptions>;
  isStaleTime: boolean;
  onToggleDone: (task: Task) => void;
  onOpenTask: (task: Task) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onOpenSetTime: () => void;
  onRemoveTime: () => void;
  onMoveTomorrow: () => void;
  onOpenDatePicker: (task: Task) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const isDone = task.status === "done";

  const placedOffset = resolvePlannedStartOffset(
    task.plannedStart,
    targetDate,
    dayOptions,
  );
  const placedClock =
    placedOffset != null
      ? formatOffsetClock(placedOffset, dayOptions.boundary)
      : null;

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", task.id);
        e.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      className="group flex items-center gap-2 min-h-[52px] py-2 hover:bg-tasks-card-hover/40 -mx-2 px-2 rounded-[8px] transition-colors duration-150"
    >
      <span
        aria-hidden="true"
        className="text-tasks-muted/70 group-hover:text-tasks-muted cursor-grab active:cursor-grabbing shrink-0"
      >
        <GripVertical size={15} />
      </span>

      <button
        type="button"
        onClick={() => onToggleDone(task)}
        aria-label={isDone ? `Reopen "${task.title}"` : `Mark "${task.title}" complete`}
        className="min-w-[36px] min-h-[36px] flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent rounded-[6px]"
      >
        <span
          className={`h-[18px] w-[18px] rounded-[5px] border-[1.5px] flex items-center justify-center ${
            isDone
              ? "bg-tasks-done border-tasks-done text-white"
              : "border-tasks-checkbox"
          }`}
        >
          {isDone && <Check size={12} strokeWidth={2.5} aria-hidden="true" />}
        </span>
      </button>

      <button
        type="button"
        onClick={() => onOpenTask(task)}
        className="flex-1 min-w-0 text-left text-[14.5px] leading-[21px] font-medium text-tasks-text break-words cursor-pointer"
      >
        {task.title}
      </button>

      <div className="flex items-center gap-3 shrink-0">
        {task.plannedDurationMinutes != null &&
          task.plannedDurationMinutes > 0 && (
            <span className="text-[13px] tabular-nums text-tasks-muted">
              {formatPlannedDuration(task.plannedDurationMinutes)}
            </span>
          )}

        {placedClock ? (
          <button
            type="button"
            onClick={onOpenSetTime}
            className="text-[13px] font-medium tabular-nums text-tasks-text hover:text-tasks-accent px-1.5 py-1 rounded-[6px] cursor-pointer"
          >
            {placedClock}
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenSetTime}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-tasks-accent hover:underline px-1.5 py-1 rounded-[6px] cursor-pointer"
          >
            <CalendarClock size={14} aria-hidden="true" />
            <span>{isStaleTime ? "Update time" : "Set time"}</span>
          </button>
        )}

        <button
          ref={menuBtnRef}
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label={`Schedule actions for ${task.title}`}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          className="h-8 w-8 inline-flex items-center justify-center rounded-[8px] text-tasks-muted hover:text-tasks-text hover:bg-tasks-card-hover/50 cursor-pointer"
        >
          <MoreHorizontal size={15} aria-hidden="true" />
        </button>
      </div>

      <FloatingMenu
        open={menuOpen}
        anchorRef={menuBtnRef}
        onClose={() => setMenuOpen(false)}
        align="right"
      >
        <div role="menu" aria-label={`Schedule menu for ${task.title}`} className="min-w-[180px] py-1 text-[13px] text-tasks-text">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              onOpenSetTime();
            }}
            className="w-full px-3 py-2 text-left hover:bg-tasks-card-hover flex items-center gap-2 cursor-pointer text-tasks-accent"
          >
            <CalendarClock size={14} aria-hidden="true" />
            <span>Set time</span>
          </button>

          {task.plannedStart && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onRemoveTime();
              }}
              className="w-full px-3 py-2 text-left hover:bg-tasks-card-hover flex items-center gap-2 cursor-pointer"
            >
              <X size={14} aria-hidden="true" />
              <span>Remove time</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              onMoveTomorrow();
            }}
            className="w-full px-3 py-2 text-left hover:bg-tasks-card-hover flex items-center gap-2 cursor-pointer"
          >
            <Calendar size={14} aria-hidden="true" />
            <span>Move to tomorrow</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              onOpenDatePicker(task);
            }}
            className="w-full px-3 py-2 text-left hover:bg-tasks-card-hover flex items-center gap-2 cursor-pointer"
          >
            <Calendar size={14} aria-hidden="true" />
            <span>Choose date...</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              onOpenTask(task);
            }}
            className="w-full px-3 py-2 text-left hover:bg-tasks-card-hover flex items-center gap-2 cursor-pointer"
          >
            <span>Open task details</span>
          </button>
        </div>
      </FloatingMenu>
    </div>
  );
}
