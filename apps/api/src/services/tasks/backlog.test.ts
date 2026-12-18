import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTestDb, setTestDb } from "../../lib/prisma";
import { taskCreateSchema, type TaskCreateInput } from "@repo/validation";
import { resolveProductiveDay } from "@repo/types";
import { createTask } from "./service";

/**
 * Capture hardening (TM-1, spec Todoist-Inbox rule): a task captured with
 * neither schedule nor deadline is a Backlog item. The capture flow must not
 * silently bind it to Today's evidence by fabricating a productiveDate from
 * the moment of capture.
 */

const created: any[] = [];

function backlogDb() {  return {
    dailyGoal: { findUnique: vi.fn().mockResolvedValue(null) },
    task: {
      create: vi.fn().mockImplementation(({ data }: { data: any }) => {
        created.push(data);
        return Promise.resolve({
          id: "t-" + created.length,
          userId: data.userId,
          goal: null,
          productiveDate: data.productiveDate ?? null,
          title: data.title,
          description: null,
          status: "todo",
          priority: data.priority,
          plannedDurationMinutes: data.plannedDurationMinutes ?? null,
          plannedStart: null,
          dueAt: data.dueAt ?? null,
          completedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          sessions: [],
        });
      }),
    },
  };
}

describe("capture backlog (real service, fake db)", () => {
  beforeEach(() => {
    created.length = 0;
    setTestDb({} as never);
  });

  afterEach(() => {
    resetTestDb();
  });

  function serviceWith(db: any) {
    setTestDb(db);
    return { createTask, taskCreateSchema };
  }

  it("a task with no dates is a genuine backlog item: productiveDate stays null", async () => {
    const { createTask: create, taskCreateSchema: schema } = serviceWith(backlogDb());

    const input = schema.parse({ title: "Idea captured at midnight" });
    await create("user-1", input as TaskCreateInput);

    const stored = created[0];
    expect(stored.productiveDate).toBeNull();
  });

  it("an explicit due date still resolves its productive day (schedule <= deadline)", async () => {
    const { createTask: create, taskCreateSchema: schema } = serviceWith(backlogDb());

    const dueAt = new Date("2026-11-15T23:59:59.000Z");
    const input = schema.parse({
      title: "With deadline",
      dueAt: dueAt.toISOString(),
    });
    await create("user-1", input as TaskCreateInput);

    const stored = created[0];
    // Invariant, not a timezone-specific literal: the productive day chosen
    // for a deadline task is the due date's own productive day.
    expect(stored.productiveDate).toBe(resolveProductiveDay(dueAt));
  });

  it("a goal-tied capture still adopts the goal's plan date", async () => {
    const db = backlogDb();
    db.dailyGoal.findUnique.mockResolvedValue({
      id: "g1",
      plan: { date: "2026-11-10" },
    });
    const { createTask: create, taskCreateSchema: schema } = serviceWith(db);

    const input = schema.parse({ title: "Goal task", goalId: "g1" });
    await create("user-1", input as TaskCreateInput);

    const stored = created[0];
    expect(stored.productiveDate).toBe("2026-11-10");
  });
});
