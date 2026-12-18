"use client";

import React, { useRef, useState } from "react";
import {
  Calendar as CalendarIcon,
  Check,
  Clock,
  Flag,
  GripVertical,
  MoreHorizontal,
  Pencil,
  Play,
  Trash2,
} from "lucide-react";
import type { Task, TaskPriority } from "@repo/types";
import {
  BOARD_COLUMNS,
  dueDateKey,
  shortDayLabel,
  type BoardColumnId,
} from "@features/tasks/lib/board";
import { FloatingMenu } from "../floating-menu";
import { formatPlannedDuration } from "../planned-focus-picker";

export interface BoardCardShellProps {
  task: Task;
  targetDate: string;
  columnId: BoardColumnId | string;
  selected?: boolean;
  activeSessionTaskId?: string | null;
  overlay?: boolean;
  isDragging?: boolean;
  dragHandleProps?: Record<string, unknown>;
  onOpen?: (task: Task) => void;
  onToggleDone?: (task: Task) => void;
  onStartFocus?: (task: Task) => void;
  onMoveToColumn?: (task: Task, targetColumn: BoardColumnId) => void;
  onSetPriority?: (task: Task, priority: TaskPriority) => void;
  onSetDuration?: (task: Task, minutes: number | null) => void;
  onDelete?: (task: Task) => void;
}

const QUICK_DURATION_OPTIONS: Array<{ label: string; value: number | null }> = [
  { label: "–", value: null },
  { label: "15m", value: 15 },
  { label: "30m", value: 30 },
  { label: "1h", value: 60 },
  { label: "2h", value: 120 },
];

export function BoardCardShell({
  task,
  targetDate,
  columnId,
  selected = false,
  activeSessionTaskId,
  overlay = false,
  isDragging = false,
  dragHandleProps,
  onOpen,
  onToggleDone,
  onStartFocus,
  onMoveToColumn,
  onSetPriority,
  onSetDuration,
  onDelete,
}: BoardCardShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const isDone = task.status === "done";
  const isActive = activeSessionTaskId === task.id;
  const dueKey = dueDateKey(task.dueAt);
  const scheduleKey = task.productiveDate ?? null;

  const isOverdueDeadline = Boolean(!isDone && dueKey && dueKey < targetDate);
  const isMissedPlannedWork = Boolean(
    !isDone && !dueKey && scheduleKey && scheduleKey < targetDate
  );

  let dateText: string | null = null;
  if (dueKey) {
    if (dueKey !== targetDate || columnId === "overdue") {
      dateText = `Due ${shortDayLabel(dueKey, targetDate).toLowerCase()}`;
      if (dueKey !== targetDate && !shortDayLabel(dueKey, targetDate).match(/Yesterday|Today|Tomorrow/)) {
        dateText = `Due ${new Date(`${dueKey}T12:00:00Z`).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        })}`;
      }
    }
  } else if (isMissedPlannedWork && scheduleKey) {
    const label =
      shortDayLabel(scheduleKey, targetDate) === "Yesterday"
        ? "yesterday"
        : new Date(`${scheduleKey}T12:00:00Z`).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
          });
    dateText = `Planned ${label}`;
  } else if (scheduleKey && scheduleKey > targetDate && columnId === "upcoming") {
    const label = shortDayLabel(scheduleKey, targetDate);
    dateText =
      label === "Tomorrow"
        ? "Tomorrow"
        : new Date(`${scheduleKey}T12:00:00Z`).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
          });
  }

  const timeText =
    task.plannedDurationMinutes != null && task.plannedDurationMinutes > 0
      ? formatPlannedDuration(task.plannedDurationMinutes)
      : (task.actualDurationSeconds ?? 0) > 0
      ? formatPlannedDuration(Math.max(1, Math.round((task.actualDurationSeconds ?? 0) / 60)))
      : null;

  const hasPriority = Boolean(task.priority && task.priority !== "none");
  const hasMetadata = Boolean(dateText || timeText || hasPriority);

  const movableTargets = BOARD_COLUMNS.filter(
    (c) => c.droppable && c.id !== columnId
  );

  const isCardDraggable = Boolean(!overlay && !isDone && dragHandleProps);

  return (
    <div
      {...(isCardDraggable ? dragHandleProps : {})}
      style={{
        boxShadow: overlay ? "var(--shadow-drag)" : "var(--tasks-card-shadow)",
      }}
      className={`group/card relative rounded-[10px] border transition-all duration-150 select-none ${
        isCardDraggable ? "cursor-grab active:cursor-grabbing" : ""
      } ${
        overlay
          ? "border-tasks-accent bg-tasks-card z-50 scale-[1.02] shadow-2xl"
          : isDragging
          ? "opacity-35 border-dashed border-tasks-accent/60 bg-tasks-card"
          : selected || isActive
          ? "border-tasks-accent bg-tasks-selected"
          : "border-tasks-edge bg-tasks-card hover:border-tasks-accent/75 hover:bg-tasks-card-hover hover:shadow-[var(--tasks-card-hover-shadow)]"
      }`}
    >
      <div className="p-3.5 flex items-start gap-2.5 min-w-0">
        {/* Explicit checkbox: completes or reopens cleanly without opening inspector */}
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onToggleDone?.(task);
          }}
          aria-label={isDone ? `Mark "${task.title}" incomplete` : `Mark "${task.title}" complete`}
          className={`mt-0.5 w-4 h-4 rounded-[5px] shrink-0 inline-flex items-center justify-center transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent ${
            isDone
              ? "bg-tasks-done border border-tasks-done text-white"
              : "border-[1.5px] border-tasks-checkbox hover:border-tasks-accent bg-transparent"
          }`}
        >
          {isDone && <Check size={11} strokeWidth={2.75} aria-hidden="true" />}
        </button>

        {/* Card main body */}
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-start justify-between gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => onOpen?.(task)}
              className="min-w-0 flex-1 text-left cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
            >
              <p
                className={`text-[14.5px] leading-[21px] font-medium [overflow-wrap:break-word] ${
                  isDone ? "line-through text-tasks-muted" : "text-tasks-text"
                }`}
              >
                {task.title}
              </p>
            </button>

            {/* Discreet drag handle & Move/Action menu — bottom-right hover/focus overlay so title text is never clipped or squeezed */}
            {!overlay && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className={`flex items-center gap-0.5 shrink-0 transition-opacity duration-150 sm:absolute sm:right-2 sm:bottom-2 sm:z-20 sm:rounded-md sm:border sm:border-tasks-edge sm:bg-tasks-card sm:px-0.5 sm:py-0.5 sm:shadow-sm ${
                  menuOpen
                    ? "opacity-100 pointer-events-auto"
                    : "opacity-100 sm:opacity-0 sm:pointer-events-none sm:group-hover/card:opacity-100 sm:group-hover/card:pointer-events-auto sm:group-focus-within/card:opacity-100 sm:group-focus-within/card:pointer-events-auto"
                }`}
              >
                {dragHandleProps && !isDone && (
                  <span
                    aria-hidden="true"
                    title="Drag card to reschedule"
                    className="p-1 rounded text-tasks-muted/75"
                  >
                    <GripVertical size={14} />
                  </span>
                )}

                {onOpen && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpen(task);
                    }}
                    aria-label={`Edit ${task.title}`}
                    title="Edit task"
                    className="p-1 rounded text-tasks-muted hover:text-tasks-accent hover:bg-tasks-selected/60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
                  >
                    <Pencil size={13} />
                  </button>
                )}

                {!isDone && onStartFocus && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onStartFocus(task);
                    }}
                    aria-label={`Focus on ${task.title}`}
                    title="Start focus"
                    className="p-1 rounded text-tasks-muted hover:text-tasks-accent hover:bg-tasks-selected/60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
                  >
                    <Play size={13} />
                  </button>
                )}

                {(onMoveToColumn || onSetPriority || onSetDuration || onDelete || onOpen) && (
                  <div className="relative">
                    <button
                      ref={menuBtnRef}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen((v) => !v);
                      }}
                      aria-haspopup="menu"
                      aria-expanded={menuOpen}
                      aria-label={`Actions for ${task.title}`}
                      className="p-1 rounded text-tasks-muted hover:text-tasks-accent hover:bg-tasks-selected/60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
                    >
                      <MoreHorizontal size={14} />
                    </button>
                    <FloatingMenu
                      open={menuOpen}
                      anchorRef={menuBtnRef}
                      onClose={() => setMenuOpen(false)}
                      align="right"
                      estimatedHeight={320}
                    >
                      <div
                        role="menu"
                        className="w-52 rounded-[10px] border border-tasks-accent/35 bg-tasks-card shadow-[0_12px_32px_rgba(0,0,0,0.45)] py-1 text-[12px]"
                      >
                        {onOpen && (
                          <>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={(e) => {
                                e.stopPropagation();
                                setMenuOpen(false);
                                onOpen(task);
                              }}
                              className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-tasks-text hover:bg-tasks-card-hover cursor-pointer"
                            >
                              <Pencil size={13} aria-hidden="true" />
                              <span>Edit task</span>
                            </button>
                            {!isDone && (onSetPriority || onSetDuration || onMoveToColumn) && (
                              <div className="my-1 border-t border-tasks-divider" />
                            )}
                          </>
                        )}

                        {onSetPriority && !isDone && (
                          <>
                            <div className="px-3 py-0.5 text-[10px] uppercase tracking-wider text-tasks-muted">
                              Priority
                            </div>
                            <div className="px-2 py-1 grid grid-cols-4 gap-1">
                              {(["none", "low", "medium", "high"] as const).map((p) => (
                                <button
                                  key={p}
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={task.priority === p}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setMenuOpen(false);
                                    onSetPriority(task, p);
                                  }}
                                  className={`px-1.5 py-1 rounded text-[11px] capitalize cursor-pointer transition-colors ${
                                    task.priority === p
                                      ? "bg-tasks-selected text-tasks-accent font-medium"
                                      : "text-tasks-muted hover:text-tasks-text hover:bg-tasks-card-hover"
                                  }`}
                                >
                                  {p}
                                </button>
                              ))}
                            </div>
                          </>
                        )}

                        {onSetDuration && !isDone && (
                          <>
                            {onSetPriority && <div className="my-1 border-t border-tasks-divider" />}
                            <div className="px-3 py-0.5 text-[10px] uppercase tracking-wider text-tasks-muted">
                              Planned focus
                            </div>
                            <div className="px-2 py-1 grid grid-cols-5 gap-1">
                              {QUICK_DURATION_OPTIONS.map((opt) => {
                                const active = (task.plannedDurationMinutes ?? null) === opt.value;
                                return (
                                  <button
                                    key={opt.label}
                                    type="button"
                                    role="menuitemradio"
                                    aria-checked={active}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setMenuOpen(false);
                                      onSetDuration(task, opt.value);
                                    }}
                                    className={`px-1 py-1 rounded text-[11px] font-mono tabular-nums cursor-pointer transition-colors ${
                                      active
                                        ? "bg-tasks-selected text-tasks-accent font-medium"
                                        : "text-tasks-muted hover:text-tasks-text hover:bg-tasks-card-hover"
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          </>
                        )}

                        {onMoveToColumn && !isDone && (
                          <>
                            {(onSetPriority || onSetDuration) && (
                              <div className="my-1 border-t border-tasks-divider" />
                            )}
                            <div className="px-3 py-0.5 text-[10px] uppercase tracking-wider text-tasks-muted">
                              Move to
                            </div>
                            {movableTargets.map((col) => (
                              <button
                                key={col.id}
                                type="button"
                                role="menuitem"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setMenuOpen(false);
                                  onMoveToColumn(task, col.id);
                                }}
                                className="w-full text-left px-3 py-1.5 text-tasks-text hover:bg-tasks-card-hover cursor-pointer"
                              >
                                {col.id === "upcoming"
                                  ? "Upcoming (pick date)..."
                                  : col.id === "backlog"
                                  ? "Backlog (clear date)"
                                  : col.title}
                              </button>
                            ))}
                          </>
                        )}

                        {onDelete && (
                          <>
                            {(!isDone && (onSetPriority || onSetDuration || onMoveToColumn)) && (
                              <div className="my-1 border-t border-tasks-divider" />
                            )}
                            <button
                              type="button"
                              role="menuitem"
                              onClick={(e) => {
                                e.stopPropagation();
                                setMenuOpen(false);
                                onDelete(task);
                              }}
                              className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-tasks-late hover:bg-tasks-late/10 cursor-pointer"
                            >
                              <Trash2 size={13} aria-hidden="true" />
                              <span>Delete task</span>
                            </button>
                          </>
                        )}
                      </div>
                    </FloatingMenu>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Optional linked goal line (matches screenshot accent pipe) */}
          {task.goalTitle && (
            <div className="flex items-center gap-1.5 text-[13px] leading-[18px] text-tasks-muted min-w-0">
              <span className="w-[2px] h-3.5 rounded-full bg-tasks-accent shrink-0" aria-hidden="true" />
              <span className="truncate">{task.goalTitle}</span>
            </div>
          )}

          {/* Quiet metadata row */}
          {hasMetadata && (
            <div className="flex items-center justify-between gap-2 text-[13px] leading-[18px] tabular-nums text-tasks-muted pt-0.5">
              <div className="flex items-center gap-3 flex-wrap min-w-0">
                {dateText && (
                  <span
                    className={`inline-flex items-center gap-1.5 ${
                      isOverdueDeadline || isMissedPlannedWork
                        ? "text-tasks-late"
                        : "text-tasks-muted"
                    }`}
                  >
                    <CalendarIcon size={15} className="shrink-0" aria-hidden="true" />
                    <span>{dateText}</span>
                  </span>
                )}

                {timeText && (
                  <span className="inline-flex items-center gap-1.5 text-tasks-muted">
                    <Clock size={15} className="shrink-0" aria-hidden="true" />
                    <span>{timeText}</span>
                  </span>
                )}
              </div>

              {hasPriority && !isDone && (
                <span
                  title={`Priority: ${task.priority}`}
                  aria-label={`Priority: ${task.priority}`}
                  className="shrink-0 transition-opacity duration-150 sm:group-hover/card:opacity-0 sm:group-focus-within/card:opacity-0"
                >
                  <Flag
                    size={15}
                    className={
                      task.priority === "high"
                        ? "text-tasks-late"
                        : task.priority === "medium"
                        ? "text-tasks-accent"
                        : "text-tasks-muted"
                    }
                  />
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export interface TaskBoardCardProps {
  task: Task;
  targetDate: string;
  columnId: BoardColumnId | string;
  selected?: boolean;
  activeSessionTaskId?: string | null;
  isDragging?: boolean;
  dragHandleProps?: Record<string, unknown>;
  onOpen?: (task: Task) => void;
  onToggleDone?: (task: Task) => void;
  onStartFocus?: (task: Task) => void;
  onMoveToColumn?: (task: Task, targetColumn: BoardColumnId) => void;
  onSetPriority?: (task: Task, priority: TaskPriority) => void;
  onSetDuration?: (task: Task, minutes: number | null) => void;
  onDelete?: (task: Task) => void;
}

export function TaskBoardCard({
  task,
  targetDate,
  columnId,
  selected = false,
  activeSessionTaskId,
  isDragging = false,
  dragHandleProps,
  onOpen,
  onToggleDone,
  onStartFocus,
  onMoveToColumn,
  onSetPriority,
  onSetDuration,
  onDelete,
}: TaskBoardCardProps) {
  return (
    <BoardCardShell
      task={task}
      targetDate={targetDate}
      columnId={columnId}
      selected={selected}
      activeSessionTaskId={activeSessionTaskId}
      isDragging={isDragging}
      dragHandleProps={dragHandleProps}
      onOpen={onOpen}
      onToggleDone={onToggleDone}
      onStartFocus={onStartFocus}
      onMoveToColumn={onMoveToColumn}
      onSetPriority={onSetPriority}
      onSetDuration={onSetDuration}
      onDelete={onDelete}
    />
  );
}
