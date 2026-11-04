import type {
  WorkSession,
  CheckIn,
  CheckInAmendment,
  CheckInEventType,
} from "@repo/types";

export type { WorkSession, CheckIn, CheckInAmendment };

export interface CreateSessionInput {
  taskId?: string | null;
  targetDurationMinutes?: number | null;
  notes?: string | null;
  startedAt?: string;
}

export interface UpdateSessionInput {
  taskId?: string | null;
  endedAt?: string | null;
  notes?: string | null;
}

/**
 * Mirrors @repo/validation `checkInCreateSchema`. The server never defaults
 * eventType — which reflection surface produced the row must be stated here.
 */
export interface CreateCheckInInput {
  workSessionId?: string | null;
  sessionId?: string | null;
  taskId?: string | null;
  windowStart?: string | null;
  windowEnd?: string | null;
  eventType: CheckInEventType;
  activityAssessment?: string | null;
  alignment?: string | null;
  reasons?: string[];
  state?: string | null;
  energy?: string | null;
  focus?: string | null;
  note?: string | null;
  questionVersion?: string;
  source?: string;
  deeperAnswers?: Record<string, string> | null;
  intent?: string | null;
  progress?: boolean | null;
  blocker?: string | null;
  productive?: boolean | null;
  outcome?: string | null;
}

export interface AmendCheckInInput {
  activityAssessment?: string | null;
  alignment?: string | null;
  reasons?: string[];
  state?: string | null;
  energy?: string | null;
  focus?: string | null;
  note?: string | null;
  blocker?: string | null;
  productive?: boolean | null;
  outcome?: string | null;
}

/** Compact per-session observation summary (apps + seconds, never judgments). */
export interface SessionObservedSummary {
  apps: string[];
  observedSeconds: number;
}

export type SessionRangePreset = "today" | "7d" | "30d" | "90d" | "custom" | "all";

/** Structural session filter: both kinds, task-linked only, or independent only. */
export type SessionLinkedFilter = "all" | "linked" | "independent";

/** History organization: chronological truth, or repeated work grouped by task. */
export type SessionHistoryView = "timeline" | "by-task";

export interface SessionListFilters {
  rangePreset?: SessionRangePreset;
  from?: string;
  to?: string;
  taskId?: string | null;
  /** Server-known values only; the "all" UI state omits the param. */
  linked?: Exclude<SessionLinkedFilter, "all">;
  search?: string;
  limit?: number;
}
