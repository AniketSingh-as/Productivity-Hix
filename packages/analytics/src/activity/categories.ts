import type { NormalizedActivityEvent } from "@repo/types";

function nonTitleText(event?: NormalizedActivityEvent | null): string {
  if (!event || !event.data || typeof event.data !== "object") return "";
  const parts: string[] = [];
  for (const [key, value] of Object.entries(event.data)) {
    if (typeof value !== "string") continue;
    // Exclude window/page titles and URLs from idle heuristics so titles like
    // "Idle timer documentation" are never misclassified as idle time.
    const k = key.toLowerCase();
    if (k === "title" || k === "windowtitle" || k === "pagetitle" || k === "url" || k === "sanitizedurl") {
      continue;
    }
    parts.push(value);
  }
  return parts.join(" ").toLowerCase();
}

function appAndTitleText(event?: NormalizedActivityEvent | null): string {
  if (!event || !event.data || typeof event.data !== "object") return "";
  return Object.values(event.data)
    .filter((value): value is string => typeof value === "string")
    .join(" ")
    .toLowerCase();
}

const CODING_PATTERN = /\b(visual studio|code|cursor|terminal|shell|git|jetbrains|vim|neovim|antigravity)\b/i;

export function isCodingActivity(event?: NormalizedActivityEvent | null): boolean {
  if (!event) return false;
  return CODING_PATTERN.test(appAndTitleText(event));
}

const IDLE_STATE_VALUES = new Set(["afk", "idle", "away from keyboard", "locked", "lock"]);
const ACTIVE_STATE_VALUES = new Set(["active", "not-afk", "awake"]);

/**
 * Typed idle/AFK state classification.
 * Uses explicit AFK/idle state fields or known OS AFK application labels,
 * NEVER scanning arbitrary window titles, page titles, or URLs.
 */
export function isIdleActivity(event?: NormalizedActivityEvent | null): boolean {
  if (!event) return false;
  const data =
    event.data && typeof event.data === "object" && !Array.isArray(event.data)
      ? (event.data as Record<string, unknown>)
      : null;

  if (data) {
    if (data.isAfk === true) return true;
    if (data.isAfk === false) return false;

    for (const field of ["state", "status", "idleState", "afkState"] as const) {
      const raw = data[field];
      if (typeof raw === "string") {
        const lower = raw.trim().toLowerCase();
        if (ACTIVE_STATE_VALUES.has(lower)) return false;
        if (IDLE_STATE_VALUES.has(lower)) return true;
      }
    }

    for (const appField of ["app", "application"] as const) {
      const raw = data[appField];
      if (typeof raw === "string") {
        const lower = raw.trim().toLowerCase();
        if (
          lower === "afk" ||
          lower === "idle" ||
          lower === "away from keyboard" ||
          lower === "lockapp" ||
          lower === "lockapp.exe" ||
          lower === "screen lock"
        ) {
          return true;
        }
      }
    }
  }

  if (event.watcher === "afk") return true;

  // Fallback for legacy typed metadata objects without title/url fields
  return /\b(afk|away from keyboard)\b/i.test(nonTitleText(event));
}

