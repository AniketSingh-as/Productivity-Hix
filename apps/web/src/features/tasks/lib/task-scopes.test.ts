/**
 * Regression guard for the Backlog â†’ Today due-date promotion bug.
 *
 * Root cause (Sep 2026): `isTodayTask`/`isOverdueTask` evaluated the
 * `productiveDate > targetDate` veto BEFORE the deadline check, so editing a
 * task's due date from Oct 1 â†’ Sep 30 (today) while `productiveDate` still
 * pointed at Oct 1 left the task stuck in Upcoming â€” it never surfaced in
 * Today. The same veto hid past-due + future-scheduled tasks from Overdue.
 *
 * Invariant locked by these tests:
 * - A deadline due today ALWAYS qualifies for Today, regardless of a future
 *   `productiveDate` (deadline wins over schedule).
 * - A past deadline is Overdue even with a future `productiveDate`, unless
 *   the task is already scheduled for today (rolled-over â†’ Today wins).
 *
 * Run: `pnpm --filter web exec vitest run src/features/tasks/lib`
 */
import { describe, it, expect } from "vitest";
import type { Task } from "@repo/types";
import {
  effectiveScheduleKey,
  isBacklogTask,
  isOverdueTask,
  isTodayTask,
  isUpcomingTask,
} from "./task-scopes";

const TARGET = "2026-09-30";
const NO_GOALS = new Set<string>();

/**
 * Builds a `dueAt` ISO timestamp the same way the app's editors do (local
 * wall-clock time â†’ ISO), and safely inside the productive day (local noon
 * can never spill across a midnight/04:00 boundary in any timezone).
 * Hardcoding `â€¦T23:59:59.000Z` (UTC) would resolve to the NEXT productive
 * day in IST (+05:30) and make the test timezone-fragile.
 */
function dueAtFor(day: string): string {
  return new Date(`${day}T12:00:00`).toISOString();
}

function makeTask(overrides: Partial<Task>): Task {
  return {
    id: "t1",
    userId: "u1",
    title: "understand enable, refetch triggers and retries behaviour",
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

describe("task-scopes: due-date promotion (Backlog â†’ Today)", () => {
  it("due-today task with a future productiveDate IS a Today task (reported bug)", () => {
    const task = makeTask({
      productiveDate: "2026-10-01",
      dueAt: dueAtFor("2026-09-30"),
    });
    expect(isTodayTask(task, TARGET, NO_GOALS)).toBe(true);
    expect(isOverdueTask(task, TARGET, NO_GOALS)).toBe(false);
    expect(isUpcomingTask(task, TARGET, NO_GOALS)).toBe(false);
    expect(isBacklogTask(task, TARGET, NO_GOALS)).toBe(false);
  });

  it("past-due task with a future productiveDate IS Overdue (not stuck in Upcoming)", () => {
    const task = makeTask({
      productiveDate: "2026-10-01",
      dueAt: dueAtFor("2026-09-28"),
    });
    expect(isOverdueTask(task, TARGET, NO_GOALS)).toBe(true);
    expect(isTodayTask(task, TARGET, NO_GOALS)).toBe(false);
    expect(isUpcomingTask(task, TARGET, NO_GOALS)).toBe(false);
  });

  it("past-due task already scheduled for today stays in Today (rollover wins)", () => {
    const task = makeTask({
      productiveDate: TARGET,
      dueAt: "2026-09-28T23:59:59.000Z",
    });
    expect(isTodayTask(task, TARGET, NO_GOALS)).toBe(true);
    expect(isOverdueTask(task, TARGET, NO_GOALS)).toBe(false);
  });

  it("future scheduled + future due stays Upcoming (no leakage into Today)", () => {
    const task = makeTask({
      productiveDate: "2026-10-01",
      dueAt: "2026-10-01T23:59:59.000Z",
    });
    expect(isTodayTask(task, TARGET, NO_GOALS)).toBe(false);
    expect(isOverdueTask(task, TARGET, NO_GOALS)).toBe(false);
    expect(isUpcomingTask(task, TARGET, NO_GOALS)).toBe(true);
    expect(isBacklogTask(task, TARGET, NO_GOALS)).toBe(false);
  });

  it("dateless task stays Backlog (never fabricated into Upcoming/Overdue)", () => {
    const task = makeTask({ productiveDate: null, dueAt: null });
    expect(isTodayTask(task, TARGET, NO_GOALS)).toBe(false);
    expect(isOverdueTask(task, TARGET, NO_GOALS)).toBe(false);
    expect(isUpcomingTask(task, TARGET, NO_GOALS)).toBe(false);
    expect(isBacklogTask(task, TARGET, NO_GOALS)).toBe(true);
  });

  it("partition: no actionable task is both Today and Overdue", () => {
    const cases = [
      makeTask({ productiveDate: "2026-10-01", dueAt: "2026-09-30T23:59:59.000Z" }),
      makeTask({ productiveDate: "2026-10-01", dueAt: "2026-09-28T23:59:59.000Z" }),
      makeTask({ productiveDate: TARGET, dueAt: "2026-09-28T23:59:59.000Z" }),
      makeTask({ productiveDate: TARGET, dueAt: "2026-09-30T23:59:59.000Z" }),
      makeTask({ productiveDate: "2026-09-28", dueAt: null }),
      makeTask({ productiveDate: null, dueAt: null }),
    ];
    for (const task of cases) {
      const today = isTodayTask(task, TARGET, NO_GOALS);
      const overdue = isOverdueTask(task, TARGET, NO_GOALS);
      expect(
        today && overdue,
        `task ${task.productiveDate}/${task.dueAt} is both Today and Overdue`,
      ).toBe(false);
    }
  });

  it("task linked to goal from another day surfaces in Today when due today or scheduled today", () => {
    const priorDayGoalId = "goal-from-sep-29";
    const taskDueToday = makeTask({
      goalId: priorDayGoalId,
      productiveDate: "2026-10-01",
      dueAt: dueAtFor(TARGET),
    });
    const taskScheduledToday = makeTask({
      goalId: priorDayGoalId,
      productiveDate: TARGET,
      dueAt: null,
    });
    // today's goals do not include priorDayGoalId
    expect(isTodayTask(taskDueToday, TARGET, NO_GOALS)).toBe(true);
    expect(isTodayTask(taskScheduledToday, TARGET, NO_GOALS)).toBe(true);
  });
});

describe("task-scopes: effectiveScheduleKey", () => {
  it("picks the earlier date when both productiveDate and dueAt are set", () => {
    const task1 = makeTask({
      productiveDate: "2026-10-01",
      dueAt: dueAtFor("2026-09-30"),
    });
    expect(effectiveScheduleKey(task1)).toBe("2026-09-30");

    const task2 = makeTask({
      productiveDate: "2026-09-28",
      dueAt: dueAtFor("2026-10-01"),
    });
    expect(effectiveScheduleKey(task2)).toBe("2026-09-28");
  });

  it("falls back to the single available date or null", () => {
    expect(effectiveScheduleKey(makeTask({ productiveDate: "2026-10-02" }))).toBe("2026-10-02");
    expect(effectiveScheduleKey(makeTask({ dueAt: dueAtFor("2026-10-03") }))).toBe("2026-10-03");
    expect(effectiveScheduleKey(makeTask({ productiveDate: null, dueAt: null }))).toBe(null);
  });
});

