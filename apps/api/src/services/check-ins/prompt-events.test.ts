import { beforeEach, describe, expect, it, vi } from "vitest";
import { setTestDb } from "../../lib/prisma";

// Reflection prompt lifecycle service behavior: delivery records, explicit
// resolutions, and the atomic (single-transaction) resolution when a
// check-in answers a delivered prompt.

describe("prompt lifecycle service (real service, fake db)", () => {
  beforeEach(() => {
    // No module reset: setTestDb is module state in lib/prisma and stable.
    setTestDb({} as never);
  });

  async function serviceWith(fakeDb: any) {
    setTestDb(fakeDb);
    const { deliverPromptEvent, resolvePromptEvent, createCheckIn } = await import("./service");
    const { promptEventCreateSchema, promptEventResolveSchema, checkInCreateSchema } =
      await import("@repo/validation");
    return { deliverPromptEvent, resolvePromptEvent, createCheckIn, promptEventCreateSchema, promptEventResolveSchema, checkInCreateSchema };
  }

  it("deliver stores the lifecycle row with deliveredAt and empty resolution", async () => {
    const captured: any[] = [];
    const fakeRow = {
      id: "p1",
      type: "SESSION_DEBRIEF",
      deliveredAt: new Date("2026-11-04T10:00:00Z"),
      resolvedAt: null,
      resolution: null,
      refId: "ws_1",
    };
    const fakeDb = {
      reflectionPromptEvent: {
        create: vi.fn().mockImplementation(({ data }) => {
          captured.push(data);
          return Promise.resolve(fakeRow);
        }),
      },
    };
    const { deliverPromptEvent, promptEventCreateSchema } = await serviceWith(fakeDb);

    const record = await deliverPromptEvent("u1", promptEventCreateSchema.parse({ type: "SESSION_DEBRIEF", refId: "ws_1" }));

    expect(captured[0]).toEqual({ userId: "u1", type: "SESSION_DEBRIEF", refId: "ws_1" });
    expect(record).toEqual({
      id: "p1",
      type: "SESSION_DEBRIEF",
      deliveredAt: "2026-11-04T10:00:00.000Z",
      resolvedAt: null,
      resolution: null,
      refId: "ws_1",
    });
  });

  it("resolve records ANSWERED or SKIPPED; unknown id is a 404", async () => {
    const fakeDb = {
      reflectionPromptEvent: {
        findFirst: vi.fn().mockResolvedValue({
          id: "p1",
          type: "PERIODIC",
          deliveredAt: new Date("2026-11-04T10:00:00Z"),
          resolvedAt: null,
          resolution: null,
          refId: null,
        }),
        update: vi.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: "p1",
            type: "PERIODIC",
            deliveredAt: new Date("2026-11-04T10:00:00Z"),
            resolvedAt: new Date("2026-11-04T10:05:00Z"),
            resolution: data.resolution,
            refId: null,
          }),
        ),
      },
    };
    const { resolvePromptEvent, promptEventResolveSchema } = await serviceWith(fakeDb);

    const skipped = await resolvePromptEvent("u1", "p1", promptEventResolveSchema.parse({ resolution: "SKIPPED" }));
    expect(skipped.resolution).toBe("SKIPPED");
    expect(skipped.resolvedAt).toBe("2026-11-04T10:05:00.000Z");

    fakeDb.reflectionPromptEvent.findFirst.mockResolvedValue(null);
    await expect(
      resolvePromptEvent("u1", "missing", promptEventResolveSchema.parse({ resolution: "ANSWERED" })),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("createCheckIn with promptEventId resolves ANSWERED atomically (check-in + prompt updates in one transaction)", async () => {
    const promptUpdates: any[] = [];
    const tx = {
      checkIn: {
        create: vi.fn().mockImplementation(({ data }) => {
          return Promise.resolve({ id: "ci_1", createdAt: new Date(), ...data });
        }),
      },
      reflectionPromptEvent: {
        updateMany: vi.fn().mockImplementation(({ data }) => {
          promptUpdates.push(data);
          return Promise.resolve({ count: 1 });
        }),
      },
    };
    const fakeDb = {
      reflectionPromptEvent: {
        findFirst: vi.fn().mockResolvedValue({ id: "p1" }),
      },
      $transaction: vi.fn().mockImplementation(async (callback: (t: any) => Promise<any>) => callback(tx)),
    };
    const { createCheckIn, checkInCreateSchema } = await serviceWith(fakeDb);

    const input = checkInCreateSchema.parse({
      eventType: "PERIODIC",
      activityAssessment: "productive",
      promptEventId: "p1",
    });
    await createCheckIn("u1", input);

    expect(tx.checkIn.create).toHaveBeenCalledTimes(1);
    // The delivered prompt resolved to ANSWERED in the SAME transaction,
    // linked to the check-in it was answered by.
    expect(promptUpdates).toEqual([{ resolvedAt: expect.any(Date), resolution: "ANSWERED", refId: "ci_1" }]);
  });

  it("a stale promptEventId already resolved elsewhere is left alone — check-in saves uncorrelated", async () => {
    const tx = {
      checkIn: {
        create: vi.fn().mockResolvedValue({ id: "ci_2", createdAt: new Date() }),
      },
      reflectionPromptEvent: {
        // updateMany matches nothing: the prompt was resolved earlier (SKIPPED).
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const fakeDb = {
      reflectionPromptEvent: {
        findFirst: vi.fn().mockResolvedValue({ id: "p1" }),
      },
      $transaction: vi.fn().mockImplementation(async (callback: (t: any) => Promise<any>) => callback(tx)),
    };
    const { createCheckIn, checkInCreateSchema } = await serviceWith(fakeDb);

    await createCheckIn(
      "u1",
      checkInCreateSchema.parse({ eventType: "PERIODIC", activityAssessment: "productive", promptEventId: "p1" }),
    );
    expect(tx.checkIn.create).toHaveBeenCalledTimes(1);
    expect(tx.reflectionPromptEvent.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "p1", resolvedAt: null } }),
    );
  });

  it("createCheckIn with an unknown promptEventId fails the reflection entirely", async () => {
    const fakeDb = {
      reflectionPromptEvent: { findFirst: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn(),
    };
    const { createCheckIn, checkInCreateSchema } = await serviceWith(fakeDb);

    await expect(
      createCheckIn(
        "u1",
        checkInCreateSchema.parse({ eventType: "EOD_ANCHOR", note: "x", promptEventId: "nope" }),
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(fakeDb.$transaction).not.toHaveBeenCalled();
  });
});
