import { describe, expect, it } from "vitest";
import {
  describeLiveTargetProgress,
  formatLiveSessionClock,
  parseCustomSessionMinutes,
  resolveSelectedLengthMinutes,
} from "./session-length";

describe("parseCustomSessionMinutes", () => {
  it("accepts 1 and 720 whole minutes and rejects 0, 721, decimals, and blank text", () => {
    expect(parseCustomSessionMinutes("1")).toEqual({ valid: true, minutes: 1, error: null });
    expect(parseCustomSessionMinutes("720")).toEqual({ valid: true, minutes: 720, error: null });
    expect(parseCustomSessionMinutes("0").valid).toBe(false);
    expect(parseCustomSessionMinutes("721").valid).toBe(false);
    expect(parseCustomSessionMinutes("15.5").valid).toBe(false);
    expect(parseCustomSessionMinutes("   ").valid).toBe(false);
  });

  it("never coerces invalid custom preset to a silent default", () => {
    expect(resolveSelectedLengthMinutes("custom", "")).toMatchObject({ ready: false, minutes: null });
    expect(resolveSelectedLengthMinutes("open-ended", "")).toEqual({ ready: true, minutes: null, error: null });
    expect(resolveSelectedLengthMinutes("25", "")).toEqual({ ready: true, minutes: 25, error: null });
  });
});

describe("describeLiveTargetProgress", () => {
  it("formats target countdown, reached state, and neutral over-target copy cleanly", () => {
    // 18:42 elapsed on 25m -> 6m 18s left
    expect(describeLiveTargetProgress(25, 18 * 60 + 42)).toEqual({
      hasTarget: true,
      progressPercent: 75,
      caption: "25m target · 6m 18s left",
      milestone: "counting",
    });

    // Exact 25:00
    expect(describeLiveTargetProgress(25, 25 * 60)).toEqual({
      hasTarget: true,
      progressPercent: 100,
      caption: "Target reached",
      milestone: "reached",
    });

    // 27:00 on 25m -> 2m over target
    expect(describeLiveTargetProgress(25, 27 * 60)).toEqual({
      hasTarget: true,
      progressPercent: 100,
      caption: "2m over target",
      milestone: "over",
    });

    // Null target -> elapsed only
    expect(describeLiveTargetProgress(null, 600)).toEqual({
      hasTarget: false,
      progressPercent: 0,
      caption: null,
      milestone: "none",
    });
    expect(formatLiveSessionClock(18 * 60 + 42)).toBe("18:42");
  });
});
