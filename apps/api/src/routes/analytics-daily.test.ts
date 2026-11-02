import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../app";
import { setTestDb } from "../lib/prisma";

// Simulate DuckDB being fully unavailable: the stale router-level gate
// (C-17) must no longer stand between the Postgres-backed
// `dailyAnalytics` service and its route.
const mocks = vi.hoisted(() => ({
  dailyAnalytics: vi.fn(),
}));

vi.mock("../services/data/duckdb", () => ({
  assertDuckDBReady: () => {
    throw new Error("DuckDB not initialized");
  },
  getDuckDB: vi.fn().mockRejectedValue(new Error("DuckDB not initialized")),
  invalidateDuckDBSynchronization: vi.fn(),
}));

vi.mock("../services/analytics/service", () => ({
  dailyAnalytics: mocks.dailyAnalytics,
}));

const DEV_USER = "cuid_dev_user_001";

beforeEach(() => {
  vi.stubEnv("ALLOW_DEV_AUTH", "true");
  setTestDb({} as never);
});

describe("GET /api/analytics/daily (Postgres-backed, DuckDB-unavailable)", () => {
  it("serves the dailyAnalytics service payload with the DuckDB gate removed (C-17)", async () => {
    const payload = {
      date: "2026-09-23",
      features: { recordedDays: 3, tasks: [] },
      activity: { totalSeconds: 3600 },
      taskCompletionRate: 0.5,
      checkIns: 3,
      patterns: [],
    };
    mocks.dailyAnalytics.mockResolvedValue(payload);

    const res = await request(createApp())
      .get("/api/analytics/daily")
      .set("x-user-id", DEV_USER)
      .query({ date: "2026-09-23", timezone: "UTC" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual(payload);
    expect(mocks.dailyAnalytics).toHaveBeenCalledWith(DEV_USER, "2026-09-23", "UTC");
  });
});
