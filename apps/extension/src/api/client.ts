import type {
  ActivitySummary,
  CheckIn,
  CheckInPatternCandidate,
  DailyGoal,
  DayPlanResponse,
  GoalOutcome,
  LearningAssessment,
  LearningEvaluationMode,
  LearningSelfRating,
  PromptEvent,
  PromptEventType,
  Task,
  UserPreferences,
  WorkSession,
} from "@repo/types";
import type { BatchIngestionResult, TelemetryBatch } from "@repo/telemetry";
import {
  type CheckInCreateInput,
  type DailyPlanUpsertInput,
  type UserPreferencesUpdateInput,
  normalizeTimezone,
} from "@repo/validation";
import { getSettings } from "../storage/settings";

export class ExtensionApiError extends Error {
  status: number;
  details?: Record<string, unknown>;
  constructor(message: string, status: number, details?: Record<string, unknown>) {
    super(message);
    this.name = "ExtensionApiError";
    this.status = status;
    this.details = details;
  }
}

export class ExtensionApiClient {
  async request<T>(path: string, init?: RequestInit): Promise<T> {
    const settings = await getSettings();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (settings.deviceToken) {
      headers["x-device-token"] = settings.deviceToken;
      headers.Authorization = `Bearer ${settings.deviceToken}`;
    }
    if (settings.userId) {
      headers["x-user-id"] = settings.userId;
    }

    const response = await fetch(`${settings.apiUrl.replace(/\/$/, "")}${path}`, {
      ...init,
      headers: { ...headers, ...init?.headers },
      body:
        init?.body && typeof init.body === "object" && !(init.body instanceof FormData)
          ? JSON.stringify(init.body)
          : init?.body,
    });

    if (!response.ok) {
      const errorBody = await response.json().catch(() => null);
      throw new ExtensionApiError(
        errorBody?.error ?? `API request failed (${response.status})`,
        response.status,
        errorBody && typeof errorBody === "object"
          ? (errorBody as Record<string, unknown>)
          : undefined,
      );
    }
    return response.json() as Promise<T>;
  }

  getUserPreferences() {
    return this.request<UserPreferences>("/api/user/preferences");
  }

  updateUserPreferences(data: UserPreferencesUpdateInput) {
    return this.request<UserPreferences>("/api/user/preferences", {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  getTasks() {
    return this.request<Task[]>("/api/tasks");
  }

  getSessions() {
    return this.request<WorkSession[]>("/api/sessions");
  }

  getSessionsStartedAt(startedAt: string) {
    const query = new URLSearchParams({ from: startedAt, to: startedAt, limit: "50" });
    return this.request<WorkSession[]>(`/api/sessions?${query}`, {
      signal: AbortSignal.timeout(8000),
    });
  }

  getAssessments() {
    return this.request<LearningAssessment[]>("/api/learning/assessments");
  }

  getTodaySummary(params?: {
    timezone?: string;
    boundary?: string;
    from?: string;
    to?: string;
  } | string) {
    const qs = new URLSearchParams();
    if (typeof params === "string") {
      const tz = normalizeTimezone(params);
      if (tz) qs.set("timezone", tz);
    } else if (params) {
      if (params.from && params.to) {
        qs.set("from", params.from);
        qs.set("to", params.to);
      } else {
        const tz = normalizeTimezone(params.timezone);
        if (tz) qs.set("timezone", tz);
        if (params.boundary) qs.set("boundary", params.boundary);
      }
    } else {
      const rawTz =
        typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined;
      const tz = normalizeTimezone(rawTz);
      if (tz) qs.set("timezone", tz);
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request<ActivitySummary>(`/api/activity/summary${suffix}`);
  }

  getCheckIns() {
    return this.request<CheckIn[]>("/api/check-ins");
  }

  getCheckInPatterns() {
    return this.request<CheckInPatternCandidate[]>("/api/check-ins/patterns");
  }

  deliverPromptEvent(input: { type: PromptEventType; refId?: string | null }) {
    return this.request<PromptEvent>("/api/check-ins/prompt-events", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  resolvePromptEvent(id: string, input: { resolution: "ANSWERED" | "SKIPPED" }) {
    return this.request<PromptEvent>(`/api/check-ins/prompt-events/${id}/resolve`, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  getTodayPlan(date?: string, options?: string | { timezone?: string; boundary?: string }) {
    const params = new URLSearchParams();
    if (date) params.set("date", date);
    if (typeof options === "string") {
      const tz = normalizeTimezone(options);
      if (tz) params.set("timezone", tz);
    } else if (options) {
      const tz = normalizeTimezone(options.timezone);
      if (tz) params.set("timezone", tz);
      if (options.boundary) params.set("boundary", options.boundary);
    }
    const query = params.toString() ? `?${params.toString()}` : "";
    return this.request<DayPlanResponse>(`/api/plans/today${query}`);
  }

  getTomorrowPlan(options?: string | { timezone?: string; boundary?: string }) {
    const params = new URLSearchParams();
    if (typeof options === "string") {
      const tz = normalizeTimezone(options);
      if (tz) params.set("timezone", tz);
    } else if (options) {
      const tz = normalizeTimezone(options.timezone);
      if (tz) params.set("timezone", tz);
      if (options.boundary) params.set("boundary", options.boundary);
    }
    const query = params.toString() ? `?${params.toString()}` : "";
    return this.request<DayPlanResponse>(`/api/plans/tomorrow${query}`);
  }

  getPlan(date: string) {
    return this.request<DayPlanResponse>(`/api/plans/${date}`);
  }

  savePlan(data: DailyPlanUpsertInput) {
    return this.request<DayPlanResponse>("/api/plans", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  updateGoalOutcome(goalId: string, outcome: GoalOutcome | null) {
    return this.request<DailyGoal>(`/api/plans/goals/${goalId}/outcome`, {
      method: "PATCH",
      body: JSON.stringify({ outcome }),
    });
  }

  deleteGoal(goalId: string) {
    return this.request<{ success: boolean }>(`/api/plans/goals/${goalId}`, {
      method: "DELETE",
    });
  }

  createTask(data: {
    title: string;
    plannedDurationMinutes?: number | null;
    priority?: Task["priority"];
    goalId?: string | null;
    productiveDate?: string | null;
  }) {
    return this.request<Task>("/api/tasks", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  updateTask(
    id: string,
    data: {
      status?: Task["status"];
      title?: string;
      priority?: Task["priority"];
      goalId?: string | null;
      productiveDate?: string | null;
    },
  ) {
    return this.request<Task>(`/api/tasks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  startSession(
    taskId?: string | null,
    durationMinutes?: number | null,
    notes?: string | null,
  ) {
    const trimmedNotes = notes?.trim() || null;
    return this.request<WorkSession>("/api/sessions", {
      method: "POST",
      body: JSON.stringify({
        taskId: taskId ?? null,
        targetDurationMinutes:
          typeof durationMinutes === "number" && durationMinutes > 0
            ? durationMinutes
            : null,
        source: "extension_focus",
        notes: trimmedNotes,
      }),
    });
  }

  getActiveSession() {
    return this.request<WorkSession | null>("/api/sessions/active", {
      signal: AbortSignal.timeout(8000),
    });
  }

  pauseSession(id: string) {
    return this.request<WorkSession>(`/api/sessions/${id}/pause`, {
      method: "POST",
    });
  }

  resumeSession(id: string) {
    return this.request<WorkSession>(`/api/sessions/${id}/resume`, {
      method: "POST",
    });
  }

  finishSession(id: string) {
    return this.request<WorkSession>(`/api/sessions/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ endedAt: new Date().toISOString() }),
    });
  }

  deleteSession(id: string) {
    return this.request<{ success: boolean }>(`/api/sessions/${id}`, {
      method: "DELETE",
    });
  }

  submitLearningAnswer(input: {
    questionId: string;
    answer?: string | null;
    score?: number | null;
    evaluationMode?: LearningEvaluationMode;
    selfRating?: LearningSelfRating | null;
    skipped?: boolean;
  }) {
    return this.request("/api/learning/answers", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async exportData(): Promise<unknown> {
    return this.request("/api/export");
  }

  uploadBatch(batch: TelemetryBatch) {
    return this.request<BatchIngestionResult>("/api/telemetry/batch", {
      method: "POST",
      body: JSON.stringify(batch),
    });
  }

  async isReachable() {
    const settings = await getSettings();
    try {
      const response = await fetch(`${settings.apiUrl.replace(/\/$/, "")}/api/health`);
      return response.ok;
    } catch {
      return false;
    }
  }
}

export const apiClient = new ExtensionApiClient();

export type ExtensionStatus = {
  installationId: string;
  authenticated: boolean;
  webUrl: string;
  apiUrl: string;
  deviceToken?: string;
  trackingPaused: boolean;
  eventsCreated: number;
  eventsQueued: number;
  eventsUploaded: number;
  lastEvent?: {
    domain: string;
    pageTitle: string;
    timestamp: string;
    eventId: string;
    durationMs?: number;
  } | null;
  lastUpload?: {
    timestamp: string;
    count: number;
    status: number;
  } | null;
  lastAttempt?: {
    timestamp: string;
    status: number | null;
    error: string | null;
  } | null;
  lastError?: {
    timestamp: string;
    code: string;
    message: string;
  } | null;
  queueSize: number;
  apiReachable: boolean;
  desktop: {
    connected: boolean;
    paired: boolean;
    version?: string;
    activityWatchRunning?: boolean;
  };
  currentActivity: { domain: string; pageTitle: string; durationMs: number } | null;
  scheduler?: {
    lastCompletedCheckIn: string | null;
    lastNotificationSentAt: string | null;
    lastNotificationClickedAt: string | null;
    lastCheckInOpenedAt: string | null;
    lastEligibleActivityAt: string | null;
    checkInCooldownUntil: string | null;
    checkInsPaused: boolean;
    activeSecondsInWindow: number;
    notificationsSentCount: number;
    checkInsCompletedCount: number;
    dominantDomain: string | null;
    devMode: boolean;
    devIntervalSeconds: number;
    customIntervalSeconds?: number;
    nextTriggerAt?: number | null;
    remainingSecondsUntilTrigger?: number;
    quietHoursEnabled: boolean;
    quietHoursStart: string;
    quietHoursEnd: string;
    timezone?: string | null;
    afterFocusReflection: boolean;
    suppressCheckInsDuringFocus?: boolean;
    eligibility?: {
      eligible: boolean;
      reason: string;
      nextCheckInMs?: number;
      remainingSeconds?: number;
    };
    pendingCheckIns?: number;
  };
};

export function getExtensionStatus() {
  return chrome.runtime.sendMessage({ type: "get-status" }) as Promise<ExtensionStatus>;
}

export function setTrackingPaused(trackingPaused: boolean) {
  return chrome.runtime.sendMessage({
    type: "set-tracking",
    trackingPaused,
  }) as Promise<ExtensionStatus>;
}

export function triggerSync() {
  return chrome.runtime.sendMessage({ type: "trigger-sync" }) as Promise<ExtensionStatus>;
}

export function triggerAuth() {
  return chrome.runtime.sendMessage({ type: "trigger-auth" }) as Promise<ExtensionStatus>;
}

export function triggerCheckInNotification() {
  return chrome.runtime.sendMessage({
    type: "trigger-checkin-notification",
  }) as Promise<{
    sent: boolean;
    state: unknown;
  }>;
}

export function resetSchedulerTimer(seconds?: number) {
  return chrome.runtime.sendMessage({
    type: "reset-scheduler-timer",
    seconds,
  }) as Promise<{
    success: boolean;
    state: unknown;
  }>;
}

export function updateSchedulerConfig(config: {
  devMode?: boolean;
  devIntervalSeconds?: number;
  customIntervalSeconds?: number;
  periodicRemindersEnabled?: boolean;
  checkInsPaused?: boolean;
  quietHoursEnabled?: boolean;
  quietHoursStart?: string;
  quietHoursEnd?: string;
  timezone?: string | null;
  afterFocusReflection?: boolean;
  suppressCheckInsDuringFocus?: boolean;
  resetCooldown?: boolean;
}) {
  return chrome.runtime.sendMessage({
    type: "update-scheduler-config",
    config,
  }) as Promise<{
    success: boolean;
    state: unknown;
  }>;
}

export function submitCheckIn(payload: CheckInCreateInput) {
  return chrome.runtime.sendMessage({
    type: "submit-checkin",
    payload,
  }) as Promise<{
    success: boolean;
    queuedOffline: boolean;
    checkIn?: CheckIn;
    error?: string;
  }>;
}

export function getReflectionPrompt() {
  return chrome.runtime.sendMessage({
    type: "get-reflection-prompt",
  }) as Promise<{
    windowStart: string | null;
    windowEnd: string | null;
    promptEventId: string | null;
  }>;
}

export function getInactivityGapPrompt() {
  return chrome.runtime.sendMessage({
    type: "get-inactivity-gap",
  }) as Promise<{
    gapStart: string | null;
    gapEnd: string | null;
    durationMinutes: number | null;
  }>;
}

export async function deliverPromptEvent(input: {
  type: PromptEventType;
  refId?: string | null;
}) {
  try {
    return await apiClient.deliverPromptEvent(input);
  } catch {
    return null;
  }
}

export async function skipPromptEvent() {
  try {
    await chrome.runtime.sendMessage({ type: "skip-reflection-prompt" });
    return true;
  } catch {
    return false;
  }
}

export function getFocusGuardConfig() {
  return chrome.runtime.sendMessage({
    type: "get-focus-guard-config",
  }) as Promise<{
    enabled: boolean;
    limit: number;
  }>;
}

export function updateFocusGuardConfig(config: { enabled?: boolean; limit?: number }) {
  return chrome.runtime.sendMessage({
    type: "update-focus-guard-config",
    config,
  }) as Promise<{
    success: boolean;
    config: { enabled: boolean; limit: number };
  }>;
}
