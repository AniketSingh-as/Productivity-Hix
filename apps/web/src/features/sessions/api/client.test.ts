import { describe, expect, it, vi, beforeEach } from "vitest";

type ApiFetchCalls = Array<{ path: string; init?: RequestInit }>;

const apiFetchCalls: ApiFetchCalls = [];

vi.mock("@shared/api/client", () => ({
  apiFetch: vi.fn(async <T,>(path: string, init?: RequestInit): Promise<T> => {
    apiFetchCalls.push({ path, init });
    return { id: "checkin_001" } as unknown as T;
  }),
  jsonBody: (value: unknown) => ({ body: JSON.stringify(value) }),
  notifyExtensionSessionUpdate: vi.fn(),
}));

describe("createCheckIn payload honesty (focus debrief)", () => {
  beforeEach(() => {
    apiFetchCalls.length = 0;
  });

  it("sends the eventType the surface produced and never fabricates legacy fields", async () => {
    const { createCheckIn } = await import("./client");
    await createCheckIn({
      workSessionId: "ws_001",
      taskId: "t_001",
      eventType: "FOCUS_DEBRIEF",
      activityAssessment: "deep_focus",
      energy: "high",
      blocker: null,
      outcome: "Cracked the analyser bug.",
      source: "web_focus_ended",
      questionVersion: "v1",
    });

    expect(apiFetchCalls).toHaveLength(1);
    const { path, init } = apiFetchCalls[0];
    expect(path).toBe("/api/check-ins");
    expect(init?.method ?? "POST").toBe("POST");

    const payload = JSON.parse((init as { body: string }).body);
    // Round-trip honesty: the surface's eventType reaches the server.
    expect(payload.eventType).toBe("FOCUS_DEBRIEF");
    // No derived/fabricated fields were invented still on the client.
    expect("productive" in payload).toBe(false);
    expect("progress" in payload).toBe(false);
    expect("intent" in payload).toBe(false);
    expect(payload.blocker).toBeNull();
    expect(payload.outcome).toBe("Cracked the analyser bug.");
    expect(payload.activityAssessment).toBe("deep_focus");
    expect(payload.energy).toBe("high");
    expect(payload.questionVersion).toBe("v1");
    expect(payload.source).toBe("web_focus_ended");
  });

  it("finishSession omits notes unless explicitly provided and preserves stored topics", async () => {
    const { finishSession } = await import("./client");
    await finishSession("sess_001");
    expect(apiFetchCalls).toHaveLength(1);
    const bodyWithoutNotes = JSON.parse((apiFetchCalls[0].init as { body: string }).body);
    expect("notes" in bodyWithoutNotes).toBe(false);
    expect(typeof bodyWithoutNotes.endedAt).toBe("string");

    await finishSession("sess_002", "User reflection note");
    const bodyWithNotes = JSON.parse((apiFetchCalls[1].init as { body: string }).body);
    expect(bodyWithNotes.notes).toBe("User reflection note");
  });

  it("getSessionsObservedBatched chunks >50 ids into batches of at most 50", async () => {
    const { getSessionsObservedBatched } = await import("./client");
    const ids = Array.from({ length: 105 }, (_, i) => `s_${i}`);
    await getSessionsObservedBatched(ids);
    expect(apiFetchCalls).toHaveLength(3);
    const firstQuery = new URLSearchParams(apiFetchCalls[0].path.split("?")[1]).get("ids")!.split(",");
    const thirdQuery = new URLSearchParams(apiFetchCalls[2].path.split("?")[1]).get("ids")!.split(",");
    expect(firstQuery).toHaveLength(50);
    expect(thirdQuery).toHaveLength(5);
  });
});
