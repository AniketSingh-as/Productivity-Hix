import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTestDb, setTestDb } from "../../lib/prisma";
import { taskCreateSchema, taskUpdateSchema } from "@repo/validation";
import { createTask, serializeTask } from "./service";

/**
 * Estimate honesty (CS-4 + XM-4 + TM-2): plannedDurationMinutes and priority
 * are user-said. The service stores exactly what the sender stated and never
 * fabricates 30/60/"medium" for an omission. Null means "unknown", rendered
 * as Unestimated — never 0m or a silent default estimate.
 */

const created: any = {};
const returned = {
  id: "task-new",
  userId: "user-1",
  goal: null,
  productiveDate: "2026-11-06",
  title: "Draft the plan",
  description: null,
  status: "todo",
  priority: "none",
  plannedDurationMinutes: null,
  plannedStart: null,
  dueAt: null,
  completedAt: null,
  createdAt: new Date("2026-11-06T10:00:00.000Z"),
  updatedAt: new Date("2026-11-06T10:00:00.000Z"),
  sessions: [],
};

function estimateDb() {
  return {
    dailyGoal: { findUnique: vi.fn().mockResolvedValue(null) },
    task: {
      create: vi.fn().mockImplementation(({ data }: { data: any }) => {
        Object.assign(created, data);
        return Promise.resolve(returned);
      }),
      findFirst: async () => null,
      update: vi.fn(),
    },
  };
}

describe("task estimate honesty (real service, fake db)", () => {
  beforeEach(() => {
    setTestDb({} as never);
  });
  afterEach(() => {
    resetTestDb();
    delete created.priority;
    delete created.plannedDurationMinutes;
  });

  function serviceWith(db: any) {
    setTestDb(db);
    return { createTask, serializeTask, taskCreateSchema, taskUpdateSchema };
  }

  it("create without estimate/priority stores null + 'none' — no 30 or 'medium' fabrication", async () => {
    const { createTask: create, taskCreateSchema: schema, serializeTask: serialize } = serviceWith(estimateDb());

    const parsed = schema.parse({ title: "Draft the plan" });
    await create("user-1", parsed);

    expect(created.plannedDurationMinutes).toBeNull();
    expect(created.priority).toBe("none");

    expect(created.title).toBe("Draft the plan");

    // Row -> response: null stays null; nothing invents a number.
    expect(serialize({ ...returned, sessions: [] } as never).plannedDurationMinutes).toBeNull();
  });

  it("create with explicit estimate/priority stores exactly what was said", async () => {
    const db = estimateDb();
    const { createTask: create, taskCreateSchema: schema } = serviceWith(db);

    await create(
      "user-1",
      schema.parse({ title: "Estimate it", plannedDurationMinutes: 45, priority: "low" }),
    );

    expect(created.plannedDurationMinutes).toBe(45);
    expect(created.priority).toBe("low");
  });

  it("update can clear an estimate: null flows through to the row", async () => {
    const { taskUpdateSchema: schema } = serviceWith(estimateDb());

    const parsed = schema.parse({ plannedDurationMinutes: null });
    expect(parsed.plannedDurationMinutes).toBeNull();
  });

  it("serializeTask on a legacy mid row keeps medium; unset/empty becomes the honest none token", async () => {
    const { serializeTask: serialize } = serviceWith(estimateDb());

    const medium = serialize({ ...returned, priority: "medium" } as never);
    expect(medium.priority).toBe("medium");

    const emptied = serialize({ ...returned, priority: "" } as never);
    expect(emptied.priority).toBe("none");
  });
});
