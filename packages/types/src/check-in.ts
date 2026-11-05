export type ActivityAssessment =
  | "productive"
  | "learning"
  | "deep_focus"
  | "useful_not_productive"
  | "distracted"
  | "break";

export type CheckInAlignment = "yes" | "partly" | "no";

export type EmotionalState =
  | "calm"
  | "neutral"
  | "happy"
  | "stressed"
  | "anxious"
  | "frustrated"
  | "motivated";

export type EnergyLevel = "low" | "medium" | "high";

export type FocusLevel = "scattered" | "mixed" | "focused";

/** Which reflection surface produced the row; the sender must state it. */
export type CheckInEventType = "PERIODIC" | "AWAY_REVIEW" | "FOCUS_DEBRIEF" | "EOD_ANCHOR";

/** REPORTED = user-authored; SYSTEM_BACKFILL_LEGACY = fabricated by the legacy engine. */
export type CheckInProvenance = "REPORTED" | "SYSTEM_BACKFILL_LEGACY";

export type CheckIn = {
  id: string;
  userId: string;
  workSessionId: string | null;
  taskId: string | null;
  windowStart: string | null;
  windowEnd: string | null;
  activityAssessment: string | null;
  alignment: string | null;
  reasons: string[];
  state: string | null;
  energy: string | null;
  focus: string | null;
  note: string | null;
  questionVersion: string;
  source: string;
  eventType: CheckInEventType;
  provenance: CheckInProvenance;
  deeperAnswers?: Record<string, string> | null;
  // Legacy fields
  intent: string | null;
  progress: boolean | null;
  blocker: string | null;
  productive: boolean | null;
  outcome: string | null;
  createdAt: string;
  /** Number of preserved prior versions (0 = never amended). */
  amendmentCount?: number;
};

/** One preserved pre-amendment snapshot of a reflection (oldest-first). */
export type CheckInAmendment = {
  id: string;
  activityAssessment: string | null;
  alignment: string | null;
  reasons: string[];
  state: string | null;
  energy: string | null;
  focus: string | null;
  note: string | null;
  blocker: string | null;
  productive: boolean | null;
  outcome: string | null;
  createdAt: string;
};

/** Which reflection surface the prompt belongs to. */
export type PromptEventType = "SESSION_DEBRIEF" | "PERIODIC" | "AWAY_REVIEW" | "EOD_ANCHOR";

/** How a delivered prompt resolved: answered by a check-in, or skipped. */
export type PromptEventResolution = "ANSWERED" | "SKIPPED";

export type PromptEvent = {
  id: string;
  type: PromptEventType;
  deliveredAt: string;
  resolvedAt: string | null;
  resolution: PromptEventResolution | null;
  refId: string | null;
};

export type CheckInPatternCandidate = {
  reason: string;
  occurrences: number;
  daysCount: number;
  deeperEligible: boolean;
  deeperQuestion?: {
    id: string;
    prompt: string;
    targetReason: string;
    options: string[];
  };
};
