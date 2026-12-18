export { summarizeActivity } from "./activity/aggregate";
export { isCodingActivity, isIdleActivity } from "./activity/categories";
export { deriveSessions } from "./activity/sessions";
export { findDiscrepancies } from "./productivity/discrepancies";
export { productivityPatterns } from "./productivity/patterns";
export { taskCompletionRate } from "./productivity/metrics";
export { averageRecallScore } from "./learning/scores";
export { retentionScore } from "./learning/retention";
export { timeOfDaySeconds } from "./time/patterns";
export type { SelfReportDiscrepancy } from "./productivity/discrepancies";
export {
  aggregateActivitySegments,
  computeTimelineSummary,
  normalizeAppName,
  cleanWindowTitle,
  categorizeActivity,
  inferSiteLabel,
  normalizeRawActivityEvents,
  normalizeIntervals,
  TIMELINE_SEGMENTATION_OPTIONS,
} from "./activity/segments";
export type {
  RawActivityInput,
  CanonicalActivityEvent,
  AggregationOptions,
} from "./activity/segments";
export * from "./features";
export * from "./evidence";
export * from "./patterns";
export * from "./insights";
export * from "./temporal/blocks";
export * from "./temporal/availability";
export {
  DEFAULT_MIN_AFK_CARVE_MS,
  DEFAULT_MIN_GAP_MS,
  DEFAULT_LIVE_STALE_MS,
  formatExactDuration,
  isBrowserApplication,
  sanitizeObservedUrl,
  subtractIntervals,
  buildLocalHourBoundaries,
  projectTimelineDay,
  type ProjectionRawObservation,
  type ProjectionTaskLink,
  type ProjectionGapExplanation,
  type TimelineProjectionInput,
} from "./temporal/projection";
export {
  isPrismaMissingSchemaError,
  buildProjectionInputFromDbRows,
  packSnapshotSummaryWithMeta,
  unpackSnapshotToTimelineResponse,
  type DbNormalizedActivityRow,
  type DbUserActivityRuleRow,
  type DbUserActivityOverrideRow,
  type DbGapExplanationRow,
  type DbActivityContextLinkRow,
  type SnapshotV2Meta,
} from "./temporal/prisma-adapter";
export * from "./semantic/classify";
export * from "./semantic/taxonomy";
export * from "./semantic/catalog-data";

