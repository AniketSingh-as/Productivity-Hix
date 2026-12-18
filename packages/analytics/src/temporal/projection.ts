import { createHash } from "node:crypto";
import type {
  ActivityModality,
  ClaimAuthority,
  ClaimProvenance,
  CurrentActivityState,
  TimelineBlock,
  TimelineBreakdown,
  TimelineCategory,
  TimelineClaimEvidence,
  TimelineGapItem,
  TimelineHourBucket,
  TimelinePartition,
  TimelineResponse,
  TimelineSecondaryAudio,
  TimelineSegment,
  TimelineSummary,
  TimelineWindow,
} from "@repo/types";
import {
  classifyObservation,
  normalizeObservationTarget,
  resolveBlockSemantics,
  type BlockSemantics,
  type ClassificationEvidence,
  type ClassificationOverrideRecord,
  type ClassificationRuleRow,
} from "../semantic/classify";
import { ACTIVITY_FAMILY_DEFINITIONS } from "../semantic/taxonomy";

export const DEFAULT_MIN_AFK_CARVE_MS = 60_000;
export const DEFAULT_MIN_GAP_MS = 50 * 60_000;
export const DEFAULT_LIVE_STALE_MS = 15 * 60_000;

export interface ProjectionRawObservation {
  id: string;
  timestampMs: number;
  durationMs: number;
  source: string;
  watcher: string;
  deviceId?: string | null;
  application: string;
  title: string;
  domain?: string | null;
  sanitizedUrl?: string | null;
  isAfk?: boolean;
  isAudible?: boolean;
  isIncognito?: boolean;
  isWindowFocused?: boolean;
  isUnavailable?: boolean;
}

export interface ProjectionTaskLink {
  id: string;
  taskId: string;
  taskTitle: string | null;
  workSessionId?: string | null;
  startMs: number;
  endMs: number;
  targetApplication?: string | null;
}

export interface ProjectionGapExplanation {
  id: string;
  startMs: number;
  endMs: number;
  reasonCode: string;
  note: string | null;
  createdAt: string;
}

export interface TimelineProjectionInput {
  dateStr: string;
  timezone: string;
  dayStartMs: number;
  dayEndMs: number;
  nowMs?: number;
  observations: ProjectionRawObservation[];
  rules?: ClassificationRuleRow[];
  overrides?: ClassificationOverrideRecord[];
  disabledSystemRuleIds?: ReadonlySet<string> | readonly string[];
  taskLinks?: ProjectionTaskLink[];
  gapExplanations?: ProjectionGapExplanation[];
  lastSyncedAt?: string | null;
  lastMaterializedAt?: string | null;
  minAfkCarveMs?: number;
  minGapMs?: number;
}

interface ClippedObservation {
  id: string;
  startMs: number;
  endMs: number;
  originalTimestampMs: number;
  source: string;
  watcher: string;
  deviceId: string;
  application: string;
  title: string;
  domain: string | null;
  sanitizedUrl: string | null;
  isAfk: boolean;
  isAudible: boolean;
  isIncognito: boolean;
  isWindowFocused: boolean;
  isUnavailable: boolean;
  isBrowserObs: boolean;
}

interface Interval {
  startMs: number;
  endMs: number;
}

interface ElementarySlice {
  startMs: number;
  endMs: number;
  kind: "ACTIVE" | "AWAY" | "UNAVAILABLE" | "NO_DATA";
  primaryObs: ClippedObservation | null;
  secondaryAudio: Array<{
    obs: ClippedObservation;
    durationMs: number;
  }>;
  semantics: BlockSemantics | null;
  taskLink: ProjectionTaskLink | null;
  contributingObsIds: string[];
  afkDeviceCount: number;
  unavailableObsCount: number;
}

interface MergedPartitionRun {
  kind: "ACTIVE" | "AWAY" | "UNAVAILABLE" | "NO_DATA";
  startMs: number;
  endMs: number;
  slices: ElementarySlice[];
}

const BROWSER_APP_RE =
  /^(chrome|google chrome|msedge|microsoft edge|edge|firefox|mozilla firefox|brave|brave browser|arc|safari|opera|vivaldi|chromium)(\.exe)?$/i;

const REASONS_LABELS: Record<string, string> = {
  AFK: "Stepped away",
  OFFLINE_WORK: "Offline work",
  MEETING: "Offline meeting",
  BREAK: "Rest or break",
  SLEEP: "Rest or sleep",
  COMMUTE: "Travel or commute",
  DEVICE_OFF: "Device off / paused",
  PRIVACY_PAUSED: "Tracking paused",
  OTHER: "Explained gap",
};

export function formatExactDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0s";
  if (ms < 1000) return "<1s";
  if (ms < 60_000) {
    return `${Math.floor(ms / 1000)}s`;
  }
  const totalMinutes = Math.floor(ms / 60_000);
  if (totalMinutes < 60) {
    return `${totalMinutes}m`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${minutes}m`;
}

export function isBrowserApplication(application: string): boolean {
  const base = application.trim().split(/[\\/]/).pop() ?? "";
  return BROWSER_APP_RE.test(base);
}

export function sanitizeObservedUrl(rawUrl: string | null | undefined, rawDomain?: string | null): {
  domain: string | null;
  sanitizedUrl: string | null;
} {
  const target = normalizeObservationTarget({
    application: "",
    title: "",
    url: rawUrl ?? null,
    domain: rawDomain ?? null,
  });
  return {
    domain: target.host || (rawDomain ? rawDomain.trim().toLowerCase().replace(/^www\./, "") : null),
    sanitizedUrl: target.sanitizedUrl || null,
  };
}

export function mergeProjectionIntervals(intervals: readonly Interval[]): Interval[] {
  if (intervals.length === 0) return [];
  const valid = intervals
    .filter((i) => Number.isFinite(i.startMs) && Number.isFinite(i.endMs) && i.endMs > i.startMs)
    .map((i) => ({ startMs: i.startMs, endMs: i.endMs }))
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  if (valid.length === 0) return [];

  const merged: Interval[] = [valid[0]!];
  for (let idx = 1; idx < valid.length; idx++) {
    const curr = valid[idx]!;
    const last = merged[merged.length - 1]!;
    if (curr.startMs <= last.endMs) {
      if (curr.endMs > last.endMs) {
        last.endMs = curr.endMs;
      }
    } else {
      merged.push(curr);
    }
  }
  return merged;
}

export function subtractIntervals(base: Interval, subtractions: readonly Interval[]): Interval[] {
  if (base.endMs <= base.startMs) return [];
  if (subtractions.length === 0) return [base];

  const sorted = mergeProjectionIntervals(subtractions);
  const result: Interval[] = [];
  let cursor = base.startMs;

  for (const cut of sorted) {
    if (cut.endMs <= cursor) continue;
    if (cut.startMs >= base.endMs) break;
    if (cut.startMs > cursor) {
      result.push({ startMs: cursor, endMs: Math.min(cut.startMs, base.endMs) });
    }
    cursor = Math.max(cursor, cut.endMs);
    if (cursor >= base.endMs) break;
  }

  if (cursor < base.endMs) {
    result.push({ startMs: cursor, endMs: base.endMs });
  }
  return result;
}

function getLocalHourParts(ms: number, timezone: string): { year: number; month: number; day: number; hour: number; minute: number } {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = dtf.formatToParts(new Date(ms));
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== "literal") {
      map[p.type] = Number.parseInt(p.value, 10);
    }
  }
  return {
    year: map.year ?? 0,
    month: map.month ?? 0,
    day: map.day ?? 0,
    hour: (map.hour ?? 0) % 24,
    minute: map.minute ?? 0,
  };
}

function formatHourLabel(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

export function buildLocalHourBoundaries(
  dayStartMs: number,
  dayEndMs: number,
  timezone: string,
): Array<{ hourStartMs: number; hourEndMs: number; hourIndex: number; label: string }> {
  if (dayEndMs <= dayStartMs) return [];
  const buckets: Array<{ hourStartMs: number; hourEndMs: number; hourIndex: number; label: string }> = [];

  let cursor = dayStartMs;
  let index = 0;

  while (cursor < dayEndMs && index < 30) {
    const startParts = getLocalHourParts(cursor, timezone);
    let nextMs = cursor;
    const maxStep = Math.min(cursor + 60 * 60_000, dayEndMs);
    const probeMid = Math.min(cursor + 30 * 60_000, dayEndMs);
    const midParts = probeMid < maxStep ? getLocalHourParts(probeMid, timezone) : null;

    if (
      midParts &&
      (midParts.hour !== startParts.hour || midParts.day !== startParts.day)
    ) {
      nextMs = findHourBoundary(cursor, probeMid, startParts, timezone);
    } else {
      const endParts = getLocalHourParts(maxStep, timezone);
      if (maxStep === dayEndMs) {
        nextMs = maxStep;
      } else if (endParts.hour === startParts.hour && endParts.day === startParts.day) {
        nextMs = Math.min(dayEndMs, cursor + 60 * 60_000);
      } else {
        nextMs = findHourBoundary(cursor, maxStep, startParts, timezone);
      }
    }

    if (nextMs <= cursor) {
      nextMs = Math.min(dayEndMs, cursor + 60 * 60_000);
    }

    buckets.push({
      hourStartMs: cursor,
      hourEndMs: nextMs,
      hourIndex: index,
      label: formatHourLabel(startParts.hour),
    });
    cursor = nextMs;
    index++;
  }

  return buckets;
}

function findHourBoundary(
  lo: number,
  hi: number,
  startParts: { day: number; hour: number },
  timezone: string,
): number {
  let left = lo;
  let right = hi;
  while (right - left > 60_000) {
    const mid = left + Math.floor((right - left) / 120_000) * 60_000;
    const p = getLocalHourParts(mid, timezone);
    if (p.hour === startParts.hour && p.day === startParts.day) {
      left = mid;
    } else {
      right = mid;
    }
  }
  const pLeft = getLocalHourParts(left + 60_000, timezone);
  return pLeft.hour === startParts.hour && pLeft.day === startParts.day ? right : left + 60_000;
}

function mapModalityToLegacyCategory(modality: ActivityModality): TimelineCategory {
  switch (modality) {
    case "development":
    case "writing_documentation":
    case "administration":
    case "system_maintenance":
      return "focused";
    case "reading_research":
      return "browser";
    case "communication":
      return "communication";
    case "media_consumption":
    case "gaming":
      return "leisure";
    case "idle_away":
      return "break";
    case "unknown":
    default:
      return "general";
  }
}

function provenanceToAuthority(provenance: ClaimProvenance | null): ClaimAuthority {
  return provenance === "USER_OVERRIDE" || provenance === "USER_RULE" ? "USER" : "SYSTEM";
}

function mapEvidenceList(evidence: ClassificationEvidence[]): TimelineClaimEvidence[] {
  return evidence.map((e) => ({
    evidenceType: e.kind,
    evidenceReference: e.reference,
    weight: 1,
  }));
}

function inferSourceChannel(obs: ClippedObservation): TimelineBlock["sourceChannel"] {
  if (obs.isAfk) return "SYSTEM_AFK";
  if (obs.isBrowserObs || obs.watcher === "active_tab" || obs.source === "browser" || obs.source === "extension") {
    return "BROWSER_EXTENSION";
  }
  if (obs.source === "desktop" || obs.watcher === "window") {
    return "DESKTOP_AGENT";
  }
  return "SYSTEM_UNKNOWN";
}

function inferBlockTrack(obs: ClippedObservation | null, isAfkBlock: boolean): TimelineBlock["track"] {
  if (isAfkBlock) return "BREAK";
  if (obs && inferSourceChannel(obs) === "BROWSER_EXTENSION") return "BROWSER";
  return "FOREGROUND";
}

function choosePrimaryActiveObservation(activeObs: ClippedObservation[]): ClippedObservation | null {
  if (activeObs.length === 0) return null;
  if (activeObs.length === 1) return activeObs[0]!;

  const browserObs = activeObs.filter((o) => o.isBrowserObs);
  const nonBrowserDesktopObs = activeObs.filter((o) => !o.isBrowserObs && !isBrowserApplication(o.application));
  const desktopBrowserObs = activeObs.filter((o) => !o.isBrowserObs && isBrowserApplication(o.application));

  if (nonBrowserDesktopObs.length > 0) {
    const focusedDesktop = nonBrowserDesktopObs.filter((o) => o.isWindowFocused);
    const pool = focusedDesktop.length > 0 ? focusedDesktop : nonBrowserDesktopObs;
    return sortObservationsDeterministically(pool)[0]!;
  }

  if (browserObs.length > 0) {
    const focusedBrowser = browserObs.filter((o) => o.isWindowFocused);
    const pool = focusedBrowser.length > 0 ? focusedBrowser : browserObs;
    return sortObservationsDeterministically(pool)[0]!;
  }

  return sortObservationsDeterministically(desktopBrowserObs.length > 0 ? desktopBrowserObs : activeObs)[0]!;
}

function sortObservationsDeterministically(list: ClippedObservation[]): ClippedObservation[] {
  return [...list].sort(
    (a, b) =>
      b.originalTimestampMs - a.originalTimestampMs ||
      a.id.localeCompare(b.id),
  );
}

function areActiveSlicesMergeable(a: ElementarySlice, b: ElementarySlice): boolean {
  if (!a.primaryObs || !b.primaryObs || !a.semantics || !b.semantics) return false;
  if (a.endMs !== b.startMs) return false;

  const appA = a.primaryObs.application.trim().toLowerCase();
  const appB = b.primaryObs.application.trim().toLowerCase();
  if (appA !== appB) return false;

  if ((a.primaryObs.domain ?? null) !== (b.primaryObs.domain ?? null)) return false;
  if (Boolean(a.primaryObs.isAudible) !== Boolean(b.primaryObs.isAudible)) return false;

  if (a.semantics.primaryModality !== b.semantics.primaryModality) return false;
  if (a.semantics.activityType !== b.semantics.activityType) return false;
  if ((a.semantics.context ?? null) !== (b.semantics.context ?? null)) return false;
  if (a.semantics.primaryProvenance !== b.semantics.primaryProvenance) return false;
  if ((a.semantics.matchedSystemRuleId ?? null) !== (b.semantics.matchedSystemRuleId ?? null)) return false;
  if (a.semantics.matchedRuleIds.join("|") !== b.semantics.matchedRuleIds.join("|")) return false;
  if ((a.taskLink?.taskId ?? null) !== (b.taskLink?.taskId ?? null)) return false;

  if (
    a.primaryObs.domain &&
    a.semantics.primaryModality === "unknown" &&
    (a.primaryObs.sanitizedUrl ?? null) !== (b.primaryObs.sanitizedUrl ?? null)
  ) {
    return false;
  }

  return true;
}

function buildStableId(prefix: string, seed: string): string {
  const hash = createHash("sha256").update(seed).digest("hex").slice(0, 16);
  return `${prefix}-${hash}`;
}

export function projectTimelineDay(input: TimelineProjectionInput): TimelineResponse {
  const minAfkCarveMs = input.minAfkCarveMs ?? DEFAULT_MIN_AFK_CARVE_MS;
  const minGapMs = input.minGapMs ?? DEFAULT_MIN_GAP_MS;
  const nowMs = input.nowMs ?? Date.now();
  const effectiveNow = Math.min(input.dayEndMs, Math.max(input.dayStartMs, nowMs));

  const clipped: ClippedObservation[] = [];
  for (const raw of input.observations) {
    if (!Number.isFinite(raw.timestampMs) || !Number.isFinite(raw.durationMs) || raw.durationMs <= 0) {
      continue;
    }
    const rawEnd = raw.timestampMs + raw.durationMs;
    const startMs = Math.max(raw.timestampMs, input.dayStartMs);
    const endMs = Math.min(rawEnd, effectiveNow);
    if (endMs <= startMs) continue;

    const isBrowserObs =
      raw.source === "browser" ||
      raw.source === "extension" ||
      raw.watcher === "active_tab" ||
      raw.watcher === "browser";
    const { domain, sanitizedUrl } = sanitizeObservedUrl(raw.sanitizedUrl, raw.domain);

    clipped.push({
      id: raw.id,
      startMs,
      endMs,
      originalTimestampMs: raw.timestampMs,
      source: raw.source,
      watcher: raw.watcher,
      deviceId: raw.deviceId?.trim() || (isBrowserObs ? "browser" : "desktop"),
      application: raw.application || (isBrowserObs ? "Browser" : "Unknown"),
      title: raw.title || "",
      domain,
      sanitizedUrl,
      isAfk: Boolean(raw.isAfk),
      isAudible: Boolean(raw.isAudible),
      isIncognito: Boolean(raw.isIncognito),
      isWindowFocused: raw.isWindowFocused !== false,
      isUnavailable: Boolean(raw.isUnavailable),
      isBrowserObs,
    });
  }

  const afkIntervalsByDevice = new Map<string, Interval[]>();
  const rawAfkByDevice = new Map<string, ClippedObservation[]>();
  const unavailableObs: ClippedObservation[] = [];
  const rawActiveObs: ClippedObservation[] = [];

  for (const obs of clipped) {
    if (obs.isUnavailable) {
      unavailableObs.push(obs);
    } else if (obs.isAfk) {
      const list = rawAfkByDevice.get(obs.deviceId) ?? [];
      list.push(obs);
      rawAfkByDevice.set(obs.deviceId, list);
    } else {
      rawActiveObs.push(obs);
    }
  }

  const confirmedAfkIntervals: Interval[] = [];
  for (const [deviceId, list] of rawAfkByDevice.entries()) {
    const mergedDeviceAfk = mergeProjectionIntervals(list).filter(
      (interval) => interval.endMs - interval.startMs >= minAfkCarveMs,
    );
    if (mergedDeviceAfk.length > 0) {
      afkIntervalsByDevice.set(deviceId, mergedDeviceAfk);
      confirmedAfkIntervals.push(...mergedDeviceAfk);
    }
  }

  const unavailableIntervals = mergeProjectionIntervals(unavailableObs);

  interface CarvedActivePiece {
    obs: ClippedObservation;
    startMs: number;
    endMs: number;
  }
  const carvedActive: CarvedActivePiece[] = [];
  for (const obs of rawActiveObs) {
    const deviceAfk = afkIntervalsByDevice.get(obs.deviceId) ?? [];
    const subtractions =
      deviceAfk.length > 0 || unavailableIntervals.length > 0
        ? [...deviceAfk, ...unavailableIntervals]
        : [];
    const pieces = subtractIntervals({ startMs: obs.startMs, endMs: obs.endMs }, subtractions);
    for (const p of pieces) {
      carvedActive.push({ obs, startMs: p.startMs, endMs: p.endMs });
    }
  }

  const MAX_OVERNIGHT_AFK_ANCHOR_MS = 4 * 60 * 60_000;
  const activeMin = carvedActive.length > 0 ? Math.min(...carvedActive.map((c) => c.startMs)) : Infinity;
  const activeMax = carvedActive.length > 0 ? Math.max(...carvedActive.map((c) => c.endMs)) : -Infinity;
  const anchorAfk = confirmedAfkIntervals.filter((a) => {
    const dur = a.endMs - a.startMs;
    if (dur <= MAX_OVERNIGHT_AFK_ANCHOR_MS) return true;
    return a.startMs >= activeMin && a.endMs <= activeMax;
  });

  const allSignalBounds: Interval[] = [
    ...carvedActive.map((c) => ({ startMs: c.startMs, endMs: c.endMs })),
    ...anchorAfk,
    ...unavailableIntervals,
  ];

  const emptyHourBuckets = buildLocalHourBoundaries(input.dayStartMs, input.dayEndMs, input.timezone).map(
    (h): TimelineHourBucket => ({
      hourStart: new Date(h.hourStartMs).toISOString(),
      hourEnd: new Date(h.hourEndMs).toISOString(),
      hourIndex: h.hourIndex,
      label: h.label,
      activeMs: 0,
      awayMs: 0,
      unavailableMs: 0,
      noDataMs: 0,
    }),
  );

  if (allSignalBounds.length === 0) {
    const emptyWindow: TimelineWindow = {
      startTime: new Date(input.dayStartMs).toISOString(),
      endTime: new Date(effectiveNow).toISOString(),
      recordedStartTime: null,
      recordedEndTime: null,
      fullDayStart: new Date(input.dayStartMs).toISOString(),
      fullDayEnd: new Date(input.dayEndMs).toISOString(),
      observedHorizon: new Date(effectiveNow).toISOString(),
      totalWindowMs: 0,
    };
    return {
      date: input.dateStr,
      timezone: input.timezone,
      totalDurationMs: 0,
      summary: {
        totalTrackedMs: 0,
        focusedMs: 0,
        browserMs: 0,
        leisureMs: 0,
        breakMs: 0,
        communicationMs: 0,
        generalMs: 0,
        segmentsCount: 0,
        developmentMs: 0,
        readingResearchMs: 0,
        writingDocumentationMs: 0,
        communicationModalityMs: 0,
        mediaConsumptionMs: 0,
        gamingMs: 0,
        idleAwayMs: 0,
        administrationMs: 0,
        systemMaintenanceMs: 0,
        unknownMs: 0,
        blocksCount: 0,
      },
      currentActivity: null,
      stale: false,
      segments: [],
      blocks: [],
      window: emptyWindow,
      partition: {
        activeMs: 0,
        awayMs: 0,
        unavailableMs: 0,
        noDataMs: 0,
        totalWindowMs: 0,
      },
      hourly: emptyHourBuckets,
      gaps: [],
      breakdown: {
        totalActiveMs: 0,
        categories: [],
        applications: [],
      },
      lastSyncedAt: input.lastSyncedAt ?? null,
      lastMaterializedAt: input.lastMaterializedAt ?? null,
      limitedData: true,
      notice: "No recorded activity in this day yet.",
      catalogVersion: classifyObservation({ application: "", title: "" }, {
        disabledSystemRuleIds: input.disabledSystemRuleIds,
      }).catalogVersion,
    };
  }

  const windowStartMs = Math.min(...allSignalBounds.map((b) => b.startMs));
  const windowEndMs = Math.max(...allSignalBounds.map((b) => b.endMs));
  const totalWindowMs = Math.max(0, windowEndMs - windowStartMs);

  const boundarySet = new Set<number>([windowStartMs, windowEndMs]);
  for (const c of carvedActive) {
    boundarySet.add(c.startMs);
    boundarySet.add(c.endMs);
  }
  for (const afk of confirmedAfkIntervals) {
    if (afk.endMs > windowStartMs && afk.startMs < windowEndMs) {
      boundarySet.add(Math.max(windowStartMs, afk.startMs));
      boundarySet.add(Math.min(windowEndMs, afk.endMs));
    }
  }
  for (const unavail of unavailableIntervals) {
    if (unavail.endMs > windowStartMs && unavail.startMs < windowEndMs) {
      boundarySet.add(Math.max(windowStartMs, unavail.startMs));
      boundarySet.add(Math.min(windowEndMs, unavail.endMs));
    }
  }
  for (const ov of input.overrides ?? []) {
    if (ov.targetTimeWindowEnd > windowStartMs && ov.targetTimeWindowStart < windowEndMs) {
      boundarySet.add(Math.max(windowStartMs, ov.targetTimeWindowStart));
      boundarySet.add(Math.min(windowEndMs, ov.targetTimeWindowEnd));
    }
  }
  for (const link of input.taskLinks ?? []) {
    if (link.endMs > windowStartMs && link.startMs < windowEndMs) {
      boundarySet.add(Math.max(windowStartMs, link.startMs));
      boundarySet.add(Math.min(windowEndMs, link.endMs));
    }
  }

  const boundaries = Array.from(boundarySet).sort((a, b) => a - b);
  const rules = input.rules ?? [];
  const overrides = input.overrides ?? [];
  const taskLinks = input.taskLinks ?? [];

  const slices: ElementarySlice[] = [];

  for (let i = 0; i < boundaries.length - 1; i++) {
    const sliceStart = boundaries[i]!;
    const sliceEnd = boundaries[i + 1]!;
    if (sliceEnd <= sliceStart) continue;
    const durationMs = sliceEnd - sliceStart;

    const overlappingActive = carvedActive
      .filter((c) => c.startMs <= sliceStart && c.endMs >= sliceEnd)
      .map((c) => c.obs);

    if (overlappingActive.length > 0) {
      const primary = choosePrimaryActiveObservation(overlappingActive)!;
      const secondaryAudio: Array<{ obs: ClippedObservation; durationMs: number }> = [];
      for (const other of overlappingActive) {
        if (other.id !== primary.id && other.isAudible) {
          secondaryAudio.push({ obs: other, durationMs });
        }
      }

      const semantics = resolveBlockSemantics(
        {
          start: sliceStart,
          end: sliceEnd,
          application: primary.application,
          domain: primary.domain,
          title: primary.title,
          url: primary.sanitizedUrl,
          isAfk: false,
          source: primary.source,
        },
        {
          rules,
          overrides,
          disabledSystemRuleIds: input.disabledSystemRuleIds,
        },
      );

      const matchedLink =
        taskLinks
          .filter((l) => {
            if (l.startMs > sliceStart || l.endMs < sliceEnd) return false;
            if (!l.targetApplication) return true;
            const linkApp = l.targetApplication.toLowerCase();
            const priApp = primary.application.toLowerCase();
            return linkApp === priApp || priApp.includes(linkApp) || linkApp.includes(priApp);
          })
          .sort((a, b) => a.id.localeCompare(b.id))[0] ?? null;

      slices.push({
        startMs: sliceStart,
        endMs: sliceEnd,
        kind: "ACTIVE",
        primaryObs: primary,
        secondaryAudio,
        semantics,
        taskLink: matchedLink,
        contributingObsIds: overlappingActive.map((o) => o.id).sort(),
        afkDeviceCount: 0,
        unavailableObsCount: 0,
      });
      continue;
    }

    const isUnavailable = unavailableIntervals.some(
      (u) => u.startMs <= sliceStart && u.endMs >= sliceEnd,
    );
    if (isUnavailable) {
      slices.push({
        startMs: sliceStart,
        endMs: sliceEnd,
        kind: "UNAVAILABLE",
        primaryObs: null,
        secondaryAudio: [],
        semantics: null,
        taskLink: null,
        contributingObsIds: [],
        afkDeviceCount: 0,
        unavailableObsCount: 1,
      });
      continue;
    }

    const afkHits = confirmedAfkIntervals.filter(
      (a) => a.startMs <= sliceStart && a.endMs >= sliceEnd,
    ).length;
    if (afkHits > 0) {
      slices.push({
        startMs: sliceStart,
        endMs: sliceEnd,
        kind: "AWAY",
        primaryObs: null,
        secondaryAudio: [],
        semantics: resolveBlockSemantics(
          {
            start: sliceStart,
            end: sliceEnd,
            application: "System",
            domain: null,
            title: "Away",
            url: null,
            isAfk: true,
            source: "afk",
          },
          {
            rules,
            overrides,
            disabledSystemRuleIds: input.disabledSystemRuleIds,
          },
        ),
        taskLink: null,
        contributingObsIds: [],
        afkDeviceCount: afkHits,
        unavailableObsCount: 0,
      });
      continue;
    }

    slices.push({
      startMs: sliceStart,
      endMs: sliceEnd,
      kind: "NO_DATA",
      primaryObs: null,
      secondaryAudio: [],
      semantics: null,
      taskLink: null,
      contributingObsIds: [],
      afkDeviceCount: 0,
      unavailableObsCount: 0,
    });
  }

  const mergedRuns: MergedPartitionRun[] = [];
  for (const slice of slices) {
    const prev = mergedRuns[mergedRuns.length - 1];
    if (prev && prev.endMs === slice.startMs && prev.kind === slice.kind) {
      if (slice.kind === "ACTIVE") {
        const lastSlice = prev.slices[prev.slices.length - 1]!;
        if (areActiveSlicesMergeable(lastSlice, slice)) {
          prev.endMs = slice.endMs;
          prev.slices.push(slice);
          continue;
        }
      } else {
        prev.endMs = slice.endMs;
        prev.slices.push(slice);
        continue;
      }
    }
    mergedRuns.push({
      kind: slice.kind,
      startMs: slice.startMs,
      endMs: slice.endMs,
      slices: [slice],
    });
  }

  const blocks: TimelineBlock[] = [];
  const segments: TimelineSegment[] = [];
  const gaps: TimelineGapItem[] = [];

  let activeMs = 0;
  let awayMs = 0;
  let unavailableMs = 0;
  let noDataMs = 0;

  const byLegacyCategory: Record<TimelineCategory, number> = {
    focused: 0,
    browser: 0,
    leisure: 0,
    break: 0,
    communication: 0,
    general: 0,
  };

  const modalityTotals: Record<ActivityModality, number> = {
    development: 0,
    reading_research: 0,
    writing_documentation: 0,
    communication: 0,
    administration: 0,
    media_consumption: 0,
    gaming: 0,
    idle_away: 0,
    system_maintenance: 0,
    unknown: 0,
  };

  const categoryTotals = new Map<
    string,
    { family: string; label: string; durationMs: number; blockCount: number }
  >();
  const appTotals = new Map<
    string,
    {
      key: string;
      application: string;
      domain: string | null;
      family: string;
      durationMs: number;
      blockCount: number;
    }
  >();

  for (const run of mergedRuns) {
    const durationMs = run.endMs - run.startMs;

    if (run.kind === "ACTIVE") {
      activeMs += durationMs;
      const representative = run.slices[run.slices.length - 1]!;
      const primaryObs = representative.primaryObs!;
      const semantics = representative.semantics!;
      const firstSlice = run.slices[0]!;
      const link = firstSlice.taskLink;

      const secondaryAudioMap = new Map<string, TimelineSecondaryAudio>();
      const obsIdSet = new Set<string>();
      for (const s of run.slices) {
        for (const oid of s.contributingObsIds) obsIdSet.add(oid);
        for (const sa of s.secondaryAudio) {
          const saKey = `${sa.obs.application}|${sa.obs.domain ?? ""}|${sa.obs.title}`;
          const existingSa = secondaryAudioMap.get(saKey);
          if (existingSa) {
            existingSa.durationMs += sa.durationMs;
          } else {
            secondaryAudioMap.set(saKey, {
              application: sa.obs.application,
              domain: sa.obs.domain,
              title: sa.obs.title,
              sanitizedUrl: sa.obs.sanitizedUrl,
              durationMs: sa.durationMs,
            });
          }
        }
      }

      const startIso = new Date(run.startMs).toISOString();
      const endIso = new Date(run.endMs).toISOString();
      const fingerprint = createHash("sha256")
        .update(Array.from(obsIdSet).sort().join(","))
        .digest("hex");
      const blockId = buildStableId(
        "blk",
        `${input.dateStr}:${run.startMs}:${run.endMs}:${primaryObs.application}:${primaryObs.domain ?? ""}`,
      );

      const mappedEvidence = mapEvidenceList(semantics.evidence);

      const block: TimelineBlock = {
        id: blockId,
        startTime: startIso,
        endTime: endIso,
        wallClockDurationMs: durationMs,
        observedActiveDurationMs: durationMs,
        pausedDurationMs: 0,
        track: inferBlockTrack(primaryObs, false),
        primaryApplication: primaryObs.application,
        cleanTitle: primaryObs.title || primaryObs.domain || primaryObs.application,
        domain: primaryObs.domain,
        sanitizedUrl: primaryObs.sanitizedUrl,
        sourceChannel: inferSourceChannel(primaryObs),
        rawEventCount: obsIdSet.size,
        observationSetFingerprint: fingerprint,
        isAfkBlock: false,
        activityType: semantics.activityType,
        modality: {
          primary: {
            value: semantics.primaryModality,
            confidence: semantics.primaryConfidence,
            provenance: semantics.primaryProvenance,
            authority: provenanceToAuthority(semantics.primaryProvenance),
            evidence: mappedEvidence,
          },
          secondary: [],
          context: semantics.context
            ? {
                value: semantics.context,
                provenance: semantics.contextProvenance ?? "CONTEXT_HEURISTIC",
                authority: provenanceToAuthority(semantics.contextProvenance),
                evidence: mappedEvidence,
              }
            : null,
        },
        intentLink: link
          ? {
              targetScope: "TASK",
              taskId: link.taskId,
              goalId: null,
              projectTag: null,
              relevance: semantics.relevance ?? "DIRECT",
              intentionRelationship: "ALIGNED",
              taskTitle: link.taskTitle,
              workSessionId: link.workSessionId ?? null,
            }
          : null,
        attention: null,
        coverageGaps: [],
        pendingInterpretation: semantics.primaryModality === "unknown",
        matchedRuleIds: semantics.matchedRuleIds,
        ruleDecisions: semantics.ruleDecisions,
        matchedSystemRuleId: semantics.matchedSystemRuleId,
        matchedSystemGroup: semantics.matchedSystemGroup,
        catalogVersion: semantics.catalogVersion,
        isAudible: Boolean(primaryObs.isAudible),
        secondaryAudio: Array.from(secondaryAudioMap.values()),
      };
      blocks.push(block);

      const legacyCat = mapModalityToLegacyCategory(semantics.primaryModality);
      byLegacyCategory[legacyCat] += durationMs;
      modalityTotals[semantics.primaryModality] += durationMs;

      const isBrowser = inferSourceChannel(primaryObs) === "BROWSER_EXTENSION";
      segments.push({
        id: blockId,
        start: startIso,
        end: endIso,
        durationMs,
        durationSeconds: Math.floor(durationMs / 1000),
        source: isBrowser ? "browser" : "desktop",
        type: isBrowser ? "browser" : "application",
        activityType: isBrowser ? "browser" : "application",
        isAfk: false,
        application: primaryObs.application,
        title: block.cleanTitle,
        primaryTitle: block.cleanTitle,
        displayTitle: block.cleanTitle,
        domain: primaryObs.domain ?? undefined,
        category: legacyCat,
        rawEventCount: obsIdSet.size,
        contexts: semantics.context ? [semantics.context] : [],
      });

      const fam = semantics.primaryModality;
      const famDef = ACTIVITY_FAMILY_DEFINITIONS[fam];
      const existingCat = categoryTotals.get(fam);
      if (existingCat) {
        existingCat.durationMs += durationMs;
        existingCat.blockCount += 1;
      } else {
        categoryTotals.set(fam, {
          family: fam,
          label: famDef?.label ?? fam,
          durationMs,
          blockCount: 1,
        });
      }

      const appKey = `${primaryObs.application}|${primaryObs.domain ?? ""}|${fam}`;
      const existingApp = appTotals.get(appKey);
      if (existingApp) {
        existingApp.durationMs += durationMs;
        existingApp.blockCount += 1;
      } else {
        appTotals.set(appKey, {
          key: appKey,
          application: primaryObs.application,
          domain: primaryObs.domain,
          family: fam,
          durationMs,
          blockCount: 1,
        });
      }
      continue;
    }

    if (run.kind === "AWAY") {
      awayMs += durationMs;
      byLegacyCategory.break += durationMs;
      modalityTotals.idle_away += durationMs;

      const startIso = new Date(run.startMs).toISOString();
      const endIso = new Date(run.endMs).toISOString();
      const blockId = buildStableId("afk", `${input.dateStr}:${run.startMs}:${run.endMs}`);
      const semantics = run.slices[0]!.semantics!;

      const block: TimelineBlock = {
        id: blockId,
        startTime: startIso,
        endTime: endIso,
        wallClockDurationMs: durationMs,
        observedActiveDurationMs: 0,
        pausedDurationMs: durationMs,
        track: "BREAK",
        primaryApplication: "System",
        cleanTitle: "Away from computer",
        domain: null,
        sanitizedUrl: null,
        sourceChannel: "SYSTEM_AFK",
        rawEventCount: 1,
        observationSetFingerprint: buildStableId("fp", blockId),
        isAfkBlock: true,
        activityType: "idle_away",
        modality: {
          primary: {
            value: "idle_away",
            confidence: semantics.primaryConfidence,
            provenance: semantics.primaryProvenance,
            authority: "SYSTEM",
            evidence: mapEvidenceList(semantics.evidence),
          },
          secondary: [],
          context: null,
        },
        intentLink: null,
        attention: null,
        coverageGaps: [],
        pendingInterpretation: false,
        matchedRuleIds: semantics.matchedRuleIds,
        ruleDecisions: semantics.ruleDecisions,
        matchedSystemRuleId: semantics.matchedSystemRuleId,
        matchedSystemGroup: semantics.matchedSystemGroup,
        catalogVersion: semantics.catalogVersion,
        secondaryAudio: [],
      };
      blocks.push(block);

      segments.push({
        id: blockId,
        start: startIso,
        end: endIso,
        durationMs,
        durationSeconds: Math.floor(durationMs / 1000),
        source: "desktop",
        type: "break",
        activityType: "break",
        isAfk: true,
        application: "System",
        title: "Away from computer",
        primaryTitle: "Away from computer",
        displayTitle: "Away from computer",
        category: "break",
        rawEventCount: 1,
        contexts: [],
      });
      continue;
    }

    if (run.kind === "UNAVAILABLE") {
      unavailableMs += durationMs;
    } else {
      noDataMs += durationMs;
    }

    if (durationMs >= minGapMs) {
      const startIso = new Date(run.startMs).toISOString();
      const endIso = new Date(run.endMs).toISOString();
      const matchingExplanation =
        (input.gapExplanations ?? [])
          .filter((e) => e.startMs <= run.startMs && e.endMs >= run.endMs)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ??
        (input.gapExplanations ?? [])
          .filter((e) => e.endMs > run.startMs && e.startMs < run.endMs)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ??
        null;

      gaps.push({
        id: matchingExplanation?.id ?? buildStableId("gap", `${input.dateStr}:${run.startMs}:${run.endMs}:${run.kind}`),
        startTime: startIso,
        endTime: endIso,
        durationMs,
        coverageState: run.kind === "UNAVAILABLE" ? "UNAVAILABLE" : "NO_DATA",
        reconciliationState: matchingExplanation ? "EXPLAINED" : "UNEXPLAINED",
        explanation: matchingExplanation
          ? {
              id: matchingExplanation.id,
              reasonCode: matchingExplanation.reasonCode,
              note:
                matchingExplanation.note ??
                REASONS_LABELS[matchingExplanation.reasonCode] ??
                null,
              createdAt: matchingExplanation.createdAt,
            }
          : null,
      });
    }
  }

  const hourly = buildLocalHourBoundaries(input.dayStartMs, input.dayEndMs, input.timezone).map(
    (hb): TimelineHourBucket => {
      let hActive = 0;
      let hAway = 0;
      let hUnavailable = 0;
      let hNoData = 0;

      for (const run of mergedRuns) {
        const overlapStart = Math.max(hb.hourStartMs, run.startMs);
        const overlapEnd = Math.min(hb.hourEndMs, run.endMs);
        if (overlapEnd <= overlapStart) continue;
        const ovMs = overlapEnd - overlapStart;
        if (run.kind === "ACTIVE") hActive += ovMs;
        else if (run.kind === "AWAY") hAway += ovMs;
        else if (run.kind === "UNAVAILABLE") hUnavailable += ovMs;
        else hNoData += ovMs;
      }

      return {
        hourStart: new Date(hb.hourStartMs).toISOString(),
        hourEnd: new Date(hb.hourEndMs).toISOString(),
        hourIndex: hb.hourIndex,
        label: hb.label,
        activeMs: hActive,
        awayMs: hAway,
        unavailableMs: hUnavailable,
        noDataMs: hNoData,
      };
    },
  );

  const partition: TimelinePartition = {
    activeMs,
    awayMs,
    unavailableMs,
    noDataMs,
    totalWindowMs,
  };

  const categoriesList = Array.from(categoryTotals.values())
    .sort((a, b) => b.durationMs - a.durationMs || a.family.localeCompare(b.family))
    .map((c) => ({
      ...c,
      shareOfActive: activeMs > 0 ? c.durationMs / activeMs : 0,
    }));

  const appsList = Array.from(appTotals.values())
    .sort((a, b) => b.durationMs - a.durationMs || a.application.localeCompare(b.application))
    .map((a) => ({
      ...a,
      shareOfActive: activeMs > 0 ? a.durationMs / activeMs : 0,
    }));

  const breakdown: TimelineBreakdown = {
    totalActiveMs: activeMs,
    categories: categoriesList,
    applications: appsList,
  };

  const summary: TimelineSummary = {
    totalTrackedMs: activeMs + awayMs,
    focusedMs: byLegacyCategory.focused,
    browserMs: byLegacyCategory.browser,
    leisureMs: byLegacyCategory.leisure,
    breakMs: byLegacyCategory.break,
    communicationMs: byLegacyCategory.communication,
    generalMs: byLegacyCategory.general,
    segmentsCount: segments.length,
    developmentMs: modalityTotals.development,
    readingResearchMs: modalityTotals.reading_research,
    writingDocumentationMs: modalityTotals.writing_documentation,
    communicationModalityMs: modalityTotals.communication,
    mediaConsumptionMs: modalityTotals.media_consumption,
    gamingMs: modalityTotals.gaming,
    idleAwayMs: modalityTotals.idle_away,
    administrationMs: modalityTotals.administration,
    systemMaintenanceMs: modalityTotals.system_maintenance,
    unknownMs: modalityTotals.unknown,
    blocksCount: blocks.length,
  };

  const latestBlock = blocks.length > 0 ? blocks[blocks.length - 1]! : null;
  const latestActiveBlock = [...blocks].reverse().find((b) => !b.isAfkBlock) ?? null;
  const latestBlockEndMs = latestBlock ? new Date(latestBlock.endTime).getTime() : null;
  const latestIsRecentAfk =
    Boolean(latestBlock?.isAfkBlock) &&
    latestBlockEndMs !== null &&
    nowMs - latestBlockEndMs <= DEFAULT_LIVE_STALE_MS;
  const lastEventAtMs = latestActiveBlock ? new Date(latestActiveBlock.endTime).getTime() : null;
  const currentActivity: CurrentActivityState | null = latestIsRecentAfk && latestBlock
    ? {
        isActive: false,
        application: latestBlock.primaryApplication,
        title: latestBlock.cleanTitle,
        domain: latestBlock.domain,
        startedAt: latestBlock.startTime,
        runningForSeconds: Math.floor(latestBlock.wallClockDurationMs / 1000),
        category: mapModalityToLegacyCategory(
          (latestBlock.modality.primary?.value ?? "idle_away") as ActivityModality,
        ),
        isAfk: true,
      }
    : latestActiveBlock && lastEventAtMs !== null
      ? {
          isActive: nowMs - lastEventAtMs <= DEFAULT_LIVE_STALE_MS,
          application: latestActiveBlock.primaryApplication,
          title: latestActiveBlock.cleanTitle,
          domain: latestActiveBlock.domain,
          startedAt: latestActiveBlock.startTime,
          runningForSeconds: Math.floor(latestActiveBlock.wallClockDurationMs / 1000),
          category: mapModalityToLegacyCategory(
            (latestActiveBlock.modality.primary?.value ?? "unknown") as ActivityModality,
          ),
          isAfk: false,
        }
      : null;

  const catalogVersion =
    blocks[0]?.catalogVersion ??
    classifyObservation({ application: "", title: "" }, {
      disabledSystemRuleIds: input.disabledSystemRuleIds,
    }).catalogVersion;

  return {
    date: input.dateStr,
    timezone: input.timezone,
    totalDurationMs: activeMs,
    summary,
    currentActivity,
    stale: false,
    segments,
    blocks,
    window: {
      startTime: new Date(windowStartMs).toISOString(),
      endTime: new Date(windowEndMs).toISOString(),
      recordedStartTime: new Date(windowStartMs).toISOString(),
      recordedEndTime: new Date(windowEndMs).toISOString(),
      fullDayStart: new Date(input.dayStartMs).toISOString(),
      fullDayEnd: new Date(input.dayEndMs).toISOString(),
      observedHorizon: new Date(effectiveNow).toISOString(),
      totalWindowMs,
    },
    partition,
    hourly,
    gaps,
    breakdown,
    lastSyncedAt: input.lastSyncedAt ?? (latestActiveBlock ? latestActiveBlock.endTime : null),
    lastMaterializedAt: input.lastMaterializedAt ?? null,
    limitedData: activeMs === 0,
    notice:
      gaps.some((g) => g.reconciliationState === "UNEXPLAINED")
        ? "Includes unrecorded interval >= 50m."
        : null,
    catalogVersion,
  };
}
