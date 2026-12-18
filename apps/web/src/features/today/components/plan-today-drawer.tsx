"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ListTodo,
  MoreHorizontal,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type { DailyGoal, GoalOutcome, Task } from "@repo/types";
import { FloatingMenu, PlannedFocusPicker, formatPlannedDuration } from "@features/tasks";
import { formatFullDayHeading } from "../lib/today-plan";

export interface PlanDraftNewTask {
  localId: string;
  title: string;
  plannedDurationMinutes: number | null;
}

export interface PlanDraftGoal {
  localKey: string;
  id?: string;
  title: string;
  outcome?: GoalOutcome | null;
  newTasks: PlanDraftNewTask[];
}

export interface PlanTodayDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  date: string;
  goals: DailyGoal[];
  tasks: Task[];
  onSavePlan: (
    goals: Array<{
      id?: string;
      title: string;
      order: number;
      outcome?: GoalOutcome | null;
      newTasks?: Array<{
        title: string;
        plannedDurationMinutes: number | null;
        productiveDate: string;
        priority: "medium" | "low" | "high" | "urgent";
      }>;
    }>,
  ) => Promise<void>;
  onRefetchPlan?: () => Promise<unknown>;
  returnFocusToRef?: React.RefObject<HTMLElement | null>;
}

function makeLocalKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function serializeDraftSnapshot(drafts: PlanDraftGoal[]): string {
  return JSON.stringify(
    drafts.map((g) => ({
      id: g.id ?? null,
      title: g.title,
      newTasks: g.newTasks.map((t) => ({
        title: t.title,
        mins: t.plannedDurationMinutes,
      })),
    })),
  );
}

export function PlanTodayDrawer({
  isOpen,
  onClose,
  date,
  goals,
  tasks,
  onSavePlan,
  onRefetchPlan,
  returnFocusToRef,
}: PlanTodayDrawerProps) {
  const [draftGoals, setDraftGoals] = useState<PlanDraftGoal[]>([]);
  const [initialSnapshot, setInitialSnapshot] = useState("");
  const [openDate, setOpenDate] = useState(date);
  const [addingUnderKey, setAddingUnderKey] = useState<string | null>(null);
  const [subTaskTitle, setSubTaskTitle] = useState("");
  const [subTaskDuration, setSubTaskDuration] = useState<number | null>(60);
  const [subTaskError, setSubTaskError] = useState<string | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [needsReconcileAfterFailure, setNeedsReconcileAfterFailure] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [pendingDeleteConfirm, setPendingDeleteConfirm] = useState<{
    localKey: string;
    title: string;
    linkedCount: number;
  } | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const prevOpenRef = useRef(false);

  // Initialize draft ONLY on closed -> open transition so background refetches
  // never wipe user edits or silently replace yesterday's dirty draft.
  useEffect(() => {
    if (isOpen && !prevOpenRef.current) {
      const sorted = [...goals].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const seeded: PlanDraftGoal[] =
        sorted.length > 0
          ? sorted.map((g) => ({
              localKey: g.id,
              id: g.id,
              title: g.title,
              outcome: g.outcome ?? null,
              newTasks: [],
            }))
          : [
              {
                localKey: makeLocalKey("new-goal"),
                title: "",
                outcome: null,
                newTasks: [],
              },
            ];
      setDraftGoals(seeded);
      setInitialSnapshot(serializeDraftSnapshot(seeded));
      setOpenDate(date);
      setAddingUnderKey(null);
      setSubTaskTitle("");
      setSubTaskDuration(60);
      setSubTaskError(null);
      setSaveError(null);
      setNeedsReconcileAfterFailure(false);
      setConfirmDiscardOpen(false);
      setPendingDeleteConfirm(null);
    }
    if (!isOpen && prevOpenRef.current) {
      // Restore focus to invoking trigger when closed
      window.setTimeout(() => {
        returnFocusToRef?.current?.focus();
      }, 0);
    }
    prevOpenRef.current = isOpen;
  }, [isOpen, goals, date, returnFocusToRef]);

  const isDirty = useMemo(() => {
    if (!isOpen) return false;
    if (subTaskTitle.trim().length > 0) return true;
    return serializeDraftSnapshot(draftGoals) !== initialSnapshot;
  }, [draftGoals, initialSnapshot, isOpen, subTaskTitle]);

  const dayRolledWhileDirty = isOpen && isDirty && openDate !== date;

  const handleRequestClose = () => {
    if (isSaving) return;
    if (isDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    onClose();
  };

  // Focus trap + Escape handling inside modal
  useEffect(() => {
    if (!isOpen) return;
    const panel = dialogRef.current;
    if (panel) {
      const firstInput = panel.querySelector<HTMLElement>(
        "input, button:not([disabled]), select, textarea",
      );
      firstInput?.focus();
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (pendingDeleteConfirm) {
          setPendingDeleteConfirm(null);
        } else if (confirmDiscardOpen) {
          setConfirmDiscardOpen(false);
        } else if (addingUnderKey) {
          setAddingUnderKey(null);
          setSubTaskTitle("");
          setSubTaskError(null);
        } else {
          handleRequestClose();
        }
        return;
      }

      if (e.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, confirmDiscardOpen, pendingDeleteConfirm, addingUnderKey, isDirty, isSaving]);

  if (!isOpen) return null;

  const formattedDate = formatFullDayHeading(openDate);

  const handleUpdateTitle = (localKey: string, nextTitle: string) => {
    setSaveError(null);
    setDraftGoals((prev) =>
      prev.map((g) => (g.localKey === localKey ? { ...g, title: nextTitle } : g)),
    );
  };

  const handleAddGoal = () => {
    setSaveError(null);
    setDraftGoals((prev) => [
      ...prev,
      {
        localKey: makeLocalKey("new-goal"),
        title: "",
        outcome: null,
        newTasks: [],
      },
    ]);
  };

  const handleMoveGoal = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= draftGoals.length) return;
    setDraftGoals((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(nextIdx, 0, item);
      return next;
    });
  };

  const handleRemoveGoalRequest = (g: PlanDraftGoal) => {
    const linkedCount = g.id
      ? tasks.filter((t) => t.goalId === g.id && t.status !== "cancelled").length
      : 0;
    if (g.id && (linkedCount > 0 || g.outcome)) {
      setPendingDeleteConfirm({
        localKey: g.localKey,
        title: g.title.trim() || "Untitled goal",
        linkedCount,
      });
      return;
    }
    setDraftGoals((prev) => prev.filter((item) => item.localKey !== g.localKey));
  };

  const handleStageSupportingTask = (localKey: string) => {
    const clean = subTaskTitle.trim();
    if (!clean) {
      setSubTaskError("Enter a supporting task title.");
      return;
    }
    if (
      subTaskDuration != null &&
      (subTaskDuration < 5 || subTaskDuration > 720)
    ) {
      setSubTaskError("Goal task estimate must be between 5m and 12h (720m).");
      return;
    }
    setDraftGoals((prev) =>
      prev.map((g) =>
        g.localKey === localKey
          ? {
              ...g,
              newTasks: [
                ...g.newTasks,
                {
                  localId: makeLocalKey("subtask"),
                  title: clean,
                  plannedDurationMinutes: subTaskDuration,
                },
              ],
            }
          : g,
      ),
    );
    setSubTaskTitle("");
    setSubTaskDuration(60);
    setSubTaskError(null);
    setAddingUnderKey(null);
  };

  const handleRemoveStagedTask = (goalKey: string, localId: string) => {
    setDraftGoals((prev) =>
      prev.map((g) =>
        g.localKey === goalKey
          ? { ...g, newTasks: g.newTasks.filter((t) => t.localId !== localId) }
          : g,
      ),
    );
  };

  const handleSave = async () => {
    if (isSaving) return;
    if (dayRolledWhileDirty) {
      setSaveError(
        `The productive day changed to ${formatFullDayHeading(date)} while this draft was open. Refresh the plan before saving.`,
      );
      return;
    }
    if (needsReconcileAfterFailure) {
      setSaveError(
        "The previous save failed or timed out. Reconcile with the server before retrying so tasks are not duplicated.",
      );
      return;
    }

    // Never silently delete existing goals whose titles were cleared
    const blankExistingIdx = draftGoals.findIndex(
      (g) => Boolean(g.id) && g.title.trim().length === 0,
    );
    if (blankExistingIdx !== -1) {
      setSaveError(
        `Goal ${blankExistingIdx + 1} cannot have an empty title. Restore a title or remove it explicitly from its menu.`,
      );
      return;
    }

    // Also block saving a brand-new goal that still has queued sub-tasks without a goal title
    const blankNewWithSubtasks = draftGoals.findIndex(
      (g) => !g.id && g.title.trim().length === 0 && g.newTasks.length > 0,
    );
    if (blankNewWithSubtasks !== -1) {
      setSaveError(
        `Goal ${blankNewWithSubtasks + 1} needs a title before saving its supporting tasks.`,
      );
      return;
    }

    const payloadGoals = draftGoals
      .filter((g) => Boolean(g.id) || g.title.trim().length > 0)
      .map((g, idx) => ({
        ...(g.id ? { id: g.id } : {}),
        title: g.title.trim(),
        order: idx,
        ...(g.outcome !== undefined ? { outcome: g.outcome } : {}),
        ...(g.newTasks.length > 0
          ? {
              newTasks: g.newTasks.map((t) => ({
                title: t.title,
                plannedDurationMinutes: t.plannedDurationMinutes,
                productiveDate: openDate,
                priority: "medium" as const,
              })),
            }
          : {}),
      }));

    setIsSaving(true);
    setSaveError(null);
    try {
      await onSavePlan(payloadGoals);
      onClose();
    } catch (err) {
      setNeedsReconcileAfterFailure(true);
      setSaveError(
        err instanceof Error
          ? err.message
          : "Could not save plan. Refresh and reconcile before retrying.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleReconcileRefresh = async () => {
    setSaveError(null);
    setNeedsReconcileAfterFailure(false);
    if (onRefetchPlan) {
      await onRefetchPlan();
    }
    const sorted = [...goals].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const reseeded: PlanDraftGoal[] = sorted.map((g) => ({
      localKey: g.id,
      id: g.id,
      title: g.title,
      outcome: g.outcome ?? null,
      newTasks: [],
    }));
    setDraftGoals(
      reseeded.length > 0
        ? reseeded
        : [{ localKey: makeLocalKey("new-goal"), title: "", outcome: null, newTasks: [] }],
    );
    setInitialSnapshot(serializeDraftSnapshot(reseeded));
    setOpenDate(date);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-plan-title"
      className="fixed inset-0 z-50 overflow-hidden"
    >
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
        onClick={handleRequestClose}
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex">
        <div
          ref={dialogRef}
          className="w-screen max-w-[520px] bg-tasks-card border-l border-tasks-divider shadow-2xl flex flex-col justify-between text-tasks-text"
        >
          {/* Header */}
          <div className="px-6 pt-6 pb-4 flex items-start justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <h2
                id="edit-plan-title"
                className="text-[22px] leading-[28px] font-semibold tracking-[-0.02em] text-tasks-text"
              >
                Edit plan
              </h2>
              <p className="text-[13.5px] leading-[20px] text-tasks-muted truncate">
                {formattedDate}
              </p>
            </div>

            <button
              type="button"
              onClick={handleRequestClose}
              aria-label="Close Edit plan"
              className="h-9 w-9 inline-flex items-center justify-center rounded-[8px] text-tasks-muted hover:text-tasks-text hover:bg-tasks-card-hover/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          {/* Alerts / Guards */}
          {(saveError || dayRolledWhileDirty) && (
            <div
              role="alert"
              className="mx-6 mb-3 rounded-[8px] border border-tasks-late/35 bg-tasks-late/10 px-3.5 py-2.5 text-[12.5px] text-tasks-late space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {saveError ??
                    "The productive day rolled over while your draft was open."}
                </span>
              </div>
              {(needsReconcileAfterFailure || dayRolledWhileDirty) && (
                <button
                  type="button"
                  onClick={() => void handleReconcileRefresh()}
                  className="underline font-medium cursor-pointer"
                >
                  Refresh from server & reconcile
                </button>
              )}
            </div>
          )}

          {pendingDeleteConfirm && (
            <div
              role="alertdialog"
              aria-label="Confirm goal removal"
              className="mx-6 mb-3 rounded-[8px] border border-tasks-late/40 bg-tasks-late/10 p-3.5 text-[13px] space-y-2.5"
            >
              <p className="font-medium text-tasks-text">
                Remove &ldquo;{pendingDeleteConfirm.title}&rdquo;?
              </p>
              <p className="text-[12.5px] text-tasks-muted">
                {pendingDeleteConfirm.linkedCount > 0
                  ? `${pendingDeleteConfirm.linkedCount} linked ${
                      pendingDeleteConfirm.linkedCount === 1 ? "task" : "tasks"
                    } will move to Other tasks when you save.`
                  : "Any recorded goal outcome will be removed when you save."}
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingDeleteConfirm(null)}
                  className="h-8 px-3 rounded-[8px] border border-tasks-edge bg-tasks-card text-[12.5px] text-tasks-text cursor-pointer"
                >
                  Keep goal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const key = pendingDeleteConfirm.localKey;
                    setPendingDeleteConfirm(null);
                    setDraftGoals((prev) => prev.filter((g) => g.localKey !== key));
                  }}
                  className="h-8 px-3 rounded-[8px] bg-tasks-late text-white text-[12.5px] font-medium cursor-pointer"
                >
                  Remove goal
                </button>
              </div>
            </div>
          )}

          {confirmDiscardOpen && (
            <div
              role="alertdialog"
              aria-label="Discard unsaved plan changes"
              className="mx-6 mb-3 rounded-[8px] border border-tasks-edge bg-tasks-sidebar p-3.5 text-[13px] space-y-2.5"
            >
              <p className="font-medium text-tasks-text">
                Discard unsaved changes to today&apos;s plan?
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDiscardOpen(false)}
                  className="h-8 px-3 rounded-[8px] border border-tasks-edge bg-tasks-card text-[12.5px] text-tasks-text cursor-pointer"
                >
                  Keep editing
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDiscardOpen(false);
                    onClose();
                  }}
                  className="h-8 px-3 rounded-[8px] bg-tasks-late text-white text-[12.5px] font-medium cursor-pointer"
                >
                  Discard
                </button>
              </div>
            </div>
          )}

          {/* Body: Goal sections + Supporting tasks */}
          <div className="flex-1 overflow-y-auto px-6 pb-6 space-y-7">
            {draftGoals.map((g, idx) => {
              const existingTasks = g.id
                ? tasks.filter(
                    (t) =>
                      t.goalId === g.id &&
                      t.status !== "cancelled" &&
                      t.status !== "done",
                  )
                : [];
              const isAddingSubtaskHere = addingUnderKey === g.localKey;

              return (
                <GoalEditorBlock
                  key={g.localKey}
                  index={idx}
                  totalCount={draftGoals.length}
                  goal={g}
                  existingTasks={existingTasks}
                  isAddingSubtaskHere={isAddingSubtaskHere}
                  subTaskTitle={subTaskTitle}
                  subTaskDuration={subTaskDuration}
                  subTaskError={subTaskError}
                  onTitleChange={(val) => handleUpdateTitle(g.localKey, val)}
                  onMoveUp={() => handleMoveGoal(idx, -1)}
                  onMoveDown={() => handleMoveGoal(idx, 1)}
                  onRemove={() => handleRemoveGoalRequest(g)}
                  onOpenAddSubtask={() => {
                    setAddingUnderKey(g.localKey);
                    setSubTaskTitle("");
                    setSubTaskDuration(60);
                    setSubTaskError(null);
                  }}
                  onCloseAddSubtask={() => {
                    setAddingUnderKey(null);
                    setSubTaskTitle("");
                    setSubTaskError(null);
                  }}
                  onSubTaskTitleChange={(v) => {
                    setSubTaskTitle(v);
                    if (subTaskError) setSubTaskError(null);
                  }}
                  onSubTaskDurationChange={setSubTaskDuration}
                  onConfirmSubTask={() => handleStageSupportingTask(g.localKey)}
                  onRemoveStagedTask={(localId) =>
                    handleRemoveStagedTask(g.localKey, localId)
                  }
                />
              );
            })}

            <div>
              <button
                type="button"
                onClick={handleAddGoal}
                disabled={draftGoals.length >= 5}
                className="inline-flex items-center gap-2 h-9 px-3.5 rounded-[8px] border border-tasks-edge bg-transparent hover:bg-tasks-card-hover/40 text-[13.5px] font-medium text-tasks-text cursor-pointer disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
              >
                <Plus size={15} aria-hidden="true" />
                <span>Add goal</span>
              </button>
            </div>
          </div>

          {/* Sticky Footer */}
          <div className="px-6 py-4 border-t border-tasks-divider bg-tasks-card flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={handleRequestClose}
              disabled={isSaving}
              className="h-9 px-4 rounded-[8px] text-[13.5px] font-medium text-tasks-muted hover:text-tasks-text cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={isSaving || needsReconcileAfterFailure}
              className="h-9 px-4 rounded-[8px] bg-tasks-btn text-tasks-btn-text text-[13.5px] font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
            >
              {isSaving ? "Saving..." : "Save plan"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function GoalEditorBlock({
  index,
  totalCount,
  goal,
  existingTasks,
  isAddingSubtaskHere,
  subTaskTitle,
  subTaskDuration,
  subTaskError,
  onTitleChange,
  onMoveUp,
  onMoveDown,
  onRemove,
  onOpenAddSubtask,
  onCloseAddSubtask,
  onSubTaskTitleChange,
  onSubTaskDurationChange,
  onConfirmSubTask,
  onRemoveStagedTask,
}: {
  index: number;
  totalCount: number;
  goal: PlanDraftGoal;
  existingTasks: Task[];
  isAddingSubtaskHere: boolean;
  subTaskTitle: string;
  subTaskDuration: number | null;
  subTaskError: string | null;
  onTitleChange: (title: string) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  onOpenAddSubtask: () => void;
  onCloseAddSubtask: () => void;
  onSubTaskTitleChange: (v: string) => void;
  onSubTaskDurationChange: (mins: number | null) => void;
  onConfirmSubTask: () => void;
  onRemoveStagedTask: (localId: string) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={`goal-input-${goal.localKey}`}
          className="text-[13px] font-medium text-tasks-muted"
        >
          Goal {index + 1}
        </label>

        <button
          ref={menuBtnRef}
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label={`Goal ${index + 1} options`}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          className="h-8 w-8 inline-flex items-center justify-center rounded-[8px] text-tasks-muted hover:text-tasks-text hover:bg-tasks-card-hover/50 cursor-pointer"
        >
          <MoreHorizontal size={15} aria-hidden="true" />
        </button>

        <FloatingMenu
          open={menuOpen}
          anchorRef={menuBtnRef}
          onClose={() => setMenuOpen(false)}
          align="right"
        >
          <div role="menu" aria-label={`Goal ${index + 1} menu`} className="min-w-[165px] py-1 text-[13px] text-tasks-text">
            {index > 0 && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onMoveUp();
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-tasks-card-hover flex items-center gap-2 cursor-pointer"
              >
                <ArrowUp size={13} aria-hidden="true" />
                <span>Move up</span>
              </button>
            )}
            {index < totalCount - 1 && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onMoveDown();
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-tasks-card-hover flex items-center gap-2 cursor-pointer"
              >
                <ArrowDown size={13} aria-hidden="true" />
                <span>Move down</span>
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onRemove();
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-tasks-late/10 text-tasks-late flex items-center gap-2 cursor-pointer"
            >
              <Trash2 size={13} aria-hidden="true" />
              <span>Remove goal</span>
            </button>
          </div>
        </FloatingMenu>
      </div>

      <input
        id={`goal-input-${goal.localKey}`}
        type="text"
        value={goal.title}
        onChange={(e) => onTitleChange(e.target.value)}
        placeholder={`Goal ${index + 1} title`}
        className="w-full h-11 px-3.5 rounded-[8px] border border-tasks-edge bg-tasks-sidebar text-[15px] font-medium text-tasks-text placeholder:text-tasks-muted outline-none focus:border-tasks-accent"
      />

      {/* Existing linked tasks (read-only reference, never reposted as newTasks) */}
      {(existingTasks.length > 0 || goal.newTasks.length > 0) && (
        <ul className="space-y-2 pl-1.5">
          {existingTasks.map((t) => (
            <li
              key={t.id}
              className="flex items-center justify-between gap-2 text-[14px] leading-[20px] text-tasks-text"
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <ListTodo size={15} className="text-tasks-muted shrink-0" aria-hidden="true" />
                <span className="truncate">{t.title}</span>
              </span>
              {t.plannedDurationMinutes != null && t.plannedDurationMinutes > 0 && (
                <span className="text-[12px] text-tasks-muted tabular-nums shrink-0">
                  {formatPlannedDuration(t.plannedDurationMinutes)}
                </span>
              )}
            </li>
          ))}

          {goal.newTasks.map((nt) => (
            <li
              key={nt.localId}
              className="flex items-center justify-between gap-2 text-[14px] leading-[20px] text-tasks-text"
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <ListTodo size={15} className="text-tasks-accent shrink-0" aria-hidden="true" />
                <span className="truncate">{nt.title}</span>
                <span className="text-[11px] text-tasks-accent">(new)</span>
              </span>
              <span className="inline-flex items-center gap-2 shrink-0">
                {nt.plannedDurationMinutes != null && (
                  <span className="text-[12px] text-tasks-muted tabular-nums">
                    {formatPlannedDuration(nt.plannedDurationMinutes)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onRemoveStagedTask(nt.localId)}
                  aria-label={`Remove queued task ${nt.title}`}
                  className="text-tasks-muted hover:text-tasks-late cursor-pointer"
                >
                  <X size={13} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {/* + Add supporting task */}
      {isAddingSubtaskHere ? (
        <div className="rounded-[8px] border border-tasks-edge bg-tasks-sidebar p-3 space-y-2.5">
          <input
            type="text"
            autoFocus
            value={subTaskTitle}
            onChange={(e) => onSubTaskTitleChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onConfirmSubTask();
              }
            }}
            placeholder="Supporting task title..."
            aria-label="Supporting task title"
            className="w-full h-9 px-2.5 rounded-[6px] border border-tasks-edge bg-tasks-card text-[14px] text-tasks-text placeholder:text-tasks-muted outline-none focus:border-tasks-accent"
          />
          {subTaskError && (
            <p role="alert" className="text-[12px] text-tasks-late">
              {subTaskError}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PlannedFocusPicker
              value={subTaskDuration}
              onChange={onSubTaskDurationChange}
              variant="tasks"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCloseAddSubtask}
                className="h-8 px-2.5 rounded-[6px] text-[12.5px] text-tasks-muted hover:text-tasks-text cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirmSubTask}
                className="h-8 px-3 rounded-[6px] bg-tasks-btn text-tasks-btn-text text-[12.5px] font-medium cursor-pointer"
              >
                Add supporting task
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={onOpenAddSubtask}
          className="inline-flex items-center gap-2 text-[13.5px] font-medium text-tasks-accent hover:underline pl-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent rounded"
        >
          <Plus size={14} aria-hidden="true" />
          <span>Add supporting task</span>
        </button>
      )}
    </section>
  );
}
