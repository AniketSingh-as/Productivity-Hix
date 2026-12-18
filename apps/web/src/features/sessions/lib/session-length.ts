import { resolveSessionTargetState } from "./session-target";
import { formatSessionDurationExact } from "./duration";

export type SessionLengthPreset = "open-ended" | "15" | "25" | "50" | "custom";

export interface CustomLengthValidation {
  valid: boolean;
  minutes: number | null;
  error: string | null;
}

/**
 * Validates user-entered custom session length against server schema bounds
 * (`packages/validation/src/session.ts`: integer 1..720 minutes). Never
 * coerces invalid text into a silent default.
 */
export function parseCustomSessionMinutes(raw: string): CustomLengthValidation {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, minutes: null, error: "Enter a whole number of minutes (1–720)." };
  }
  if (!/^\d+$/.test(trimmed)) {
    return {
      valid: false,
      minutes: null,
      error: "Use whole minutes only (1–720, no decimals or symbols).",
    };
  }
  const value = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(value) || value < 1 || value > 720) {
    return {
      valid: false,
      minutes: null,
      error: "Session length must be between 1 and 720 minutes.",
    };
  }
  return { valid: true, minutes: value, error: null };
}

export function resolveSelectedLengthMinutes(
  preset: SessionLengthPreset,
  customRaw: string,
): { ready: boolean; minutes: number | null; error: string | null } {
  if (preset === "open-ended") {
    return { ready: true, minutes: null, error: null };
  }
  if (preset === "15" || preset === "25" || preset === "50") {
    return { ready: true, minutes: Number.parseInt(preset, 10), error: null };
  }
  const parsed = parseCustomSessionMinutes(customRaw);
  return { ready: parsed.valid, minutes: parsed.minutes, error: parsed.error };
}

/** Live digital stopwatch display (`18:42`, or `1:05:12` when >= 1 hour). */
export function formatLiveSessionClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export type TargetMilestone = "none" | "counting" | "reached" | "over";

export function describeLiveTargetProgress(
  targetDurationMinutes: number | null | undefined,
  elapsedSeconds: number,
): {
  hasTarget: boolean;
  progressPercent: number;
  caption: string | null;
  milestone: TargetMilestone;
} {
  const target = resolveSessionTargetState(targetDurationMinutes, elapsedSeconds);
  if (target.targetMinutes == null || target.targetSeconds == null || target.remainingSeconds == null) {
    return { hasTarget: false, progressPercent: 0, caption: null, milestone: "none" };
  }

  const clampedElapsed = Math.max(0, Math.floor(elapsedSeconds));
  const progressPercent = Math.min(100, Math.round((clampedElapsed / target.targetSeconds) * 100));

  if (target.remainingSeconds === 0) {
    return {
      hasTarget: true,
      progressPercent: 100,
      caption: "Target reached",
      milestone: "reached",
    };
  }

  if (target.isOvertime) {
    const overSec = Math.abs(target.remainingSeconds);
    const overMins = Math.floor(overSec / 60);
    const label =
      overMins >= 1 ? `${overMins}m over target` : `${overSec}s over target`;
    return {
      hasTarget: true,
      progressPercent: 100,
      caption: label,
      milestone: "over",
    };
  }

  return {
    hasTarget: true,
    progressPercent,
    caption: `${target.targetMinutes}m target · ${formatSessionDurationExact(target.remainingSeconds)} left`,
    milestone: "counting",
  };
}
