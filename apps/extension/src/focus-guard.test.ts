import { test } from "node:test";
import assert from "node:assert/strict";
import type { WorkSession } from "@repo/types";
import { apiClient } from "./api/client";
import { FocusGuardManager } from "./background/focus-guard";

// Mock Chrome API for node:test environment
const memoryStorage: Record<string, unknown> = {};
const mockTabs: Array<{ id: number; windowId: number; url?: string; pendingUrl?: string; lastAccessed?: number; pinned?: boolean; active?: boolean }> = [];
const updatedTabs: Array<{ tabId: number; updateProps: { url?: string } }> = [];
const removedTabIds: number[] = [];

(globalThis as any).chrome = {
  storage: {
    local: {
      get: async (keys: string | string[]) => Object.fromEntries(
        (Array.isArray(keys) ? keys : [keys]).map((key) => [key, memoryStorage[key]]),
      ),
      set: async (items: Record<string, unknown>) => {
        Object.assign(memoryStorage, items);
      },
      remove: async (keys: string | string[]) => {
        for (const key of Array.isArray(keys) ? keys : [keys]) delete memoryStorage[key];
      },
    },
  },
  action: {
    setBadgeText: async () => {},
    setBadgeBackgroundColor: async () => {},
  },
  alarms: {
    clear: async () => true,
    create: () => {},
  },
  notifications: {
    create: (_id: string, _opts: any, cb: (id: string) => void) => {
      cb?.("notif-id");
    },
    clear: async () => true,
    onClicked: { addListener: () => {} },
    onButtonClicked: { addListener: () => {} },
  },
  runtime: {
    getURL: (path: string) => `chrome-extension://test-ext-id/${path}`,
    sendMessage: async () => {},
  },
  tabs: {
    query: async (queryInfo: any) => {
      if (queryInfo.windowId !== undefined) {
        return mockTabs.filter((t) => t.windowId === queryInfo.windowId);
      }
      return mockTabs;
    },
    get: async (tabId: number) => {
      return mockTabs.find((t) => t.id === tabId) || null;
    },
    update: async (tabId: number, props: any) => {
      updatedTabs.push({ tabId, updateProps: props });
      const found = mockTabs.find((t) => t.id === tabId);
      if (found && props.url) {
        found.url = props.url;
      }
      return found;
    },
    remove: async (tabId: number) => {
      removedTabIds.push(tabId);
      const index = mockTabs.findIndex((t) => t.id === tabId);
      if (index !== -1) mockTabs.splice(index, 1);
    },
    onCreated: { addListener: () => {} },
    onUpdated: { addListener: () => {} },
    onActivated: { addListener: () => {} },
    onRemoved: { addListener: () => {} },
  },
};

test("FocusGuardManager defaults opt-in off on fresh install and preserves explicit stored preference", async () => {
  delete memoryStorage["productivehix_settings"];
  const freshManager = new FocusGuardManager();
  await freshManager.ready();
  assert.equal(freshManager.getConfig().enabled, false);
  assert.equal(freshManager.getConfig().limit, 3);

  await freshManager.updateConfig({ limit: 4, enabled: true });
  const updatedConfig = freshManager.getConfig();
  assert.equal(updatedConfig.limit, 4);
  assert.equal(updatedConfig.enabled, true);

  const storedSettings = memoryStorage["productivehix_settings"] as any;
  assert.equal(storedSettings?.focusGuardLimit, 4);
  assert.equal(storedSettings?.focusGuardEnabled, true);

  // Subsequent restore preserves explicit enabled choice
  const restored = new FocusGuardManager();
  await restored.ready();
  assert.equal(restored.getConfig().enabled, true);
  assert.equal(restored.getConfig().limit, 4);
});

test("FocusGuardManager does not enforce tab limit when no session is active or session is paused", async () => {
  const manager = new FocusGuardManager();
  await manager.updateConfig({ limit: 3, enabled: true });

  mockTabs.length = 0;
  updatedTabs.length = 0;

  // Add 4 tabs
  mockTabs.push(
    { id: 1, windowId: 1, url: "https://example.com/1" },
    { id: 2, windowId: 1, url: "https://example.com/2" },
    { id: 3, windowId: 1, url: "https://example.com/3" },
    { id: 4, windowId: 1, url: "https://example.com/4" },
  );

  // Trigger checkTabLimit without active session
  await (manager as any).checkTabLimit(mockTabs[3]?.id);
  assert.equal(updatedTabs.length, 0, "Should not intercept tabs when no active session");

  // Set paused session
  manager.setSession({
    id: "sess-1",
    userId: "u-1",
    startedAt: new Date().toISOString(),
    isPaused: true,
  } as any);

  await (manager as any).checkTabLimit(mockTabs[3]?.id);
  assert.equal(updatedTabs.length, 0, "Should not intercept tabs when session is paused");
});

test("FocusGuardManager intercepts 4th tab when active focus session is running", async () => {
  const manager = new FocusGuardManager();
  await manager.updateConfig({ limit: 3, enabled: true });

  mockTabs.length = 0;
  updatedTabs.length = 0;

  manager.setSession({
    id: "sess-active",
    userId: "u-1",
    startedAt: new Date().toISOString(),
    isPaused: false,
    taskTitle: "Deep Work Task",
  } as any);

  mockTabs.push(
    { id: 10, windowId: 1, url: "https://docs.github.com" },
    { id: 11, windowId: 1, url: "https://stackoverflow.com" },
    { id: 12, windowId: 1, url: "https://linear.app" },
    { id: 13, windowId: 1, url: "chrome://newtab/" },
  );

  // Session start parks excess tabs immediately (no reload needed).
  await manager.auditExistingTabs();
  // Allow the fire-and-forget audit from setSession() to settle; fresh-state
  // guards make the second pass a no-op instead of a double-park.
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(updatedTabs.length, 1, "Should intercept the 4th tab");
  assert.equal(updatedTabs[0]?.tabId, 13);
  assert.ok(
    updatedTabs[0]?.updateProps.url?.includes("focus-guard.html"),
    "Should redirect to focus-guard.html",
  );
  assert.equal(new URL(updatedTabs[0]!.updateProps.url!).searchParams.get("taskTitle"), "Deep Work Task");
  assert.ok(
    updatedTabs[0]?.updateProps.url?.includes("limit=3"),
    "Should include limit=3 in query string",
  );
  manager.setSession(null);
  await manager.auditExistingTabs();
});

test("FocusGuardManager exempts authentication URLs and devtools from tab intervention", async () => {
  const manager = new FocusGuardManager();
  await manager.updateConfig({ limit: 3, enabled: true });

  mockTabs.length = 0;
  updatedTabs.length = 0;

  manager.setSession({
    id: "sess-active",
    userId: "u-1",
    startedAt: new Date().toISOString(),
    isPaused: false,
  } as any);

  mockTabs.push(
    { id: 20, windowId: 1, url: "https://example.com" },
    { id: 21, windowId: 1, url: "https://example.org" },
    { id: 22, windowId: 1, url: "https://example.net" },
    { id: 23, windowId: 1, url: "https://accounts.google.com/signin/oauth" },
  );

  await (manager as any).checkTabLimit(mockTabs[3]?.id);
  assert.equal(updatedTabs.length, 0, "Exempt auth URL should not be blocked");
  manager.setSession(null);
  await manager.auditExistingTabs();
});

test("a parked tab can swap with the oldest inactive working tab or open when a slot frees up", async () => {
  const manager = new FocusGuardManager();
  await manager.updateConfig({ enabled: true, limit: 3 });
  mockTabs.length = 0;
  updatedTabs.length = 0;
  removedTabIds.length = 0;
  mockTabs.push(
    { id: 31, windowId: 1, url: "https://tab1.com", lastAccessed: 1000, active: true },
    { id: 32, windowId: 1, url: "https://tab2.com", lastAccessed: 500 },
    { id: 33, windowId: 2, url: "https://tab3.com", lastAccessed: 2000 },
    { id: 34, windowId: 2, url: "https://destination.com" },
    { id: 35, windowId: 2, url: "https://next.com" },
    { id: 36, windowId: 2, url: "https://accounts.google.com/signin", lastAccessed: 1 },
  );
  manager.setSession({ id: "swaps", startedAt: new Date().toISOString() } as WorkSession);
  await manager.auditExistingTabs();

  assert.equal(await manager.handleGuardAction(34, "open"), false);
  assert.equal(await manager.handleGuardAction(36, "close"), false);
  assert.equal(await manager.handleGuardAction(34, "swap"), true);
  assert.deepEqual(removedTabIds, [32]);
  assert.equal(mockTabs.find((tab) => tab.id === 34)?.url, "https://destination.com");

  await chrome.tabs.remove(33);
  assert.equal(await manager.handleGuardAction(35, "open"), true);
  assert.equal(mockTabs.find((tab) => tab.id === 35)?.url, "https://next.com");
  manager.setSession(null);
  await manager.auditExistingTabs();
});

test("FocusGuardManager does not intercept the first 3 tabs and automatically allows them into the working set", async () => {
  const manager = new FocusGuardManager();
  await manager.updateConfig({ limit: 3, enabled: true });

  mockTabs.length = 0;
  updatedTabs.length = 0;

  manager.setSession({
    id: "sess-first-three",
    userId: "u-1",
    startedAt: new Date().toISOString(),
    isPaused: false,
    taskTitle: "Research Task",
  } as any);

  // Tab 1 opens
  mockTabs.push({ id: 51, windowId: 1, url: "https://google.com" });
  await (manager as any).checkTabLimit(mockTabs[0]?.id);
  assert.equal(updatedTabs.length, 0, "Tab 1 (1 of 3) must NOT be intercepted");

  // Tab 2 opens
  mockTabs.push({ id: 52, windowId: 1, url: "https://wikipedia.org" });
  await (manager as any).checkTabLimit(mockTabs[1]?.id);
  assert.equal(updatedTabs.length, 0, "Tab 2 (2 of 3) must NOT be intercepted");

  // Tab 3 opens
  mockTabs.push({ id: 53, windowId: 1, url: "https://github.com" });
  await (manager as any).checkTabLimit(mockTabs[2]?.id);
  assert.equal(updatedTabs.length, 0, "Tab 3 (3 of 3) must NOT be intercepted");

  // Navigating or reloading any of the first 3 tabs must NEVER be intercepted
  await (manager as any).checkTabLimit(mockTabs[0]?.id);
  await (manager as any).checkTabLimit(mockTabs[1]?.id);
  await (manager as any).checkTabLimit(mockTabs[2]?.id);
  assert.equal(updatedTabs.length, 0, "Switching or updating within first 3 tabs must NOT be intercepted");

  // Tab 4 opens (exceeds limit 3) -> ONLY Tab 4 is intercepted!
  mockTabs.push({ id: 54, windowId: 1, url: "https://reddit.com" });
  await (manager as any).checkTabLimit(mockTabs[3]?.id);
  assert.equal(updatedTabs.length, 1, "Only Tab 4 (the excess tab) should be intercepted");
  assert.equal(updatedTabs[0]?.tabId, 54);
  assert.ok(updatedTabs[0]?.updateProps.url?.includes("focus-guard.html"));

  manager.setSession(null);
  await manager.auditExistingTabs();
});

test("only a confirmed remote completion prompts once and carries its own debrief context", async () => {
  const manager = new FocusGuardManager();
  const active = { id: "remote", taskId: "task", startedAt: new Date().toISOString() } as WorkSession;
  const ended = { ...active, endedAt: new Date().toISOString() };
  manager.setSession(active);
  const [first, duplicate] = await Promise.all([
    manager.handleRemoteSessionEnded({ session: ended }),
    manager.handleRemoteSessionEnded({ session: ended }),
  ]);
  assert.equal(first, true);
  assert.equal(duplicate, false);
  assert.equal(manager.getCurrentSession(), null);
  assert.deepEqual(memoryStorage["productivehix-checkin-focus-remote"], {
    workSessionId: ended.id, taskId: ended.taskId, startedAt: ended.startedAt, endedAt: ended.endedAt,
  });
  await manager.auditExistingTabs();
});

test("local completions, discards, and stale end events do not prompt or clear a newer session", async () => {
  const manager = new FocusGuardManager();
  const active = { id: "local", startedAt: new Date().toISOString() } as WorkSession;
  const ended = { ...active, endedAt: new Date().toISOString() };
  manager.setSession(active);
  await manager.suppressEndedNotificationFor(active.id);
  assert.equal(await manager.handleRemoteSessionEnded({ session: ended }), false);
  assert.equal(manager.getCurrentSession(), null);

  const next = { ...active, id: "next" };
  manager.setSession(next);
  assert.equal(await manager.handleRemoteSessionEnded({ session: ended }), false);
  assert.equal(manager.getCurrentSession()?.id, next.id);
  assert.equal(await manager.handleRemoteSessionEnded({ sessionId: next.id, discarded: true }), false);
  assert.equal(manager.getCurrentSession(), null);
  await manager.auditExistingTabs();
});

test("polling recovers a completion missed while the service worker was offline", async (t) => {
  const active = { id: "poll-end", startedAt: new Date().toISOString() } as WorkSession;
  const ended = { ...active, endedAt: new Date().toISOString() };
  const manager = new FocusGuardManager();
  memoryStorage.productivehix_active_focus_session = active;
  t.mock.method(apiClient, "getActiveSession", async () => null);
  t.mock.method(apiClient, "getSessionsStartedAt", async () => [ended]);
  assert.equal(await manager.refreshSession(), null);
  assert.equal(await manager.refreshSession(), null);
  assert.deepEqual(memoryStorage["productivehix-checkin-focus-poll-end"], {
    workSessionId: ended.id, taskId: null, startedAt: ended.startedAt, endedAt: ended.endedAt,
  });
  await manager.auditExistingTabs();
});

test("FocusGuardManager parks excess pre-existing tabs on session audit so no reload is needed", async () => {
  const manager = new FocusGuardManager();
  await manager.updateConfig({ limit: 3, enabled: true });

  mockTabs.length = 0;
  updatedTabs.length = 0;

  // User already has 4 tabs open before starting focus
  mockTabs.push(
    { id: 61, windowId: 1, url: "https://work.com" },
    { id: 62, windowId: 1, url: "https://docs.com" },
    { id: 63, windowId: 1, url: "https://music.com" },
    { id: 64, windowId: 1, url: "https://chat.com" },
  );

  // User starts focus session
  manager.setSession({
    id: "sess-audit",
    userId: "u-1",
    startedAt: new Date().toISOString(),
    isPaused: false,
    taskTitle: "Exam Prep",
  } as any);

  // auditExistingTabs keeps 3 tabs and parks the excess one immediately,
  // preserving its original URL for restore on session end.
  await manager.auditExistingTabs();
  // Allow the fire-and-forget audit from setSession() to settle; fresh-state
  // guards make the second pass a no-op instead of a double-park.
  await new Promise((resolve) => setTimeout(resolve, 10));

  const parked = updatedTabs.filter((u) => u.updateProps.url?.includes("focus-guard.html"));
  assert.equal(parked.length, 1, "Exactly one excess tab must be parked on the guard page");
  assert.equal(parked[0]?.tabId, 64, "The last tab (64) must be the one parked");
  assert.ok(
    parked[0]?.updateProps.url?.includes(encodeURIComponent("https://chat.com")),
    "Parked tab must preserve its original URL as targetUrl for restore",
  );

  // The kept working tabs (61, 62, 63) are immune from interception
  await (manager as any).checkTabLimit(mockTabs[0]?.id);
  await (manager as any).checkTabLimit(mockTabs[1]?.id);
  await (manager as any).checkTabLimit(mockTabs[2]?.id);
  assert.equal(
    updatedTabs.filter((u) => u.updateProps.url?.includes("focus-guard.html")).length,
    1,
    "Working tabs 61-63 must not be intercepted",
  );

  manager.setSession(null);
  await manager.auditExistingTabs();
});

test("releaseGuardedTabs restores parked tabs to their original URLs on session end", async () => {
  const manager = new FocusGuardManager();
  await manager.updateConfig({ limit: 3, enabled: true });

  mockTabs.length = 0;
  updatedTabs.length = 0;

  mockTabs.push(
    { id: 71, windowId: 1, url: "https://keep.com" },
    {
      id: 72,
      windowId: 1,
      url: `chrome-extension://test-ext-id/focus-guard.html?tabId=72&targetUrl=${encodeURIComponent("https://parked.com/article")}&taskTitle=Exam%20Prep&limit=3`,
    },
  );

  await manager.auditExistingTabs();

  const restored = updatedTabs.find((u) => u.tabId === 72);
  assert.equal(restored?.updateProps.url, "https://parked.com/article", "Parked tab must be restored to its targetUrl");
  assert.equal(
    updatedTabs.filter((u) => u.tabId === 71).length,
    0,
    "Non-guard tabs must be left untouched",
  );
  manager.setSession(null);
  await manager.auditExistingTabs();
});


test("a burst of new tabs uses three browser-wide slots and ignores exemptions", async () => {
  const manager = new FocusGuardManager();
  await manager.updateConfig({ enabled: true, limit: 3 });
  mockTabs.length = 0;
  updatedTabs.length = 0;
  manager.setSession({ id: "burst", startedAt: new Date().toISOString() } as WorkSession);
  await manager.auditExistingTabs();
  mockTabs.push(
    { id: 80, windowId: 1, url: "https://pinned.test", pinned: true },
    { id: 81, windowId: 1, url: "https://accounts.google.com/signin" },
    { id: 82, windowId: 1, url: "https://a.test" },
    { id: 83, windowId: 2, url: "https://b.test" },
    { id: 84, windowId: 2, url: "https://c.test" },
    { id: 85, windowId: 2, url: "chrome://newtab/", pendingUrl: "https://d.test" },
    { id: 86, windowId: 1, url: "https://e.test" },
  );
  await Promise.all(mockTabs.map(({ id }) => (manager as any).checkTabLimit(id)));
  assert.deepEqual(updatedTabs.map(({ tabId }) => tabId), [85, 86]);
  assert.equal(new URL(updatedTabs[0]!.updateProps.url!).searchParams.get("targetUrl"), "https://d.test");
  manager.setSession(null);
  await manager.auditExistingTabs();
});

test("a transient blank fourth tab keeps its eventual destination", async () => {
  const manager = new FocusGuardManager();
  await manager.updateConfig({ enabled: true, limit: 3 });
  mockTabs.length = 0;
  updatedTabs.length = 0;
  mockTabs.push(
    { id: 91, windowId: 1, url: "https://first.test" },
    { id: 92, windowId: 1, url: "https://second.test" },
    { id: 93, windowId: 1, url: "https://third.test" },
    { id: 94, windowId: 1, url: "about:blank" },
  );
  manager.setSession({ id: "placeholder", startedAt: new Date().toISOString() } as WorkSession);
  await manager.auditExistingTabs();
  assert.equal(updatedTabs.length, 0);
  mockTabs[3]!.pendingUrl = "https://intended.test";
  await (manager as any).checkTabLimit(94);
  assert.equal(new URL(updatedTabs[0]!.updateProps.url!).searchParams.get("targetUrl"), "https://intended.test");
  manager.setSession(null);
  await manager.auditExistingTabs();
});
