import {
  DEFAULT_PRODUCTIVE_DAY_BOUNDARY,
  normalizeIanaTimezone,
  resolveLocalDayInterval,
  resolveProductiveDayInterval,
  type ActivitySummary,
  type NormalizedActivityEvent,
} from "@repo/types";
import { classifyObservation, isIdleActivity, summarizeActivity } from "@repo/analytics";
import { getDb } from "../../lib/prisma";

function serialize(row: {
  externalId: string;
  bucketId: string;
  source: string;
  watcher: string;
  timestamp: Date;
  duration: number;
  data: unknown;
}): NormalizedActivityEvent {
  const watcherMap: Record<string, NormalizedActivityEvent["watcher"]> = {
    active_window: "window",
    window: "window",
    active_tab: "web",
    web: "web",
    tab_switch: "web",
    browser_idle: "afk",
    afk: "afk",
    input: "input",
  };

  const mappedWatcher =
    watcherMap[row.watcher] ??
    (["window", "web", "afk", "input"].includes(row.watcher)
      ? (row.watcher as NormalizedActivityEvent["watcher"])
      : "unknown");

  return {
    externalId: row.externalId,
    bucketId: row.bucketId,
    source: row.source === "desktop" || row.source === "browser" ? row.source : "unknown",
    watcher: mappedWatcher,
    timestamp: row.timestamp.toISOString(),
    duration: row.duration,
    data:
      row.data && typeof row.data === "object" && !Array.isArray(row.data)
        ? (row.data as Record<string, unknown>)
        : {},
  };
}

export async function resolveUserDaySchedule(
  userId: string,
  requestedTimezone?: string,
  requestedBoundary?: string,
): Promise<{ timezone: string; boundary: string }> {
  let timezone = normalizeIanaTimezone(requestedTimezone);
  let boundary = requestedBoundary?.trim() || undefined;

  if (!timezone || !boundary) {
    try {
      const dbAny = getDb() as unknown as {
        userPreference?: {
          findUnique?: (args: unknown) => Promise<{ timezone?: string | null; dayBoundary?: string | null } | null>;
        };
      };
      const pref = await dbAny.userPreference?.findUnique?.({
        where: { userId },
        select: { timezone: true, dayBoundary: true },
      });
      if (!timezone && pref?.timezone) {
        timezone = normalizeIanaTimezone(pref.timezone);
      }
      if (!boundary && pref?.dayBoundary) {
        boundary = pref.dayBoundary;
      }
    } catch {
      // Minimal test mocks may not include userPreference
    }
  }

  return {
    timezone: timezone || "UTC",
    boundary: boundary || DEFAULT_PRODUCTIVE_DAY_BOUNDARY,
  };
}

export async function activityInRange(userId: string, from: Date, to: Date) {
  const db = getDb();
  const maxLookbackMs = 24 * 60 * 60 * 1000;
  const lowerBound = new Date(from.getTime() - maxLookbackMs);

  const rows = await db.normalizedActivity.findMany({
    where: {
      userId,
      timestamp: { gte: lowerBound, lt: to },
      duration: { gt: 0 },
    },
    orderBy: [{ timestamp: "asc" }, { id: "asc" }],
  });

  return rows.flatMap((row) => {
    const timestamp = row.timestamp.getTime();
    const duration = row.duration;
    if (!Number.isFinite(timestamp) || !Number.isFinite(duration) || duration <= 0) return [];
    const itemEnd = timestamp + duration * 1000;

    if (itemEnd <= from.getTime() || timestamp >= to.getTime()) return [];

    const start = Math.max(from.getTime(), timestamp);
    const end = Math.min(to.getTime(), itemEnd);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return [];

    return [serialize({ ...row, timestamp: new Date(start), duration: (end - start) / 1000 })];
  });
}

export async function activitySummary(
  userId: string,
  from: Date,
  to: Date,
): Promise<ActivitySummary> {
  return summarizeActivity(await activityInRange(userId, from, to));
}

export interface RecentActivityEntry {
  id: string;
  source: "desktop" | "browser" | "unknown";
  application: string;
  domain: string | null;
  category: string;
  contextLabel: string;
  title: string | null;
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
}

export interface RecentActivityProjection {
  items: RecentActivityEntry[];
  lastConfirmedAt: string | null;
  desktopLastActiveAt: string | null;
  browserLastSeenAt: string | null;
  desktopDeviceCount: number;
  browserInstallationCount: number;
}

const SENSITIVE_TITLE_PATTERNS: RegExp[] = [
  /incognito/i,
  /inprivate/i,
  /private browsing/i,
  /\bpassword\b/i,
  /\bpasswd\b/i,
  /\botp\b/i,
  /2fa/i,
  /secret/i,
  /\btoken\b/i,
  /banking/i,
  /medical/i,
];

function redactContextLabel(rawTitle: string, domain: string | null, context: string | null): string {
  const trimmed = rawTitle.trim();
  if (trimmed && SENSITIVE_TITLE_PATTERNS.some((p) => p.test(trimmed))) {
    return domain ? `${domain} (title hidden)` : "Private window/title hidden";
  }
  if (context && context.trim()) return context.trim();
  if (domain && domain.trim()) return domain.trim();
  if (!trimmed) return "Recorded window";
  return trimmed.length > 72 ? `${trimmed.slice(0, 69)}...` : trimmed;
}

/**
 * Bounded, privacy-safe newest-first recent activity projection (max `limit` items, default 3)
 * plus confirmed device/extension timestamps so Home never relies solely on WebSocket ephemeral state.
 */
export async function getRecentActivityProjection(
  userId: string,
  options?: { limit?: number },
): Promise<RecentActivityProjection> {
  const db = getDb();
  const limit = Math.min(Math.max(1, options?.limit ?? 3), 10);

  const [rows, desktopDevices, browserInstallations] = await Promise.all([
    db.normalizedActivity.findMany({
      where: {
        userId,
        duration: { gt: 0 },
        watcher: { notIn: ["input"] },
      },
      orderBy: [{ timestamp: "desc" }, { id: "desc" }],
      take: 30,
    }),
    db.desktopDevice
      ?.findMany?.({
        where: { userId },
        select: { lastActiveAt: true },
        orderBy: { lastActiveAt: "desc" },
      })
      .catch(() => []) ?? [],
    db.browserInstallation
      ?.findMany?.({
        where: { userId },
        select: { lastActiveAt: true },
        orderBy: { lastActiveAt: "desc" },
      })
      .catch(() => []) ?? [],
  ]);

  const entries: RecentActivityEntry[] = [];
  for (const row of rows) {
    const serialized = serialize(row);
    if (isIdleActivity(serialized) || serialized.watcher === "input") continue;
    const data = serialized.data;
    const rawApp =
      typeof data.application === "string"
        ? data.application
        : typeof data.app === "string"
          ? data.app
          : serialized.source === "browser"
            ? "Browser"
            : "";
    const domain = typeof data.domain === "string" ? data.domain : null;
    const url = typeof data.sanitizedUrl === "string" ? data.sanitizedUrl : null;
    const rawTitle =
      typeof data.windowTitle === "string"
        ? data.windowTitle
        : typeof data.pageTitle === "string"
          ? data.pageTitle
          : typeof data.title === "string"
            ? data.title
            : "";

    if (!rawApp && !domain && !rawTitle) continue;

    const classification = classifyObservation({
      application: rawApp,
      domain,
      url,
      title: rawTitle,
    });

    const startMs = row.timestamp.getTime();
    const endMs = startMs + Math.round(row.duration * 1000);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;

    entries.push({
      id: row.id,
      source: serialized.source,
      application: rawApp || (domain ?? "Application"),
      domain,
      category: classification.modality,
      contextLabel: redactContextLabel(rawTitle, domain, classification.context),
      title: SENSITIVE_TITLE_PATTERNS.some((p) => p.test(rawTitle)) ? null : rawTitle || null,
      startedAt: new Date(startMs).toISOString(),
      endedAt: new Date(endMs).toISOString(),
      durationSeconds: Math.round(row.duration),
    });

    if (entries.length >= limit) break;
  }

  entries.sort((a, b) => Date.parse(b.endedAt) - Date.parse(a.endedAt));

  const desktopLastActiveAt =
    desktopDevices[0]?.lastActiveAt ? desktopDevices[0].lastActiveAt.toISOString() : null;
  const browserLastSeenAt =
    browserInstallations[0]?.lastActiveAt ? browserInstallations[0].lastActiveAt.toISOString() : null;

  const candidates = [
    desktopLastActiveAt ? Date.parse(desktopLastActiveAt) : 0,
    browserLastSeenAt ? Date.parse(browserLastSeenAt) : 0,
    entries[0]?.endedAt ? Date.parse(entries[0].endedAt) : 0,
  ].filter((t) => Number.isFinite(t) && t > 0);

  return {
    items: entries,
    lastConfirmedAt: candidates.length > 0 ? new Date(Math.max(...candidates)).toISOString() : null,
    desktopLastActiveAt,
    browserLastSeenAt,
    desktopDeviceCount: desktopDevices.length,
    browserInstallationCount: browserInstallations.length,
  };
}

export async function syncActivity(userId: string) {
  const count = await getDb().normalizedActivity.count({
    where: { userId },
  });
  const [devices, browserInstallations] = await Promise.all([
    getDb().desktopDevice.findMany({
      where: { userId },
      select: { id: true, name: true, platform: true, lastActiveAt: true },
    }),
    getDb().browserInstallation
      ?.findMany?.({
        where: { userId },
        select: { id: true, browser: true, extensionVersion: true, lastActiveAt: true },
      })
      .catch(() => []) ?? [],
  ]);

  return {
    syncedEventsCount: count,
    devices,
    browserInstallations,
  };
}

export function localDayRange(date?: Date | string, timezone = "UTC"): { from: Date; to: Date } {
  const tz = normalizeIanaTimezone(timezone) ?? "UTC";
  const iv = resolveLocalDayInterval(date ?? new Date(), { timezone: tz });
  return { from: iv.start, to: iv.end };
}

export function productiveDayRange(
  date?: Date | string,
  timezone = "UTC",
  boundary = DEFAULT_PRODUCTIVE_DAY_BOUNDARY,
): { from: Date; to: Date; start: Date; end: Date } {
  const tz = normalizeIanaTimezone(timezone) ?? "UTC";
  const iv = resolveProductiveDayInterval(date ?? new Date(), { timezone: tz, boundary });
  return { from: iv.start, to: iv.end, start: iv.start, end: iv.end };
}

export function utcDayRange(date = new Date()) {
  const from = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  return { from, to: new Date(from.getTime() + 24 * 60 * 60 * 1000) };
}

export { getTimelineForDay, getDayBoundaries } from "./timeline";
