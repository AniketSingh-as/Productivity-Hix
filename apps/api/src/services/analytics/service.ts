import {
  deriveSessions,
  extractCheckInFeatures,
  extractDayFeatures,
  extractSessionFeatures,
  productivityPatterns,
  summarizeActivity,
  type DayFeatures,
  type DayTaskInput,
} from "@repo/analytics";
import { resolveProductiveDay, type CheckIn } from "@repo/types";
import { getDb } from "../../lib/prisma";
import {
  activityInRange,
  productiveDayRange,
  resolveUserDaySchedule,
} from "../activity/service";

export interface DailyAnalyticsResult {
  date: string;
  features: DayFeatures;
  // Backward compatibility fields for legacy UI consumers:
  activity: ReturnType<typeof summarizeActivity>;
  taskCompletionRate: number;
  checkIns: number;
  patterns: ReturnType<typeof productivityPatterns>;
}

export async function dailyAnalytics(
  userId: string,
  date?: string,
  timezone?: string,
  boundary?: string,
): Promise<DailyAnalyticsResult> {
  const schedule = await resolveUserDaySchedule(userId, timezone, boundary);
  const range = productiveDayRange(date, schedule.timezone, schedule.boundary);
  const targetDate = resolveProductiveDay(date ?? new Date(), {
    timezone: schedule.timezone,
    boundary: schedule.boundary,
  });

  const [events, tasks, checkInRecords] = await Promise.all([
    activityInRange(userId, range.from, range.to),
    getDb().task.findMany({
      where: {
        userId,
        createdAt: { lt: range.to },
        status: { not: "cancelled" },
      },
    }),
    getDb().checkIn.findMany({
      where: { userId, createdAt: { gte: range.from, lt: range.to } },
    }),
  ]);

  const activity = summarizeActivity(events);

  // Canonical Phase 2 feature extraction pipeline
  const checkInModels: CheckIn[] = checkInRecords.map((c) => ({
    id: c.id,
    userId: c.userId,
    workSessionId: c.workSessionId ?? null,
    taskId: c.taskId ?? null,
    createdAt: c.createdAt.toISOString(),
    windowStart: c.windowStart?.toISOString() ?? null,
    windowEnd: c.windowEnd?.toISOString() ?? null,
    activityAssessment: c.activityAssessment ?? null,
    alignment: c.alignment ?? null,
    reasons: c.reasons ?? [],
    state: c.state ?? null,
    energy: c.energy ?? null,
    focus: c.focus ?? null,
    note: c.note ?? null,
    questionVersion: c.questionVersion ?? "v1",
    source: c.source ?? "extension_hourly",
    eventType: c.eventType as CheckIn["eventType"],
    provenance: c.provenance as CheckIn["provenance"],
    deeperAnswers: (c.deeperAnswers as Record<string, string>) ?? null,
    intent: c.intent ?? null,
    progress: c.progress ?? null,
    blocker: c.blocker ?? null,
    productive: c.productive ?? null,
    outcome: c.outcome ?? null,
  }));

  checkInModels.map((c) => extractCheckInFeatures(c, events));

  const sessions = deriveSessions(events);
  const sessionFeatures = sessions.map((s) => extractSessionFeatures(s, events));

  // Filter tasks cleanly to the active productive day scope + completion interval
  const relevantTasks = tasks.filter((t) => {
    const doneAtMs = t.completedAt ? t.completedAt.getTime() : null;
    const completedInWindow =
      t.status === "done" &&
      doneAtMs !== null &&
      doneAtMs >= range.from.getTime() &&
      doneAtMs < range.to.getTime();
    if (completedInWindow) return true;
    if (t.status === "done") return false;
    if (t.productiveDate) return t.productiveDate === targetDate;
    return t.createdAt.getTime() >= range.from.getTime() && t.createdAt.getTime() < range.to.getTime();
  });

  const taskInputs: DayTaskInput[] = relevantTasks.map((t) => ({
    status: t.status as DayTaskInput["status"],
    createdAt: t.createdAt.toISOString(),
    completedAt: t.completedAt ? t.completedAt.toISOString() : null,
  }));

  const dayFeatures = extractDayFeatures({
    date: targetDate,
    dayOptions: { timezone: schedule.timezone, boundary: schedule.boundary },
    completedWindow: { start: range.from, end: range.end },
    sessionFeatures,
    tasks: taskInputs,
    checkIns: checkInModels,
  });

  return {
    date: targetDate,
    features: dayFeatures,
    activity,
    taskCompletionRate: dayFeatures.taskCompletionRate,
    checkIns: dayFeatures.checkInCount,
    patterns: productivityPatterns(events),
  };
}
