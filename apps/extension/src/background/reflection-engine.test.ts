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

test("a queued prompt carries the engine's tracked interval (last completed -> prompt time)", async () => {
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
});

test("no tracked start -> the prompt window confirms nulls (point reflection), never a synthesized hour", async () => {
  delete memoryStorage[STORAGE_KEY];

  const reflectionEngine = await loadFreshEngine("no-start");
  await new Promise((resolve) => setTimeout(resolve, 20));

  await reflectionEngine.forceTrigger();

  const pending = reflectionEngine.getPendingWindow();
  assert.equal(pending.windowStart, null);
  assert.ok(pending.windowEnd);
});

test("forceReset clears an unconsumed prompt window", async () => {
  const completedAt = Date.now() - 30 * 60 * 1000;
  memoryStorage[STORAGE_KEY] = { lastCompletedCheckInAt: completedAt };

  const reflectionEngine = await loadFreshEngine("reset");
  await new Promise((resolve) => setTimeout(resolve, 20));

  await reflectionEngine.forceTrigger();
  assert.ok(reflectionEngine.getPendingWindow().windowStart);

  await reflectionEngine.forceReset();
  assert.equal(reflectionEngine.getPendingWindow().windowStart, null);
  assert.equal(reflectionEngine.getPendingWindow().windowEnd, null);
});
