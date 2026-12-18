import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../app";
import { resetTestDb, setTestDb } from "../lib/prisma";
import { updateTask } from "../services/tasks/service";
import { createSession } from "../services/sessions/service";
import { answerQuestion } from "../services/learning/service";
import { getUserPreferences, updateUserPreferences } from "../services/user/preferences";

const USER_A = "user-a-001";
const USER_B = "user-b-002";

beforeEach(() => {
  vi.stubEnv("ALLOW_DEV_AUTH", "true");
});

afterEach(() => {
  resetTestDb();
  vi.unstubAllEnvs();
});

describe("Home, Settings & Extension API Contracts", () => {
  it("getUserPreferences uses atomic upsert (no P2002 race) and normalizes Asia/Calcutta", async () => {
    const upsertSpy = vi.fn().mockResolvedValue({
      id: "pref-1",
      userId: USER_A,
      dayBoundary: "00:00",
      quietHoursEnabled: true,
      quietHoursStart: "23:58",
      quietHoursEnd: "08:00",
      timezone: "Asia/Calcutta",
      suppressCheckInsDuringFocus: false,
      revision: 3,
      createdAt: new Date("2026-12-17T00:00:00Z"),
      updatedAt: new Date("2026-12-17T00:00:00Z"),
    });
    setTestDb({ userPreference: { upsert: upsertSpy } });

    const [p1, p2] = await Promise.all([getUserPreferences(USER_A), getUserPreferences(USER_A)]);
    expect(upsertSpy).toHaveBeenCalledTimes(2);
    expect(p1.timezone).toBe("Asia/Kolkata");
    expect(p1.revision).toBe(3);
    expect(p2.suppressCheckInsDuringFocus).toBe(false);
  });

  it("PATCH /api/user/preferences preserves omitted fields, rejects invalid zones/equal quiet hours, and checks revision", async () => {
    let row = {
      id: "pref-1",
      userId: USER_A,
      dayBoundary: "04:00",
      quietHoursEnabled: true,
      quietHoursStart: "23:58",
      quietHoursEnd: "08:00",
      timezone: "Asia/Kolkata" as string | null,
      suppressCheckInsDuringFocus: false,
      revision: 2,
      createdAt: new Date("2026-12-17T00:00:00Z"),
      updatedAt: new Date("2026-12-17T00:00:00Z"),
    };

    const userPreference = {
      upsert: vi.fn(async () => row),
      findUnique: vi.fn(async () => row),
      updateMany: vi.fn(async ({ where, data }: any) => {
        if (where.revision !== undefined && where.revision !== row.revision) {
          return { count: 0 };
        }
        row = {
          ...row,
          ...data,
          revision: row.revision + 1,
          updatedAt: new Date(),
        };
        return { count: 1 };
      }),
    };
    setTestDb({ userPreference });

    // Partial PATCH changing quietHoursEnabled keeps suppressCheckInsDuringFocus = false
    const app = createApp();
    const res1 = await request(app)
      .patch("/api/user/preferences")
      .set("x-user-id", USER_A)
      .send({ quietHoursEnabled: false, revision: 2 });
    expect(res1.status).toBe(200);
    expect(res1.body.quietHoursEnabled).toBe(false);
    expect(res1.body.suppressCheckInsDuringFocus).toBe(false);
    expect(res1.body.revision).toBe(3);

    // Invalid timezone fails with 400
    const badTz = await request(app)
      .patch("/api/user/preferences")
      .set("x-user-id", USER_A)
      .send({ timezone: "Fake/Calcutta" });
    expect(badTz.status).toBe(400);

    // Equal enabled quiet hours fails with 400
    const equalQuiet = await request(app)
      .patch("/api/user/preferences")
      .set("x-user-id", USER_A)
      .send({ quietHoursEnabled: true, quietHoursStart: "22:00", quietHoursEnd: "22:00" });
    expect(equalQuiet.status).toBe(400);

    // Stale revision fails with 409 returning currentPreferences without clobbering
    const staleRes = await request(app)
      .patch("/api/user/preferences")
      .set("x-user-id", USER_A)
      .send({ dayBoundary: "05:00", revision: 2 });
    expect(staleRes.status).toBe(409);
    expect(staleRes.body.currentPreferences?.dayBoundary).toBe("04:00");
    expect(row.dayBoundary).toBe("04:00");

    // Failed write never mutated saved preference
    await expect(
      updateUserPreferences(USER_A, { quietHoursEnabled: true, quietHoursStart: "09:00", quietHoursEnd: "09:00" }),
    ).rejects.toThrow();
    expect(row.dayBoundary).toBe("04:00");
  });

  it("updateTask preserves completedAt when saving done -> done and clears on reopen", async () => {
    const originalDoneAt = new Date("2026-12-16T15:00:00Z");
    const taskState = {
      id: "task-1",
      userId: USER_A,
      goalId: null,
      productiveDate: "2026-12-16",
      title: "Ship telemetry fixes",
      description: null,
      status: "done",
      priority: "medium",
      plannedDurationMinutes: 30,
      plannedStart: null,
      dueAt: null,
      completedAt: originalDoneAt as Date | null,
      createdAt: new Date("2026-12-16T10:00:00Z"),
      updatedAt: new Date("2026-12-16T15:00:00Z"),
    };

    setTestDb({
      userPreference: { findUnique: vi.fn().mockResolvedValue(null) },
      task: {
        findFirst: vi.fn(async () => ({ ...taskState })),
        update: vi.fn(async ({ data }: any) => {
          for (const [k, v] of Object.entries(data)) {
            if (v !== undefined) (taskState as any)[k] = v;
          }
          return { ...taskState, goal: null, sessions: [] };
        }),
      },
    });

    const stillDone = await updateTask(USER_A, "task-1", { status: "done", title: "Shipped" });
    expect(stillDone.completedAt).toBe(originalDoneAt.toISOString());

    const reopened = await updateTask(USER_A, "task-1", { status: "todo" });
    expect(reopened.completedAt).toBeNull();

    const recompleted = await updateTask(USER_A, "task-1", { status: "done" });
    expect(recompleted.completedAt).not.toBeNull();
    expect(recompleted.completedAt).not.toBe(originalDoneAt.toISOString());
  });

  it("createSession attaches activeSession on 409 conflict and allows logging closed sessions", async () => {
    const activeRow = {
      id: "sess-active",
      userId: USER_A,
      taskId: "task-9",
      startedAt: new Date("2026-12-17T10:00:00Z"),
      endedAt: null,
      durationSeconds: 600,
      targetDurationMinutes: 25,
      isPaused: false,
      pausedAt: null,
      lastResumedAt: new Date("2026-12-17T10:00:00Z"),
      source: "manual",
      notes: null,
      createdAt: new Date("2026-12-17T10:00:00Z"),
      task: null,
    };

    setTestDb({
      workSession: {
        findFirst: vi.fn().mockResolvedValue(activeRow),
        create: vi.fn().mockResolvedValue({ ...activeRow, id: "sess-closed", endedAt: new Date() }),
      },
    });

    const conflict = await createSession(USER_A, { taskId: null }).catch((e) => e);
    expect(conflict?.statusCode).toBe(409);
    expect(conflict?.details?.activeSession?.id).toBe("sess-active");

    const closed = await createSession(USER_A, {
      startedAt: new Date("2026-12-17T08:00:00Z"),
      endedAt: new Date("2026-12-17T08:30:00Z"),
    });
    expect(closed.id).toBe("sess-closed");
  });

  it("answerQuestion preserves silent/skipped recall modes without completing multi-question assessment prematurely", async () => {
    const answers = new Map<string, any>();
    const assessmentsUpdated: any[] = [];
    setTestDb({
      learningQuestion: {
        findFirst: vi.fn(async ({ where }: any) => ({ id: where.id, assessmentId: "assess-1" })),
        findMany: vi.fn(async () => [
          { id: "q1", answer: answers.get("q1") ?? null },
          { id: "q2", answer: answers.get("q2") ?? null },
        ]),
      },
      learningAnswer: {
        upsert: vi.fn(async ({ where, create }: any) => {
          answers.set(where.questionId, create);
          return create;
        }),
      },
      learningAssessment: {
        update: vi.fn(async ({ data }: any) => {
          assessmentsUpdated.push(data);
          return data;
        }),
      },
    });

    // Q1 skipped: answer null, score null, completedAt stays null because Q2 unanswered
    const q1Res = await answerQuestion(USER_A, "q1", { evaluationMode: "skipped", skipped: true });
    expect(q1Res.answer.answer).toBeNull();
    expect(q1Res.answer.score).toBeNull();
    expect(q1Res.completed).toBe(false);
    expect(assessmentsUpdated[0].completedAt).toBeNull();

    // Q2 silent recall got_it -> score 1, assessment completed now that both handled
    const q2Res = await answerQuestion(USER_A, "q2", { evaluationMode: "silent", selfRating: "got_it" });
    expect(q2Res.answer.answer).toBeNull();
    expect(q2Res.answer.selfRating).toBe("got_it");
    expect(q2Res.completed).toBe(true);
    expect(q2Res.score).toBe(1);
    expect(assessmentsUpdated[1].completedAt).toBeInstanceOf(Date);
  });

  it("POST /api/telemetry/batch returns exact acceptedIds, duplicateIds, and rejectedDetails", async () => {
    const mockDb: any = {
      userPreference: { findUnique: vi.fn().mockResolvedValue({ timezone: "UTC" }) },
      normalizedActivity: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "act-dup",
            externalId: "ev-dup",
            duration: 60,
            timestamp: new Date("2026-12-17T10:00:00Z"),
          },
        ]),
        createManyAndReturn: vi.fn().mockResolvedValue([
          {
            id: "act-new",
            externalId: "ev-new",
            timestamp: new Date("2026-12-17T10:05:00Z"),
            duration: 30,
          },
        ]),
      },
      timelineDayState: { upsert: vi.fn().mockResolvedValue({ currentObservationRevision: 1, currentRuleRevision: 0 }) },
      timelineWork: { upsert: vi.fn().mockResolvedValue({}) },
      $transaction: vi.fn(async (fn: any) => fn(mockDb)),
    };
    setTestDb(mockDb);

    const res = await request(createApp())
      .post("/api/telemetry/batch")
      .set("x-user-id", USER_A)
      .send({
        installationId: "inst-1",
        source: "browser",
        sentAt: "2026-12-17T10:06:00Z",
        events: [
          {
            eventId: "ev-new",
            installationId: "inst-1",
            source: "browser",
            eventType: "active_tab",
            timestamp: "2026-12-17T10:05:00Z",
            durationMs: 30000,
            data: { domain: "react.dev", sanitizedUrl: "https://react.dev", pageTitle: "React" },
          },
          {
            eventId: "ev-dup",
            installationId: "inst-1",
            source: "browser",
            eventType: "active_tab",
            timestamp: "2026-12-17T10:00:00Z",
            durationMs: 60000,
            data: { domain: "react.dev", sanitizedUrl: "https://react.dev", pageTitle: "React" },
          },
          {
            eventId: "ev-bad",
            source: "browser",
            // missing installationId/timestamp -> rejected
          },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body.accepted).toBe(1);
    expect(res.body.duplicates).toBe(1);
    expect(res.body.rejected).toBe(1);
    expect(res.body.acceptedIds).toEqual(["ev-new"]);
    expect(res.body.duplicateIds).toEqual(["ev-dup"]);
    expect(res.body.rejectedDetails[0].eventId).toBe("ev-bad");
  });

  it("GET /api/export/telemetry scopes to authenticated user, discloses bounds/truncation, and supports NDJSON streaming", async () => {
    const queryUsers: string[] = [];
    setTestDb({
      normalizedActivity: {
        findMany: vi.fn(async ({ where }: any) => {
          queryUsers.push(where.userId);
          return [
            {
              id: "row-1",
              externalId: "ev-1",
              bucketId: "b-1",
              source: "browser",
              watcher: "active_tab",
              timestamp: new Date("2026-12-17T09:00:00Z"),
              duration: 60,
              data: { domain: "example.com" },
            },
            {
              id: "row-2",
              externalId: "ev-2",
              bucketId: "b-1",
              source: "browser",
              watcher: "active_tab",
              timestamp: new Date("2026-12-17T08:59:00Z"),
              duration: 60,
              data: { domain: "example.com" },
            },
          ];
        }),
      },
    });

    const app = createApp();
    const jsonRes = await request(app)
      .get("/api/export/telemetry?limit=1")
      .set("x-user-id", USER_B);
    expect(jsonRes.status).toBe(200);
    expect(queryUsers[0]).toBe(USER_B);
    expect(jsonRes.body.meta.truncated).toBe(true);
    expect(jsonRes.body.meta.returnedCount).toBe(1);
    expect(jsonRes.body.meta.nextCursor).toBe("row-1");

    const ndjsonRes = await request(app)
      .get("/api/export/telemetry?format=ndjson&limit=1")
      .set("x-user-id", USER_A);
    expect(ndjsonRes.status).toBe(200);
    const lines = ndjsonRes.text.trim().split("\n").map((l) => JSON.parse(l));
    expect(lines[0].externalId).toBe("ev-1");
    expect(lines[1].type).toBe("export_meta");
    expect(lines[1].truncated).toBe(true);
  });
});
