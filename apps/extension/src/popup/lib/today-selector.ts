import {
  formatProductiveDateLabel,
  resolveEffectiveTimezone,
  resolveProductiveDay,
  resolveProductiveDayInterval,
  type ActivitySummary,
  type DayPlanResponse,
  type LearningAssessment,
  type LearningQuestion,
  type ProductiveDayInterval,
  type ProductiveDayOptions,
  type Task,
  type UserPreferences,
  type WorkSession,
} from "@repo/types";
import type { ExtensionStatus } from "../../api/client";
import { getDefaultWebOrigin, validateOriginUrl } from "../../lib/env";

export type Tab = "today" | "focus" | "review" | "more";
export type ThemeMode = "light" | "dark" | "system";

export interface FocusDebriefContext {
  workSessionId: string;
  taskId: string | null;
  startedAt: string;
  endedAt: string;
}

export interface ExtensionTodayContext {
  targetDate: string;
  timezone: string;
  boundary: string;
  dayOptions: ProductiveDayOptions;
  interval: ProductiveDayInterval;
  dateLabel: string;
}

export interface ExtensionTodaySelection {
  leadTask: Task | null;
  secondaryTasks: Task[];
  allEligibleTasks: Task[];
  completedTodayCount: number;
}

export interface DueRecallItem {
  assessment: LearningAssessment;
  question: LearningQuestion;
  questionIndex: number;
}

export interface DueRecallSelection {
  dueCount: number;
  dueAssessmentsCount: number;
  nextItem: DueRecallItem | null;
  items: DueRecallItem[];
}

const PRIORITY_WEIGHT: Record<Task["priority"], number> = {
  high: 3,
  medium: 2,
  low: 1,
  none: 0,
};

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function getDueDateKey(
  dueAt: string | null | undefined,
  dayOptions: ProductiveDayOptions,
): string | null {
  if (!dueAt) return null;
  const parsed = Date.parse(dueAt);
  if (!Number.isFinite(parsed)) return null;
  return resolveProductiveDay(parsed, dayOptions);
}

/**
 * Resolves the popup's productive-day context identically to web Home and Today.
 */
export function resolveExtensionTodayContext(
  preferences?: Pick<UserPreferences, "timezone" | "dayBoundary"> | null,
  nowMs: number = Date.now(),
): ExtensionTodayContext {
  const timezone = resolveEffectiveTimezone(preferences?.timezone);
  const boundary = preferences?.dayBoundary?.trim() || "00:00";
  const dayOptions: ProductiveDayOptions = { timezone, boundary };
  const targetDate = resolveProductiveDay(nowMs, dayOptions);
  const interval = resolveProductiveDayInterval(targetDate, dayOptions);
  return {
    targetDate,
    timezone,
    boundary,
    dayOptions,
    interval,
    dateLabel: formatProductiveDateLabel(targetDate),
  };
}

/**
 * Selects eligible Today tasks and applies Home's deterministic ranking:
 * active session -> in_progress -> explicit plan order -> priority -> due -> created -> id.
 * Future-dated tasks cannot jump ahead solely because of priority.
 */
export function selectExtensionTodayTasks(input: {
  tasks?: Task[] | null;
  todayPlan?: DayPlanResponse | null;
  activeSession?: WorkSession | null;
  context: ExtensionTodayContext;
}): ExtensionTodaySelection {
  const allTasks = input.tasks ?? [];
  const { targetDate, dayOptions } = input.context;
  const todayGoals = input.todayPlan?.goals ?? [];
  const todayGoalIds = new Set(todayGoals.map((goal) => goal.id));
  const goalOrderMap = new Map(todayGoals.map((goal, idx) => [goal.id, idx]));

  const completedTodayCount = allTasks.filter((task) => {
    if (task.status !== "done" || !task.completedAt) return false;
    const completedMs = Date.parse(task.completedAt);
    if (!Number.isFinite(completedMs)) return false;
    return resolveProductiveDay(completedMs, dayOptions) === targetDate;
  }).length;

  const eligible = allTasks.filter((task) => {
    if (task.status === "done" || task.status === "cancelled") return false;
    if (input.activeSession?.taskId === task.id || task.hasActiveSession) return true;

    const dueKey = getDueDateKey(task.dueAt, dayOptions);
    if (dueKey !== null && dueKey === targetDate) return true;
    if (task.productiveDate != null && task.productiveDate > targetDate) return false;
    if (task.goalId && todayGoalIds.has(task.goalId)) return true;
    if (task.productiveDate === targetDate) return true;
    return false;
  });

  const sorted = [...eligible].sort((a, b) => {
    const aHasSession = input.activeSession?.taskId === a.id || Boolean(a.hasActiveSession) ? 1 : 0;
    const bHasSession = input.activeSession?.taskId === b.id || Boolean(b.hasActiveSession) ? 1 : 0;
    if (aHasSession !== bHasSession) return bHasSession - aHasSession;

    const aInProgress = a.status === "in_progress" ? 1 : 0;
    const bInProgress = b.status === "in_progress" ? 1 : 0;
    if (aInProgress !== bInProgress) return bInProgress - aInProgress;

    const aGoalIndex =
      a.goalId && todayGoalIds.has(a.goalId)
        ? (goalOrderMap.get(a.goalId) ?? Number.MAX_SAFE_INTEGER)
        : Number.MAX_SAFE_INTEGER;
    const bGoalIndex =
      b.goalId && todayGoalIds.has(b.goalId)
        ? (goalOrderMap.get(b.goalId) ?? Number.MAX_SAFE_INTEGER)
        : Number.MAX_SAFE_INTEGER;
    if (aGoalIndex !== bGoalIndex) return aGoalIndex - bGoalIndex;

    const pDiff =
      (PRIORITY_WEIGHT[b.priority || "none"] || 0) -
      (PRIORITY_WEIGHT[a.priority || "none"] || 0);
    if (pDiff !== 0) return pDiff;

    const aDue = a.dueAt ? Date.parse(a.dueAt) : Number.POSITIVE_INFINITY;
    const bDue = b.dueAt ? Date.parse(b.dueAt) : Number.POSITIVE_INFINITY;
    const aDueSafe = Number.isNaN(aDue) ? Number.POSITIVE_INFINITY : aDue;
    const bDueSafe = Number.isNaN(bDue) ? Number.POSITIVE_INFINITY : bDue;
    if (aDueSafe !== bDueSafe) return aDueSafe - bDueSafe;

    const aCreated = Date.parse(a.createdAt || "") || 0;
    const bCreated = Date.parse(b.createdAt || "") || 0;
    if (aCreated !== bCreated) return aCreated - bCreated;

    return compareIds(a.id, b.id);
  });

  return {
    leadTask: sorted[0] ?? null,
    secondaryTasks: sorted.slice(1, 3),
    allEligibleTasks: sorted,
    completedTodayCount,
  };
}

/**
 * Selects open tasks across the workspace for manual focus attribution, keeping
 * Today's queue first while allowing explicit continuation of other open tasks.
 */
export function selectFocusPickerTasks(input: {
  tasks?: Task[] | null;
  todayTasks: Task[];
}): Task[] {
  const openTasks = (input.tasks ?? []).filter(
    (task) => task.status !== "done" && task.status !== "cancelled",
  );
  const todayIds = new Set(input.todayTasks.map((task) => task.id));
  const otherOpen = openTasks
    .filter((task) => !todayIds.has(task.id))
    .sort((a, b) => {
      const pDiff =
        (PRIORITY_WEIGHT[b.priority || "none"] || 0) -
        (PRIORITY_WEIGHT[a.priority || "none"] || 0);
      if (pDiff !== 0) return pDiff;
      return compareIds(a.id, b.id);
    });
  return [...input.todayTasks, ...otherOpen];
}

/**
 * `ActivitySummary.activeTime` from `/api/activity/summary` is already in seconds.
 */
export function getObservedSecondsFromSummary(summary?: ActivitySummary | null): number {
  const raw = summary?.activeTime ?? 0;
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return Math.round(raw);
}

function isQuestionDueUnanswered(question: LearningQuestion): boolean {
  if (question.skipped) return false;
  if (question.evaluationMode != null) return false;
  if (question.score != null) return false;
  if (question.selfRating != null) return false;
  if (question.answeredAt != null) return false;
  if (question.answer != null && question.answer.trim() !== "") return false;
  return true;
}

/**
 * Counts due questions individually and selects the next unanswered question
 * ordered deterministically by assessment scheduledAt ascending, assessment ID,
 * question index, and question ID.
 */
export function selectDueRecallQueue(
  assessments?: LearningAssessment[] | null,
  nowMs: number = Date.now(),
): DueRecallSelection {
  const dueAssessments = (assessments ?? [])
    .filter((assessment) => {
      if (assessment.completedAt) return false;
      const schedMs = Date.parse(assessment.scheduledAt);
      if (!Number.isFinite(schedMs)) return false;
      return schedMs <= nowMs;
    })
    .sort((a, b) => {
      const diff = Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt);
      if (diff !== 0) return diff;
      return compareIds(a.id, b.id);
    });

  const items: DueRecallItem[] = [];
  let dueAssessmentsCount = 0;

  for (const assessment of dueAssessments) {
    const unanswered = assessment.questions
      .map((question, questionIndex) => ({ assessment, question, questionIndex }))
      .filter((entry) => isQuestionDueUnanswered(entry.question))
      .sort((a, b) => {
        if (a.questionIndex !== b.questionIndex) return a.questionIndex - b.questionIndex;
        return compareIds(a.question.id, b.question.id);
      });

    if (unanswered.length > 0) {
      dueAssessmentsCount += 1;
      items.push(...unanswered);
    }
  }

  return {
    dueCount: items.length,
    dueAssessmentsCount,
    nextItem: items[0] ?? null,
    items,
  };
}

/**
 * Reconciles active/paused session elapsed seconds against server timestamps.
 */
export function computeSessionElapsedSeconds(
  session: WorkSession | null | undefined,
  nowMs: number = Date.now(),
): number {
  if (!session) return 0;
  const accumulated = Math.max(0, Math.floor(session.durationSeconds ?? 0));
  if (session.endedAt) {
    if (accumulated > 0) return accumulated;
    const startMs = Date.parse(session.startedAt);
    const endMs = Date.parse(session.endedAt);
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
      return Math.floor((endMs - startMs) / 1000);
    }
    return 0;
  }
  if (session.isPaused) {
    return accumulated;
  }
  const sliceAnchor = Date.parse(session.lastResumedAt ?? session.startedAt);
  if (!Number.isFinite(sliceAnchor)) return accumulated;
  const liveSlice = Math.max(0, Math.floor((nowMs - sliceAnchor) / 1000));
  return accumulated + liveSlice;
}

export function formatElapsedClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
  }
  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}

export function formatDurationCompact(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  if (safe === 0) return "0m";
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs === 0) return `${mins}m`;
  return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
}

export function resolveSafeWebUrl(
  baseOrigin: string | null | undefined,
  pathWithQuery: string = "/",
): string {
  const safeOrigin = validateOriginUrl(baseOrigin, getDefaultWebOrigin());
  const normalizedPath = pathWithQuery.startsWith("/") ? pathWithQuery : `/${pathWithQuery}`;
  return `${safeOrigin}${normalizedPath}`;
}

export function openWebDestination(
  baseOrigin: string | null | undefined,
  pathWithQuery: string = "/",
): void {
  const url = resolveSafeWebUrl(baseOrigin, pathWithQuery);
  try {
    if (typeof chrome !== "undefined" && chrome.tabs?.create) {
      void chrome.tabs.create({ url });
      return;
    }
  } catch {
    // Fallback below when running outside extension context
  }
  if (typeof window !== "undefined") {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

export function validateCustomFocusMinutes(raw: string | number): number | null {
  let parsed: number;
  if (typeof raw === "number") {
    parsed = raw;
  } else {
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    parsed = Number(trimmed);
  }
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) return null;
  if (parsed < 1 || parsed > 720) return null;
  return parsed;
}

/**
 * Formats an explicit allowlist of non-sensitive diagnostic fields.
 * Never includes tokens, installation/device IDs, user IDs, window titles, URLs, or stacks.
 */
export function buildRedactedDiagnosticsText(status?: ExtensionStatus | null): string {
  let version = "unknown";
  try {
    if (typeof chrome !== "undefined" && chrome.runtime?.getManifest) {
      version = chrome.runtime.getManifest().version;
    }
  } catch {
    // Ignored outside extension runtime
  }

  const lines = [
    "ProductiveHix Extension Diagnostics (Redacted)",
    `Version: ${version}`,
    `API reachable: ${status ? (status.apiReachable ? "Yes" : "No") : "Unknown"}`,
    `Account status: ${status ? (status.authenticated ? "Linked" : "Unpaired") : "Unknown"}`,
    `Browser recording: ${status ? (status.trackingPaused ? "Paused" : "Active") : "Unknown"}`,
    `Queued records: ${status?.eventsQueued ?? 0}`,
    `Last successful upload: ${status?.lastUpload?.timestamp ?? "None"}`,
    `Last upload attempt: ${status?.lastAttempt?.timestamp ?? "None"} (status: ${status?.lastAttempt?.status ?? "n/a"})`,
    `Last error code: ${status?.lastError?.code ?? "None"}`,
    `Desktop agent: ${status?.desktop?.connected ? (status.desktop.activityWatchRunning ? "Connected (AW active)" : "Connected (AW inactive)") : status?.desktop?.paired ? "Paired, offline" : "Not paired"}`,
  ];
  return lines.join("\n");
}
