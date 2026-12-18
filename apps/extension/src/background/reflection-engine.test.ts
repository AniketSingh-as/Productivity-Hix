import { test } from "node:test";
import assert from "node:assert/strict";

// Mock the Chrome API surface the reflection engine touches so the engine
// runs in node:test against in-memory storage.
const memoryStorage: Record<string, unknown> = {};

let notificationCounter = 0;

(globalThis as any).chrome = {
  storage: {
    local: {
      get: async (keys: string | string[]) => {
        const list = Array.isArray(keys) ? keys : [keys];
        const out: Record<string, unknown> = {};
        for (const k of list) if (k in memoryStorage) out[k] = memoryStorage[k];
        return out;
      },
      set: async (items: Record<string, unknown>) => {
        Object.assign(memoryStorage, items);
      },
      remove: async (key: string) => {
        delete memoryStorage[key];
      },
    },
  },
  notifications: {
    create: (_id: string, _opts: unknown, cb: (id: string) => void) => {
      notificationCounter += 1;
      cb?.(`notif-${notificationCounter}`);
    },
    clear: async () => true,
    onClicked: { addListener: () => {} },
    onButtonClicked: { addListener: () => {} },
  },
};

const STORAGE_KEY = "productivehix_reflection_engine_state";

type ReflectionEngineModule = typeof import("./reflection-engine");

/**
 * Query-string specifiers create fresh module instances with tsx/node ESM,
 * letting each test snapshot its own in-memory engine state instead of
 * sharing the module-level singleton.
 */
function loadFreshEngine(query: string): Promise<ReflectionEngineModule["reflectionEngine"]> {
  return import(`./reflection-engine?case=${query}`).then(
    (mod: { reflectionEngine: ReflectionEngineModule["reflectionEngine"] }) => mod.reflectionEngine,
  );
}

/**
 * Deterministic fetch stub for the prompt-delivery call the engine now makes
 * on every trigger — tests must not depend on whether a live API happens to
 * listen on localhost.
 */
function stubFetch(
  impl: (url: string, init?: any) => { ok: boolean; status: number; json: () => Promise<unknown> },
) {
  const previous = (globalThis as any).fetch;
  (globalThis as any).fetch = async (url: string, init?: any) => impl(url, init);
  return () => {
    (globalThis as any).fetch = previous;
  };
}

const offlineFetchStub = () =>
  stubFetch(() => ({
    ok: false,
    status: 503,
    json: async () => ({}),
  }));

const deliveredFetchStub = () =>
  stubFetch((url) => {
    if (url.includes("/api/check-ins/prompt-events")) {
      return {
        ok: true,
        status: url.includes("/resolve") ? 200 : 201,
        json: async () =>
          url.includes("/resolve")
            ? {
                id: "prompt-1",
                type: "PERIODIC",
                deliveredAt: new Date().toISOString(),
                resolvedAt: new Date().toISOString(),
                resolution: "SKIPPED",
                refId: null,
              }
            : {
                id: "prompt-1",
                type: "PERIODIC",
                deliveredAt: new Date().toISOString(),
                resolvedAt: null,
                resolution: null,
                refId: null,
              },
      };
    }
    // Every other endpoint (e.g. focus-session probing) must fail — a
    // generic ok:true here would make the engine see a bogus active focus
    // session and suppress the trigger entirely.
    return { ok: false, status: 503, json: async () => ({}) };
  });

test("a queued prompt carries the engine's tracked interval (last completed -> prompt time)", async () => {
  const restoreFetch = offlineFetchStub();
  try {
    const completedAt = Date.now() - 2 * 60 * 60 * 1000;
    memoryStorage[STORAGE_KEY] = { lastCompletedCheckInAt: completedAt };

    // Query-string specifiers create fresh module instances with tsx/node ESM,
    // letting each test snapshot its own in-memory engine state.
    const reflectionEngine = await loadFreshEngine("tracked");
    await new Promise((resolve) => setTimeout(resolve, 20)); // let init() settle

    await reflectionEngine.forceTrigger();

    const pending = reflectionEngine.getPendingWindow();
    assert.ok(pending.windowStart, "windowStart must be present when a completed check-in exists");
    assert.equal(pending.windowStart, new Date(completedAt).toISOString());
    assert.ok(pending.windowEnd);
    const endMs = Date.parse(pending.windowEnd);
    assert.ok(Math.abs(endMs - Date.now()) < 10_000, "windowEnd must be the prompt time, not a synthesized hour boundary");

    // Once the reflection is submitted/completed the window is consumed.
    await reflectionEngine.recordCheckInCompleted();
    assert.equal(reflectionEngine.getPendingWindow().windowStart, null);
    assert.equal(reflectionEngine.getPendingWindow().windowEnd, null);
  } finally {
    restoreFetch();
  }
});

test("no tracked start -> the prompt window confirms nulls (point reflection), never a synthesized hour", async () => {
  const restoreFetch = offlineFetchStub();
  try {
    delete memoryStorage[STORAGE_KEY];

    const reflectionEngine = await loadFreshEngine("no-start");
    await new Promise((resolve) => setTimeout(resolve, 20));

    await reflectionEngine.forceTrigger();

    const pending = reflectionEngine.getPendingWindow();
    assert.equal(pending.windowStart, null);
    assert.ok(pending.windowEnd);
  } finally {
    restoreFetch();
  }
});

test("forceReset clears an unconsumed prompt window", async () => {
  const restoreFetch = offlineFetchStub();
  try {
    const completedAt = Date.now() - 30 * 60 * 1000;
    memoryStorage[STORAGE_KEY] = { lastCompletedCheckInAt: completedAt };

    const reflectionEngine = await loadFreshEngine("reset");
    await new Promise((resolve) => setTimeout(resolve, 20));

    await reflectionEngine.forceTrigger();
    assert.ok(reflectionEngine.getPendingWindow().windowStart);

    await reflectionEngine.forceReset();
    assert.equal(reflectionEngine.getPendingWindow().windowStart, null);
    assert.equal(reflectionEngine.getPendingWindow().windowEnd, null);
  } finally {
    restoreFetch();
  }
});

test("a triggered prompt delivers a PERIODIC lifecycle event and queues its id", async () => {
  const restoreFetch = deliveredFetchStub();
  try {
    // Focus-guard module state is process-wide and other test files may have
    // set a session; the engine must see no active focus session here.
    const { focusGuard } = await import("./focus-guard");
    focusGuard.setSession(null);

    const calls: string[] = [];
    const previous = (globalThis as any).fetch;
    (globalThis as any).fetch = async (url: string, init?: any) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      return previous(url, init);
    };

    const completedAt = Date.now() - 60 * 1000;
    memoryStorage[STORAGE_KEY] = { lastCompletedCheckInAt: completedAt };

    const reflectionEngine = await loadFreshEngine("delivered");
    await new Promise((resolve) => setTimeout(resolve, 20));

    await reflectionEngine.forceTrigger();

    const pending = reflectionEngine.getPendingPrompt();
    assert.equal(pending.promptEventId, "prompt-1");
    assert.ok(pending.windowStart, "the delivered prompt carries the tracked window context");
    assert.ok(pending.windowEnd);
    assert.ok(
      calls.some((c) => c.startsWith("POST") && c.includes("/api/check-ins/prompt-events") && !c.includes("/resolve")),
      "delivery posts to the prompt lifecycle endpoint",
    );
    assert.ok(!calls.some((c) => c.includes("/resolve")), "no resolution until the user answers or skips");

    // Skipping consumes the pending context so a later reflection can never
    // re-correlate to a resolved prompt.
    await reflectionEngine.skipPendingPrompt();
    const after = reflectionEngine.getPendingPrompt();
    assert.equal(after.promptEventId, null);
    assert.equal(after.windowStart, null);
    assert.equal(after.windowEnd, null);
    assert.ok(calls.some((c) => c.includes("/resolve")), "skip resolves the delivered prompt SKIPPED");
  } finally {
    restoreFetch();
  }
});

test("prompt delivery failure degrades to an uncorrelated reflection, not a failed flow", async () => {
  const restoreFetch = offlineFetchStub();
  try {
    const { focusGuard } = await import("./focus-guard");
    focusGuard.setSession(null);

    const completedAt = Date.now() - 60 * 1000;
    memoryStorage[STORAGE_KEY] = { lastCompletedCheckInAt: completedAt };

    const reflectionEngine = await loadFreshEngine("undelivered");
    await new Promise((resolve) => setTimeout(resolve, 20));

    await reflectionEngine.forceTrigger();

    const pending = reflectionEngine.getPendingPrompt();
    assert.equal(pending.promptEventId, null, "no lifecycle id when delivery failed");
    assert.ok(pending.windowStart, "the window context survives the delivery failure");
    assert.ok(pending.windowEnd);
  } finally {
    restoreFetch();
  }
});

test("a saved developer cadence does not enable automatic reminders after upgrading", async () => {
  const schedulerKey = "productivehix_scheduler_state";
  memoryStorage[schedulerKey] = { devMode: true, devIntervalSeconds: 60, checkInsPaused: false };
  memoryStorage[STORAGE_KEY] = { activeTimeMs: 60_000 };
  const engine = await loadFreshEngine("legacy-cadence");
  await (engine as any).ready;
  const before = notificationCounter;
  for (let minute = 0; minute < 3; minute++) {
    await (engine as any).handleTick("ACTIVE", 60_000, Date.now() + minute * 60_000);
  }
  assert.equal(engine.getSchedulerStatus().checkInsPaused, true);
  assert.equal(notificationCounter, before);
  delete memoryStorage[schedulerKey];
});
