import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  resolveProductiveDay,
  resolveTomorrowProductiveDay,
  formatProductiveDateLabel,
  resolveLocalDayInterval,
  resolveProductiveDayInterval,
  resolveNextProductiveRollover,
} from "../../types/src/productive-day";

describe("Productive Day Resolver", () => {
  test("canonical case: 02:30 on Sep 7 in Asia/Kolkata resolves to 2026-09-06", () => {
    // 02:30 AM local time on Sep 7, 2026 in Asia/Kolkata (+05:30)
    // In UTC: Sep 6, 21:00:00
    const instant = new Date("2026-09-06T21:00:00Z");
    const today = resolveProductiveDay(instant, {
      timezone: "Asia/Kolkata",
      boundary: "04:00",
    });
    assert.equal(today, "2026-09-06");

    // Tomorrow relative to 2026-09-06 is 2026-09-07
    const tomorrow = resolveTomorrowProductiveDay(instant, {
      timezone: "Asia/Kolkata",
      boundary: "04:00",
    });
    assert.equal(tomorrow, "2026-09-07");
  });

  test("canonical case: 09:05 on Sep 7 in Asia/Kolkata resolves to 2026-09-07", () => {
    // 09:05 AM local time on Sep 7, 2026 in Asia/Kolkata (+05:30)
    // In UTC: Sep 7, 03:35:00
    const instant = new Date("2026-09-07T03:35:00Z");
    const today = resolveProductiveDay(instant, {
      timezone: "Asia/Kolkata",
      boundary: "04:00",
    });
    assert.equal(today, "2026-09-07");

    // Tomorrow relative to 2026-09-07 is 2026-09-08
    const tomorrow = resolveTomorrowProductiveDay(instant, {
      timezone: "Asia/Kolkata",
      boundary: "04:00",
    });
    assert.equal(tomorrow, "2026-09-08");
  });

  test("boundary edge test: 03:59:59 is yesterday, 04:00:00 is today", () => {
    // New York (-04:00 during EDT):
    // 03:59:59 EDT -> 07:59:59 UTC on Sep 7
    const beforeBoundary = new Date("2026-09-07T07:59:59Z");
    assert.equal(
      resolveProductiveDay(beforeBoundary, {
        timezone: "America/New_York",
        boundary: "04:00",
      }),
      "2026-09-06"
    );

    // 04:00:00 EDT -> 08:00:00 UTC on Sep 7
    const atBoundary = new Date("2026-09-07T08:00:00Z");
    assert.equal(
      resolveProductiveDay(atBoundary, {
        timezone: "America/New_York",
        boundary: "04:00",
      }),
      "2026-09-07"
    );
  });

  test("default boundary (00:00): 01:11 AM on Sep 12 resolves to 2026-09-12", () => {
    // 01:11 AM on Sep 12 in Asia/Kolkata (+05:30) is 19:41 UTC on Sep 11
    const instant = new Date("2026-09-11T19:41:00Z");
    const today = resolveProductiveDay(instant, {
      timezone: "Asia/Kolkata",
    });
    assert.equal(today, "2026-09-12");

    const tomorrow = resolveTomorrowProductiveDay(instant, {
      timezone: "Asia/Kolkata",
    });
    assert.equal(tomorrow, "2026-09-13");
  });

  test("YYYY-MM-DD string fast path returns unaltered date", () => {
    assert.equal(resolveProductiveDay("2026-09-12"), "2026-09-12");
  });

  test("formatProductiveDateLabel formats short readable label", () => {
    const label = formatProductiveDateLabel("2026-09-07");
    assert.match(label, /Sep 7/);
  });

  test("Kolkata 01:30 with 04:00 boundary resolves previous productive day and interval covers 04:00..04:00", () => {
    const instant = "2026-12-17T01:30:00+05:30";
    assert.equal(
      resolveProductiveDay(instant, { timezone: "Asia/Kolkata", boundary: "04:00" }),
      "2026-12-16",
    );
    const iv = resolveProductiveDayInterval(instant, { timezone: "Asia/Kolkata", boundary: "04:00" });
    assert.equal(iv.productiveDate, "2026-12-16");
    assert.equal(iv.start.toISOString(), new Date("2026-12-16T04:00:00+05:30").toISOString());
    assert.equal(iv.end.toISOString(), new Date("2026-12-17T04:00:00+05:30").toISOString());
    assert.equal(iv.durationMs, 24 * 60 * 60 * 1000);

    // Calendar helper keeps midnight endpoints
    const cal = resolveLocalDayInterval("2026-12-16", { timezone: "Asia/Kolkata", boundary: "04:00" });
    assert.equal(cal.start.toISOString(), new Date("2026-12-16T00:00:00+05:30").toISOString());
  });

  test("Spring-forward DST (2026-03-08 America/New_York): 02:30 gap resolves to 03:00 EDT cleanly and 00:00 day is 23h", () => {
    const cal = resolveProductiveDayInterval("2026-03-08", {
      timezone: "America/New_York",
      boundary: "00:00",
    });
    assert.equal(cal.durationMs, 23 * 60 * 60 * 1000);

    // 02:30 falls inside skipped hour 02:00..03:00 -> resolves to first valid instant 03:00 EDT (07:00Z)
    const gapBoundary = resolveProductiveDayInterval("2026-03-08", {
      timezone: "America/New_York",
      boundary: "02:30",
    });
    assert.equal(gapBoundary.start.toISOString(), "2026-03-08T07:00:00.000Z");
    assert.equal(gapBoundary.end.toISOString(), "2026-03-09T06:30:00.000Z");
  });

  test("Fall-back DST (2026-11-01 America/New_York): 00:00 day is 25h and 01:30 picks first (EDT) occurrence", () => {
    const cal = resolveProductiveDayInterval("2026-11-01", {
      timezone: "America/New_York",
      boundary: "00:00",
    });
    assert.equal(cal.durationMs, 25 * 60 * 60 * 1000);

    // 01:30 EDT is 05:30Z (earlier) vs 01:30 EST 06:30Z (later)
    const repeatedBoundary = resolveProductiveDayInterval("2026-11-01", {
      timezone: "America/New_York",
      boundary: "01:30",
    });
    assert.equal(repeatedBoundary.start.toISOString(), "2026-11-01T05:30:00.000Z");
    assert.equal(repeatedBoundary.end.toISOString(), "2026-11-02T06:30:00.000Z");
    assert.equal(repeatedBoundary.durationMs, 25 * 60 * 60 * 1000);
  });

  test("resolveNextProductiveRollover reports Thursday stays open until Friday 4:00 AM", () => {
    const preview = resolveNextProductiveRollover(new Date("2026-12-17T14:00:00+05:30"), {
      timezone: "Asia/Kolkata",
      boundary: "04:00",
    });
    assert.equal(preview.currentProductiveDate, "2026-12-17");
    assert.equal(preview.currentWeekday, "Thursday");
    assert.equal(preview.nextRolloverWeekday, "Friday");
    assert.equal(preview.boundary, "04:00");
  });
});
