import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../app";
import { setTestDb, resetTestDb } from "../lib/prisma";

const DEV_USER = "cuid_dev_user_001";

beforeEach(() => {
  vi.stubEnv("ALLOW_DEV_AUTH", "true");
});

afterEach(() => {
  resetTestDb();
  vi.unstubAllEnvs();
});

function dbWithRules(rules: unknown[] = [], overrides: unknown[] = []) {
  return {
    userActivityRule: {
      findMany: vi.fn().mockResolvedValue(rules),
      create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: "cuid_rule_001", ...data })),
      findFirst: vi.fn().mockImplementation(({ where }) => {
        const found = rules.find((r: any) => r.id === where.id);
        return Promise.resolve(found ?? (where.id === "cuid_rule_001" ? { id: "cuid_rule_001", userId: DEV_USER } : null));
      }),
      update: vi.fn().mockImplementation(({ where, data }) => Promise.resolve({ id: where.id, ...data })),
      delete: vi.fn().mockResolvedValue({ id: "cuid_rule_001" }),
    },
    userActivityOverride: {
      findMany: vi.fn().mockResolvedValue(overrides),
      create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: "cuid_override_001", ...data })),
      findFirst: vi.fn().mockImplementation(({ where }) => {
        const found = overrides.find((o: any) => o.id === where.id);
        return Promise.resolve(found ?? (where.id === "cuid_override_001" ? { id: "cuid_override_001", userId: DEV_USER } : null));
      }),
      delete: vi.fn().mockResolvedValue({ id: "cuid_override_001" }),
    },
  };
}

describe("activity rules & overrides API", () => {
  it("lists rules", async () => {
    const db = dbWithRules([{ id: "cuid_rule_001", name: "YT tutorials", priority: 10 }]);
    setTestDb(db);
    const res = await request(createApp())
      .get("/api/activity-rules/rules")
      .set("x-user-id", DEV_USER);
    expect(res.status).toBe(200);
    expect(res.body.rules).toHaveLength(1);
    expect(db.userActivityRule.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: DEV_USER } })
    );
  });

  it("creates a rule with valid input", async () => {
    const db = dbWithRules();
    setTestDb(db);
    const res = await request(createApp())
      .post("/api/activity-rules/rules")
      .set("x-user-id", DEV_USER)
      .send({
        name: "Chess is gaming",
        domainPattern: "chess\\.com",
        assignedModality: "gaming",
      });
    expect(res.status).toBe(201);
    expect(res.body.rule.assignedModality).toBe("gaming");
    expect(db.userActivityRule.create).toHaveBeenCalled();
  });

  it("rejects a rule with no matchers", async () => {
    setTestDb(dbWithRules());
    const res = await request(createApp())
      .post("/api/activity-rules/rules")
      .set("x-user-id", DEV_USER)
      .send({ name: "bad", assignedModality: "gaming" });
    expect(res.status).toBe(400);
  });

  it("updates an existing rule", async () => {
    const db = dbWithRules([{ id: "cuid_rule_001", name: "Old Name", userId: DEV_USER }]);
    setTestDb(db);
    const res = await request(createApp())
      .patch("/api/activity-rules/rules/cuid_rule_001")
      .set("x-user-id", DEV_USER)
      .send({ name: "New Name", isEnabled: false });
    expect(res.status).toBe(200);
    expect(res.body.rule.name).toBe("New Name");
  });

  it("deletes an existing rule", async () => {
    const db = dbWithRules([{ id: "cuid_rule_001", name: "Rule to delete", userId: DEV_USER }]);
    setTestDb(db);
    const res = await request(createApp())
      .delete("/api/activity-rules/rules/cuid_rule_001")
      .set("x-user-id", DEV_USER);
    expect(res.status).toBe(200);
    expect(res.body.deleted).toBe(true);
    expect(db.userActivityRule.delete).toHaveBeenCalledWith({ where: { id: "cuid_rule_001" } });
  });

  it("returns 404 when updating a foreign or non-existent rule", async () => {
    setTestDb({
      userActivityRule: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    });
    const res = await request(createApp())
      .patch("/api/activity-rules/rules/cuid_other_rule")
      .set("x-user-id", DEV_USER)
      .send({ isEnabled: false });
    expect(res.status).toBe(404);
  });

  it("lists overrides", async () => {
    const db = dbWithRules([], [{ id: "cuid_override_001", overriddenValue: "gaming" }]);
    setTestDb(db);
    const res = await request(createApp())
      .get("/api/activity-rules/overrides")
      .set("x-user-id", DEV_USER);
    expect(res.status).toBe(200);
    expect(res.body.overrides).toHaveLength(1);
    expect(db.userActivityOverride.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: DEV_USER } })
    );
  });

  it("creates an occurrence override", async () => {
    const db = dbWithRules();
    setTestDb(db);
    const res = await request(createApp())
      .post("/api/activity-rules/overrides")
      .set("x-user-id", DEV_USER)
      .send({
        targetTimeWindowStart: "2026-09-01T10:00:00.000Z",
        targetTimeWindowEnd: "2026-09-01T10:20:00.000Z",
        targetApplication: "Chrome",
        targetClaimType: "MODALITY_PRIMARY",
        overriddenValue: "gaming",
      });
    expect(res.status).toBe(201);
    expect(db.userActivityOverride.create).toHaveBeenCalled();
  });

  it("rejects an override with end before start", async () => {
    const db = dbWithRules();
    setTestDb(db);
    const res = await request(createApp())
      .post("/api/activity-rules/overrides")
      .set("x-user-id", DEV_USER)
      .send({
        targetTimeWindowStart: "2026-09-01T10:20:00.000Z",
        targetTimeWindowEnd: "2026-09-01T10:00:00.000Z",
        targetApplication: "Chrome",
        targetClaimType: "MODALITY_PRIMARY",
        overriddenValue: "gaming",
      });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain("targetTimeWindowEnd must be after targetTimeWindowStart");
  });

  it("deletes an occurrence override", async () => {
    const db = dbWithRules([], [{ id: "cuid_override_001", userId: DEV_USER }]);
    setTestDb(db);
    const res = await request(createApp())
      .delete("/api/activity-rules/overrides/cuid_override_001")
      .set("x-user-id", DEV_USER);
    expect(res.status).toBe(200);
    expect(res.body.deleted).toBe(true);
    expect(db.userActivityOverride.delete).toHaveBeenCalledWith({ where: { id: "cuid_override_001" } });
  });

  it("validates merged PATCH state so clearing final matcher returns 400", async () => {
    const db = dbWithRules([
      {
        id: "cuid_rule_full",
        userId: DEV_USER,
        name: "Full rule",
        priority: 10,
        isEnabled: true,
        applicationPattern: null,
        domainPattern: "^github\\.com$",
        titlePattern: null,
        urlPattern: null,
        assignedModality: "development",
        assignedActivityType: "code_review",
        assignedContext: null,
        defaultRelevance: null,
      },
    ]);
    setTestDb(db);
    const res = await request(createApp())
      .patch("/api/activity-rules/rules/cuid_rule_full")
      .set("x-user-id", DEV_USER)
      .send({ domainPattern: null });
    expect(res.status).toBe(400);
    expect(db.userActivityRule.update).not.toHaveBeenCalled();
  });

  it("falls back safely on P2022 missing schema column when listing rules", async () => {
    const findMany = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error("column assigned_activity_type does not exist"), { code: "P2022" }))
      .mockResolvedValueOnce([{ id: "r1", name: "Base rule", assignedModality: "development" }]);
    const db = {
      ...dbWithRules(),
      userActivityRule: {
        ...dbWithRules().userActivityRule,
        findMany,
      },
    };
    setTestDb(db);
    const res = await request(createApp())
      .get("/api/activity-rules/rules")
      .set("x-user-id", DEV_USER);
    expect(res.status).toBe(200);
    expect(res.body.rules).toHaveLength(1);
    expect(findMany).toHaveBeenCalledTimes(2);
  });

  it("previews draft rule against recent normalized activity", async () => {
    const db = {
      ...dbWithRules([]),
      normalizedActivity: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "obs-1",
            timestamp: new Date("2026-12-17T10:00:00.000Z"),
            duration: 1800,
            source: "browser",
            watcher: "active_tab",
            data: { domain: "poki.com", sanitizedUrl: "https://poki.com/en/g/subway-surfers", title: "Subway Surfers" },
          },
        ]),
      },
    };
    setTestDb(db);
    const res = await request(createApp())
      .post("/api/activity-rules/rules/preview")
      .set("x-user-id", DEV_USER)
      .send({
        name: "Poki as research",
        conditions: [{ field: "domain", operator: "equals", value: "poki.com" }],
        assignedModality: "reading_research",
        assignedActivityType: "research",
        assignedContext: "Game design study",
      });
    expect(res.status).toBe(200);
    expect(res.body.matchedCount).toBe(1);
    expect(res.body.changedCount).toBe(1);
  });

  it("lists built-in catalog rules and persists per-account disabled exception", async () => {
    const upsert = vi.fn().mockResolvedValue({ systemRuleId: "host.chess.com.board", disabled: true });
    const db = {
      ...dbWithRules(),
      userPreference: { findUnique: vi.fn().mockResolvedValue({ timezone: "UTC" }) },
      timelineDayState: { upsert: vi.fn().mockResolvedValue({ currentObservationRevision: 1, currentRuleRevision: 1 }) },
      timelineWork: { upsert: vi.fn().mockResolvedValue({}) },
      userSystemRuleException: {
        findMany: vi.fn().mockResolvedValue([{ systemRuleId: "host.chess.com.board" }]),
        upsert,
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
    setTestDb(db);

    const catRes = await request(createApp())
      .get("/api/activity-rules/catalog?search=chess")
      .set("x-user-id", DEV_USER);
    expect(catRes.status).toBe(200);
    expect(catRes.body.totalCount).toBe(440);
    expect(catRes.body.entries.find((e: any) => e.id === "host.chess.com.board")?.disabled).toBe(true);

    const badRes = await request(createApp())
      .put("/api/activity-rules/catalog/does.not.exist/exception")
      .set("x-user-id", DEV_USER)
      .send({ disabled: true });
    expect(badRes.status).toBe(404);

    const okRes = await request(createApp())
      .put("/api/activity-rules/catalog/host.chess.com.board/exception")
      .set("x-user-id", DEV_USER)
      .send({ disabled: true });
    expect(okRes.status).toBe(200);
    expect(upsert).toHaveBeenCalled();
  });

  it("persists atomic override corrections for modality, activity type, and context", async () => {
    const db = {
      ...dbWithRules(),
      userPreference: { findUnique: vi.fn().mockResolvedValue({ timezone: "UTC" }) },
      timelineDayState: { upsert: vi.fn().mockResolvedValue({ currentObservationRevision: 1, currentRuleRevision: 1 }) },
      timelineWork: { upsert: vi.fn().mockResolvedValue({}) },
    };
    setTestDb(db);

    const res = await request(createApp())
      .post("/api/activity-rules/overrides/atomic")
      .set("x-user-id", DEV_USER)
      .send({
        targetTimeWindowStart: "2026-12-17T10:00:00.000Z",
        targetTimeWindowEnd: "2026-12-17T10:30:00.000Z",
        targetApplication: "Code.exe",
        assignedModality: "development",
        assignedActivityType: "debugging",
        assignedContext: "Timeline projection",
      });

    expect(res.status).toBe(201);
    expect(res.body.overrides).toHaveLength(3);
  });
});
