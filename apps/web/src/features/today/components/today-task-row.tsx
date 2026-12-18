"use client";

import { useRef, useState } from "react";
import {
  BarChart2,
  Calendar,
  CalendarClock,
  Check,
  Flag,
  MoreHorizontal,
  Pencil,
  Play,
  RotateCcw,
  Trash2,
} from "lucide-react";
import type { ProductiveDayOptions, Task } from "@repo/types";
import {
  FloatingMenu,
  PlannedFocusPicker,
  formatPlannedDuration,
  resolveRescheduleDate,
} from "@features/tasks";
import type { ActiveFocusStatus } from "@features/sessions";
import type { ContextOnlyReason, GoalColorRole } from "../lib/today-plan";
import { GOAL_PALETTE_CLASSES } from "../lib/today-theme";

export interface TodayTaskRowProps {
  task: Task;
  targetDate: string;
  dayOptions: Required<ProductiveDayOptions>;
  focusStatus: ActiveFocusStatus;
  isFocusingThisTask: boolean;
  isSuggested?: boolean;
  contextReason?: ContextOnlyReason;
  goalColorRole?: GoalColorRole;
  showGoalMeta?: boolean;
  isToggling?: boolean;
  onToggleDone: (task: Task) => void;
  onOpenTask: (task: Task) => void;
  onStartFocus: (task: Task) => void;
  onSetDuration?: (task: Task, minutes: number | null) => void;
  onScheduleTime?: (task: Task) => void;
  onReschedule: (task: Task, dateKey: string | null) => void;
  onOpenDatePicker: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
}

export function TodayTaskRow({
  task,
  targetDate,
  focusStatus,
  isFocusingThisTask,
  isSuggested = false,
  contextReason,
  goalColorRole,
  showGoalMeta = false,
  isToggling = false,
  onToggleDone,
  onOpenTask,
  onStartFocus,
  onSetDuration,
  onScheduleTime,
  onReschedule,
  onOpenDatePicker,
  onDeleteTask,
}: TodayTaskRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);

  const isDone = task.status === "done";
  const hasHighFlag = !isDone && task.priority === "high";
  const estimateText =
    task.plannedDurationMinutes != null && task.plannedDurationMinutes > 0
      ? formatPlannedDuration(task.plannedDurationMinutes)
      : null;
  const tomorrowKey = resolveRescheduleDate("tomorrow", targetDate);
  const palette = goalColorRole ? GOAL_PALETTE_CLASSES[goalColorRole] : null;

  return (
    <div
      data-task-id={task.id}
      className={`group relative flex items-center gap-2 min-h-[54px] py-2 transition-colors duration-150 ${
        isFocusingThisTask
          ? "bg-tasks-today rounded-[8px] -mx-3 px-3 border-b border-transparent"
          : isSuggested
          ? "bg-tasks-today/65 rounded-[8px] -mx-3 px-3 border-b border-tasks-divider hover:bg-tasks-today"
          : "border-b border-tasks-divider hover:bg-tasks-card-hover/40 -mx-2 px-2 rounded-[8px]"
      }`}
    >
      {/* 44px minimum hit area checkbox preserving crisp 18px box */}
      <button
        type="button"
        onClick={() => onToggleDone(task)}
        disabled={isToggling}
        aria-label={isDone ? `Reopen "${task.title}"` : `Mark "${task.title}" complete`}
        aria-pressed={isDone}
        className="min-w-[44px] min-h-[44px] -ml-2.5 flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent rounded-[8px]"
      >
        <span
          className={`h-[18px] w-[18px] rounded-[5px] border-[1.5px] flex items-center justify-center transition-colors duration-150 ${
            isDone
              ? "bg-tasks-done border-tasks-done text-white dark:text-[#1C1D21]"
              : "border-tasks-checkbox bg-transparent group-hover:border-tasks-accent"
          }`}
        >
          {isDone && <Check size={12} strokeWidth={2.5} aria-hidden="true" />}
        </span>
      </button>

      {/* Title + optional context tags (never auto-starts a timer) */}
      <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <button
          type="button"
          onClick={() => onOpenTask(task)}
          className={`text-left text-[15px] leading-[22px] font-medium break-words cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent ${
            isDone ? "line-through text-tasks-muted" : "text-tasks-text"
          }`}
        >
          {task.title}
        </button>

        {contextReason === "due-today" && (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-[6px] border border-tasks-edge text-[11.5px] font-medium text-tasks-late bg-tasks-late/10">
            Due today
          </span>
        )}
        {contextReason === "in-focus" && (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-[6px] border border-tasks-edge text-[11.5px] font-medium text-tasks-accent bg-tasks-selected">
            In focus
          </span>
        )}
        {showGoalMeta && task.goalTitle && (
          <span className="inline-flex items-center gap-1.5 text-[12px] text-tasks-muted truncate max-w-[200px]">
            {palette && (
              <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${palette.dot}`} aria-hidden="true" />
            )}
            <span className="truncate">{task.goalTitle}</span>
          </span>
        )}
      </div>

      {/* Right metadata & actions */}
      <div className="flex items-center gap-3 shrink-0">
        {hasHighFlag && (
          <Flag
            size={15}
            aria-label="High priority"
            className="text-tasks-late shrink-0"
          />
        )}

        {onSetDuration && !isDone ? (
          <div
            className={
              estimateText
                ? "shrink-0"
                : "shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity"
            }
          >
            <PlannedFocusPicker
              variant="tasks"
              value={task.plannedDurationMinutes ?? null}
              onChange={(mins) => onSetDuration(task, mins)}
            />
          </div>
        ) : (
          estimateText && (
            <span className="text-[13px] leading-[18px] font-medium tabular-nums text-tasks-muted">
              {estimateText}
            </span>
          )
        )}

        {isFocusingThisTask ? (
          <span className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[8px] text-[13px] font-medium text-tasks-accent bg-tasks-selected/80">
            <BarChart2 size={14} aria-hidden="true" />
            <span>Focusing</span>
          </span>
        ) : !isDone && focusStatus === "idle" ? (
          <button
            type="button"
            onClick={() => onStartFocus(task)}
            aria-label={`Start focus on ${task.title}`}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[8px] text-[13px] font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent ${
              isSuggested
                ? "bg-tasks-selected text-tasks-accent border border-tasks-accent/25 hover:bg-tasks-selected"
                : "text-tasks-muted hover:text-tasks-accent hover:bg-tasks-selected/70 group-hover:text-tasks-text"
            }`}
          >
            <Play size={13} aria-hidden="true" />
            <span className={isSuggested ? "inline" : "hidden sm:group-hover:inline sm:group-focus-within:inline"}>
              Focus
            </span>
          </button>
        ) : null}

        <button
          ref={menuBtnRef}
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label={`More actions for ${task.title}`}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          className="h-9 w-9 inline-flex items-center justify-center rounded-[8px] text-tasks-muted hover:text-tasks-text hover:bg-tasks-card-hover/60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
        >
          <MoreHorizontal size={16} aria-hidden="true" />
        </button>
      </div>

      <FloatingMenu
        open={menuOpen}
        anchorRef={menuBtnRef}
        onClose={() => setMenuOpen(false)}
        align="right"
      >
        <div
          role="menu"
          aria-label={`Actions for ${task.title}`}
          className="min-w-[200px] py-1.5 text-[13px] text-tasks-text"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              onOpenTask(task);
            }}
            className="w-full px-3 py-2 text-left hover:bg-tasks-card-hover flex items-center gap-2 cursor-pointer"
          >
            <Pencil size={14} aria-hidden="true" />
            <span>Edit task</span>
          </button>

          {!isDone && focusStatus === "idle" && !isFocusingThisTask && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onStartFocus(task);
              }}
              className="w-full px-3 py-2 text-left hover:bg-tasks-card-hover flex items-center gap-2 cursor-pointer text-tasks-accent"
            >
              <Play size={14} aria-hidden="true" />
              <span>Start focus</span>
            </button>
          )}

          {!isDone && onScheduleTime && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onScheduleTime(task);
              }}
              className="w-full px-3 py-2 text-left hover:bg-tasks-card-hover flex items-center gap-2 cursor-pointer"
            >
              <CalendarClock size={14} aria-hidden="true" />
              <span>Set time in schedule</span>
            </button>
          )}

          {task.productiveDate !== targetDate && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onReschedule(task, targetDate);
              }}
              className="w-full px-3 py-2 text-left hover:bg-tasks-card-hover flex items-center gap-2 cursor-pointer"
            >
              <Calendar size={14} aria-hidden="true" />
              <span>Schedule for today</span>
            </button>
          )}

          {tomorrowKey && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onReschedule(task, tomorrowKey);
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
              onOpenDatePicker(task);
            }}
            className="w-full px-3 py-2 text-left hover:bg-tasks-card-hover flex items-center gap-2 cursor-pointer"
          >
            <Calendar size={14} aria-hidden="true" />
            <span>Choose date...</span>
          </button>

          {task.productiveDate != null && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onReschedule(task, null);
              }}
              className="w-full px-3 py-2 text-left hover:bg-tasks-card-hover flex items-center gap-2 cursor-pointer text-tasks-muted"
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>Move to backlog</span>
            </button>
          )}

          <div className="my-1 border-t border-tasks-divider" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              onDeleteTask(task);
            }}
            className="w-full px-3 py-2 text-left hover:bg-tasks-late/10 text-tasks-late flex items-center gap-2 cursor-pointer"
          >
            <Trash2 size={14} aria-hidden="true" />
            <span>Delete task</span>
          </button>
        </div>
      </FloatingMenu>
    </div>
  );
}
