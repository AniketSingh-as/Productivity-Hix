"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import {
  X,
  CheckCircle2,
  Circle,
  Play,
  Pause,
  Square,
  Clock,
  Calendar,
  Layers,
  Activity,
  ArrowRight,
  Trash2,
  FileText,
  Target,
  History,
  AlertTriangle,
  RotateCcw,
  MessageSquare,
  Zap,
  Plus,
  Pencil,
} from "lucide-react";
import Link from "next/link";
import { resolveProductiveDay, type Task, type TaskPriority, type TaskStatus } from "@repo/types";
import { dueDateKey } from "../lib/task-scopes";
import { formatTaskProvenance } from "../lib/task-provenance";
import { resolveRescheduleDate } from "../lib/task-reschedule";
import { useTaskDetail, useTaskActivity, useTaskScheduleHistory } from "../api/queries";
import { useTodayPlan } from "@features/today/api/queries";
import { useUpdateTaskMutation, useDeleteTaskMutation } from "../api/mutations";
import {
  useStartTaskSessionMutation,
  useEndTaskSessionMutation,
  useDeleteSessionMutation,
  usePauseSessionMutation,
  useResumeSessionMutation,
} from "@features/sessions/api/mutations";
import {
  describeSessionSpan,
  formatSessionDuration,
  formatSessionDurationExact,
} from "@features/sessions/lib/duration";
import { TaskEvidenceSummary } from "./task-evidence-summary";
import { FocusReflectionModal } from "./focus-reflection-modal";
import { ConfirmDiscardModal } from "./confirm-discard-modal";
import { PlannedFocusPicker } from "./planned-focus-picker";
import {
  ReflectionAmendmentHistory,
  SessionReflectionComposer,
} from "./session-reflection-composer";

interface TaskDetailDrawerProps {
  task: Task | null;
  onClose: () => void;
  /** "inline" renders a docked right-hand inspector (~380px) beside the task list. */
  mode?: "overlay" | "inline";
}

const PRIORITIES: Array<{ label: string; value: TaskPriority }> = [
  { label: "High", value: "high" },
  { label: "Medium", value: "medium" },
  { label: "Low", value: "low" },
  { label: "None", value: "none" },
];

const STATUSES: Array<{ label: string; value: TaskStatus }> = [
  { label: "To Do", value: "todo" },
  { label: "In Progress", value: "in_progress" },
  { label: "Done", value: "done" },
  { label: "Cancelled", value: "cancelled" },
];

function CheckmarkIcon({ size = 14, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

export function TaskDetailDrawer({ task, onClose, mode = "overlay" }: TaskDetailDrawerProps) {
  const taskId = task?.id ?? null;
  const { data: taskDetail } = useTaskDetail(taskId);
  const { data: activitySummary = [] } = useTaskActivity(taskId);
  const { data: scheduleHistory = [] } = useTaskScheduleHistory(taskId);
  const todayPlan = useTodayPlan();
  const goals = todayPlan.data?.goals ?? [];

  const updateTaskMutation = useUpdateTaskMutation();
  const deleteTaskMutation = useDeleteTaskMutation();
  const startSessionMutation = useStartTaskSessionMutation();
  const endSessionMutation = useEndTaskSessionMutation();
  const pauseSessionMutation = usePauseSessionMutation();
  const resumeSessionMutation = useResumeSessionMutation();
  const deleteSessionMutation = useDeleteSessionMutation();

  const [reflectionSession, setReflectionSession] = useState<{
    id: string;
    taskId?: string | null;
    taskTitle?: string | null;
    durationSeconds?: number | null;
  } | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("none");
  const [status, setStatus] = useState<TaskStatus>("todo");
  const [plannedDuration, setPlannedDuration] = useState<number | null>(null);
  const [durationInput, setDurationInput] = useState<string>("");
  const [goalId, setGoalId] = useState<string>("");
  const [workDate, setWorkDate] = useState<string>("");
  const [dueDate, setDueDate] = useState<string>("");
  const [lastLoadedId, setLastLoadedId] = useState<string | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState<"task" | string | null>(null);
  const [baseline, setBaseline] = useState({
    title: "",
    description: "",
    priority: "none" as TaskPriority,
    status: "todo" as TaskStatus,
    plannedDuration: null as number | null,
    goalId: "",
    workDate: "",
    dueDate: "",
  });

  useEffect(() => {
    if (!task) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [task, onClose]);

  // Inline reflection composer state: late entry per session, or amendment
  // of an existing debrief. Originals are always preserved server-side.
  // NOTE (Rules of Hooks): the drawer stays mounted with task=null and
  // returns early below, so every hook MUST live above that return.
  const [composer, setComposer] = useState<
    { kind: "create"; sessionId: string } | { kind: "amend"; checkInId: string } | null
  >(null);

  // SessionId -> debrief for sessions that already have one. Reads taskDetail
  // directly (the `checkIns` variable is declared after the early return).
  const debriefBySession = useMemo(() => {
    const list = taskDetail?.checkIns ?? [];
    const map = new Map<string, (typeof list)[number]>();
    for (const ci of list) {
      if (ci.workSessionId && !map.has(ci.workSessionId)) map.set(ci.workSessionId, ci);
    }
    return map;
  }, [taskDetail]);

  const amendTarget = useMemo(() => {
    if (composer?.kind !== "amend") return null;
    return (taskDetail?.checkIns ?? []).find((ci) => ci.id === composer.checkInId) ?? null;
  }, [composer, taskDetail]);

  // Sync state ONLY when opening or switching to a different task
  useEffect(() => {
    if (!task) {
      setLastLoadedId(null);
      setIsSaved(false);
      setConfirmingDelete(null);
      setComposer(null);
      return;
    }
    if (task.id !== lastLoadedId) {
      const parsedDueDate = dueDateKey(task.dueAt) ?? "";
      const parsedWorkDate = task.productiveDate ?? "";
      const initial = {
        title: task.title || "",
        description: task.description || "",
        priority: (task.priority || "none") as TaskPriority,
        status: task.status || "todo",
        plannedDuration: task.plannedDurationMinutes ?? null,
        goalId: task.goalId || "",
        workDate: parsedWorkDate,
        dueDate: parsedDueDate,
      };
      setTitle(initial.title);
      setDescription(initial.description);
      setPriority(initial.priority);
      setStatus(initial.status);
      setPlannedDuration(initial.plannedDuration);
      setDurationInput(initial.plannedDuration != null ? String(initial.plannedDuration) : "");
      setGoalId(initial.goalId);
      setWorkDate(initial.workDate);
      setDueDate(initial.dueDate);
      setBaseline(initial);
      setLastLoadedId(task.id);
      setIsSaved(false);
      setComposer(null);
    }
  }, [task, lastLoadedId]);

  // Authoritative hydration: when task detail arrives (richer than the list
  // object the drawer opened with), adopt any field the user has NOT edited.
  // Edited fields (local !== baseline) are never overwritten, so detail can
  // correct stale list data (e.g. a due date set elsewhere) without
  // clobbering an in-progress draft. Saving therefore persists detail truth
  // for untouched fields, never stale list snapshots.
  useEffect(() => {
    if (!taskDetail || taskDetail.id !== lastLoadedId) return;
    setBaseline((prev) => {
      const next = { ...prev };
      let changed = false;
      const adopt = <K extends keyof typeof prev>(
        key: K,
        localValue: string | number,
        detailValue: string | number,
        apply: (v: string | number) => void,
      ) => {
        if (localValue === prev[key] && detailValue !== prev[key]) {
          apply(detailValue);
          (next as Record<string, string | number>)[key as string] = detailValue;
          changed = true;
        }
      };
      const detailDue = dueDateKey(taskDetail.dueAt) ?? "";
      const detailWork = taskDetail.productiveDate ?? "";
      const detailPlanned = taskDetail.plannedDurationMinutes ?? null;
      adopt("title", title, taskDetail.title || "", (v) => setTitle(String(v)));
      adopt("description", description, taskDetail.description || "", (v) =>
        setDescription(String(v)),
      );
      adopt("priority", priority, taskDetail.priority || "none", (v) =>
        setPriority(v as TaskPriority),
      );
      adopt("status", status, taskDetail.status || "todo", (v) =>
        setStatus(v as TaskStatus),
      );
      adopt("goalId", goalId, taskDetail.goalId || "", (v) => setGoalId(String(v)));
      adopt("workDate", workDate, detailWork, (v) => setWorkDate(String(v)));
      adopt("dueDate", dueDate, detailDue, (v) => setDueDate(String(v)));
      if (
        plannedDuration === prev.plannedDuration &&
        detailPlanned !== prev.plannedDuration
      ) {
        setPlannedDuration(detailPlanned);
        setDurationInput(detailPlanned != null ? String(detailPlanned) : "");
        next.plannedDuration = detailPlanned;
        changed = true;
      }
      return changed ? next : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskDetail, lastLoadedId]);

  if (!task) return null;

  const currentTask = taskDetail || task;
  // Lifecycle gates always reflect PERSISTED status, never the unsaved draft:
  // toggling the Status select to Done must not hide Start Focus until saved.
  const isDone = currentTask.status === "done";
  const actualSeconds = currentTask.actualDurationSeconds || 0;
  const actualMinutes = Math.round(actualSeconds / 60);

  const formatDuration = (mins: number) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return `${m}m`;
    if (m === 0) return `${h}h`;
    return `${h}h ${m}m`;
  };

  // No estimate = no variance math (nothing to compare against), never a
  // phantom positive/negative from an invented 30m baseline.
  const varianceMinutes =
    plannedDuration != null ? actualMinutes - plannedDuration : null;
  const remainingMinutes =
    plannedDuration != null ? Math.max(0, plannedDuration - actualMinutes) : null;

  const sessions = taskDetail?.sessions || [];
  const activeSession = sessions.find((s) => !s.endedAt);
  const checkIns = taskDetail?.checkIns || [];



  const localToday = resolveProductiveDay(new Date());
  const createdDate = currentTask.createdAt
    ? format(new Date(currentTask.createdAt), "MMM d, yyyy")
    : "Unknown";
  const createdDaysAgo = currentTask.createdAt
    ? Math.max(
        0,
        Math.floor((new Date().getTime() - new Date(currentTask.createdAt).getTime()) / (1000 * 60 * 60 * 24))
      )
    : 0;

  const dueDateStr = dueDateKey(currentTask.dueAt);
  const isPastDue = Boolean(
    dueDateStr && dueDateStr < localToday && currentTask.status !== "done" && currentTask.status !== "cancelled"
  );
  const isScheduledToday = currentTask.productiveDate === localToday;
  const isRolloverToToday = isPastDue && isScheduledToday;
  const isOverdue = isPastDue && !isScheduledToday && !activeSession;

  let daysOverdue = 0;
  if (dueDateStr && isPastDue) {
    const dueTime = new Date(dueDateStr).getTime();
    const todayTime = new Date(localToday).getTime();
    daysOverdue = Math.max(1, Math.round((todayTime - dueTime) / (1000 * 60 * 60 * 24)));
  }

  const handleScheduleToToday = () => {
    updateTaskMutation.mutate({
      id: currentTask.id,
      input: {
        productiveDate: localToday,
      },
    });
  };

  // Check if draft has unsaved changes compared to baseline
  const isDirty =
    title.trim() !== baseline.title.trim() ||
    description.trim() !== baseline.description.trim() ||
    status !== baseline.status ||
    priority !== baseline.priority ||
    plannedDuration !== baseline.plannedDuration ||
    (goalId || "") !== (baseline.goalId || "") ||
    (workDate || "") !== (baseline.workDate || "") ||
    (dueDate || "") !== (baseline.dueDate || "");

  const handleSaveAll = () => {
    if (!title.trim()) return;
    const saveTitle = title.trim();
    const saveDesc = description.trim() || null;
    const saveGoalId = goalId ? goalId : null;
    // Blank duration field clears the estimate — a user who deletes it meant
    // "unknown", not 30m.
    const parsedDuration = parseInt(durationInput, 10);
    const savePlannedDuration =
      !isNaN(parsedDuration) && parsedDuration > 0
        ? parsedDuration
        : plannedDuration && plannedDuration > 0
          ? plannedDuration
          : null;
    const saveStatus = status;
    const savePriority = priority;
    const saveDueAt = dueDate ? new Date(`${dueDate}T23:59:59`).toISOString() : null;
    const saveWorkDate = workDate ? workDate : null;
    const saveProductiveDate =
      saveWorkDate && dueDate && saveWorkDate > dueDate ? dueDate : saveWorkDate;

    updateTaskMutation.mutate(
      {
        id: currentTask.id,
        input: {
          title: saveTitle,
          description: saveDesc,
          status: saveStatus,
          priority: savePriority,
          plannedDurationMinutes: savePlannedDuration,
          goalId: saveGoalId,
          dueAt: saveDueAt,
          productiveDate: saveProductiveDate,
        },
      },
      {
        onSuccess: () => {
          setBaseline({
            title: saveTitle,
            description: saveDesc || "",
            status: saveStatus,
            priority: savePriority,
            plannedDuration: savePlannedDuration,
            goalId: saveGoalId || "",
            workDate: saveProductiveDate || "",
            dueDate: dueDate || "",
          });
          setIsSaved(true);
        },
      },
    );
  };

  const handleDelete = () => {
    if (deleteTaskMutation.isPending) return;
    deleteTaskMutation.mutate(currentTask.id, {
      onSuccess: () => {
        setConfirmingDelete(null);
        onClose();
      },
    });
  };

  const handleConfirmDeleteSession = () => {
    if (typeof confirmingDelete !== "string" || confirmingDelete === "task") return;
    deleteSessionMutation.mutate(confirmingDelete, {
      onSuccess: () => setConfirmingDelete(null),
    });
  };

  const inspectorPanel = (
      <div
        role={mode === "overlay" ? "dialog" : "complementary"}
        aria-modal={mode === "overlay" ? "true" : undefined}
        aria-label={`Inspector: ${currentTask.title}`}
        className={
          mode === "inline"
            ? "w-full h-full bg-tasks-sidebar border-l border-tasks-edge flex flex-col text-tasks-text"
            : "relative w-full max-w-[390px] bg-tasks-sidebar border-l border-tasks-edge shadow-2xl h-full flex flex-col z-10 text-tasks-text"
        }
      >
        {/* Header Bar */}
        <div className="px-4 py-3.5 border-b border-tasks-divider flex items-center justify-between gap-2 bg-tasks-sidebar shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {/* One-tap Done Checkbox */}
            <button
              type="button"
              onClick={() => {
                const nextStatus: TaskStatus = status === "done" ? "todo" : "done";
                setStatus(nextStatus);
                updateTaskMutation.mutate({
                  id: currentTask.id,
                  input: { status: nextStatus },
                });
              }}
              className={`shrink-0 transition-transform active:scale-95 cursor-pointer ${
                isDone ? "text-tasks-done hover:opacity-80" : "text-tasks-muted hover:text-tasks-done"
              }`}
              title={isDone ? "Mark incomplete" : "Mark done"}
            >
              {isDone ? (
                <CheckCircle2 size={20} className="text-tasks-done" />
              ) : (
                <Circle size={20} />
              )}
            </button>

            <span className="text-xs font-semibold uppercase tracking-wider text-tasks-muted font-mono">
              Task Details
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Explicit Edit Button (focuses title/editor) */}
            <button
              type="button"
              onClick={() => {
                const el = document.getElementById("task-detail-title-input") as HTMLInputElement | null;
                el?.focus();
                el?.select();
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-tasks-text bg-tasks-card border border-tasks-edge hover:border-tasks-accent transition-colors cursor-pointer"
              title="Edit task"
            >
              <Pencil size={12} />
              <span>Edit</span>
            </button>

            {/* Save Button */}
            <button
              type="button"
              onClick={handleSaveAll}
              disabled={!title.trim() || updateTaskMutation.isPending || !isDirty}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                isDirty
                  ? "bg-tasks-btn text-tasks-btn-text hover:brightness-105 shadow-xs"
                  : "bg-tasks-card text-tasks-muted border border-tasks-edge cursor-not-allowed opacity-60"
              }`}
              title="Save task changes"
            >
              <CheckmarkIcon size={13} />
              <span>{updateTaskMutation.isPending ? "Saving..." : isSaved ? "Saved!" : "Save"}</span>
            </button>

            <button
              type="button"
              onClick={handleDelete}
              className="p-1.5 rounded-md text-tasks-muted hover:text-tasks-late hover:bg-tasks-card-hover transition-colors cursor-pointer"
              title="Delete task"
              aria-label="Delete task"
            >
              <Trash2 size={15} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close task details"
              className="p-1.5 rounded-md text-tasks-muted hover:text-tasks-text hover:bg-tasks-card-hover transition-colors cursor-pointer"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Title Editor */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-tasks-muted">
                Title
              </label>
              {isDirty && (
                <span className="text-[11px] text-tasks-accent font-medium">● Unsaved changes</span>
              )}
            </div>
            <input
              id="task-detail-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSaveAll()}
              placeholder="Task title..."
              className="w-full bg-tasks-card border border-tasks-edge focus:border-tasks-accent rounded-lg p-2.5 text-sm sm:text-base font-semibold text-tasks-text outline-none transition-colors"
            />
          </div>

          {/* Lifecycle & Schedule Status Banner */}
          {isOverdue && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertTriangle size={16} className="text-rose-600 dark:text-rose-400 shrink-0" />
                <div className="min-w-0">
                  <div className="font-semibold text-rose-600 dark:text-rose-400">
                    Overdue by {daysOverdue} {daysOverdue === 1 ? "day" : "days"} (Due {dueDateStr ? format(new Date(currentTask.dueAt!), "MMM d") : ""})
                  </div>
                  <div className="text-[11px] text-text-muted mt-0.5 truncate">
                    Reschedule to Today to align with today&apos;s execution plan.
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleScheduleToToday}
                disabled={updateTaskMutation.isPending}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-rose-500/15 border border-rose-500/30 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/25 transition-colors shrink-0 cursor-pointer"
                title="Reschedule to Today"
              >
                <RotateCcw size={12} />
                <span>To Today</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  updateTaskMutation.mutate({
                    id: currentTask.id,
                    input: { productiveDate: resolveRescheduleDate("tomorrow", localToday) },
                  })
                }
                disabled={updateTaskMutation.isPending}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-rose-500/15 border border-rose-500/30 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/25 transition-colors shrink-0 cursor-pointer"
                title="Reschedule to Tomorrow"
              >
                <span>Tomorrow</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  updateTaskMutation.mutate({
                    id: currentTask.id,
                    input: { productiveDate: resolveRescheduleDate("next-week", localToday) },
                  })
                }
                disabled={updateTaskMutation.isPending}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-rose-500/15 border border-rose-500/30 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/25 transition-colors shrink-0 cursor-pointer"
                title="Reschedule to Next week"
              >
                <span>Next week</span>
              </button>
              <input
                type="date"
                aria-label="Custom reschedule date"
                min={localToday}
                disabled={updateTaskMutation.isPending}
                onChange={(e) => {
                  if (!e.target.value) return;
                  updateTaskMutation.mutate({
                    id: currentTask.id,
                    input: {
                      productiveDate: resolveRescheduleDate({ custom: e.target.value }, localToday),
                    },
                  });
                }}
                className="px-2 py-1.5 rounded-md bg-rose-500/15 border border-rose-500/30 text-xs font-medium text-rose-600 dark:text-rose-400 shrink-0 cursor-pointer"
                title="Custom reschedule date"
              />
              <button
                type="button"
                onClick={() =>
                  updateTaskMutation.mutate({
                    id: currentTask.id,
                    input: { productiveDate: resolveRescheduleDate("backlog", localToday) },
                  })
                }
                disabled={updateTaskMutation.isPending}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border-subtle text-xs font-medium text-text-muted hover:text-text-primary transition-colors shrink-0 cursor-pointer"
                title="Move to Backlog (unschedule)"
              >
                <span>Backlog</span>
              </button>
              </div>
            </div>
          )}

          {isRolloverToToday && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <RotateCcw size={16} className="text-amber-600 dark:text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <div className="font-semibold text-amber-600 dark:text-amber-400">
                    Rolled over to today
                  </div>
                  <div className="text-[11px] text-text-muted mt-0.5 truncate">
                    Originally due {dueDateStr ? format(new Date(currentTask.dueAt!), "MMM d") : ""} • Now scheduled for today
                  </div>
                </div>
              </div>
              <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0">
                Today
              </span>
            </div>
          )}

          {!isOverdue && !isRolloverToToday && !isScheduledToday && !isDone && (
            <div className="p-3 rounded-xl bg-bg-secondary border border-border-subtle flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <Calendar size={16} className="text-text-muted shrink-0" />
                <div className="min-w-0">
                  <div className="font-semibold text-text-primary">
                    {dueDateStr
                      ? `Due ${format(new Date(currentTask.dueAt!), "MMM d")}`
                      : currentTask.productiveDate
                      ? `Scheduled for ${format(new Date(`${currentTask.productiveDate}T12:00:00Z`), "MMM d")}`
                      : "Unscheduled in Backlog"}
                  </div>
                  <div className="text-[11px] text-text-muted mt-0.5 truncate">
                    Not scheduled for today. Move to Today to execute now.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleScheduleToToday}
                disabled={updateTaskMutation.isPending}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-bg-card border border-border-subtle hover:border-amber-500/40 text-xs font-medium text-text-primary hover:text-amber-500 transition-colors shrink-0 cursor-pointer"
                title="Schedule to Today"
              >
                <Calendar size={12} />
                <span>To Today</span>
              </button>
            </div>
          )}

          {/* Task History & Provenance Meta Bar */}
          <div className="px-3.5 py-2.5 rounded-lg bg-tasks-card border border-tasks-edge flex items-center justify-between gap-2 text-[11px] text-tasks-muted flex-wrap">
            <div className="flex items-center gap-1.5">
              <History size={12} className="text-tasks-muted shrink-0" />
              <span>
                Created {createdDate} ({createdDaysAgo === 0 ? "Today" : `${createdDaysAgo}d ago`})
              </span>
            </div>
            <div className="flex items-center gap-3 font-mono text-[10px]">
              <span>{sessions.length} {sessions.length === 1 ? "session" : "sessions"}</span>
              <span>•</span>
              <span>{checkIns.length} {checkIns.length === 1 ? "reflection" : "reflections"}</span>
              <span>•</span>
              <span>{formatDuration(actualMinutes)} focus</span>
            </div>
          </div>

          {/* Properties Grid */}
          <div className="grid grid-cols-2 gap-3.5 p-4 rounded-xl bg-tasks-card border border-tasks-edge">
            {/* Status Selector */}
            <div className="space-y-1">
              <label className="text-xs font-medium text-tasks-muted">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="w-full bg-tasks-canvas border border-tasks-edge rounded-md px-2.5 py-1.5 text-xs text-tasks-text outline-none focus:border-tasks-accent cursor-pointer [&>option]:bg-tasks-card [&>option]:text-tasks-text"
              >
                {STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Priority Selector */}
            <div className="space-y-1">
              <label className="text-xs font-medium text-tasks-muted">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full bg-tasks-canvas border border-tasks-edge rounded-md px-2.5 py-1.5 text-xs text-tasks-text outline-none focus:border-tasks-accent cursor-pointer [&>option]:bg-tasks-card [&>option]:text-tasks-text"
              >
                {PRIORITIES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Work Date Selector */}
            <div className="space-y-1">
              <label className="text-xs font-medium text-tasks-muted flex items-center gap-1">
                <Calendar size={11} className="text-tasks-muted" />
                Work Date
              </label>
              <input
                type="date"
                value={workDate}
                onChange={(e) => setWorkDate(e.target.value)}
                className="w-full bg-tasks-canvas border border-tasks-edge rounded-md px-2.5 py-1.5 text-xs text-tasks-text outline-none focus:border-tasks-accent cursor-pointer"
              />
            </div>

            {/* Due Date (Deadline) Selector */}
            <div className="space-y-1">
              <label className="text-xs font-medium text-tasks-muted flex items-center gap-1">
                <Calendar size={11} className="text-tasks-muted" />
                Deadline
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full bg-tasks-canvas border border-tasks-edge rounded-md px-2.5 py-1.5 text-xs text-tasks-text outline-none focus:border-tasks-accent cursor-pointer"
              />
            </div>

            {/* Planned Focus */}
            <div className="space-y-1">
              <label className="text-xs font-medium text-tasks-muted flex items-center gap-1">
                <Clock size={11} className="text-tasks-muted" />
                Planned focus
              </label>
              <PlannedFocusPicker
                variant="tasks"
                value={plannedDuration}
                onChange={(mins) => {
                  setPlannedDuration(mins);
                  setDurationInput(mins != null ? String(mins) : "");
                }}
              />
            </div>

            {/* Focus Time (Read-only, derived from sessions) */}
            <div className="col-span-2 pt-2 border-t border-tasks-divider space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-tasks-muted">
                  Focus time
                </span>
                <span className="text-xs font-mono font-medium text-tasks-text">
                  {actualMinutes > 0 ? `${formatDuration(actualMinutes)} logged` : "0m logged"}
                </span>
              </div>
              <p className="text-[10px] text-tasks-muted">
                Actuals: {formatDuration(actualMinutes)} so far — estimate changes don&apos;t rewrite them.
              </p>
              <div className="px-3 py-2 rounded-lg bg-tasks-canvas border border-tasks-edge flex items-center justify-between text-xs font-mono">
                <span className="text-tasks-text font-medium">
                  {formatDuration(actualMinutes)}
                  {plannedDuration != null ? ` / ${formatDuration(plannedDuration)}` : " — unestimated"}
                </span>
                {plannedDuration == null ? null : actualMinutes > 0 ? (
                  varianceMinutes! > 0 ? (
                    <span className="text-amber-500 font-sans text-[11px] font-medium">
                      {formatDuration(varianceMinutes as number)} over target
                    </span>
                  ) : remainingMinutes! > 0 ? (
                    <span className="text-text-muted font-sans text-[11px]">
                      {formatDuration(remainingMinutes as number)} remaining
                    </span>
                  ) : (
                    <span className="text-text-muted font-sans text-[11px]">
                      Target reached
                    </span>
                  )
                ) : (
                  <span className="text-text-muted font-sans text-[11px]">
                    {formatDuration(plannedDuration)} remaining
                  </span>
                )}
              </div>
            </div>

            {/* Daily Goal */}
            <div className="col-span-2 pt-2 border-t border-tasks-divider space-y-1">
              <label className="text-xs font-medium text-tasks-muted flex items-center gap-1">
                <Target size={11} className="text-tasks-muted" />
                Daily goal
              </label>
              <select
                value={goalId}
                onChange={(e) => setGoalId(e.target.value)}
                className="w-full bg-tasks-canvas border border-tasks-edge rounded-md px-2.5 py-1.5 text-xs text-tasks-text outline-none focus:border-tasks-accent cursor-pointer [&>option]:bg-tasks-card [&>option]:text-tasks-text"
              >
                <option value="">Independent Task (No Goal)</option>
                {/* Preserve past goal if goalId exists but not in today's active goals */}
                {goalId && !goals.some((g) => g.id === goalId) && (
                  <option value={goalId}>
                    {currentTask.goalTitle ? `Goal: ${currentTask.goalTitle}` : "Linked Goal (Previous)"}
                  </option>
                )}
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    Goal: {g.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Notes & context */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-tasks-muted">
              <FileText size={13} className="text-tasks-muted" />
              <span>Notes & context</span>
            </div>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Add context, deliberate intention, or notes for this task..."
              rows={3}
              className="w-full rounded-lg border border-tasks-edge bg-tasks-card p-3 text-xs text-tasks-text placeholder:text-tasks-muted outline-none focus:border-tasks-accent transition-colors resize-none leading-relaxed"
            />
          </div>

          {/* Focus Sessions Disclosure */}
          <details open={Boolean(activeSession)} className="group/sec space-y-3 pt-2 border-t border-border-subtle">
            <summary className="list-none flex items-center justify-between cursor-pointer py-1">
              <div className="flex items-center gap-2">
                <Layers size={13} className="text-text-muted" />
                <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
                  Focus sessions
                </span>
                <span className="text-xs font-mono text-text-muted bg-bg-secondary px-1.5 py-0.2 rounded border border-border-subtle">
                  {sessions.length}
                </span>
              </div>

              {!activeSession && !isDone && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    startSessionMutation.mutate(currentTask.id);
                  }}
                  disabled={startSessionMutation.isPending}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-bg-secondary border border-border-subtle text-xs font-medium text-text-primary hover:border-border-hover transition-colors cursor-pointer"
                >
                  <Play size={10} className="fill-current" />
                  <span>Start Focus</span>
                </button>
              )}
            </summary>

            {/* Active / Paused Session Callout */}
            {activeSession && (
              <div
                className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                  activeSession.isPaused
                    ? "bg-amber-500/10 border-amber-500/30"
                    : "bg-bg-secondary border-border-strong"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      activeSession.isPaused ? "bg-amber-500" : "bg-emerald-500 animate-ping"
                    }`}
                  />
                  <span className="text-xs font-semibold text-text-primary">
                    {activeSession.isPaused ? "Focus Paused" : "Session active right now"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {activeSession.isPaused ? (
                    <button
                      type="button"
                      onClick={() => resumeSessionMutation.mutate(activeSession.id)}
                      disabled={resumeSessionMutation.isPending}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-500/30 text-xs font-medium text-amber-600 dark:text-amber-400 hover:bg-amber-500/25 transition-colors cursor-pointer"
                    >
                      <Play size={11} className="fill-current" />
                      <span>Resume</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => pauseSessionMutation.mutate(activeSession.id)}
                      disabled={pauseSessionMutation.isPending}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-border-subtle bg-bg-card text-xs font-medium text-text-secondary hover:text-text-primary hover:border-border-hover transition-colors cursor-pointer"
                    >
                      <Pause size={11} />
                      <span>Pause</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const sess = activeSession;
                      endSessionMutation.mutate(sess.id, {
                        onSuccess: () => {
                          setReflectionSession({
                            id: sess.id,
                            taskId: currentTask.id,
                            taskTitle: currentTask.title,
                            durationSeconds: sess.durationSeconds,
                          });
                        },
                      });
                    }}
                    disabled={endSessionMutation.isPending}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-rose-500/15 border border-rose-500/30 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/25 transition-colors cursor-pointer"
                  >
                    <Square size={11} />
                    <span>End Session</span>
                  </button>
                </div>
              </div>
            )}

            {/* Sessions List */}
            {sessions.length === 0 ? (
              <div className="p-4 rounded-xl bg-bg-secondary/30 border border-border-subtle text-center space-y-1">
                <p className="text-xs text-text-muted">
                  No focus sessions recorded for this task yet.
                </p>
                <p className="text-[11px] text-text-muted">
                  Click &ldquo;Start Focus&rdquo; to begin.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border-subtle rounded-xl border border-border-subtle bg-bg-secondary/20 overflow-hidden">
                {sessions.map((session, idx) => {
                  const isOngoing = !session.endedAt;
                  // Same canonical wall/active/paused semantics as Session
                  // History: the range is wall time, the duration is active.
                  const span = describeSessionSpan(
                    session.startedAt,
                    session.endedAt,
                    session.durationSeconds,
                  );
                  const spanTitle =
                    span.wallDurationSeconds != null
                      ? `Focused: ${formatSessionDurationExact(span.activeDurationSeconds)} · Paused: ${formatSessionDurationExact(span.pausedDurationSeconds)} · Elapsed: ${formatSessionDurationExact(span.wallDurationSeconds)}`
                      : formatSessionDurationExact(session.durationSeconds);
                  let startDate = new Date(session.startedAt);
                  if (session.endedAt && session.durationSeconds) {
                    const endDate = new Date(session.endedAt);
                    const wallClockSec = Math.round((endDate.getTime() - startDate.getTime()) / 1000);
                    if (wallClockSec < session.durationSeconds) {
                      startDate = new Date(endDate.getTime() - session.durationSeconds * 1000);
                    }
                  }
                  const startText = format(startDate, "h:mm a");
                  const endText = session.endedAt
                    ? format(new Date(session.endedAt), "h:mm a")
                    : "now";
                  const durationLabel = formatSessionDuration(session.durationSeconds);
                  const hasDebrief = debriefBySession.has(session.id);
                  const isComposerOpen =
                    composer?.kind === "create" && composer.sessionId === session.id;

                  return (
                    <div key={session.id}>
                      <div className="group px-3.5 py-2.5 flex items-center justify-between text-xs hover:bg-bg-secondary/40 transition-colors">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span className="text-[11px] font-mono text-text-muted shrink-0">
                            #{sessions.length - idx}
                          </span>
                          <span
                            className="text-text-primary font-medium shrink-0"
                            title={spanTitle}
                          >
                            {startText} – {endText}
                          </span>
                          {!isOngoing && span.hasMeaningfulPause && (
                            <span
                              className="text-[11px] font-mono text-text-muted shrink-0"
                              title={spanTitle}
                            >
                              · {formatSessionDuration(span.pausedDurationSeconds)} paused
                            </span>
                          )}
                          {session.notes && (
                            <span className="text-[11px] text-text-muted truncate max-w-[150px]">
                              • {session.notes}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          {isOngoing ? (
                            <span className="text-[10px] font-semibold text-text-primary bg-bg-secondary border border-border-strong px-2 py-0.5 rounded">
                              Active
                            </span>
                          ) : (
                            <span
                              className="font-mono text-xs text-text-muted"
                              title={spanTitle}
                            >
                              {durationLabel}
                            </span>
                          )}

                          {!isOngoing && !hasDebrief && (
                            <button
                              type="button"
                              onClick={() =>
                                setComposer(
                                  isComposerOpen ? null : { kind: "create", sessionId: session.id }
                                )
                              }
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-text-muted hover:text-text-primary border border-transparent hover:border-border-subtle transition-all cursor-pointer"
                              title="Add the reflection you missed for this session"
                            >
                              <Plus size={11} />
                              <span>{isComposerOpen ? "Close" : "Add reflection"}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setConfirmingDelete(session.id)}
                            disabled={deleteSessionMutation.isPending}
                            className="opacity-0 group-hover:opacity-100 p-1 rounded text-text-muted hover:text-rose-500 hover:bg-bg-secondary transition-all cursor-pointer"
                            title="Delete session"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>

                      {isComposerOpen && (
                        <div className="px-3.5 pb-3">
                          <SessionReflectionComposer
                            mode="create"
                            sessionId={session.id}
                            taskId={currentTask.id}
                            taskTitle={currentTask.title}
                            onDone={() => setComposer(null)}
                            onCancel={() => setComposer(null)}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </details>

          {/* OBSERVED ACTIVITY DISCLOSURE */}
          <details className="space-y-3 pt-2 border-t border-border-subtle">
            <summary className="list-none flex items-center justify-between cursor-pointer py-1">
              <div className="flex items-center gap-2">
                <Activity size={13} className="text-text-muted" />
                <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
                  Observed activity
                </span>
              </div>

              <Link
                href="/timeline"
                className="inline-flex items-center gap-1 text-xs text-text-muted hover:text-text-primary transition-colors"
              >
                <span>View Timeline →</span>
              </Link>
            </summary>

            <div className="p-4 rounded-xl bg-bg-secondary/30 border border-border-subtle space-y-3">
              <p className="text-xs text-text-muted leading-relaxed">
                Telemetry observed inside this task&apos;s linked focus session windows.
                Only those windows are covered here — activity outside them is not
                assessed, and nothing here ever auto-completes the task.
              </p>

              {activitySummary.length === 0 ? (
                <div className="py-2 text-center text-xs text-text-muted">
                  {sessions.length === 0
                    ? "No focus sessions linked yet — observed activity appears here once sessions exist for this task."
                    : "No telemetry recorded inside this task's session windows. Time outside those windows is not assessed."}
                </div>
              ) : (
                <div className="space-y-2.5 divide-y divide-border-subtle/30">
                  {activitySummary.slice(0, 6).map((act, i) => {
                    const mins = Math.round(act.durationSeconds / 60);
                    const percent = act.percentage ?? 0;
                    return (
                      <div key={i} className="pt-2 first:pt-0 space-y-1">
                        <div className="flex items-center justify-between text-xs gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="font-medium text-text-primary truncate" title={act.title}>
                              {act.title || act.application}
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px] text-text-muted mt-0.5">
                              <span className="font-medium text-text-secondary">{act.application}</span>
                              {act.domain && act.domain.toLowerCase() !== act.application.toLowerCase() && (
                                <>
                                  <span>•</span>
                                  <span className="truncate">{act.domain}</span>
                                </>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {percent > 0 && (
                              <span className="text-[10px] font-mono text-text-muted bg-bg-secondary px-1.5 py-0.5 rounded border border-border-subtle">
                                {percent}%
                              </span>
                            )}
                            <span className="font-mono text-xs font-medium text-text-primary">
                              {mins > 0 ? `${mins}m` : "< 1m"}
                            </span>
                          </div>
                        </div>
                        {/* Contribution Proportion Bar */}
                        <div className="h-1 w-full bg-bg-secondary rounded-full overflow-hidden">
                          <div
                            className="h-full bg-text-primary/30 rounded-full transition-all duration-300"
                            style={{ width: `${Math.max(3, Math.min(100, percent))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </details>

          <TaskEvidenceSummary taskId={currentTask.id} sessions={sessions} />

          {/* SCHEDULE HISTORY DISCLOSURE */}
          {scheduleHistory.length > 0 && (
            <details className="space-y-3 pt-2 border-t border-border-subtle">
              <summary className="list-none flex items-center gap-2 cursor-pointer py-1">
                <History size={13} className="text-text-muted" />
                <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
                  Schedule history
                </span>
                <span className="text-xs font-mono text-text-muted bg-bg-secondary px-1.5 py-0.2 rounded border border-border-subtle">
                  {scheduleHistory.length}
                </span>
              </summary>

              <div className="p-4 rounded-xl bg-bg-secondary/30 border border-border-subtle space-y-3">
                <p className="text-xs text-text-muted leading-relaxed">
                  Days this task was previously scheduled for. Rescheduling never erases this record.
                </p>

                <div className="space-y-2 divide-y divide-border-subtle/30">
                  {[...scheduleHistory].reverse().map((move) => (
                    <div key={move.id} className="pt-2 first:pt-0 flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-mono text-text-secondary">
                        <span>{move.fromDate ?? "unscheduled"}</span>
                        <ArrowRight size={11} className="text-text-muted shrink-0" />
                        <span className="font-semibold text-text-primary">{move.toDate ?? "unscheduled"}</span>
                      </span>
                      <span className="font-mono text-[11px] text-text-muted shrink-0">
                        {format(new Date(move.changedAt), "MMM d, h:mm a")}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </details>
          )}

          {/* FOCUS REFLECTIONS DISCLOSURE */}
          <details className="space-y-3 pt-2 border-t border-border-subtle">
            <summary className="list-none flex items-center justify-between cursor-pointer py-1">
              <div className="flex items-center gap-2">
                <MessageSquare size={13} className="text-text-muted" />
                <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
                  Focus reflections
                </span>
                <span className="text-xs font-mono text-text-muted bg-bg-secondary px-1.5 py-0.2 rounded border border-border-subtle">
                  {checkIns.length}
                </span>
              </div>
            </summary>

            <div className="p-4 rounded-xl bg-bg-secondary/30 border border-border-subtle space-y-3">
              <p className="text-xs text-text-muted leading-relaxed">
                Intentional focus session debriefs and reflections recorded while executing this task.
              </p>

              {checkIns.length === 0 ? (
                <div className="py-2 text-center text-xs text-text-muted space-y-1">
                  <p>No reflections yet.</p>
                  <p className="text-[11px] text-text-muted">
                    Complete a focus session to add a reflection.
                  </p>
                </div>
              ) : (
                <div className="space-y-3 divide-y divide-border-subtle/40">
                  {checkIns.map((ci) => {
                    const isLate = (ci.source ?? "").includes("late");
                    const amendedCount = ci.amendmentCount ?? 0;
                    const isEditing =
                      composer?.kind === "amend" && composer.checkInId === ci.id;
                    return (
                      <div key={ci.id} className="pt-3 first:pt-0 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-text-muted">
                              {format(new Date(ci.createdAt), "MMM d, h:mm a")}
                            </span>
                            {ci.alignment && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-bg-secondary border border-border-subtle text-text-secondary">
                                {ci.alignment}
                              </span>
                            )}
                            {isLate && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-bg-secondary border border-dashed border-border-subtle text-text-muted">
                                added later
                              </span>
                            )}
                            {amendedCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400">
                                edited
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {ci.energy && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-mono text-text-muted bg-bg-secondary px-1.5 py-0.5 rounded border border-border-subtle">
                                <Zap size={9} className="text-amber-500" />
                                Energy: {ci.energy}
                              </span>
                            )}
                            {ci.focus && (
                              <span className="text-[10px] font-mono text-text-muted bg-bg-secondary px-1.5 py-0.5 rounded border border-border-subtle">
                                Focus: {ci.focus}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setComposer(
                                  isEditing ? null : { kind: "amend", checkInId: ci.id }
                                )
                              }
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium text-text-muted hover:text-text-primary border border-transparent hover:border-border-subtle transition-all cursor-pointer"
                              title="Revise this reflection (original is preserved)"
                            >
                              <Pencil size={11} />
                              <span>{isEditing ? "Close" : "Edit"}</span>
                            </button>
                          </div>
                        </div>

                        {(ci.outcome || ci.note) && (
                          <div className="text-xs text-text-primary bg-bg-secondary/50 rounded-lg p-2.5 border border-border-subtle leading-relaxed">
                            {ci.outcome || ci.note}
                          </div>
                        )}

                        {ci.blocker && (
                          <div className="inline-flex items-center gap-1.5 text-[11px] text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 px-2 py-1 rounded-md">
                            <AlertTriangle size={11} className="shrink-0" />
                            <span>Blocker: {ci.blocker}</span>
                          </div>
                        )}

                        {amendedCount > 0 && <ReflectionAmendmentHistory checkInId={ci.id} />}

                        {isEditing && (
                          <SessionReflectionComposer
                            mode="amend"
                            checkIn={{
                              id: ci.id,
                              activityAssessment: ci.activityAssessment,
                              energy: ci.energy,
                              outcome: ci.outcome,
                              note: ci.note,
                              amendmentCount: amendedCount,
                            }}
                            onDone={() => setComposer(null)}
                            onCancel={() => setComposer(null)}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </details>
        </div>

        {/* Footer provenance */}
        <div className="px-4 py-3 border-t border-tasks-divider bg-tasks-sidebar flex items-center justify-between gap-3 shrink-0">
          <div className="flex flex-col text-[11px] text-tasks-muted">
            {formatTaskProvenance(currentTask).map((t) => (
              <span key={t} className={t.startsWith("Completed:") ? "text-tasks-text" : undefined}>
                {t}
              </span>
            ))}
          </div>
        </div>
      </div>
  );

  const modals = (
    <>
      <FocusReflectionModal
        isOpen={Boolean(reflectionSession)}
        onClose={() => setReflectionSession(null)}
        session={reflectionSession}
      />

      <ConfirmDiscardModal
        isOpen={typeof confirmingDelete === "string" && confirmingDelete !== "task"}
        onConfirm={handleConfirmDeleteSession}
        onCancel={() => setConfirmingDelete(null)}
        isPending={deleteSessionMutation.isPending}
        title="Delete this focus session?"
        description="This will remove the session and its recorded time from your history. This action cannot be undone."
        confirmLabel="Delete Session"
        pendingLabel="Deleting..."
        cancelLabel="Keep Session"
      />
    </>
  );

  if (mode === "inline") {
    return (
      <>
        {inspectorPanel}
        {modals}
      </>
    );
  }

  return (
    <div className="fixed inset-0 z-50 overflow-hidden flex justify-end">
      <div
        className="fixed inset-0 bg-black/30 transition-opacity duration-150"
        onClick={onClose}
      />
      {inspectorPanel}
      {modals}
    </div>
  );
}
