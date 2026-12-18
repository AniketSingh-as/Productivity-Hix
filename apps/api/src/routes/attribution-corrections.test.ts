import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../app";
import { resetTestDb, setTestDb } from "../lib/prisma";

const USER_A = "00000000-0000-0000-0000-000000000001";

afterEach(() => {
  resetTestDb();
});

describe("/api/attribution-corrections routes & round-trip timeline state", () => {
  it("enforces user task ownership on POST /task-link and persists/deletes cleanly", async () => {
    const overrides: Array<Record<string, any>> = [];
    const db = {
      userPreference: { findUnique: vi.fn().mockResolvedValue({ timezone: "UTC" }) },
      timelineDayState: {
        upsert: vi.fn().mockResolvedValue({ currentObservationRevision: 1, currentRuleRevision: 1 }),
      },
      timelineWork: { upsert: vi.fn().mockResolvedValue({}) },
      task: {
        findFirst: vi.fn().mockImplementation(async ({ where }: any) => {
          if (where.id === "task-owned" && where.userId === USER_A) {
            return { id: "task-owned", title: "Ship Timeline v2" };
          }
          return null;
        }),
      },
      userActivityOverride: {
        deleteMany: vi.fn().mockImplementation(async ({ where }: any) => {
          const before = overrides.length;
          for (let i = overrides.length - 1; i >= 0; i--) {
            if (!where.id || where.id.in.includes(overrides[i]!.id)) {
              overrides.splice(i, 1);
            }
          }
          return { count: before - overrides.length };
        }),
        create: vi.fn().mockImplementation(async ({ data }: any) => {
          const row = { id: `ov-${overrides.length + 1}`, ...data };
          overrides.push(row);
          return row;
        }),
        findMany: vi.fn().mockImplementation(async () => overrides),
      },
    };
    setTestDb(db);

    const foreignRes = await request(createApp())
      .post("/api/attribution-corrections/task-link")
      .set("x-user-id", USER_A)
      .send({
        targetTimeWindowStart: "2026-12-17T09:00:00.000Z",
        targetTimeWindowEnd: "2026-12-17T10:00:00.000Z",
        targetApplication: "Code.exe",
        taskId: "task-foreign-user",
      });
    expect(foreignRes.status).toBe(404);

    const linkRes = await request(createApp())
      .post("/api/attribution-corrections/task-link")
      .set("x-user-id", USER_A)
      .send({
        targetTimeWindowStart: "2026-12-17T09:00:00.000Z",
        targetTimeWindowEnd: "2026-12-17T10:00:00.000Z",
        targetApplication: "Code.exe",
        taskId: "task-owned",
      });
    expect(linkRes.status).toBe(201);
    expect(linkRes.body.taskTitle).toBe("Ship Timeline v2");
    expect(overrides).toHaveLength(1);

    const unlinkRes = await request(createApp())
      .delete("/api/attribution-corrections/task-link")
      .set("x-user-id", USER_A)
      .send({ id: overrides[0]!.id });
    expect(unlinkRes.status).toBe(200);
    expect(overrides).toHaveLength(0);
  });

  it("persists gap explanations on POST /gaps/explain and round-trips through GET /api/activity/timeline", async () => {
    const gaps: Array<Record<string, any>> = [];
    const explanations: Array<Record<string, any>> = [];

    const rawActivities = [
      {
        id: "act-1",
        externalId: "ext-1",
        timestamp: new Date("2026-12-17T09:00:00.000Z"),
        duration: 3600,
        source: "desktop",
        watcher: "window",
        data: { application: "Code.exe", windowTitle: "app.ts - ProductiveHix" },
      },
      {
        id: "act-2",
        externalId: "ext-2",
        timestamp: new Date("2026-12-17T11:00:00.000Z"),
        duration: 3600,
        source: "desktop",
        watcher: "window",
        data: { application: "Code.exe", windowTitle: "api.ts - ProductiveHix" },
      },
    ];

    const db = {
      userPreference: { findUnique: vi.fn().mockResolvedValue({ timezone: "UTC" }) },
      timelineDayState: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: vi.fn().mockResolvedValue({ currentObservationRevision: 1, currentRuleRevision: 1 }),
      },
      timelineWork: { upsert: vi.fn().mockResolvedValue({}) },
      normalizedActivity: { findMany: vi.fn().mockResolvedValue(rawActivities) },
      userActivityRule: { findMany: vi.fn().mockResolvedValue([]) },
      userActivityOverride: { findMany: vi.fn().mockResolvedValue([]) },
      telemetryCoverageGap: {
        findFirst: vi.fn().mockImplementation(async () => gaps[0] ?? null),
        create: vi.fn().mockImplementation(async ({ data }: any) => {
          const g = { id: "gap-1", ...data };
          gaps.push(g);
          return g;
        }),
        update: vi.fn().mockImplementation(async ({ where, data }: any) => {
          const g = gaps.find((item) => item.id === where.id)!;
          Object.assign(g, data);
          return g;
        }),
      },
      userGapExplanation: {
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        create: vi.fn().mockImplementation(async ({ data }: any) => {
          const exp = { id: "exp-1", createdAt: new Date("2026-12-17T12:00:00.000Z"), ...data };
          explanations.push(exp);
          return exp;
        }),
        findMany: vi.fn().mockImplementation(async () => explanations),
      },
    };
    setTestDb(db);

    const beforeRes = await request(createApp())
      .get("/api/activity/timeline?date=2026-12-17&timezone=UTC")
      .set("x-user-id", USER_A);
    expect(beforeRes.status).toBe(200);
    expect(beforeRes.body.gaps).toHaveLength(1);
    expect(beforeRes.body.gaps[0].reconciliationState).toBe("UNEXPLAINED");

    const explainRes = await request(createApp())
      .post("/api/attribution-corrections/gaps/explain")
      .set("x-user-id", USER_A)
      .send({
        startTime: "2026-12-17T10:00:00.000Z",
        endTime: "2026-12-17T11:00:00.000Z",
        reasonCode: "MEETING",
        note: "Design critique on whiteboard",
      });
    expect(explainRes.status).toBe(201);
    expect(explainRes.body.gap.reconciliationState).toBe("EXPLAINED");

    const afterRes = await request(createApp())
      .get("/api/activity/timeline?date=2026-12-17&timezone=UTC")
      .set("x-user-id", USER_A);
    expect(afterRes.status).toBe(200);
    expect(afterRes.body.gaps).toHaveLength(1);
    expect(afterRes.body.gaps[0].reconciliationState).toBe("EXPLAINED");
    expect(afterRes.body.gaps[0].explanation.reasonCode).toBe("MEETING");
    expect(afterRes.body.gaps[0].explanation.note).toBe("Design critique on whiteboard");
  });
});
