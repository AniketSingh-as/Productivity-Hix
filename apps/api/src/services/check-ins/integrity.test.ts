import { describe, expect, it, vi, beforeEach } from "vitest";
import type { z } from "zod";
import { checkInCreateSchema } from "@repo/validation";

type CreateInput = z.input<typeof checkInCreateSchema>;

describe("check-in integrity (store only what was said)", () => {
  it("forces event types to be stated by the sender (no server default)", async () => {
    const { checkInCreateSchema } = await import("@repo/validation");
    expect(() => checkInCreateSchema.parse({ activityAssessment: "productive" })).toThrow();
  });
});

describe("createCheckIn stores fields verbatim", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  async function createWith(input: CreateInput) {
    const captured: any[] = [];
    const mockDb: any = {
      checkIn: {
        create: vi.fn().mockImplementation(({ data }) => {
          captured.push(data);
          return Promise.resolve({ id: "ci_001", createdAt: new Date(), ...data });
        }),
      },
    };
    vi.doMock("../../lib/prisma", () => ({ getDb: () => mockDb }));
    vi.doMock("@repo/data", () => ({ ingestTelemetryEvents: vi.fn(), updateTelemetryEvent: vi.fn() }));
    const { createCheckIn } = await import("./service");
    const { checkInCreateSchema } = await import("@repo/validation");
    const checkIn = await createCheckIn("user_001", checkInCreateSchema.parse(input));
    return { checkIn, data: captured[0] };
  }

  it("absent optional fields persist as nulls — nothing invented server-side", async () => {
    const { checkIn, data } = await createWith({
      eventType: "PERIODIC",
      activityAssessment: "productive",
    });

    expect(checkIn.eventType).toBe("PERIODIC");
    expect(checkIn.provenance).toBe("REPORTED");
    expect(data.intent).toBeNull();
    expect(data.progress).toBeNull();
    expect(data.blocker).toBeNull();
    expect(data.productive).toBeNull();
    expect(data.outcome).toBeNull();
    // The fabricated legacy fingerprints must never be produced again:
    expect(data.intent).not.toBe("Hourly reflection");
    expect(String(data.outcome ?? "")).not.toContain("Reflection:");
  });

  it("only the answered questions get values; absent ones stay untouched", async () => {
    const { checkIn, data } = await createWith({
      eventType: "FOCUS_DEBRIEF",
      workSessionId: "ws_001",
      activityAssessment: "deep_focus",
      alignment: "yes",
      energy: "high",
      note: "Flow state on the analyser bug.",
      questionVersion: "v2",
      source: "extension_focus_ended",
    });

    expect(checkIn.activityAssessment).toBe("deep_focus");
    expect(checkIn.alignment).toBe("yes");
    expect(checkIn.energy).toBe("high");
    expect(checkIn.note).toBe("Flow state on the analyser bug.");
    expect(data.progress).toBeNull(); // alignment "yes" must not fabricate progress: true
    expect(data.productive).toBeNull(); // assessment must not derive productivity
    expect(data.intent).toBeNull(); // assessment must not fabricate intent text
    expect(data.outcome).toBeNull(); // note must not be copied into outcome
    expect(data.blocker).toBeNull(); // reasons must not be joined into blockers
    expect(checkIn.provenance).toBe("REPORTED");
  });

  it("all four event types round-trip verbatim with provenance REPORTED", async () => {
    for (const eventType of ["PERIODIC", "AWAY_REVIEW", "FOCUS_DEBRIEF", "EOD_ANCHOR"] as const) {
      const { checkIn } = await createWith({ eventType, activityAssessment: "break" });
      expect(checkIn.eventType).toBe(eventType);
      expect(checkIn.provenance).toBe("REPORTED");
    }
  });

  it("explicit null is stored as null (sender said nothing, server records nothing)", async () => {
    const { checkIn } = await createWith({
      eventType: "EOD_ANCHOR",
      progress: null,
      intent: null,
      productive: null,
    });
    expect(checkIn.progress).toBeNull();
    expect(checkIn.intent).toBeNull();
    expect(checkIn.productive).toBeNull();
  });
});

describe("listCheckIns cap honesty (cursor pagination)", () => {
  it("a full page exposes a follow-up cursor and the rest survive the cursor", async () => {
    vi.resetModules();
    // 61 rows, most-recent-first; the mock honours take + the cursor
    // conditions so the second call must return the remaining 11.
    const rows: any[] = [];
    const newest = Date.parse("2026-09-23T10:59:00.000Z");
    for (let i = 0; i < 61; i++) {
      rows.push({
        id: `ci_${String(i).padStart(3, "0")}`,
        userId: "user_001",
        eventType: "PERIODIC",
        provenance: "REPORTED",
        workSessionId: null,
        taskId: null,
        windowStart: null,
        windowEnd: null,
        activityAssessment: "productive",
        alignment: null,
        reasons: [],
        state: null,
        energy: null,
        focus: null,
        note: null,
        questionVersion: "v1",
        source: "extension_hourly",
        deeperAnswers: null,
        intent: null,
        progress: null,
        blocker: null,
        productive: null,
        outcome: null,
        createdAt: new Date(newest - i * 60_000),
      });
    }

    const applyQuery = (args: any) => {
      const where = args.where ?? {};
      let filtered = rows;
      const createdAtCond = where.createdAt;
      if (createdAtCond) {
        if (createdAtCond.lt !== undefined) {
          filtered = filtered.filter(
            (r) =>
              r.createdAt < createdAtCond.lt ||
              (r.createdAt.getTime() === createdAtCond.lt.getTime() && where.id && r.id < where.id),
          );
        }
      }
      const or = where.OR;
      if (Array.isArray(or) && or.length > 0) {
        filtered = filtered.filter((r) =>
          or.some((clause: any) =>
            Object.entries(clause).every(([field, cond]: [string, any]) => {
              if (cond === null) return r[field] === null;
              if (cond instanceof Date) return r[field].getTime() === cond.getTime();
              const op = Object.keys(cond)[0];
              const operand = cond[op];
              if (field === "createdAt" && op === "lt") return r.createdAt < operand;
              if (field === "createdAt" && op === "gte") return r.createdAt >= operand;
              if (field === "createdAt" && op === "lte") return r.createdAt <= operand;
              if (field === "id" && op === "lt") return r.id < operand;
              return true;
            }),
          ),
        );
      }
      return filtered;
    };

    const mockDb: any = {
      checkIn: {
        findMany: vi.fn().mockImplementation((args: any) => {
          const filtered = applyQuery(args);
          const take = args.take ?? 50;
          // orderBy createdAt desc, id asc
          filtered.sort(
            (a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1),
          );
          return Promise.resolve(filtered.slice(0, take));
        }),
      },
    };
    vi.doMock("../../lib/prisma", () => ({ getDb: () => mockDb }));
    const { listCheckIns } = await import("./service");

    const page1 = await listCheckIns("user_001", undefined, { limit: 50 });
    expect(page1).toHaveLength(50);

    // Nothing vanishes: page 2 via the cursor returns the remaining rows.
    const last = page1[page1.length - 1];
    const cursor = `${last.createdAt}|${last.id}`;
    const page2 = await listCheckIns("user_001", undefined, { limit: 50, before: cursor });
    expect(page2).toHaveLength(11);

    // No overlap, no gap.
    const page1Ids = new Set(page1.map((r) => r.id));
    expect(page2.every((r) => !page1Ids.has(r.id))).toBe(true);
    expect(page1Ids.size + page2.length).toBe(61);
  });
});
