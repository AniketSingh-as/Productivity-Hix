import { describe, expect, it } from "vitest";
import { computeLiveElapsedSeconds } from "./use-active-focus-session";

describe("computeLiveElapsedSeconds", () => {
  it("computes unpaused elapsed seconds from lastResumedAt and banked durationSeconds", () => {
    const start = "2026-12-17T10:00:00.000Z";
    const now = Date.parse("2026-12-17T10:02:15.000Z"); // +135s
    expect(
      computeLiveElapsedSeconds(
        {
          startedAt: start,
          endedAt: null,
          durationSeconds: 300,
          isPaused: false,
          lastResumedAt: start,
        },
        now,
      ),
    ).toBe(435);
  });

  it("freezes elapsed seconds when paused and clamps negative clock skew", () => {
    const futureResume = "2026-12-17T10:05:00.000Z";
    const now = Date.parse("2026-12-17T10:04:50.000Z"); // -10s clock skew
    expect(
      computeLiveElapsedSeconds(
        {
          startedAt: "2026-12-17T10:00:00.000Z",
          endedAt: null,
          durationSeconds: 120,
          isPaused: false,
          lastResumedAt: futureResume,
        },
        now,
      ),
    ).toBe(120);

    expect(
      computeLiveElapsedSeconds(
        {
          startedAt: "2026-12-17T10:00:00.000Z",
          endedAt: null,
          durationSeconds: 612,
          isPaused: true,
          lastResumedAt: null,
        },
        now + 60_000,
      ),
    ).toBe(612);
  });
});
