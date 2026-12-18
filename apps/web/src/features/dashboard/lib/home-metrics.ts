import type { LearningAssessment, Task } from "@repo/types";
import { formatMinutesCompact } from "@features/today";
import type { RecentActivityEntry } from "../types";

export interface OpenEstimateSummary {
  openCount: number;
  estimatedCount: number;
  totalMinutes: number;
  formattedTotal: string | null;
  coverageLabel: string;
}

/**
 * Summarizes planned task estimates without fabricating 0m for unestimated work
 * and without ever subtracting computer activity.
 */
export function summarizeOpenEstimates(tasks: readonly Task[]): OpenEstimateSummary {
  const openCount = tasks.length;
  let estimatedCount = 0;
  let totalMinutes = 0;

  for (const task of tasks) {
    if (
      typeof task.plannedDurationMinutes === "number" &&
      Number.isFinite(task.plannedDurationMinutes) &&
      task.plannedDurationMinutes > 0
    ) {
      estimatedCount += 1;
      totalMinutes += task.plannedDurationMinutes;
    }
  }

  return {
    openCount,
    estimatedCount,
    totalMinutes,
    formattedTotal: estimatedCount > 0 ? formatMinutesCompact(totalMinutes) : null,
    coverageLabel: `${estimatedCount} of ${openCount} estimated`,
  };
}

/**
 * Counts individual unanswered review questions inside due assessments.
 * Never substitutes assessment count for question count.
 */
export function countDueReviewQuestions(
  assessments: readonly LearningAssessment[] | undefined,
  nowMs: number = Date.now(),
): number {
  if (!assessments || assessments.length === 0) return 0;

  let dueQuestions = 0;
  for (const assessment of assessments) {
    if (assessment.completedAt) continue;
    const scheduledMs = Date.parse(assessment.scheduledAt);
    if (!Number.isFinite(scheduledMs) || scheduledMs > nowMs) continue;

    for (const q of assessment.questions ?? []) {
      const answered =
        Boolean(q.answeredAt) ||
        q.evaluationMode != null ||
        (q.answer != null && q.answer.trim().length > 0) ||
        q.score != null ||
        Boolean(q.skipped);
      if (!answered) {
        dueQuestions += 1;
      }
    }
  }
  return dueQuestions;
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

export function redactRecentContext(label: string | null | undefined, domain: string | null): string {
  const trimmed = (label ?? "").trim();
  if (trimmed && SENSITIVE_TITLE_PATTERNS.some((p) => p.test(trimmed))) {
    return domain ? `${domain} (title hidden)` : "Private window/title hidden";
  }
  if (trimmed) return trimmed;
  if (domain && domain.trim()) return domain.trim();
  return "Recorded activity";
}

export function formatClockHHMM(iso: string | null | undefined, timezone: string): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: timezone,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date);
  }
}

export function formatProductiveHeadingDate(targetDate: string, compact = false): string {
  const parsed = new Date(`${targetDate}T12:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return targetDate;
  const weekday = new Intl.DateTimeFormat("en-GB", {
    weekday: compact ? "short" : "long",
    timeZone: "UTC",
  }).format(parsed);
  const day = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    timeZone: "UTC",
  }).format(parsed);
  const month = new Intl.DateTimeFormat("en-GB", {
    month: compact ? "short" : "long",
    timeZone: "UTC",
  }).format(parsed);
  return `${weekday}, ${day} ${month}`;
}

/**
 * Formats observed active computer seconds cleanly for UI summary.
 * Returns null when activity has not been fetched / is unavailable (never coerces error to 0m).
 */
export function formatObservedActiveTime(activeSeconds: number | null | undefined): string | null {
  if (activeSeconds == null || !Number.isFinite(activeSeconds) || activeSeconds < 0) return null;
  const totalMinutes = Math.round(activeSeconds / 60);
  return formatMinutesCompact(totalMinutes);
}

export function resolveActivityDotColor(entry: Pick<RecentActivityEntry, "source" | "category">): string {
  const cat = entry.category.toLowerCase();
  if (cat.includes("learn") || cat.includes("docs") || cat.includes("study") || cat.includes("research")) {
    return "bg-[var(--color-truth-retention)]";
  }
  if (cat.includes("work") || cat.includes("code") || cat.includes("dev") || cat.includes("notes")) {
    return "bg-[var(--color-truth-intention)]";
  }
  if (entry.source === "desktop") {
    return "bg-[var(--color-truth-observation)]";
  }
  return "bg-[var(--accent-default)]";
}
