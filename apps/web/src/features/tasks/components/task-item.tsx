"use client";

import { useRef, useState } from "react";
import {
  Calendar,
  Check,
  Clock,
  Flag,
  MoreHorizontal,
  Pencil,
  Play,
  RotateCcw,
  Square,
  Trash2,
} from "lucide-react";
import {
  resolveProductiveDay,
  resolveTomorrowProductiveDay,
  type Task,
} from "@repo/types";
import { dueDateKey } from "../lib/task-scopes";
import { shortDayLabel } from "../lib/board";
import { useDeleteTaskMutation, useUpdateTaskMutation } from "../api/mutations";
import { useQueryClient } from "@tanstack/react-query";
import {
  useEndTaskSessionMutation,
  useStartTaskSessionMutation,
} from "@features/sessions/api/mutations";
import { sessionQueries, useSessionsList } from "@features/sessions/api/queries";
import { useTodayPlan } from "@features/today/api/queries";
import { FloatingMenu } from "./floating-menu";
import { PlannedFocusPicker } from "./planned-focus-picker";

interface TaskItemProps {
  task: Task;
  onSelect: (task: Task) => void;
  selected?: boolean;
  onRescheduleToday?: (task: Task) => void;
}

function formatDuration(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function TaskItem({
  task,
  onSelect,
  selected = false,
  onRescheduleToday,
}: TaskItemProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const queryClient = useQueryClient();
  const updateTaskMutation = useUpdateTaskMutation();
  const deleteTaskMutation = useDeleteTaskMutation();
  const startSessionMutation = useStartTaskSessionMutation();
  const endSessionMutation = useEndTaskSessionMutation();
  const { data: sessions = [] } = useSessionsList();

  const isDone = task.status === "done";
  const hasActiveSession = Boolean(task.hasActiveSession);

  const { data: plan } = useTodayPlan();
  const linkedGoal = plan?.goals?.find((g) => g.id === task.goalId);
  const goalTitle = task.goalTitle || linkedGoal?.title;

  const activeSession = sessions.find((s) => s.taskId === task.id && !s.endedAt);

  const handleToggleDone = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextStatus = isDone ? "todo" : "done";
    updateTaskMutation.mutate({
      id: task.id,
      input: { status: nextStatus },
    });
  };

  const handleSessionAction = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (hasActiveSession && activeSession) {
      endSessionMutation.mutate(activeSession.id);
    } else if (hasActiveSession) {
      queryClient.invalidateQueries({ queryKey: sessionQueries.all() });
      onSelect(task);
    } else {
      startSessionMutation.mutate(task.id);
    }
  };

  const actualMinutes = Math.round((task.actualDurationSeconds || 0) / 60);
  const plannedMinutes = task.plannedDurationMinutes ?? null;
  const timeLabel =
    actualMinutes > 0 && plannedMinutes !== null
      ? `${formatDuration(actualMinutes)} / ${formatDuration(plannedMinutes)}`
      : plannedMinutes !== null
      ? formatDuration(plannedMinutes)
      : actualMinutes > 0
      ? formatDuration(actualMinutes)
      : null;

  const todayStr = resolveProductiveDay(new Date());
  const tomorrowStr = resolveTomorrowProductiveDay(new Date());
  const dueKey = dueDateKey(task.dueAt);
  const isScheduledToday = task.productiveDate === todayStr;
  const isRollover = !isDone && Boolean(isScheduledToday && dueKey && dueKey < todayStr);
  const isOverdueDeadline = !isDone && !isRollover && Boolean(dueKey && dueKey < todayStr && !isScheduledToday);
  const isMissedPlan =
    !isDone && !isRollover && !dueKey && Boolean(task.productiveDate && task.productiveDate < todayStr);

  const contextualDateLabel = dueKey
    ? `Due ${
        shortDayLabel(dueKey, todayStr).match(/Yesterday|Today|Tomorrow/)
          ? shortDayLabel(dueKey, todayStr).toLowerCase()
          : new Date(`${dueKey}T12:00:00Z`).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            })
      }`
    : task.productiveDate && task.productiveDate !== todayStr
    ? isMissedPlan
      ? `Planned ${
          shortDayLabel(task.productiveDate, todayStr) === "Yesterday"
            ? "yesterday"
            : new Date(`${task.productiveDate}T12:00:00Z`).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
              })
        }`
      : shortDayLabel(task.productiveDate, todayStr)
    : null;

  return (
    <div
      className={`group relative flex min-h-11 min-w-0 items-center gap-3 px-3.5 py-2.5 transition-colors duration-150 ${
        selected
          ? "bg-tasks-selected border-l-2 border-l-tasks-accent"
          : hasActiveSession
          ? "bg-tasks-today border-l-2 border-l-tasks-accent"
          : isOverdueDeadline || isMissedPlan
          ? "border-l-2 border-l-tasks-late hover:bg-tasks-card-hover focus-within:bg-tasks-card-hover"
          : "border-l-2 border-l-transparent hover:bg-tasks-card-hover hover:border-l-tasks-accent focus-within:bg-tasks-card-hover"
      }`}
    >
      {/* Explicit rounded-square checkbox */}
      <button
        type="button"
        onClick={handleToggleDone}
        disabled={updateTaskMutation.isPending}
        aria-label={isDone ? `Mark incomplete: ${task.title}` : `Mark complete: ${task.title}`}
        className={`w-4 h-4 rounded-[5px] flex items-center justify-center shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent ${
          isDone
            ? "bg-tasks-done border border-tasks-done text-white"
            : "border-[1.5px] border-tasks-checkbox hover:border-tasks-accent"
        }`}
      >
        {isDone && <Check size={11} strokeWidth={2.75} aria-hidden="true" />}
      </button>

      {/* Primary Title & Compact Metadata */}
      <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
        <button
          type="button"
          onClick={() => onSelect(task)}
          className="min-w-0 flex-1 text-left rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
        >
          <span
            className={`text-[14.5px] leading-[21px] font-medium line-clamp-2 sm:truncate block ${
              isDone ? "text-tasks-muted line-through" : "text-tasks-text"
            }`}
          >
            {task.title}
          </span>
        </button>

        <div className={`flex items-center gap-3 flex-wrap shrink-0 text-[13px] leading-[18px] tabular-nums ${isDone ? "opacity-70" : ""}`}>
          {goalTitle && (
            <span className="hidden lg:inline-flex items-center gap-1.5 max-w-[160px] text-tasks-muted">
              <span className="w-[2px] h-3.5 rounded-full bg-tasks-accent shrink-0" aria-hidden="true" />
              <span className="truncate">{goalTitle}</span>
            </span>
          )}

          {(contextualDateLabel || isRollover) && (
            <span
              className={`inline-flex items-center gap-1 ${
                isOverdueDeadline || isRollover || isMissedPlan
                  ? "text-tasks-late"
                  : "text-tasks-muted"
              }`}
            >
              {isRollover ? <RotateCcw size={13} /> : <Calendar size={14} />}
              <span>{isRollover ? "Rolled over" : contextualDateLabel}</span>
            </span>
          )}

          {!isDone ? (
            <div
              onClick={(e) => e.stopPropagation()}
              className={
                timeLabel
                  ? "shrink-0"
                  : "shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity"
              }
            >
              <PlannedFocusPicker
                variant="tasks"
                value={plannedMinutes}
                onChange={(mins) =>
                  updateTaskMutation.mutate({
                    id: task.id,
                    input: { plannedDurationMinutes: mins },
                  })
                }
              />
            </div>
          ) : (
            timeLabel && (
              <span className="inline-flex items-center gap-1 text-tasks-muted whitespace-nowrap">
                <Clock size={14} aria-hidden="true" />
                <span>{timeLabel}</span>
              </span>
            )
          )}

          {task.priority && task.priority !== "none" && !isDone && (
            <Flag
              size={14}
              aria-label={`Priority: ${task.priority}`}
              className={
                task.priority === "high"
                  ? "text-tasks-late"
                  : task.priority === "medium"
                  ? "text-tasks-accent"
                  : "text-tasks-muted"
              }
            />
          )}
        </div>
      </div>

      {/* Focus CTA + Accessible Overflow Menu */}
      <div className="flex items-center gap-1 shrink-0">
        {!isDone && (
          <button
            type="button"
            onClick={handleSessionAction}
            disabled={startSessionMutation.isPending || endSessionMutation.isPending}
            aria-label={
              hasActiveSession
                ? `End active session on ${task.title}`
                : actualMinutes > 0
                ? `Resume focus on ${task.title}`
                : `Start focus on ${task.title}`
            }
            className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-md text-[12px] font-medium border transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent ${
              hasActiveSession
                ? "border-tasks-late/50 bg-tasks-late/10 text-tasks-late"
                : "border-tasks-edge bg-tasks-card text-tasks-text hover:border-tasks-accent sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus-visible:opacity-100"
            }`}
          >
            {hasActiveSession ? (
              <>
                <Square size={11} className="fill-current" />
                <span>End</span>
              </>
            ) : (
              <>
                <Play size={11} className="fill-current" />
                <span>{actualMinutes > 0 ? "Resume" : "Focus"}</span>
              </>
            )}
          </button>
        )}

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
            className="h-8 w-8 inline-flex items-center justify-center rounded-md text-tasks-muted hover:text-tasks-text hover:bg-tasks-selected/50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
          >
            <MoreHorizontal size={16} />
          </button>

          <FloatingMenu
            open={menuOpen}
            anchorRef={menuBtnRef}
            onClose={() => setMenuOpen(false)}
            align="right"
            estimatedHeight={190}
          >
            <div
              role="menu"
              className="w-44 rounded-[10px] border border-tasks-edge bg-tasks-card shadow-lg py-1 text-[12px]"
            >
              <button
                type="button"
                role="menuitem"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                  onSelect(task);
                }}
                className="w-full flex items-center gap-2 text-left px-3 py-1.5 text-tasks-text hover:bg-tasks-card-hover cursor-pointer"
              >
                <Pencil size={13} aria-hidden="true" />
                <span>Edit task</span>
              </button>

              {!isDone && !isScheduledToday && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                    if (onRescheduleToday) {
                      onRescheduleToday(task);
                    } else {
                      updateTaskMutation.mutate({
                        id: task.id,
                        input: { productiveDate: todayStr },
                      });
                    }
                  }}
                  className="w-full text-left px-3 py-1.5 text-tasks-text hover:bg-tasks-card-hover cursor-pointer"
                >
                  Move to Today
                </button>
              )}

              {!isDone && task.productiveDate !== tomorrowStr && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                    updateTaskMutation.mutate({
                      id: task.id,
                      input: { productiveDate: tomorrowStr },
                    });
                  }}
                  className="w-full text-left px-3 py-1.5 text-tasks-text hover:bg-tasks-card-hover cursor-pointer"
                >
                  Move to Tomorrow
                </button>
              )}

              {!isDone && task.productiveDate != null && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                    updateTaskMutation.mutate({
                      id: task.id,
                      input: { productiveDate: null },
                    });
                  }}
                  className="w-full text-left px-3 py-1.5 text-tasks-muted hover:text-tasks-text hover:bg-tasks-card-hover cursor-pointer"
                >
                  Clear work date
                </button>
              )}

              <div className="my-1 border-t border-tasks-divider" />
              <button
                type="button"
                role="menuitem"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                  deleteTaskMutation.mutate(task.id);
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-tasks-late hover:bg-tasks-late/10 cursor-pointer"
              >
                <Trash2 size={13} aria-hidden="true" />
                <span>Delete task</span>
              </button>
            </div>
          </FloatingMenu>
        </div>
      </div>
    </div>
  );
}
