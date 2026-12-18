import type { Task } from "@repo/types";
import type { UpdateTaskInput } from "@features/tasks/types";
import {
  compareByEffectiveDateAsc,
  dueDateKey,
  isOverdueTask,
  isTodayTask,
  isUpcomingTask,
} from "@features/tasks/lib/task-scopes";

/**
 * Canonical 5 smart-scope Kanban columns for `/tasks` Board view:
 *   Backlog | Overdue | Today | Upcoming | Done
 *
 * Placement uses the single source of truth from `task-scopes.ts` so every
 * actionable task appears in exactly the same scope as the matching List tab.
 *
 * Movement rules (Section 6.3):
 * - Overdue and Done are non-droppable read-only destinations (`droppable: false`).
 *   Completion happens via explicit checkbox/menu actions, never drag-as-date.
 * - Moving changes `productiveDate` only and preserves `dueAt`, `goalId`, and
 *   reschedule history.
 * - `validateBoardMove` checks whether the destination scope is actually
 *   reachable via `productiveDate` alone (e.g., a task with a deadline or active
 *   session cannot silently become Backlog by clearing `productiveDate`).
 */

export type BoardColumnId = "backlog" | "overdue" | "today" | "upcoming" | "done";

export interface BoardColumnDef {
  id: BoardColumnId;
  title: string;
  tooltip: string;
  emptyHint: string;
  droppable: boolean;
  quickAdd: boolean;
}

export const BOARD_COLUMNS: BoardColumnDef[] = [
  {
    id: "backlog",
    title: "Backlog",
    tooltip: "Unscheduled tasks with no work date and no deadline",
    emptyHint: "No unscheduled tasks",
    droppable: true,
    quickAdd: true,
  },
  {
    id: "overdue",
    title: "Overdue",
    tooltip: "Past-due or past-scheduled work awaiting an explicit decision",
    emptyHint: "Nothing overdue",
    droppable: false,
    quickAdd: false,
  },
  {
    id: "today",
    title: "Today",
    tooltip: "Tasks committed to the current productive day",
    emptyHint: "Nothing scheduled for today",
    droppable: true,
    quickAdd: true,
  },
  {
    id: "upcoming",
    title: "Upcoming",
    tooltip: "Tasks scheduled ahead — drop here to pick a future work date",
    emptyHint: "Nothing scheduled ahead",
    droppable: true,
    quickAdd: true,
  },
  {
    id: "done",
    title: "Done",
    tooltip: "Recent completions (complete or reopen via the task checkbox)",
    emptyHint: "No recent completions",
    droppable: false,
    quickAdd: false,
  },
];

const PRIORITY_WEIGHT: Record<Task["priority"], number> = {
  high: 0,
  medium: 1,
  low: 2,
  none: 3,
};

/** Presentational column ordering only (never persisted). */
export function compareForBoardColumn(a: Task, b: Task): number {
  const priorityOrder = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
  if (priorityOrder !== 0) return priorityOrder;
  const scopeOrder = compareByEffectiveDateAsc(a, b);
  if (scopeOrder !== 0) return scopeOrder;
  return a.title.localeCompare(b.title);
}

/** Recent-first sorting for Done column. */
export function compareForDoneColumn(a: Task, b: Task): number {
  const ca = a.completedAt ? Date.parse(a.completedAt) : 0;
  const cb = b.completedAt ? Date.parse(b.completedAt) : 0;
  if (ca !== cb) return cb - ca;
  return compareByEffectiveDateAsc(a, b);
}

/** Mutually exclusive smart-scope classification; returns null for cancelled. */
export function boardScopeForTask(
  task: Task,
  targetDate: string,
  todayGoalIds: Set<string>
): BoardColumnId | null {
  if (task.status === "cancelled") return null;
  if (task.status === "done") return "done";
  if (isTodayTask(task, targetDate, todayGoalIds)) return "today";
  if (isOverdueTask(task, targetDate, todayGoalIds)) return "overdue";
  if (isUpcomingTask(task, targetDate, todayGoalIds)) return "upcoming";
  return "backlog";
}

/** Groups tasks into the 5 smart-scope columns with zero duplicates. */
export function groupTasksForBoard(
  tasks: Task[],
  targetDate: string,
  todayGoalIds: Set<string>
): Record<BoardColumnId, Task[]> {
  const grouped: Record<BoardColumnId, Task[]> = {
    backlog: [],
    overdue: [],
    today: [],
    upcoming: [],
    done: [],
  };

  for (const task of tasks) {
    const column = boardScopeForTask(task, targetDate, todayGoalIds);
    if (column) grouped[column].push(task);
  }

  for (const column of BOARD_COLUMNS) {
    grouped[column.id].sort(
      column.id === "done" ? compareForDoneColumn : compareForBoardColumn
    );
  }

  return grouped;
}

export type BoardMoveValidation =
  | { allowed: true }
  | { allowed: false; reason: string };

/**
 * Verifies whether moving `task` into `column` via `productiveDate` alone
 * can succeed under canonical `task-scopes.ts` rules without silently
 * mutating `dueAt`, `goalId`, or active session state.
 */
export function validateBoardMove(
  task: Task,
  column: BoardColumnId,
  targetDate: string,
  todayGoalIds: Set<string>,
  pickedDate?: string
): BoardMoveValidation {
  if (column === "overdue") {
    return {
      allowed: false,
      reason: "Overdue is derived automatically from missed dates and cannot be a drop target.",
    };
  }
  if (column === "done") {
    return {
      allowed: false,
      reason: "Use the task checkbox to mark a task complete or reopen it.",
    };
  }
  if (task.status === "done") {
    return {
      allowed: false,
      reason: "Reopen completed tasks via their checkbox before rescheduling.",
    };
  }

  if (column === "backlog") {
    if (task.hasActiveSession) {
      return {
        allowed: false,
        reason: "Cannot move to Backlog while a focus session is active on this task.",
      };
    }
    if (dueDateKey(task.dueAt) !== null) {
      return {
        allowed: false,
        reason: "This task carries a deadline, so clearing its work date keeps it in Today, Overdue, or Upcoming. Clear or edit its deadline in the inspector.",
      };
    }
    if (task.goalId && todayGoalIds.has(task.goalId)) {
      return {
        allowed: false,
        reason: "Tasks linked to today's goals stay in Today until unlinked in the inspector.",
      };
    }
    return { allowed: true };
  }

  if (column === "upcoming") {
    if (task.hasActiveSession) {
      return {
        allowed: false,
        reason: "Cannot move to Upcoming while a focus session is active on this task.",
      };
    }
    const due = dueDateKey(task.dueAt);
    if (due !== null && due <= targetDate) {
      return {
        allowed: false,
        reason: `This task has a deadline on or before today (${due}), so moving its work date forward leaves it in ${
          due === targetDate ? "Today" : "Overdue"
        }. Update the deadline in the inspector to move it to Upcoming.`,
      };
    }
    if (pickedDate !== undefined && pickedDate <= targetDate) {
      return {
        allowed: false,
        reason: "Choose a future work date after today to place a task in Upcoming.",
      };
    }
    return { allowed: true };
  }

  // "today" is always reachable by setting productiveDate = targetDate
  return { allowed: true };
}

export type BoardMove =
  | { kind: "patch"; input: UpdateTaskInput }
  | { kind: "pick-day" };

export function movePatchForTaskToColumn(
  _task: Task,
  column: BoardColumnId,
  targetDate: string
): BoardMove {
  switch (column) {
    case "backlog":
      return { kind: "patch", input: { productiveDate: null } };
    case "today":
      return { kind: "patch", input: { productiveDate: targetDate } };
    case "upcoming":
      return { kind: "pick-day" };
    case "overdue":
    case "done":
    default:
      return { kind: "patch", input: {} };
  }
}

export function estimateLabel(task: Task): string | null {
  if (task.plannedDurationMinutes == null) return null;
  return `~${task.plannedDurationMinutes}m`;
}

export function shortDayLabel(yyyyMmDd: string, targetDate: string): string {
  if (yyyyMmDd === targetDate) return "Today";
  const ms =
    new Date(`${yyyyMmDd}T12:00:00Z`).getTime() -
    new Date(`${targetDate}T12:00:00Z`).getTime();
  const diffDays = Math.round(ms / 86_400_000);
  if (diffDays === 1) return "Tomorrow";
  if (diffDays === -1) return "Yesterday";
  return new Date(`${yyyyMmDd}T12:00:00Z`).toLocaleDateString(undefined, {
    weekday: "short",
    month: "numeric",
    day: "numeric",
  });
}

export { dueDateKey };

export const BOARD_COLUMN_ORDER_STORAGE_KEY = "productivehix:tasks:board-column-order";

export const DEFAULT_BOARD_COLUMN_ORDER: BoardColumnId[] = [
  "backlog",
  "overdue",
  "today",
  "upcoming",
  "done",
];

/** Ensures a persisted column order contains each of the 5 columns exactly once. */
export function normalizeBoardColumnOrder(raw: unknown): BoardColumnId[] {
  if (!Array.isArray(raw)) return [...DEFAULT_BOARD_COLUMN_ORDER];
  const validIds = new Set<BoardColumnId>(DEFAULT_BOARD_COLUMN_ORDER);
  const seen = new Set<BoardColumnId>();
  const result: BoardColumnId[] = [];
  for (const item of raw) {
    if (typeof item === "string" && validIds.has(item as BoardColumnId) && !seen.has(item as BoardColumnId)) {
      seen.add(item as BoardColumnId);
      result.push(item as BoardColumnId);
    }
  }
  for (const id of DEFAULT_BOARD_COLUMN_ORDER) {
    if (!seen.has(id)) result.push(id);
  }
  return result;
}

export function orderedBoardColumns(order: BoardColumnId[]): BoardColumnDef[] {
  const byId = new Map(BOARD_COLUMNS.map((c) => [c.id, c]));
  return normalizeBoardColumnOrder(order)
    .map((id) => byId.get(id))
    .filter((c): c is BoardColumnDef => Boolean(c));
}

export function reorderBoardColumns(
  order: BoardColumnId[],
  fromId: BoardColumnId,
  toId: BoardColumnId
): BoardColumnId[] {
  const normalized = normalizeBoardColumnOrder(order);
  const fromIndex = normalized.indexOf(fromId);
  const toIndex = normalized.indexOf(toId);
  if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return normalized;
  const next = [...normalized];
  const [moved] = next.splice(fromIndex, 1);
  if (moved) next.splice(toIndex, 0, moved);
  return next;
}

export function moveBoardColumnToPosition(
  order: BoardColumnId[],
  columnId: BoardColumnId,
  targetIndex: number
): BoardColumnId[] {
  const normalized = normalizeBoardColumnOrder(order);
  const current = normalized.indexOf(columnId);
  if (current === -1) return normalized;
  const bounded = Math.max(0, Math.min(normalized.length - 1, targetIndex));
  if (current === bounded) return normalized;
  const next = [...normalized];
  const [moved] = next.splice(current, 1);
  if (moved) next.splice(bounded, 0, moved);
  return next;
}
