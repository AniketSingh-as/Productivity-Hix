import type { ActivitySummary, NormalizedActivityEvent } from "@repo/types";
import { isCodingActivity, isIdleActivity } from "./categories";

type TimeSpan = [number, number];

function mergeIntervals(spans: TimeSpan[]): TimeSpan[] {
  if (spans.length === 0) return [];
  const sorted = [...spans].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: TimeSpan[] = [[sorted[0]![0], sorted[0]![1]]];
  for (let i = 1; i < sorted.length; i++) {
    const [s, e] = sorted[i]!;
    const last = merged[merged.length - 1]!;
    if (s <= last[1]) {
      last[1] = Math.max(last[1], e);
    } else {
      merged.push([s, e]);
    }
  }
  return merged;
}

function subtractIntervals(active: TimeSpan[], subtracts: TimeSpan[]): TimeSpan[] {
  if (active.length === 0) return [];
  if (subtracts.length === 0) return mergeIntervals(active);

  const mergedActive = mergeIntervals(active);
  const mergedSub = mergeIntervals(subtracts);
  const result: TimeSpan[] = [];

  for (const [aStart, aEnd] of mergedActive) {
    let cursor = aStart;
    for (const [sStart, sEnd] of mergedSub) {
      if (sEnd <= cursor) continue;
      if (sStart >= aEnd) break;
      if (sStart > cursor) {
        result.push([cursor, Math.min(sStart, aEnd)]);
      }
      cursor = Math.max(cursor, Math.min(sEnd, aEnd));
      if (cursor >= aEnd) break;
    }
    if (cursor < aEnd) {
      result.push([cursor, aEnd]);
    }
  }

  return result;
}

function totalSecondsFromSpans(spans: TimeSpan[]): number {
  const merged = mergeIntervals(spans);
  let totalMs = 0;
  for (const [s, e] of merged) {
    totalMs += Math.max(0, e - s);
  }
  return Math.round(totalMs / 1000);
}

function deviceKeyForEvent(event: NormalizedActivityEvent): string {
  const rawBucket = (event.bucketId || "").trim();
  const data = event.data && typeof event.data === "object" ? (event.data as Record<string, unknown>) : null;
  const prov =
    data && data.provenance && typeof data.provenance === "object"
      ? (data.provenance as Record<string, unknown>)
      : null;
  const hostname = typeof prov?.hostname === "string" ? prov.hostname.trim().toLowerCase() : "";

  if (hostname) return `${event.source}:${hostname}`;
  // Strip ActivityWatch watcher prefix when bucket carries host/device suffix (e.g. "aw-watcher-window_host")
  const underscoreIdx = rawBucket.indexOf("_");
  if (underscoreIdx > 0 && rawBucket.startsWith("aw-")) {
    return `${event.source}:${rawBucket.slice(underscoreIdx + 1).toLowerCase()}`;
  }
  return event.source;
}

function toSpan(event: NormalizedActivityEvent): TimeSpan | null {
  if (!Number.isFinite(event.duration) || event.duration <= 0) return null;
  const start = Date.parse(event.timestamp);
  if (!Number.isFinite(start)) return null;
  const end = start + event.duration * 1000;
  if (!Number.isFinite(end) || end <= start) return null;
  return [start, end];
}

/**
 * Summarizes activity intervals without overlapping double-counting:
 * - Unions active intervals across sources so overlapping browser + desktop
 *   collectors count elapsed human time once.
 * - Subtracts confirmed absence (idle/AFK) strictly per matching source/device so
 *   a browser going idle never cancels active desktop work.
 * - Per-source totals (`browserTime`, `applicationTime`, `codingTime`) remain
 *   unioned per dimension and explicitly non-additive.
 * - Ignores malformed/zero intervals and `input` keystroke-count events.
 */
export function summarizeActivity(events: NormalizedActivityEvent[]): ActivitySummary {
  const activeByKey = new Map<string, TimeSpan[]>();
  const idleByKey = new Map<string, TimeSpan[]>();
  const browserByKey = new Map<string, TimeSpan[]>();
  const appByKey = new Map<string, TimeSpan[]>();
  const codingByKey = new Map<string, TimeSpan[]>();
  const allIdleSpans: TimeSpan[] = [];

  for (const event of events) {
    if (event.watcher === "input") continue;
    const span = toSpan(event);
    if (!span) continue;

    const key = deviceKeyForEvent(event);
    if (isIdleActivity(event)) {
      allIdleSpans.push(span);
      const list = idleByKey.get(key) ?? [];
      list.push(span);
      idleByKey.set(key, list);
      continue;
    }

    const activeList = activeByKey.get(key) ?? [];
    activeList.push(span);
    activeByKey.set(key, activeList);

    if (event.source === "browser" || event.watcher === "web") {
      const list = browserByKey.get(key) ?? [];
      list.push(span);
      browserByKey.set(key, list);
    }
    if (event.watcher === "window") {
      const list = appByKey.get(key) ?? [];
      list.push(span);
      appByKey.set(key, list);
    }
    if (isCodingActivity(event)) {
      const list = codingByKey.get(key) ?? [];
      list.push(span);
      codingByKey.set(key, list);
    }
  }

  const netActiveSpans: TimeSpan[] = [];
  for (const [key, spans] of activeByKey.entries()) {
    const idleSpans = idleByKey.get(key) ?? [];
    netActiveSpans.push(...subtractIntervals(spans, idleSpans));
  }

  const netBrowserSpans: TimeSpan[] = [];
  for (const [key, spans] of browserByKey.entries()) {
    netBrowserSpans.push(...subtractIntervals(spans, idleByKey.get(key) ?? []));
  }

  const netAppSpans: TimeSpan[] = [];
  for (const [key, spans] of appByKey.entries()) {
    netAppSpans.push(...subtractIntervals(spans, idleByKey.get(key) ?? []));
  }

  const netCodingSpans: TimeSpan[] = [];
  for (const [key, spans] of codingByKey.entries()) {
    netCodingSpans.push(...subtractIntervals(spans, idleByKey.get(key) ?? []));
  }

  const mergedActive = mergeIntervals(netActiveSpans);

  return {
    activeTime: totalSecondsFromSpans(mergedActive),
    idleTime: totalSecondsFromSpans(allIdleSpans),
    codingTime: totalSecondsFromSpans(netCodingSpans),
    browserTime: totalSecondsFromSpans(netBrowserSpans),
    applicationTime: totalSecondsFromSpans(netAppSpans),
    sessions: countActiveRunsFromSpans(mergedActive),
  };
}

function countActiveRunsFromSpans(mergedActive: TimeSpan[]): number {
  if (mergedActive.length === 0) return 0;
  let count = 1;
  let lastEnd = mergedActive[0]![1];
  for (let i = 1; i < mergedActive.length; i++) {
    const [start, end] = mergedActive[i]!;
    if (start - lastEnd > 5 * 60 * 1000) {
      count += 1;
    }
    lastEnd = Math.max(lastEnd, end);
  }
  return count;
}
