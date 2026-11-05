import { z } from "zod";

/**
 * Canonical activity assessments shared by web and extension reflection
 * surfaces. `blocked` (hit a technical wall/bottleneck) is deliberately
 * canonical — distinct from `distracted` (attention state) — because web
 * debriefs derive `progress: false` + blocker text from it and historical
 * rows already store it. Unknown strings still parse (back-compat) but no
 * UI may introduce new ids without adding them here first.
 */
export const activityAssessmentSchema = z.enum([
  "productive",
  "learning",
  "deep_focus",
  "useful_not_productive",
  "distracted",
  "break",
  "blocked",
]);

export const checkInAlignmentSchema = z.enum(["yes", "partly", "no"]);

export const emotionalStateSchema = z.enum([
  "calm",
  "neutral",
  "happy",
  "motivated",
  "sleepy",
  "stressed",
  "anxious",
  "frustrated",
  "angry",
]);

export const energyLevelSchema = z.enum(["low", "medium", "high"]);

export const focusLevelSchema = z.enum(["scattered", "mixed", "focused"]);

export const checkInCreateSchema = z.object({
  workSessionId: z.string().min(1).nullable().optional(),
  sessionId: z.string().min(1).nullable().optional(),
  taskId: z.string().min(1).nullable().optional(),
  windowStart: z.string().datetime().nullable().optional(),
  windowEnd: z.string().datetime().nullable().optional(),
  activityAssessment: activityAssessmentSchema.or(z.string()).nullable().optional(),
  alignment: checkInAlignmentSchema.or(z.string()).nullable().optional(),
  reasons: z.array(z.string().trim().min(1).max(100)).default([]),
  state: emotionalStateSchema.or(z.string()).nullable().optional(),
  energy: energyLevelSchema.or(z.string()).nullable().optional(),
  focus: focusLevelSchema.or(z.string()).nullable().optional(),
  // Free-text reflection max 500 characters
  note: z.string().trim().max(500, "Reflection note must be at most 500 characters").nullable().optional(),
  questionVersion: z.string().trim().min(1).max(50).default("v1"),
  source: z.string().trim().min(1).max(50).default("extension_hourly"),
  deeperAnswers: z.record(z.string(), z.string()).nullable().optional(),
  // Which reflection surface produced this row must be stated by the
  // sender — the server never defaults it (that default was what let
  // FOCUS_DEBRIEF payloads silently become PERIODIC rows).
  eventType: z.enum(["PERIODIC", "AWAY_REVIEW", "FOCUS_DEBRIEF", "EOD_ANCHOR"]),
  // Legacy fields — the sender states them or omits them (absence records
  // nothing); the server never fills in a value the user did not send.
  intent: z.string().trim().max(500, "Intent must be at most 500 characters").nullable().optional(),
  progress: z.boolean().nullable().optional(),
  blocker: z.string().trim().max(500, "Blocker must be at most 500 characters").nullable().optional(),
  productive: z.boolean().nullable().optional(),
  outcome: z.string().trim().max(500, "Outcome must be at most 500 characters").nullable().optional(),
  // Correlation with the delivered prompt row: when the check-in answers a
  // specific prompt, sending its id lets the service resolve that prompt
  // (ANSWERED) atomically in the same transaction as the check-in insert.
  promptEventId: z.string().trim().min(1).max(64).nullable().optional(),
});

export type CheckInCreateInput = z.infer<typeof checkInCreateSchema>;

/**
 * Reflection prompt kinds (rule 6 + DR-5). Each maps to a reflection surface:
 * a just-ended focus session debrief, the periodic engine prompt, an
 * away/gap review, and the end-of-day anchor.
 */
export const promptEventCreateSchema = z.object({
  type: z.enum(["SESSION_DEBRIEF", "PERIODIC", "AWAY_REVIEW", "EOD_ANCHOR"]),
  refId: z.string().trim().min(1).max(200).nullable().optional(),
});

export type PromptEventCreateInput = z.infer<typeof promptEventCreateSchema>;

/** Only the real lifecycle outcomes are recordable — nothing else here. */
export const promptEventResolveSchema = z.object({
  resolution: z.enum(["ANSWERED", "SKIPPED"]),
});

export type PromptEventResolveInput = z.infer<typeof promptEventResolveSchema>;

/**
 * Amendment payload: content fields only, all optional.
 * Identity fields (workSessionId, taskId, source, eventType, window) are
 * deliberately excluded — an amendment revises *what was said*, never which
 * session it belongs to or when/where it was recorded.
 */
export const checkInUpdateSchema = z.object({
  activityAssessment: activityAssessmentSchema.or(z.string()).nullable().optional(),
  alignment: checkInAlignmentSchema.or(z.string()).nullable().optional(),
  reasons: z.array(z.string().trim().min(1).max(100)).optional(),
  state: emotionalStateSchema.or(z.string()).nullable().optional(),
  energy: energyLevelSchema.or(z.string()).nullable().optional(),
  focus: focusLevelSchema.or(z.string()).nullable().optional(),
  note: z.string().trim().max(500, "Reflection note must be at most 500 characters").nullable().optional(),
  blocker: z.string().trim().max(500, "Blocker must be at most 500 characters").nullable().optional(),
  productive: z.boolean().nullable().optional(),
  outcome: z.string().trim().max(500, "Outcome must be at most 500 characters").nullable().optional(),
});

export type CheckInUpdateInput = z.infer<typeof checkInUpdateSchema>;
