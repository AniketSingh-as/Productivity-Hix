"use client";

import { normalizeTimezone } from "@repo/validation";
import { getUserPreferences } from "../api/client";

const FLAG_KEY = "phix:timezone-synced";

/**
 * Inspects whether a stored legacy alias (e.g. exact "Asia/Calcutta") exists.
 * Automatic (`timezone: null`) is preserved untouched so travel across devices
 * resolves dynamically from the active device without hardcoding a fixed zone.
 */
export async function syncBrowserTimezone(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    const prefs = await getUserPreferences();
    const resolved = normalizeTimezone(prefs.timezone) ?? normalizeTimezone(
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
    if (resolved) {
      window.localStorage.setItem(FLAG_KEY, resolved);
    }
  } catch {
    // Non-fatal
  }
}
