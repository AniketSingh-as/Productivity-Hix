import { test } from "node:test";
import assert from "node:assert/strict";
import type { BrowserActivityEvent } from "@repo/telemetry";
import { ExtensionQueue } from "./queue";
import { ExtensionSyncManager } from "./sync";
import { TabTracker } from "./tabs";
import { CheckInQueue } from "./checkin-queue";
import { isWithinQuietWindow } from "../lib/env";

const storage: Record<string, unknown> = {};
(globalThis as any).chrome = {
  storage: {
    local: {
      get: async (keys: string | string[]) => {
        if (Array.isArray(keys)) {
          const out: Record<string, unknown> = {};
          for (const k of keys) out[k] = storage[k];
          return out;
        }
        return { [keys]: storage[keys] };
      },
      set: async (items: Record<string, unknown>) => {
        Object.assign(storage, items);
      },
      remove: async (keys: string | string[]) => {
        for (const k of Array.isArray(keys) ? keys : [keys]) delete storage[k];
      },
    },
  },
  windows: { WINDOW_ID_NONE: -1 },
  tabs: { query: async () => [] },
};

function makeBrowserEvent(id: string): BrowserActivityEvent {
  return {
    eventId: id,
    installationId: "browser-ext-test",
    source: "browser",
    eventType: "active_tab",
    timestamp: "2026-12-17T10:00:00.000Z",
    durationMs: 5000,
    data: {
      domain: "github.com",
      sanitizedUrl: "https://github.com/test",
      pageTitle: "PR",
    },
  };
}

test("ExtensionSyncManager acknowledges only acceptedIds/duplicateIds and leaves lastUpload intact on failure", async () => {
  for (const key of Object.keys(storage)) delete storage[key];
  storage.productivehix_settings = {
    installationId: "browser-ext-test",
    apiUrl: "http://localhost:5000",
    userId: "user-1",
    trackingPaused: false,
    eventsCreated: 2,
    eventsUploaded: 0,
    focusGuardEnabled: false,
    focusGuardLimit: 3,
    lastUpload: {
      timestamp: "2026-12-17T09:00:00.000Z",
      count: 3,
      status: 200,
    },
  };

  const queue = new ExtensionQueue();
  await queue.enqueue([makeBrowserEvent("e-acc"), makeBrowserEvent("e-dup"), makeBrowserEvent("e-retry")]);
  const sync = new ExtensionSyncManager(queue);

  const prevFetch = (globalThis as any).fetch;
  try {
    // 1. Server error does not overwrite lastUpload
    (globalThis as any).fetch = async () => ({
      ok: false,
      status: 503,
      json: async () => ({ error: "Unavailable" }),
    });
    const ackOnError = await sync.flushQueue({ force: true });
    assert.equal(ackOnError, 0);
    assert.equal((storage.productivehix_settings as any).lastUpload.timestamp, "2026-12-17T09:00:00.000Z");
    assert.equal((storage.productivehix_settings as any).lastError.code, "server");

    // 2. Partial acceptance acknowledges ONLY e-acc + e-dup, keeping e-retry queued
    (globalThis as any).fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        accepted: 1,
        duplicates: 1,
        rejected: 1,
        acceptedIds: ["e-acc"],
        duplicateIds: ["e-dup"],
        rejectedDetails: [],
      }),
    });
    const ackPartial = await sync.flushQueue({ force: true });
    assert.equal(ackPartial, 2);
    const remaining = await queue.getAll();
    assert.deepEqual(remaining.map((e) => e.eventId), ["e-retry"]);
  } finally {
    (globalThis as any).fetch = prevFetch;
  }
});

test("TabTracker.resetTrackingState discards open span across recording pause", async () => {
  for (const key of Object.keys(storage)) delete storage[key];
  const tracker = new TabTracker();
  tracker.setInstallationId("browser-ext-test");

  await tracker.handleTabActivated({
    id: 1,
    url: "https://example.com",
    title: "Example",
    audible: false,
    incognito: false,
  } as chrome.tabs.Tab);

  await new Promise((r) => setTimeout(r, 1100));
  await tracker.resetTrackingState();
  assert.equal(tracker.getCurrentActivity(), null);

  const resumed = await tracker.handleTabActivated({
    id: 2,
    url: "https://react.dev",
    title: "React",
    audible: false,
    incognito: false,
  } as chrome.tabs.Tab);
  assert.equal(resumed, null, "No span across paused interval may be emitted");
});

test("isWithinQuietWindow evaluates overnight 23:58-08:00 correctly in saved timezone", () => {
  // 2026-12-17T18:29:00Z = 23:59 in Asia/Kolkata (inside 23:58-08:00)
  assert.equal(
    isWithinQuietWindow(Date.parse("2026-12-17T18:29:00.000Z"), "23:58", "08:00", "Asia/Kolkata"),
    true,
  );
  // 2026-12-18T02:35:00Z = 08:05 in Asia/Kolkata (outside 23:58-08:00)
  assert.equal(
    isWithinQuietWindow(Date.parse("2026-12-18T02:35:00.000Z"), "23:58", "08:00", "Asia/Kolkata"),
    false,
  );
});

test("CheckInQueue persists retry counts back to storage when offline flush fails", async () => {
  for (const key of Object.keys(storage)) delete storage[key];
  storage.productivehix_settings = {
    installationId: "browser-ext-test",
    apiUrl: "http://localhost:5000",
    trackingPaused: false,
    eventsCreated: 0,
    eventsUploaded: 0,
    focusGuardEnabled: false,
    focusGuardLimit: 3,
  };
  const q = new CheckInQueue();
  await q.enqueue({
    eventType: "AWAY_REVIEW",
    note: "Offline walk",
    reasons: [],
    questionVersion: "v1",
    source: "extension_away_review",
  });

  const prevFetch = (globalThis as any).fetch;
  try {
    (globalThis as any).fetch = async (url: string) => {
      if (url.includes("/api/health")) return { ok: true, status: 200, json: async () => ({}) };
      return { ok: false, status: 500, json: async () => ({ error: "boom" }) };
    };
    const res = await q.flush();
    assert.equal(res.failed, 1);
    const items = await q.getQueue();
    assert.equal(items.length, 1);
    assert.equal(items[0]!.retries, 1);
  } finally {
    (globalThis as any).fetch = prevFetch;
  }
});
