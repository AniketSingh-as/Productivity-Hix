import { strict as assert } from "node:assert";
import { test } from "node:test";
import { summarizeActivity } from "./aggregate";
import type { NormalizedActivityEvent } from "@repo/types";

function makeEvent(
  overrides: Partial<NormalizedActivityEvent> & Pick<NormalizedActivityEvent, "watcher" | "duration">,
): NormalizedActivityEvent {
  return {
    externalId: `ev-${Math.random().toString(36).slice(2)}`,
    bucketId: overrides.watcher === "web" ? "browser" : "desktop",
    source: overrides.watcher === "web" ? "browser" : "desktop",
    timestamp: "2026-12-17T09:00:00+05:30",
    data: {},
    ...overrides,
  };
}

test("summarizeActivity merges identical overlapping desktop + browser 30m spans into 1800s (30m)", () => {
  const desktopChrome = makeEvent({
    source: "desktop",
    watcher: "window",
    timestamp: "2026-12-17T09:00:00+05:30",
    duration: 1800,
    data: { app: "Chrome" },
  });
  const browserTab = makeEvent({
    source: "browser",
    watcher: "web",
    timestamp: "2026-12-17T09:00:00+05:30",
    duration: 1800,
    data: { domain: "react.dev" },
  });

  const summary = summarizeActivity([desktopChrome, browserTab]);
  assert.equal(summary.activeTime, 1800);
  assert.equal(summary.applicationTime, 1800);
  assert.equal(summary.browserTime, 1800);
  assert.equal(summary.sessions, 1);
});

test("summarizeActivity merges partially overlapping 15m spans (09:00-09:30 + 09:15-09:45) into 2700s (45m)", () => {
  const first = makeEvent({
    source: "desktop",
    watcher: "window",
    timestamp: "2026-12-17T09:00:00+05:30",
    duration: 1800,
    data: { app: "Chrome" },
  });
  const second = makeEvent({
    source: "browser",
    watcher: "web",
    timestamp: "2026-12-17T09:15:00+05:30",
    duration: 1800,
    data: { domain: "react.dev" },
  });

  const summary = summarizeActivity([first, second]);
  assert.equal(summary.activeTime, 2700);
  assert.equal(summary.sessions, 1);
});

test("summarizeActivity keeps active window titled 'Idle timer documentation' as 1800s active", () => {
  const summary = summarizeActivity([
    makeEvent({
      source: "desktop",
      watcher: "window",
      timestamp: "2026-12-17T09:00:00+05:30",
      duration: 1800,
      data: { app: "Chrome", title: "Idle timer documentation" },
    }),
  ]);
  assert.equal(summary.activeTime, 1800);
  assert.equal(summary.idleTime, 0);
});

test("summarizeActivity prevents browser idle from cancelling concurrent active desktop work", () => {
  const desktopCoding = makeEvent({
    source: "desktop",
    watcher: "window",
    timestamp: "2026-12-17T10:00:00+05:30",
    duration: 1800,
    data: { app: "Code" },
  });
  const browserIdle = makeEvent({
    source: "browser",
    watcher: "afk",
    timestamp: "2026-12-17T10:00:00+05:30",
    duration: 1800,
    data: { idleState: "idle" },
  });
  const desktopNotAfk = makeEvent({
    source: "desktop",
    watcher: "afk",
    timestamp: "2026-12-17T10:00:00+05:30",
    duration: 1800,
    data: { state: "not-afk" },
  });

  const summary = summarizeActivity([desktopCoding, browserIdle, desktopNotAfk]);
  assert.equal(summary.activeTime, 1800);
  assert.equal(summary.codingTime, 1800);
  assert.equal(summary.idleTime, 1800);
});

test("summarizeActivity ignores malformed, zero, negative, and input-watcher durations", () => {
  const summary = summarizeActivity([
    makeEvent({ watcher: "window", duration: 0, data: { app: "Code" } }),
    makeEvent({ watcher: "window", duration: -60, data: { app: "Code" } }),
    makeEvent({ watcher: "window", duration: Number.NaN, data: { app: "Code" } }),
    makeEvent({ watcher: "input", duration: 1200, data: { keyPresses: 50 } }),
    makeEvent({ watcher: "window", duration: 600, timestamp: "not-a-date", data: { app: "Code" } }),
  ]);
  assert.equal(summary.activeTime, 0);
  assert.equal(summary.sessions, 0);
});
