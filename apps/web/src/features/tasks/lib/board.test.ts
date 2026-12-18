/**
 * Board correctness guard:
 * - Preserves the 5 smart-scope columns (`Backlog | Overdue | Today | Upcoming | Done`)
 *   partitioned strictly via `task-scopes.ts`.
 * - Verifies `validateBoardMove`: Overdue and Done are read-only drop destinations;
 *   Backlog blocks tasks with deadlines, active sessions, or today-goal links rather than
 *   silently wiping them; Upcoming validates future dates and blocks due-today/past-due
 *   tasks whose deadline prevents Upcoming placement.
 */
import { describe, it, expect } from "vitest";
import type { Task } from "@repo/types";
import {
  BOARD_COLUMNS,
  boardScopeForTask,
  compareForBoardColumn,
  compareForDoneColumn,
  estimateLabel,
  groupTasksForBoard,
  movePatchForTaskToColumn,
  normalizeBoardColumnOrder,
  orderedBoardColumns,
  reorderBoardColumns,
  moveBoardColumnToPosition,
  DEFAULT_BOARD_COLUMN_ORDER,
  shortDayLabel,
  validateBoardMove,
} from "./board";

const TARGET = "2026-09-30";
const NO_GOALS = new Set<string>();
const GOALS = new Set<string>(["g-today"]);

function dueAtFor(day: string): string {
  return new Date(`${day}T12:00:00`).toISOString();
}

function makeTask(overrides: Partial<Task>): Task {
  return {
    id: "t1",
    userId: "u1",
    title: "board test task",
    description: null,
    status: "todo",
    priority: "medium",
    plannedDurationMinutes: 30,
    plannedStart: null,
    actualDurationSeconds: 0,
    dueAt: null,
    completedAt: null,
    goalId: null,
    goalTitle: null,
    productiveDate: null,
    createdAt: "2026-09-29T10:00:00.000Z",
    updatedAt: "2026-09-29T10:00:00.000Z",
    sessionsCount: 0,
    hasActiveSession: false,
    ...overrides,
  } as Task;
}

describe("boardScopeForTask: canonical 5 smart-scope partition", () => {
  it("done status lands in Done and cancelled is excluded", () => {
    expect(
      boardScopeForTask(makeTask({ status: "done", productiveDate: "2026-09-26" }), TARGET, NO_GOALS)
    ).toBe("done");
    expect(
      boardScopeForTask(makeTask({ status: "cancelled", productiveDate: TARGET }), TARGET, NO_GOALS)
    ).toBeNull();
  });

  it("partitions Backlog, Overdue, Today, Upcoming identically to task-scopes", () => {
    expect(boardScopeForTask(makeTask({}), TARGET, NO_GOALS)).toBe("backlog");
    expect(boardScopeForTask(makeTask({ productiveDate: TARGET }), TARGET, NO_GOALS)).toBe("today");
    expect(boardScopeForTask(makeTask({ productiveDate: "2026-09-27" }), TARGET, NO_GOALS)).toBe("overdue");
    expect(boardScopeForTask(makeTask({ productiveDate: "2026-10-02" }), TARGET, NO_GOALS)).toBe("upcoming");
    expect(boardScopeForTask(makeTask({ dueAt: dueAtFor("2026-09-27") }), TARGET, NO_GOALS)).toBe("overdue");
  });
});

describe("groupTasksForBoard: mutually exclusive partition", () => {
  it("places every non-cancelled task in exactly one column", () => {
    const tasks = [
      makeTask({ id: "a", productiveDate: "2026-09-27" }),
      makeTask({ id: "b", productiveDate: TARGET }),
      makeTask({ id: "c", productiveDate: "2026-10-02" }),
      makeTask({ id: "d" }),
      makeTask({ id: "e", status: "done", completedAt: "2026-09-30T08:00:00Z" }),
      makeTask({ id: "f", status: "cancelled", productiveDate: TARGET }),
    ];
    const grouped = groupTasksForBoard(tasks, TARGET, NO_GOALS);
    expect(grouped.overdue.map((t) => t.id)).toEqual(["a"]);
    expect(grouped.today.map((t) => t.id)).toEqual(["b"]);
    expect(grouped.upcoming.map((t) => t.id)).toEqual(["c"]);
    expect(grouped.backlog.map((t) => t.id)).toEqual(["d"]);
    expect(grouped.done.map((t) => t.id)).toEqual(["e"]);
  });

  it("sorts done newest first and actionable by priority then effective date", () => {
    const grouped = groupTasksForBoard(
      [
        makeTask({ id: "low1", title: "Charlie", priority: "low" }),
        makeTask({ id: "high1", title: "Alpha", priority: "high" }),
        makeTask({ id: "d1", status: "done", completedAt: "2026-09-28T08:00:00Z" }),
        makeTask({ id: "d2", status: "done", completedAt: "2026-09-30T08:00:00Z" }),
      ],
      TARGET,
      NO_GOALS
    );
    expect(grouped.backlog.map((t) => t.id)).toEqual(["high1", "low1"]);
    expect(grouped.done.map((t) => t.id)).toEqual(["d2", "d1"]);
  });
});

describe("validateBoardMove & movePatchForTaskToColumn", () => {
  it("refuses Overdue and Done as drop targets", () => {
    const t = makeTask({});
    expect(validateBoardMove(t, "overdue", TARGET, NO_GOALS).allowed).toBe(false);
    expect(validateBoardMove(t, "done", TARGET, NO_GOALS).allowed).toBe(false);
    expect(BOARD_COLUMNS.filter((c) => !c.droppable).map((c) => c.id)).toEqual(["overdue", "done"]);
  });

  it("blocks Backlog drop when task has a deadline, active session, or today goal", () => {
    expect(
      validateBoardMove(makeTask({ dueAt: dueAtFor("2026-10-02") }), "backlog", TARGET, NO_GOALS).allowed
    ).toBe(false);
    expect(
      validateBoardMove(makeTask({ hasActiveSession: true }), "backlog", TARGET, NO_GOALS).allowed
    ).toBe(false);
    expect(
      validateBoardMove(makeTask({ goalId: "g-today" }), "backlog", TARGET, GOALS).allowed
    ).toBe(false);
    expect(
      validateBoardMove(makeTask({ productiveDate: TARGET }), "backlog", TARGET, NO_GOALS).allowed
    ).toBe(true);
  });

  it("blocks Upcoming drop when deadline is on or before today or picked date is not future", () => {
    expect(
      validateBoardMove(makeTask({ dueAt: dueAtFor(TARGET) }), "upcoming", TARGET, NO_GOALS).allowed
    ).toBe(false);
    expect(
      validateBoardMove(makeTask({ productiveDate: TARGET }), "upcoming", TARGET, NO_GOALS, TARGET).allowed
    ).toBe(false);
    expect(
      validateBoardMove(makeTask({ productiveDate: TARGET }), "upcoming", TARGET, NO_GOALS, "2026-10-02").allowed
    ).toBe(true);
  });

  it("produces productiveDate-only patches preserving dueAt", () => {
    const task = makeTask({ id: "t9", dueAt: dueAtFor("2026-10-03") });
    expect(movePatchForTaskToColumn(task, "today", TARGET)).toEqual({
      kind: "patch",
      input: { productiveDate: TARGET },
    });
    expect(movePatchForTaskToColumn(task, "upcoming", TARGET)).toEqual({ kind: "pick-day" });
    expect(movePatchForTaskToColumn(makeTask({ id: "t10" }), "backlog", TARGET)).toEqual({
      kind: "patch",
      input: { productiveDate: null },
    });
  });
});

describe("estimateLabel, shortDayLabel & sorting helpers", () => {
  it("handles null estimate honestly and formats relative labels", () => {
    expect(estimateLabel(makeTask({ plannedDurationMinutes: null }))).toBeNull();
    expect(estimateLabel(makeTask({ plannedDurationMinutes: 45 }))).toBe("~45m");
    expect(shortDayLabel(TARGET, TARGET)).toBe("Today");
    expect(shortDayLabel("2026-10-01", TARGET)).toBe("Tomorrow");
    expect(compareForBoardColumn(makeTask({ priority: "high" }), makeTask({ priority: "low" }))).toBeLessThan(0);
    expect(
      compareForDoneColumn(
        makeTask({ status: "done", completedAt: null }),
        makeTask({ status: "done", completedAt: "2026-09-30T10:00:00Z" })
      )
    ).toBeGreaterThan(0);
  });
});

describe("board column reordering and normalization", () => {
  it("normalizes corrupted or partial orders cleanly back to all 5 columns", () => {
    expect(normalizeBoardColumnOrder(null)).toEqual(DEFAULT_BOARD_COLUMN_ORDER);
    expect(normalizeBoardColumnOrder(["today", "today", "bad", "done"])).toEqual([
      "today",
      "done",
      "backlog",
      "overdue",
      "upcoming",
    ]);
  });

  it("supports moving Today to first, Done to second, and Backlog to end", () => {
    let order = reorderBoardColumns(DEFAULT_BOARD_COLUMN_ORDER, "today", "backlog");
    order = reorderBoardColumns(order, "done", order[1]!);
    order = moveBoardColumnToPosition(order, "backlog", order.length - 1);
    expect(order[0]).toBe("today");
    expect(order[1]).toBe("done");
    expect(order[order.length - 1]).toBe("backlog");
    expect(orderedBoardColumns(order).map((c) => c.id)).toEqual(order);
  });
});
