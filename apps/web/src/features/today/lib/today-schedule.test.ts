import { describe, expect, it } from "vitest";
import type { Task } from "@repo/types";
import {
  buildDayGridHours,
  buildScheduledBlocks,
  evaluatePlacement,
  offsetToUtcIso,
  resolvePlannedStartOffset,
  snapOffsetMinutes,
} from "./today-schedule";

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: overrides.id ?? "task-1",
    userId: "user-1",
    title: overrides.title ?? "Sample",
    description: null,
    status: overrides.status ?? "todo",
    priority: overrides.priority ?? "none",
    plannedDurationMinutes:
      "plannedDurationMinutes" in overrides ? overrides.plannedDurationMinutes ?? null : 60,
    plannedStart: overrides.plannedStart ?? null,
    dueAt: overrides.dueAt ?? null,
    completedAt: null,
    goalId: overrides.goalId ?? null,
    goalTitle: null,
    productiveDate: "2026-12-17",
    createdAt: "2026-12-17T07:00:00Z",
    updatedAt: "2026-12-17T07:00:00Z",
  };
}

describe("today-schedule timezone & boundary helpers", () => {
  it("converts local offset <-> UTC ISO accurately in non-browser timezone (Asia/Kolkata)", () => {
    const dayOptions = { timezone: "Asia/Kolkata", boundary: "00:00" };
    // 10:00 IST = 04:30 UTC
    const { iso, wallClockInvalidOrShifted } = offsetToUtcIso("2026-12-17", 600, dayOptions);
    expect(wallClockInvalidOrShifted).toBe(false);
    expect(iso).toBe("2026-12-17T04:30:00.000Z");

    const back = resolvePlannedStartOffset(iso, "2026-12-17", dayOptions);
    expect(back).toBe(600);
  });

  it("handles custom 04:00 day boundary across midnight", () => {
    const dayOptions = { timezone: "UTC", boundary: "04:00" };
    const hours = buildDayGridHours("04:00");
    expect(hours[0].label).toBe("04:00");
    expect(hours[23].label).toBe("03:00");

    // 2026-12-18T01:30:00Z is offset 21h30m = 1290 from 04:00 boundary on productive day 2026-12-17
    const { iso } = offsetToUtcIso("2026-12-17", 1290, dayOptions);
    expect(iso).toBe("2026-12-18T01:30:00.000Z");
    expect(resolvePlannedStartOffset(iso, "2026-12-17", dayOptions)).toBe(1290);
  });

  it("computes open/scheduled/unplaced totals (260 -> 210+50 -> 240+20) and detects collisions & deadline overrun", () => {
    const dayOptions = { timezone: "UTC", boundary: "00:00" };
    const t1 = makeTask({
      id: "t1",
      title: "Implement token refresh",
      plannedDurationMinutes: 120,
      plannedStart: "2026-12-17T10:00:00.000Z",
      goalId: "g1",
    });
    const t2 = makeTask({
      id: "t2",
      title: "Test expired sessions",
      plannedDurationMinutes: 30,
      plannedStart: null,
      dueAt: "2026-12-17T12:30:00.000Z",
      goalId: "g1",
    });
    const t3 = makeTask({
      id: "t3",
      title: "Revise dynamic programming",
      plannedDurationMinutes: 60,
      plannedStart: "2026-12-17T13:00:00.000Z",
      goalId: "g2",
    });
    const t4 = makeTask({
      id: "t4",
      title: "Practice interval problems",
      plannedDurationMinutes: 30,
      plannedStart: "2026-12-17T14:00:00.000Z",
      goalId: "g2",
    });
    const t5 = makeTask({
      id: "t5",
      title: "Review the pull request",
      plannedDurationMinutes: 20,
      plannedStart: null,
    });

    const before = buildScheduledBlocks({
      tasks: [t1, t2, t3, t4, t5],
      targetDate: "2026-12-17",
      dayOptions,
      goalColorMap: { g1: "violet", g2: "blue" },
    });
    expect(before.totals.openMinutes).toBe(260);
    expect(before.totals.scheduledMinutes).toBe(210);
    expect(before.totals.unplacedMinutes).toBe(50);

    // Overlap at 11:30 against t1 (10:00-12:00) + deadline check
    const overlapCheck = evaluatePlacement({
      task: t2,
      candidateStartOffset: snapOffsetMinutes(11 * 60 + 30),
      targetDate: "2026-12-17",
      dayOptions,
      existingBlocks: before.blocks,
    });
    expect(overlapCheck.overlappingBlocks.map((b) => b.task.id)).toEqual(["t1"]);
    expect(overlapCheck.passesDeadline).toBe(false);

    // Place t2 at 12:15 (no overlap, passes deadline 12:30 since 12:15+30 = 12:45)
    const placementCheck = evaluatePlacement({
      task: t2,
      candidateStartOffset: 12 * 60 + 15,
      targetDate: "2026-12-17",
      dayOptions,
      existingBlocks: before.blocks,
    });
    expect(placementCheck.overlappingBlocks).toHaveLength(0);
    expect(placementCheck.passesDeadline).toBe(true);

    const after = buildScheduledBlocks({
      tasks: [t1, { ...t2, plannedStart: placementCheck.isoStart }, t3, t4, t5],
      targetDate: "2026-12-17",
      dayOptions,
      goalColorMap: { g1: "violet", g2: "blue" },
    });
    expect(after.totals.scheduledMinutes).toBe(240);
    expect(after.totals.unplacedMinutes).toBe(20);
  });
});
