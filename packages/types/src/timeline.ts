export type TimelineCategory =
  | "focused"
  | "browser"
  | "leisure"
  | "break"
  | "communication"
  | "general";

export interface TimelineAppShare {
  name: string;
  durationMs: number;
}

export interface TimelineSegment {
  id: string;
  start: string;
  end: string;
  durationMs: number;
  durationSeconds: number;
  source: "desktop" | "browser" | "unknown";
  type: "application" | "browser" | "break";
  activityType?: "application" | "browser" | "break";
  isAfk?: boolean;
  application: string;
  title: string;
  primaryTitle?: string;
  /** Human-scale row title, e.g. "Browser — ProductiveHix / Research". */
  displayTitle?: string;
  domain?: string;
  category: TimelineCategory;
  rawEventCount?: number;
  contexts?: string[];
  /** Collapsed AFK/idle time absorbed inside this block. */
  pausedMs?: number;
  /** Gap before this block that was too short to be its own break row. */
  precedingGapMs?: number;
  applications?: TimelineAppShare[];
}

export interface TimelineSummary {
  totalTrackedMs: number;
  focusedMs: number;
  browserMs: number;
  leisureMs: number;
  breakMs: number;
  communicationMs: number;
  generalMs: number;
  segmentsCount: number;
  // Canonical semantic modality rollups
  developmentMs?: number;
  readingResearchMs?: number;
  writingDocumentationMs?: number;
  communicationModalityMs?: number;
  mediaConsumptionMs?: number;
  gamingMs?: number;
  idleAwayMs?: number;
  administrationMs?: number;
  unknownMs?: number;
  blocksCount?: number;
}

export interface CurrentActivityState {
  isActive: boolean;
  application: string | null;
  title: string | null;
  domain?: string | null;
  startedAt: string | null;
  runningForSeconds: number | null;
  category: TimelineCategory;
  isAfk: boolean;
}

export interface TimelineResponse {
  date: string;
  timezone: string;
  totalDurationMs: number;
  summary: TimelineSummary;
  currentActivity: CurrentActivityState | null;
  /**
   * True when the served numbers were computed live because the durable
   * snapshot is missing, STALE, or behind the latest observations (e.g. the
   * background worker has not materialized yet). The UI should present this
   * as provisional ("Updating…"), never as final truth.
   */
  stale?: boolean;
  segments: TimelineSegment[];
  /** Phase 3B semantic blocks (observation-backed TemporalActivityBlock projections). */
  blocks?: TimelineBlock[];
}

export interface TimelineClaimEvidence {
  evidenceType: string;
  evidenceReference: string;
  weight: number;
}

export interface TimelineBlockModalityClaim {
  value: string;
  confidence: number | null;
  provenance: string;
  authority: string;
  evidence?: TimelineClaimEvidence[];
}

export interface TimelineBlockContextClaim {
  value: string;
  provenance: string;
  authority?: string;
  evidence?: TimelineClaimEvidence[];
}

export interface TimelineBlockIntentLink {
  targetScope: string;
  taskId: string | null;
  goalId: string | null;
  projectTag: string | null;
  relevance: string;
  intentionRelationship: string;
}

export interface TimelineBlock {
  id: string;
  startTime: string;
  endTime: string;
  wallClockDurationMs: number;
  observedActiveDurationMs: number;
  pausedDurationMs: number;
  track: string;
  primaryApplication: string;
  cleanTitle: string;
  domain: string | null;
  sanitizedUrl: string | null;
  sourceChannel: string;
  rawEventCount: number;
  observationSetFingerprint: string;
  isAfkBlock: boolean;
  activityType?: string | null;
  modality: {
    primary: TimelineBlockModalityClaim | null;
    secondary: Array<{ value: string; provenance: string; authority?: string; evidence?: TimelineClaimEvidence[] }>;
    context: TimelineBlockContextClaim | null;
  };
  intentLink?: TimelineBlockIntentLink | null;
  attention: { focusEvidenceState: string } | null;
  coverageGaps: Array<{ id: string; startTime: string; endTime: string; coverageState: string; reconciliationState: string }>;
  pendingInterpretation: boolean;
}


export interface TimelineWindow {
  startTime: string;
  endTime: string;
  recordedStartTime: string | null;
  recordedEndTime: string | null;
  fullDayStart: string;
  fullDayEnd: string;
  observedHorizon: string;
  totalWindowMs: number;
}

export interface TimelinePartition {
  activeMs: number;
  awayMs: number;
  unavailableMs: number;
  noDataMs: number;
  totalWindowMs: number;
}

export interface TimelineHourBucket {
  hourStart: string;
  hourEnd: string;
  hourIndex: number;
  label: string;
  activeMs: number;
  awayMs: number;
  unavailableMs: number;
  noDataMs: number;
}

export type TimelineGapCoverageState = "NO_DATA" | "UNAVAILABLE";
export type TimelineGapReconciliationState = "UNEXPLAINED" | "EXPLAINED";

export interface TimelineGapExplanationSummary {
  id: string;
  reasonCode: string;
  note: string | null;
  createdAt: string;
}

export interface TimelineGapItem {
  id: string;
  startTime: string;
  endTime: string;
  durationMs: number;
  coverageState: TimelineGapCoverageState;
  reconciliationState: TimelineGapReconciliationState;
  explanation: TimelineGapExplanationSummary | null;
}

export interface TimelineBreakdownCategory {
  family: string;
  label: string;
  durationMs: number;
  shareOfActive: number;
  blockCount: number;
}

export interface TimelineBreakdownApp {
  key: string;
  application: string;
  domain: string | null;
  family: string;
  durationMs: number;
  shareOfActive: number;
  blockCount: number;
}

export interface TimelineBreakdown {
  totalActiveMs: number;
  categories: TimelineBreakdownCategory[];
  applications: TimelineBreakdownApp[];
}

export type TimelineRuleDecisionOutcome =
  | "won_modality"
  | "won_activity_type"
  | "won_context"
  | "won_relevance"
  | "lost_lower_precedence"
  | "incompatible_type_discarded";

export interface TimelineRuleDecision {
  ruleId: string;
  ruleName: string;
  priority: number;
  specificity: number;
  outcome: TimelineRuleDecisionOutcome;
  reason: string;
}

export interface TimelineSecondaryAudio {
  application: string;
  domain: string | null;
  title: string;
  sanitizedUrl: string | null;
  durationMs: number;
}

export interface TimelineBlock {
  matchedRuleIds?: string[];
  ruleDecisions?: TimelineRuleDecision[];
  matchedSystemRuleId?: string | null;
  matchedSystemGroup?: string | null;
  catalogVersion?: string | null;
  isAudible?: boolean;
  secondaryAudio?: TimelineSecondaryAudio[];
}

export interface TimelineResponse {
  window?: TimelineWindow;
  partition?: TimelinePartition;
  hourly?: TimelineHourBucket[];
  gaps?: TimelineGapItem[];
  breakdown?: TimelineBreakdown;
  lastSyncedAt?: string | null;
  lastMaterializedAt?: string | null;
  limitedData?: boolean;
  notice?: string | null;
  catalogVersion?: string | null;
}

export interface TimelineBlockIntentLink {
  taskTitle?: string | null;
  workSessionId?: string | null;
}

export interface TimelineSummary {
  systemMaintenanceMs?: number;
}
