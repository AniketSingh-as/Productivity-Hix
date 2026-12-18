import { describe, expect, it } from "vitest";
import type { DailyGoal, DayPlanResponse, Task, WorkSession } from "@repo/types";
import { buildTodayWorklist, resolveTodayContext } from "./today-plan";

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: overrides.id ?? "task-1",
    userId: "user-1",
    title: overrides.title ?? "Sample task",
    description: null,
    status: overrides.status ?? "todo",
    priority: overrides.priority ?? "none",
    plannedDurationMinutes:
      "plannedDurationMinutes" in overrides ? overrides.plannedDurationMinutes ?? null : 30,
    plannedStart: overrides.plannedStart ?? null,
    dueAt: overrides.dueAt ?? null,
    completedAt: overrides.completedAt ?? null,
    goalId: overrides.goalId ?? null,
    goalTitle: overrides.goalTitle ?? null,
    productiveDate: "productiveDate" in overrides ? overrides.productiveDate ?? null : "2026-12-17",
    createdAt: overrides.createdAt ?? "2026-12-17T08:00:00.000Z",
    updatedAt: overrides.updatedAt ?? "2026-12-17T08:00:00.000Z",
    hasActiveSession: overrides.hasActiveSession ?? false,
  };
}

function makeGoal(overrides: Partial<DailyGoal> = {}): DailyGoal {
  return {
    id: overrides.id ?? "g-1",
    planId: "plan-1",
    userId: "user-1",
    title: overrides.title ?? "Finish authentication",
    order: overrides.order ?? 0,
    outcome: overrides.outcome ?? null,
    tasks: overrides.tasks ?? [],
    createdAt: "2026-12-17T07:00:00.000Z",
    updatedAt: "2026-12-17T07:00:00.000Z",
  };
}

describe("resolveTodayContext", () => {
  it("resolves productive day using saved dayBoundary and non-browser timezone", () => {
    // 2026-12-18 02:30 Asia/Kolkata = 2026-12-17T21:00:00.000Z; before 04:00 boundary => 2026-12-17
    const instant = new Date("2026-12-17T21:00:00.000Z");
    const ctx = resolveTodayContext(
      { timezone: "Asia/Kolkata", dayBoundary: "04:00" },
      instant,
    );
    expect(ctx.targetDate).toBe("2026-12-17");
    expect(ctx.timezone).toBe("Asia/Kolkata");
    expect(ctx.boundary).toBe("04:00");
  });
});

describe("buildTodayWorklist", () => {
  const dayOptions = { timezone: "UTC", boundary: "00:00" };
  const targetDate = "2026-12-17";

  it("renders each task ID once across plan and task list, preserves empty goals, continuing goals, due-only separation, and computes 260m + 40m closed sessions", () => {
    const t1 = makeTask({
      id: "t1",
      title: "Implement token refresh",
      priority: "high",
      plannedDurationMinutes: 120,
      goalId: "g-auth",
      goalTitle: "Finish authentication",
      dueAt: "2026-12-17T23:59:59Z",
    });
    const t2 = makeTask({
      id: "t2",
      title: "Test expired sessions",
      plannedDurationMinutes: 30,
      goalId: "g-auth",
      goalTitle: "Finish authentication",
    });
    const t3 = makeTask({
      id: "t3",
      title: "Revise dynamic programming",
      plannedDurationMinutes: 60,
      goalId: "g-interviews",
      goalTitle: "Prepare for coding interviews",
    });
    const t4 = makeTask({
      id: "t4",
      title: "Practice interval problems",
      plannedDurationMinutes: 30,
      goalId: "g-interviews",
      goalTitle: "Prepare for coding interviews",
    });
    const t5 = makeTask({
      id: "t5",
      title: "Review the pull request",
      plannedDurationMinutes: 20,
      goalId: null,
    });
    const tContinuing = makeTask({
      id: "t-cont",
      title: "Fix deploy checklist",
      plannedDurationMinutes: 15,
      goalId: "g-old",
      goalTitle: "Release readiness",
    });
    const tDueOnly = makeTask({
      id: "t-due-only",
      title: "Submit tax invoice",
      plannedDurationMinutes: 45,
      productiveDate: "2026-12-19",
      dueAt: "2026-12-17T18:00:00Z",
    });
    const tCompleted = makeTask({
      id: "t-done",
      title: "Set up schema tests",
      status: "done",
      plannedDurationMinutes: 25,
      goalId: "g-auth",
      goalTitle: "Finish authentication",
    });
    const tCancelledNested = makeTask({
      id: "t-cancelled",
      title: "Stale cancelled task",
      status: "cancelled",
      goalId: "g-auth",
    });
    const tMovedFuture = makeTask({
      id: "t-moved",
      title: "Moved tomorrow",
      productiveDate: "2026-12-18",
      goalId: "g-auth",
    });
    const tCarryDeadline = makeTask({
      id: "t-over-due",
      title: "Review API validation",
      productiveDate: "2026-12-16",
      dueAt: "2026-12-16T20:00:00Z",
    });
    const tCarryScheduled = makeTask({
      id: "t-over-sched",
      title: "Finish OS lab notes",
      productiveDate: "2026-12-15",
      dueAt: null,
    });

    const gAuth = makeGoal({
      id: "g-auth",
      title: "Finish authentication",
      order: 0,
      // Stale nested tasks include cancelled & moved copies plus duplicate t1
      tasks: [t1, tCancelledNested, tMovedFuture],
    });
    const gInterviews = makeGoal({
      id: "g-interviews",
      title: "Prepare for coding interviews",
      order: 1,
    });
    const gEmpty = makeGoal({
      id: "g-empty",
      title: "Empty declared goal",
      order: 2,
    });

    const plan: DayPlanResponse = {
      date: targetDate,
      hasPlan: true,
      plan: null,
      goals: [gEmpty, gInterviews, gAuth], // unsorted order on payload; selector sorts by .order
      independentTasks: [t5],
    };

    const sessions: WorkSession[] = [
      {
        id: "s1",
        userId: "user-1",
        taskId: "t1",
        startedAt: "2026-12-17T08:00:00Z",
        endedAt: "2026-12-17T08:25:00Z",
        durationSeconds: 1500, // 25m
        source: "manual",
      },
      {
        id: "s2",
        userId: "user-1",
        taskId: null,
        startedAt: "2026-12-17T09:00:00Z",
        endedAt: "2026-12-17T09:15:00Z",
        durationSeconds: 900, // 15m independent session included
        source: "manual",
      },
      {
        id: "s-live",
        userId: "user-1",
        taskId: "t1",
        startedAt: "2026-12-17T10:00:00Z",
        endedAt: null, // live excluded from finished focus figure
        durationSeconds: 600,
        source: "manual",
      },
      {
        id: "s-yesterday",
        userId: "user-1",
        taskId: "t1",
        startedAt: "2026-12-16T10:00:00Z",
        endedAt: "2026-12-16T10:30:00Z",
        durationSeconds: 1800,
        source: "manual",
      },
    ];

    const worklist = buildTodayWorklist({
      targetDate,
      dayOptions,
      plan,
      tasks: [
        t1,
        t2,
        t3,
        t4,
        t5,
        tCompleted,
        tCancelledNested,
        tMovedFuture,
        tCarryDeadline,
        tCarryScheduled,
        tDueOnly,
      ],
      sessions,
      activeSession: sessions[2],
    });

    // Order matches saved goal.order
    expect(worklist.goalGroups.map((g) => g.goal.id)).toEqual([
      "g-auth",
      "g-interviews",
      "g-empty",
    ]);
    expect(worklist.goalGroups[2].tasks).toHaveLength(0);
    // Cancelled & moved tasks are excluded
    expect(worklist.goalGroups[0].tasks.map((t) => t.id)).toEqual(["t1", "t2"]);
    // Due-only sits in contextOnlyItems, NOT in otherTasks or openEstimatedMinutes
    expect(worklist.otherTasks.map((t) => t.id)).toEqual(["t5"]);
    expect(worklist.contextOnlyItems).toEqual([{ task: tDueOnly, reason: "due-today" }]);
    // Completed appears once in completedTasks with goal metadata preserved
    expect(worklist.completedTasks.map((t) => t.id)).toEqual(["t-done"]);
    expect(worklist.completedTasks[0].goalTitle).toBe("Finish authentication");
    // Exact 260m fixture across t1(120)+t2(30)+t3(60)+t4(30)+t5(20)
    expect(worklist.workload.openEstimatedMinutes).toBe(260);
    // Closed sessions = 25m + 15m = 40m (live excluded)
    expect(worklist.workload.finishedFocusMinutes).toBe(40);
    expect(worklist.workload.finishedSessionsCount).toBe(2);
    // Carryover distinguishes missed deadline vs missed scheduled day
    expect(worklist.overdueCarryover.map((c) => [c.task.id, c.reason])).toEqual([
      ["t-over-sched", "scheduled"],
      ["t-over-due", "deadline"],
    ]);
    // Continuing goal group works if added
    const withCont = buildTodayWorklist({
      targetDate,
      dayOptions,
      plan,
      tasks: [t1, t2, t3, t4, t5, tContinuing],
      sessions,
      activeSession: null,
    });
    expect(withCont.continuingGoalGroups.map((c) => c.goalTitle)).toEqual(["Release readiness"]);
    expect(withCont.workload.openEstimatedMinutes).toBe(275);
  });

  it("ignores stale plans for another date and handles plan-only partial state without tasks", () => {
    const tNested = makeTask({ id: "t-nest", goalId: "g-old-day", productiveDate: "2026-12-16" });
    const stalePlan: DayPlanResponse = {
      date: "2026-12-16",
      hasPlan: true,
      plan: null,
      goals: [makeGoal({ id: "g-old-day", title: "Yesterday Goal", tasks: [tNested] })],
      independentTasks: [],
    };
    const worklistFromStale = buildTodayWorklist({
      targetDate,
      dayOptions,
      plan: stalePlan,
      tasks: [],
      sessions: [],
      activeSession: null,
    });
    expect(worklistFromStale.isPlanMatchedToDate).toBe(false);
    expect(worklistFromStale.goalGroups).toEqual([]);

    const currentPlan: DayPlanResponse = {
      date: targetDate,
      hasPlan: true,
      plan: null,
      goals: [
        makeGoal({
          id: "g-cur",
          title: "Today Goal",
          tasks: [makeTask({ id: "t-nested-today", goalId: "g-cur", plannedDurationMinutes: 45 })],
        }),
      ],
      independentTasks: [],
    };
    const partialWorklist = buildTodayWorklist({
      targetDate,
      dayOptions,
      plan: currentPlan,
      tasks: undefined,
      sessions: undefined,
      activeSession: undefined,
    });
    expect(partialWorklist.goalGroups[0].tasks.map((t) => t.id)).toEqual(["t-nested-today"]);
    expect(partialWorklist.workload.openEstimatedMinutes).toBe(45);
    expect(partialWorklist.workload.finishedFocusMinutes).toBeNull();
  });
});
