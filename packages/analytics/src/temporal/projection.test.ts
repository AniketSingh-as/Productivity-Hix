import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildLocalHourBoundaries,
  formatExactDuration,
  projectTimelineDay,
  type ProjectionRawObservation,
} from "./projection";

function ms(iso: string): number {
  return new Date(iso).getTime();
}

test("formatExactDuration enforces 0s, <1s, Xs, Xm, Xh Ym without rounding micro-durations up", () => {
  assert.equal(formatExactDuration(0), "0s");
  assert.equal(formatExactDuration(-500), "0s");
  assert.equal(formatExactDuration(1), "<1s");
  assert.equal(formatExactDuration(999), "<1s");
  assert.equal(formatExactDuration(1000), "1s");
  assert.equal(formatExactDuration(59_999), "59s");
  assert.equal(formatExactDuration(60_000), "1m");
  assert.equal(formatExactDuration(50 * 60_000), "50m");
  assert.equal(formatExactDuration(3 * 3_600_000), "3h 0m");
  assert.equal(formatExactDuration(3 * 3_600_000 + 25 * 60_000), "3h 25m");
});

test("timeline-cases fixture: 180m active + 10m away + 50m missing = 240m exact partition and gap detection", () => {
  const dayStartMs = ms("2026-12-17T00:00:00.000Z");
  const dayEndMs = ms("2026-12-18T00:00:00.000Z");

  const observations: ProjectionRawObservation[] = [
    // 09:00 - 11:00 Active VS Code (120m)
    {
      id: "obs-1",
      timestampMs: ms("2026-12-17T09:00:00.000Z"),
      durationMs: 120 * 60_000,
      source: "desktop",
      watcher: "window",
      application: "Code.exe",
      title: "projection.ts - ProductiveHix",
    },
    // 11:00 - 11:10 Confirmed Away (10m)
    {
      id: "obs-afk",
      timestampMs: ms("2026-12-17T11:00:00.000Z"),
      durationMs: 10 * 60_000,
      source: "desktop",
      watcher: "afk",
      application: "System",
      title: "AFK",
      isAfk: true,
    },
    // 11:10 - 12:00 Missing 50m (no events)
    // 12:00 - 13:00 Active GitHub PR Review (60m)
    {
      id: "obs-2",
      timestampMs: ms("2026-12-17T12:00:00.000Z"),
      durationMs: 60 * 60_000,
      source: "browser",
      watcher: "active_tab",
      application: "Chrome",
      domain: "github.com",
      sanitizedUrl: "https://github.com/org/repo/pull/42",
      title: "Fix projection by jane · Pull Request #42 · org/repo",
    },
  ];

  const res = projectTimelineDay({
    dateStr: "2026-12-17",
    timezone: "UTC",
    dayStartMs,
    dayEndMs,
    nowMs: dayEndMs,
    observations,
  });

  assert.equal(res.partition?.activeMs, 180 * 60_000);
  assert.equal(res.partition?.awayMs, 10 * 60_000);
  assert.equal(res.partition?.unavailableMs, 0);
  assert.equal(res.partition?.noDataMs, 50 * 60_000);
  assert.equal(res.partition?.totalWindowMs, 240 * 60_000);
  assert.equal(res.totalDurationMs, 180 * 60_000);

  // Conservation across hourly buckets
  const hourlyActive = res.hourly!.reduce((s, h) => s + h.activeMs, 0);
  const hourlyAway = res.hourly!.reduce((s, h) => s + h.awayMs, 0);
  const hourlyNoData = res.hourly!.reduce((s, h) => s + h.noDataMs, 0);
  assert.equal(hourlyActive, 180 * 60_000);
  assert.equal(hourlyAway, 10 * 60_000);
  assert.equal(hourlyNoData, 50 * 60_000);

  // 50m gap surfaced cleanly as UNEXPLAINED
  assert.equal(res.gaps?.length, 1);
  assert.equal(res.gaps![0]!.durationMs, 50 * 60_000);
  assert.equal(res.gaps![0]!.coverageState, "NO_DATA");
  assert.equal(res.gaps![0]!.reconciliationState, "UNEXPLAINED");

  // Breakdown reconciles 100% with activeMs
  const catSum = res.breakdown!.categories.reduce((s, c) => s + c.durationMs, 0);
  const appSum = res.breakdown!.applications.reduce((s, a) => s + a.durationMs, 0);
  assert.equal(catSum, 180 * 60_000);
  assert.equal(appSum, 180 * 60_000);

  // Blocks have null confidence rather than fabricated 1.0, and null attention rather than INATTENTIVE
  const prBlock = res.blocks!.find((b) => b.domain === "github.com")!;
  assert.equal(prBlock.modality.primary?.value, "development");
  assert.equal(prBlock.activityType, "code_review");
  assert.equal(prBlock.modality.context?.value, "PR #42");
  assert.equal(prBlock.modality.primary?.confidence, null);
  assert.equal(prBlock.attention, null);
});

test("AFK threshold boundary: 59s does not carve active block, 60s and 61s carve cleanly", () => {
  const dayStartMs = ms("2026-12-17T00:00:00.000Z");
  const dayEndMs = ms("2026-12-18T00:00:00.000Z");

  const runWithAfk = (afkMs: number) =>
    projectTimelineDay({
      dateStr: "2026-12-17",
      timezone: "UTC",
      dayStartMs,
      dayEndMs,
      nowMs: dayEndMs,
      observations: [
        {
          id: "work",
          timestampMs: ms("2026-12-17T10:00:00.000Z"),
          durationMs: 10 * 60_000,
          source: "desktop",
          watcher: "window",
          application: "Code.exe",
          title: "index.ts",
        },
        {
          id: "afk",
          timestampMs: ms("2026-12-17T10:05:00.000Z"),
          durationMs: afkMs,
          source: "desktop",
          watcher: "afk",
          application: "System",
          title: "AFK",
          isAfk: true,
        },
      ],
    });

  const res59 = runWithAfk(59_000);
  assert.equal(res59.blocks?.filter((b) => b.isAfkBlock).length, 0);
  assert.equal(res59.partition?.activeMs, 10 * 60_000);
  assert.equal(res59.partition?.awayMs, 0);

  const res60 = runWithAfk(60_000);
  assert.equal(res60.blocks?.filter((b) => b.isAfkBlock).length, 1);
  assert.equal(res60.partition?.awayMs, 60_000);
  assert.equal(res60.partition?.activeMs, 9 * 60_000);

  const res61 = runWithAfk(61_000);
  assert.equal(res61.blocks?.filter((b) => b.isAfkBlock).length, 1);
  assert.equal(res61.partition?.awayMs, 61_000);
  assert.equal(res61.partition?.activeMs, 10 * 60_000 - 61_000);
});

test("carry-in across midnight and future horizon clipping preserve exact day bounds", () => {
  const dayStartMs = ms("2026-12-17T00:00:00.000Z");
  const dayEndMs = ms("2026-12-18T00:00:00.000Z");
  const nowMs = ms("2026-12-17T02:00:00.000Z");

  const res = projectTimelineDay({
    dateStr: "2026-12-17",
    timezone: "UTC",
    dayStartMs,
    dayEndMs,
    nowMs,
    observations: [
      // Started yesterday 23:30 for 60m -> only [00:00, 00:30) belongs to today
      {
        id: "carry-in",
        timestampMs: ms("2026-12-16T23:30:00.000Z"),
        durationMs: 60 * 60_000,
        source: "desktop",
        watcher: "window",
        application: "Code.exe",
        title: "midnight.ts",
      },
      // Started at 01:45 for 60m while nowMs is 02:00 -> clipped to [01:45, 02:00)
      {
        id: "future-clip",
        timestampMs: ms("2026-12-17T01:45:00.000Z"),
        durationMs: 60 * 60_000,
        source: "desktop",
        watcher: "window",
        application: "Code.exe",
        title: "future.ts",
      },
    ],
  });

  assert.equal(res.partition?.activeMs, 45 * 60_000);
  assert.equal(res.blocks![0]!.startTime, "2026-12-17T00:00:00.000Z");
  assert.equal(res.blocks![0]!.wallClockDurationMs, 30 * 60_000);
  assert.equal(res.blocks![1]!.endTime, "2026-12-17T02:00:00.000Z");
  assert.equal(res.blocks![1]!.wallClockDurationMs, 15 * 60_000);
});

test("multi-device person-level resolution: AFK on laptop A does not cancel active work on desktop B", () => {
  const dayStartMs = ms("2026-12-17T00:00:00.000Z");
  const dayEndMs = ms("2026-12-18T00:00:00.000Z");

  const res = projectTimelineDay({
    dateStr: "2026-12-17",
    timezone: "UTC",
    dayStartMs,
    dayEndMs,
    nowMs: dayEndMs,
    observations: [
      {
        id: "a-work",
        deviceId: "laptop-a",
        timestampMs: ms("2026-12-17T10:00:00.000Z"),
        durationMs: 30 * 60_000,
        source: "desktop",
        watcher: "window",
        application: "Slack",
        title: "Slack | #eng",
      },
      {
        id: "a-afk",
        deviceId: "laptop-a",
        timestampMs: ms("2026-12-17T10:10:00.000Z"),
        durationMs: 20 * 60_000,
        source: "desktop",
        watcher: "afk",
        application: "System",
        title: "AFK",
        isAfk: true,
      },
      {
        id: "b-work",
        deviceId: "workstation-b",
        timestampMs: ms("2026-12-17T10:10:00.000Z"),
        durationMs: 20 * 60_000,
        source: "desktop",
        watcher: "window",
        application: "Cursor.exe",
        title: "solver.rs - engine",
      },
    ],
  });

  assert.equal(res.partition?.activeMs, 30 * 60_000);
  assert.equal(res.partition?.awayMs, 0);
  assert.equal(res.blocks?.length, 2);
  assert.equal(res.blocks![0]!.primaryApplication, "Slack");
  assert.equal(res.blocks![1]!.primaryApplication, "Cursor.exe");
});

test("desktop + browser dedupe and audible background YouTube/Spotify attached as secondaryAudio", () => {
  const dayStartMs = ms("2026-12-17T00:00:00.000Z");
  const dayEndMs = ms("2026-12-18T00:00:00.000Z");

  const res = projectTimelineDay({
    dateStr: "2026-12-17",
    timezone: "UTC",
    dayStartMs,
    dayEndMs,
    nowMs: dayEndMs,
    observations: [
      // Active desktop IDE 10:00 - 10:30
      {
        id: "ide-1",
        timestampMs: ms("2026-12-17T10:00:00.000Z"),
        durationMs: 30 * 60_000,
        source: "desktop",
        watcher: "window",
        application: "Code.exe",
        title: "api.ts - ProductiveHix",
      },
      // Background audible tab playing lofi music 10:00 - 10:30 (0 extra active ms!)
      {
        id: "tab-bg-audio",
        timestampMs: ms("2026-12-17T10:00:00.000Z"),
        durationMs: 30 * 60_000,
        source: "browser",
        watcher: "active_tab",
        application: "Chrome",
        domain: "youtube.com",
        sanitizedUrl: "https://www.youtube.com/watch",
        title: "Lofi Hip Hop Radio - Beats to Code To",
        isAudible: true,
        isWindowFocused: false,
      },
      // 10:30 - 11:00 Chrome in desktop + browser extension tab overlapping -> browser extension wins once (30m)
      {
        id: "desk-chrome",
        timestampMs: ms("2026-12-17T10:30:00.000Z"),
        durationMs: 30 * 60_000,
        source: "desktop",
        watcher: "window",
        application: "chrome.exe",
        title: "docs.python.org - Google Chrome",
      },
      {
        id: "tab-docs",
        timestampMs: ms("2026-12-17T10:30:00.000Z"),
        durationMs: 30 * 60_000,
        source: "browser",
        watcher: "active_tab",
        application: "Chrome",
        domain: "docs.python.org",
        sanitizedUrl: "https://docs.python.org/3/library/asyncio.html",
        title: "asyncio — Asynchronous I/O — Python documentation",
      },
    ],
  });

  assert.equal(res.partition?.activeMs, 60 * 60_000);
  assert.equal(res.blocks?.length, 2);
  assert.equal(res.blocks![0]!.primaryApplication, "Code.exe");
  assert.equal(res.blocks![0]!.secondaryAudio?.length, 1);
  assert.equal(res.blocks![0]!.secondaryAudio![0]!.domain, "youtube.com");
  assert.equal(res.blocks![0]!.secondaryAudio![0]!.durationMs, 30 * 60_000);

  // Desktop Chrome was deduped by browser extension docs.python.org
  assert.equal(res.blocks![1]!.domain, "docs.python.org");
  assert.equal(res.blocks![1]!.modality.primary?.value, "reading_research");
  assert.equal(res.blocks![1]!.wallClockDurationMs, 30 * 60_000);
});

test("semantic splitting BEFORE merging: YouTube lecture -> YouTube music never collapses, and 1ms override splits rather than relabels", () => {
  const dayStartMs = ms("2026-12-17T00:00:00.000Z");
  const dayEndMs = ms("2026-12-18T00:00:00.000Z");

  const ytRes = projectTimelineDay({
    dateStr: "2026-12-17",
    timezone: "UTC",
    dayStartMs,
    dayEndMs,
    nowMs: dayEndMs,
    observations: [
      {
        id: "yt-lec",
        timestampMs: ms("2026-12-17T10:00:00.000Z"),
        durationMs: 20 * 60_000,
        source: "browser",
        watcher: "active_tab",
        application: "Chrome",
        domain: "youtube.com",
        sanitizedUrl: "https://www.youtube.com/watch",
        title: "CS50 2026 - Lecture 4 - Memory Tutorial",
      },
      {
        id: "yt-mus",
        timestampMs: ms("2026-12-17T10:20:00.000Z"),
        durationMs: 10 * 60_000,
        source: "browser",
        watcher: "active_tab",
        application: "Chrome",
        domain: "youtube.com",
        sanitizedUrl: "https://www.youtube.com/watch",
        title: "Top Pop Hits Official Music Video Playlist",
      },
    ],
  });

  assert.equal(ytRes.blocks?.length, 2);
  assert.equal(ytRes.blocks![0]!.modality.primary?.value, "reading_research");
  assert.equal(ytRes.blocks![1]!.modality.primary?.value, "media_consumption");

  // 1ms override at end of 60s block splits [0, 59_999) + [59_999, 60_000)
  const baseMs = ms("2026-12-17T14:00:00.000Z");
  const ovRes = projectTimelineDay({
    dateStr: "2026-12-17",
    timezone: "UTC",
    dayStartMs,
    dayEndMs,
    nowMs: dayEndMs,
    observations: [
      {
        id: "ide-60s",
        timestampMs: baseMs,
        durationMs: 60_000,
        source: "desktop",
        watcher: "window",
        application: "Code.exe",
        title: "main.ts - ProductiveHix",
      },
    ],
    overrides: [
      {
        id: "ov-1ms",
        targetTimeWindowStart: baseMs + 59_999,
        targetTimeWindowEnd: baseMs + 60_000,
        targetApplication: "Code.exe",
        targetClaimFamily: "CLASSIFICATION",
        targetClaimType: "MODALITY_PRIMARY",
        overriddenValue: "communication",
      },
    ],
  });

  assert.equal(ovRes.blocks?.length, 2);
  assert.equal(ovRes.blocks![0]!.wallClockDurationMs, 59_999);
  assert.equal(ovRes.blocks![0]!.modality.primary?.value, "development");
  assert.equal(ovRes.blocks![1]!.wallClockDurationMs, 1);
  assert.equal(ovRes.blocks![1]!.modality.primary?.value, "communication");
});

test("gap explanation attaches accurately and DST local hour splitting handles 23h and 25h days", () => {
  // America/New_York spring-forward (2026-03-08 -> 23 hours)
  const springHours = buildLocalHourBoundaries(
    ms("2026-03-08T05:00:00.000Z"),
    ms("2026-03-09T04:00:00.000Z"),
    "America/New_York",
  );
  assert.equal(springHours.length, 23);

  // America/New_York fall-back (2026-11-01 -> 25 hours)
  const fallHours = buildLocalHourBoundaries(
    ms("2026-11-01T04:00:00.000Z"),
    ms("2026-11-02T05:00:00.000Z"),
    "America/New_York",
  );
  assert.equal(fallHours.length, 25);

  const dayStartMs = ms("2026-12-17T00:00:00.000Z");
  const dayEndMs = ms("2026-12-18T00:00:00.000Z");
  const res = projectTimelineDay({
    dateStr: "2026-12-17",
    timezone: "UTC",
    dayStartMs,
    dayEndMs,
    nowMs: dayEndMs,
    observations: [
      {
        id: "w1",
        timestampMs: ms("2026-12-17T09:00:00.000Z"),
        durationMs: 60 * 60_000,
        source: "desktop",
        watcher: "window",
        application: "Code.exe",
        title: "a.ts",
      },
      {
        id: "w2",
        timestampMs: ms("2026-12-17T11:00:00.000Z"),
        durationMs: 60 * 60_000,
        source: "desktop",
        watcher: "window",
        application: "Code.exe",
        title: "b.ts",
      },
    ],
    gapExplanations: [
      {
        id: "exp-1",
        startMs: ms("2026-12-17T10:00:00.000Z"),
        endMs: ms("2026-12-17T11:00:00.000Z"),
        reasonCode: "MEETING",
        note: "Whiteboard architecture sync",
        createdAt: "2026-12-17T12:00:00.000Z",
      },
    ],
  });

  assert.equal(res.gaps?.length, 1);
  assert.equal(res.gaps![0]!.reconciliationState, "EXPLAINED");
  assert.equal(res.gaps![0]!.explanation?.reasonCode, "MEETING");
  assert.equal(res.gaps![0]!.explanation?.note, "Whiteboard architecture sync");
});
