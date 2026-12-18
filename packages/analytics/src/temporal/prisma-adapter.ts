import type {
  ActivityModality,
  ContextRelevance,
  CurrentActivityState,
  TimelineBlock,
  TimelineBreakdown,
  TimelineCategory,
  TimelineGapItem,
  TimelineHourBucket,
  TimelinePartition,
  TimelineResponse,
  TimelineSegment,
  TimelineSummary,
  TimelineWindow,
} from "@repo/types";
import type {
  ClassificationOverrideRecord,
  ClassificationRuleRow,
} from "../semantic/classify";
import type { SemanticActivityType } from "../semantic/taxonomy";
import {
  DEFAULT_LIVE_STALE_MS,
  type ProjectionGapExplanation,
  type ProjectionRawObservation,
  type ProjectionTaskLink,
  type TimelineProjectionInput,
} from "./projection";

export interface DbNormalizedActivityRow {
  id: string;
  timestamp: Date | string;
  duration: number;
  source: string;
  watcher: string;
  data: unknown;
  deviceId?: string | null;
}

export interface DbUserActivityRuleRow {
  id: string;
  name: string;
  priority: number;
  isEnabled: boolean;
  applicationPattern: string | null;
  domainPattern: string | null;
  titlePattern: string | null;
  urlPattern: string | null;
  assignedModality: string | null;
  assignedActivityType?: string | null;
  assignedContext: string | null;
  defaultRelevance: string | null;
}

export interface DbUserActivityOverrideRow {
  id: string;
  targetTimeWindowStart: Date | string;
  targetTimeWindowEnd: Date | string;
  targetApplication: string;
  targetClaimFamily: string;
  targetClaimType: string;
  overriddenValue: string;
  associatedTaskId?: string | null;
}

export interface DbGapExplanationRow {
  id: string;
  createdAt: Date | string;
  explanationType?: string;
  reasonCode?: string;
  description?: string | null;
  note?: string | null;
  coverageGap?: {
    startTime: Date | string;
    endTime: Date | string;
  } | null;
  gap?: {
    startTime: Date | string;
    endTime: Date | string;
  } | null;
  startTime?: Date | string;
  endTime?: Date | string;
}

export interface DbActivityContextLinkRow {
  id: string;
  taskId?: string | null;
  task?: { id: string; title: string | null } | null;
  workSessionId?: string | null;
  block?: {
    startTime: Date | string;
    endTime: Date | string;
    primaryApplication: string;
  } | null;
  activityBlock?: {
    startTime: Date | string;
    endTime: Date | string;
    primaryApplication: string;
  } | null;
}

export interface SnapshotV2Meta {
  version: "2.0.0";
  window: TimelineWindow;
  partition: TimelinePartition;
  hourly: TimelineHourBucket[];
  breakdown: TimelineBreakdown;
  segments: TimelineSegment[];
  lastSyncedAt: string | null;
  limitedData: boolean;
  notice: string | null;
  catalogVersion: string | null;
}

export function isPrismaMissingSchemaError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: unknown; message?: unknown };
  const code = typeof e.code === "string" ? e.code : "";
  if (code === "P2022" || code === "P2021") return true;
  const msg = typeof e.message === "string" ? e.message : "";
  return msg.includes("42703") || msg.includes("42P01") || msg.includes("does not exist");
}

function toEpochMs(v: Date | string): number {
  return v instanceof Date ? v.getTime() : Date.parse(v);
}

function toIsoString(v: Date | string): string {
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString();
}

function mapModalityToLegacyCategory(modality: string | undefined): TimelineCategory {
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

export function buildProjectionInputFromDbRows(args: {
  dateStr: string;
  timezone: string;
  dayStartMs: number;
  dayEndMs: number;
  nowMs?: number;
  rawActivities: DbNormalizedActivityRow[];
  rawRules?: DbUserActivityRuleRow[];
  rawOverrides?: DbUserActivityOverrideRow[];
  taskTitlesById?: ReadonlyMap<string, string> | Record<string, string>;
  disabledSystemRuleIds?: readonly string[];
  rawGapExplanations?: DbGapExplanationRow[];
  rawContextLinks?: DbActivityContextLinkRow[];
  lastSyncedAt?: string | null;
  lastMaterializedAt?: string | null;
}): TimelineProjectionInput {
  const observations: ProjectionRawObservation[] = [];

  for (const row of args.rawActivities) {
    const ts = toEpochMs(row.timestamp);
    if (!Number.isFinite(ts) || !Number.isFinite(row.duration) || row.duration <= 0) continue;

    const d = (row.data && typeof row.data === "object" && !Array.isArray(row.data)
      ? row.data
      : {}) as Record<string, unknown>;

    const application =
      typeof d.application === "string" && d.application
        ? d.application
        : typeof d.app === "string" && d.app
          ? d.app
          : typeof d.appName === "string" && d.appName
            ? d.appName
            : row.source === "browser" || row.source === "extension"
              ? "Browser"
              : "Unknown";

    const title =
      typeof d.windowTitle === "string" && d.windowTitle
        ? d.windowTitle
        : typeof d.title === "string" && d.title
          ? d.title
          : typeof d.pageTitle === "string" && d.pageTitle
            ? d.pageTitle
            : "";

    const domain = typeof d.domain === "string" ? d.domain : null;
    const sanitizedUrl =
      typeof d.sanitizedUrl === "string"
        ? d.sanitizedUrl
        : typeof d.url === "string"
          ? d.url
          : null;

    const status = typeof d.status === "string" ? d.status : typeof d.state === "string" ? d.state : "";
    const isAfk = row.watcher === "afk" && status === "afk";
    const isUnavailable =
      row.watcher === "power" || status === "sleep" || status === "unavailable" || status === "shutdown";

    observations.push({
      id: row.id,
      timestampMs: ts,
      durationMs: row.duration * 1000,
      source: row.source,
      watcher: row.watcher,
      deviceId: typeof d.deviceId === "string" ? d.deviceId : row.deviceId ?? null,
      application,
      title,
      domain,
      sanitizedUrl,
      isAfk,
      isAudible: Boolean(d.audible),
      isIncognito: Boolean(d.incognito),
      isWindowFocused: d.focused !== false,
      isUnavailable,
    });
  }

  const rules: ClassificationRuleRow[] = (args.rawRules ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    priority: r.priority,
    isEnabled: r.isEnabled,
    applicationPattern: r.applicationPattern,
    domainPattern: r.domainPattern,
    titlePattern: r.titlePattern,
    urlPattern: r.urlPattern,
    assignedModality: (r.assignedModality as ActivityModality | null) ?? null,
    assignedActivityType: (r.assignedActivityType as SemanticActivityType | null | undefined) ?? null,
    assignedContext: r.assignedContext,
    defaultRelevance: (r.defaultRelevance as ContextRelevance | null) ?? null,
  }));

  const lookupTaskTitle = (taskId: string): string | null => {
    if (!args.taskTitlesById) return null;
    if (args.taskTitlesById instanceof Map) return args.taskTitlesById.get(taskId) ?? null;
    return (args.taskTitlesById as Record<string, string | undefined>)[taskId] ?? null;
  };

  const overrides: ClassificationOverrideRecord[] = [];
  const taskLinks: ProjectionTaskLink[] = [];

  for (const o of args.rawOverrides ?? []) {
    const startMs = toEpochMs(o.targetTimeWindowStart);
    const endMs = toEpochMs(o.targetTimeWindowEnd);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;

    if (o.targetClaimFamily === "INTENT_ASSOCIATION" && o.associatedTaskId) {
      taskLinks.push({
        id: o.id,
        taskId: o.associatedTaskId,
        taskTitle:
          lookupTaskTitle(o.associatedTaskId) ??
          (o.overriddenValue !== o.associatedTaskId ? o.overriddenValue : null),
        workSessionId: null,
        startMs,
        endMs,
        targetApplication: o.targetApplication === "*" ? null : o.targetApplication,
      });
    } else {
      overrides.push({
        id: o.id,
        targetTimeWindowStart: startMs,
        targetTimeWindowEnd: endMs,
        targetApplication: o.targetApplication,
        targetClaimFamily: o.targetClaimFamily,
        targetClaimType: o.targetClaimType,
        overriddenValue: o.overriddenValue,
      });
    }
  }

  for (const link of args.rawContextLinks ?? []) {
    const blk = link.block ?? link.activityBlock;
    if (!link.taskId || !blk) continue;
    const startMs = toEpochMs(blk.startTime);
    const endMs = toEpochMs(blk.endTime);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;
    taskLinks.push({
      id: link.id,
      taskId: link.taskId,
      taskTitle: link.task?.title ?? lookupTaskTitle(link.taskId),
      workSessionId: link.workSessionId ?? null,
      startMs,
      endMs,
      targetApplication: blk.primaryApplication,
    });
  }

  const gapExplanations: ProjectionGapExplanation[] = [];
  for (const g of args.rawGapExplanations ?? []) {
    const startRaw = g.startTime ?? g.gap?.startTime ?? g.coverageGap?.startTime;
    const endRaw = g.endTime ?? g.gap?.endTime ?? g.coverageGap?.endTime;
    if (!startRaw || !endRaw) continue;
    const startMs = toEpochMs(startRaw);
    const endMs = toEpochMs(endRaw);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;
    gapExplanations.push({
      id: g.id,
      startMs,
      endMs,
      reasonCode: g.reasonCode ?? g.explanationType ?? "OTHER",
      note: g.note ?? g.description ?? null,
      createdAt: toIsoString(g.createdAt),
    });
  }

  return {
    dateStr: args.dateStr,
    timezone: args.timezone,
    dayStartMs: args.dayStartMs,
    dayEndMs: args.dayEndMs,
    nowMs: args.nowMs,
    observations,
    rules,
    overrides,
    disabledSystemRuleIds: args.disabledSystemRuleIds,
    taskLinks,
    gapExplanations,
    lastSyncedAt: args.lastSyncedAt,
    lastMaterializedAt: args.lastMaterializedAt,
  };
}

export function packSnapshotSummaryWithMeta(projection: TimelineResponse): Record<string, unknown> {
  const meta: SnapshotV2Meta = {
    version: "2.0.0",
    window: projection.window!,
    partition: projection.partition!,
    hourly: projection.hourly ?? [],
    breakdown: projection.breakdown ?? { totalActiveMs: 0, categories: [], applications: [] },
    segments: projection.segments ?? [],
    lastSyncedAt: projection.lastSyncedAt ?? null,
    limitedData: Boolean(projection.limitedData),
    notice: projection.notice ?? null,
    catalogVersion: projection.catalogVersion ?? null,
  };

  return {
    ...projection.summary,
    __v2Meta: meta,
  };
}

export function unpackSnapshotToTimelineResponse(args: {
  dateStr: string;
  timezone: string;
  rawSummary: unknown;
  rawBlocks: unknown;
  rawGaps: unknown;
  materializedAt: Date | string;
  liveLastSyncedAt?: string | null;
  nowMs?: number;
}): TimelineResponse | null {
  if (!args.rawSummary || typeof args.rawSummary !== "object" || Array.isArray(args.rawSummary)) {
    return null;
  }
  const summaryObj = { ...(args.rawSummary as Record<string, unknown>) };
  const meta = summaryObj.__v2Meta as SnapshotV2Meta | undefined;
  if (!meta || meta.version !== "2.0.0") {
    return null;
  }
  delete summaryObj.__v2Meta;

  const summary = summaryObj as unknown as TimelineSummary;
  const blocks = (Array.isArray(args.rawBlocks) ? args.rawBlocks : []) as TimelineBlock[];
  const gaps = (Array.isArray(args.rawGaps) ? args.rawGaps : []) as TimelineGapItem[];

  const nowMs = args.nowMs ?? Date.now();
  const latestBlock = blocks.length > 0 ? blocks[blocks.length - 1]! : null;
  const latestActiveBlock = [...blocks].reverse().find((b) => !b.isAfkBlock) ?? null;
  const latestBlockEndMs = latestBlock ? Date.parse(latestBlock.endTime) : null;
  const latestIsRecentAfk =
    Boolean(latestBlock?.isAfkBlock) &&
    latestBlockEndMs !== null &&
    Number.isFinite(latestBlockEndMs) &&
    nowMs - latestBlockEndMs <= DEFAULT_LIVE_STALE_MS;
  const lastEventAtMs = latestActiveBlock ? Date.parse(latestActiveBlock.endTime) : null;
  const currentActivity: CurrentActivityState | null =
    latestIsRecentAfk && latestBlock
      ? {
          isActive: false,
          application: latestBlock.primaryApplication,
          title: latestBlock.cleanTitle,
          domain: latestBlock.domain,
          startedAt: latestBlock.startTime,
          runningForSeconds: Math.floor(latestBlock.wallClockDurationMs / 1000),
          category: mapModalityToLegacyCategory(latestBlock.modality?.primary?.value ?? "idle_away"),
          isAfk: true,
        }
      : latestActiveBlock && lastEventAtMs !== null && Number.isFinite(lastEventAtMs)
        ? {
            isActive: nowMs - lastEventAtMs <= DEFAULT_LIVE_STALE_MS,
            application: latestActiveBlock.primaryApplication,
            title: latestActiveBlock.cleanTitle,
            domain: latestActiveBlock.domain,
            startedAt: latestActiveBlock.startTime,
            runningForSeconds: Math.floor(latestActiveBlock.wallClockDurationMs / 1000),
            category: mapModalityToLegacyCategory(latestActiveBlock.modality?.primary?.value),
            isAfk: false,
          }
        : null;

  return {
    date: args.dateStr,
    timezone: args.timezone,
    totalDurationMs: meta.partition.activeMs,
    summary,
    currentActivity,
    stale: false,
    segments: meta.segments,
    blocks,
    window: meta.window,
    partition: meta.partition,
    hourly: meta.hourly,
    gaps,
    breakdown: meta.breakdown,
    lastSyncedAt: args.liveLastSyncedAt ?? meta.lastSyncedAt,
    lastMaterializedAt: toIsoString(args.materializedAt),
    limitedData: meta.limitedData,
    notice: meta.notice,
    catalogVersion: meta.catalogVersion,
  };
}
