import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../app";
import { setTestDb } from "../lib/prisma";

// Reflection prompt lifecycle (rule 6 + DR-5): the delivery of a prompt and
// its resolution (answered/skipped) are real records, not fabricated
// check-in rows. Route wiring must parse payloads, enforce the four prompt
// kinds and the two resolutions, and pass the correlation through to the
// service layer.

const mocks = vi.hoisted(() => ({
  deliverPromptEvent: vi.fn(),
  resolvePromptEvent: vi.fn(),
  createCheckIn: vi.fn(),
  listCheckIns: vi.fn().mockResolvedValue([]),
  amendCheckIn: vi.fn(),
  listCheckInAmendments: vi.fn(),
  getCheckInPatterns: vi.fn(),
}));

vi.mock("../services/check-ins/service", () => ({
  deliverPromptEvent: mocks.deliverPromptEvent,
  resolvePromptEvent: mocks.resolvePromptEvent,
  createCheckIn: mocks.createCheckIn,
  listCheckIns: mocks.listCheckIns,
  amendCheckIn: mocks.amendCheckIn,
  listCheckInAmendments: mocks.listCheckInAmendments,
  getCheckInPatterns: mocks.getCheckInPatterns,
}));

vi.mock("../services/websocket/server", () => ({
  wsManager: { broadcastToUser: vi.fn() },
}));

const DEV_USER = "cuid_dev_user_001";

beforeEach(() => {
  vi.stubEnv("ALLOW_DEV_AUTH", "true");
  setTestDb({} as never);
  mocks.deliverPromptEvent.mockReset();
  mocks.resolvePromptEvent.mockReset();
  mocks.createCheckIn.mockReset();
});

describe("POST /api/check-ins/prompt-events (delivery)", () => {
  it("delivers a periodic prompt event and returns its record", async () => {
    const record = {
      id: "p1",
      type: "PERIODIC",
      deliveredAt: "2026-11-04T10:00:00.000Z",
      resolvedAt: null,
      resolution: null,
      refId: null,
    };
    mocks.deliverPromptEvent.mockResolvedValue(record);

    const res = await request(createApp())
      .post("/api/check-ins/prompt-events")
      .set("x-user-id", DEV_USER)
      .send({ type: "PERIODIC" });

    expect(res.status).toBe(201);
    expect(res.body).toEqual(record);
    expect(mocks.deliverPromptEvent).toHaveBeenCalledWith(DEV_USER, { type: "PERIODIC" });
  });

  it("accepts every valid prompt kind with an optional refId", async () => {
    for (const type of ["SESSION_DEBRIEF", "AWAY_REVIEW", "EOD_ANCHOR", "PERIODIC"]) {
      mocks.deliverPromptEvent.mockResolvedValue({ id: "p1", type, deliveredAt: new Date().toISOString(), resolvedAt: null, resolution: null, refId: null });
      const res = await request(createApp())
        .post("/api/check-ins/prompt-events")
        .set("x-user-id", DEV_USER)
        .send({ type, refId: "ws_1" });
      expect(res.status).toBe(201);
      expect(mocks.deliverPromptEvent).toHaveBeenLastCalledWith(DEV_USER, { type, refId: "ws_1" });
    }
  });

  it("rejects unknown prompt kinds and over-long refId", async () => {
    const res = await request(createApp())
      .post("/api/check-ins/prompt-events")
      .set("x-user-id", DEV_USER)
      .send({ type: "HOUR_END" });
    expect(res.status).toBe(400);

    const res2 = await request(createApp())
      .post("/api/check-ins/prompt-events")
      .set("x-user-id", DEV_USER)
      .send({ type: "PERIODIC", refId: "x".repeat(300) });
    expect(res2.status).toBe(400);
    expect(mocks.deliverPromptEvent).not.toHaveBeenCalled();
  });
});

describe("POST /api/check-ins/prompt-events/:id/resolve (resolution)", () => {
  it("records a skipped resolution", async () => {
    const record = {
      id: "p1",
      type: "PERIODIC",
      deliveredAt: "2026-11-04T10:00:00.000Z",
      resolvedAt: "2026-11-04T10:01:00.000Z",
      resolution: "SKIPPED",
      refId: null,
    };
    mocks.resolvePromptEvent.mockResolvedValue(record);

    const res = await request(createApp())
      .post("/api/check-ins/prompt-events/p1/resolve")
      .set("x-user-id", DEV_USER)
      .send({ resolution: "SKIPPED" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual(record);
    expect(mocks.resolvePromptEvent).toHaveBeenCalledWith(DEV_USER, "p1", { resolution: "SKIPPED" });
  });

  it("rejects non-lifecycle resolutions", async () => {
    const res = await request(createApp())
      .post("/api/check-ins/prompt-events/p1/resolve")
      .set("x-user-id", DEV_USER)
      .send({ resolution: "EXPIRED" });
    expect(res.status).toBe(400);
    expect(mocks.resolvePromptEvent).not.toHaveBeenCalled();
  });
});

describe("check-in creation resolves the prompt it answers (one atomic call)", () => {
  it("passes promptEventId from the payload into createCheckIn", async () => {
    mocks.createCheckIn.mockResolvedValue({ id: "ci_2", eventType: "PERIODIC" });

    const res = await request(createApp())
      .post("/api/check-ins")
      .set("x-user-id", DEV_USER)
      .send({
        eventType: "PERIODIC",
        activityAssessment: "productive",
        promptEventId: "p1",
      });

    expect(res.status).toBe(201);
    // zod optional keys are absent when the sender omits them; the service
    // stores those as nulls, the route passes the parsed shape verbatim.
    expect(mocks.createCheckIn).toHaveBeenCalledWith(DEV_USER, {
      activityAssessment: "productive",
      eventType: "PERIODIC",
      promptEventId: "p1",
      questionVersion: "v1",
      reasons: [],
      source: "extension_hourly",
    });
  });
});