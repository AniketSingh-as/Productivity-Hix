import { apiFetch, jsonBody } from "@shared/api/client";
import type {
  WorkSession,
  CreateSessionInput,
  UpdateSessionInput,
  CheckIn,
  CheckInAmendment,
  CreateCheckInInput,
  AmendCheckInInput,
  SessionListFilters,
  SessionObservedSummary,
  PromptEvent,
  DeliverPromptEventInput,
  ResolvePromptEventInput,
} from "../types";

export function getSessions(filters?: SessionListFilters) {
  const params = new URLSearchParams();
  if (filters?.from) params.set("from", filters.from);
  if (filters?.to) params.set("to", filters.to);
  if (filters?.taskId) params.set("taskId", filters.taskId);
  if (filters?.linked === "linked" || filters?.linked === "independent") {
    params.set("linked", filters.linked);
  }
  if (filters?.search) params.set("search", filters.search);
  if (filters?.limit) params.set("limit", String(filters.limit));
  const query = params.toString() ? `?${params.toString()}` : "";
  return apiFetch<WorkSession[]>(`/api/sessions${query}`);
}

export function getActiveSession() {
  return apiFetch<WorkSession | null>("/api/sessions/active");
}

export function getSessionsObserved(ids: string[]) {
  if (ids.length === 0) return Promise.resolve<Record<string, SessionObservedSummary>>({});
  const params = new URLSearchParams({ ids: ids.join(",") });
  return apiFetch<Record<string, SessionObservedSummary>>(
    `/api/sessions/observed?${params.toString()}`
  );
}

/**
 * Fetches observed summaries in bounded batches of 50 (matching
 * `sessionObservedQuerySchema` server validation) so large history views
 * never silently drop observations beyond 50 rows or fan out per row.
 */
export async function getSessionsObservedBatched(
  ids: string[],
): Promise<Record<string, SessionObservedSummary>> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (unique.length === 0) return {};
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 50) {
    chunks.push(unique.slice(i, i + 50));
  }
  const results = await Promise.all(chunks.map((chunk) => getSessionsObserved(chunk)));
  return Object.assign({}, ...results) as Record<string, SessionObservedSummary>;
}

function notifyExtensionSessionUpdate(action: "start" | "pause" | "resume" | "end", session?: WorkSession | null) {
  if (typeof window !== "undefined") {
    try {
      window.postMessage({ type: "PRODUCTIVEHIX_SESSION_UPDATE", action, session }, "*");
    } catch {}
  }
}

export async function createSession(input: CreateSessionInput) {
  const session = await apiFetch<WorkSession>("/api/sessions", jsonBody(input));
  notifyExtensionSessionUpdate("start", session);
  return session;
}

export async function pauseSession(id: string) {
  const session = await apiFetch<WorkSession>(`/api/sessions/${id}/pause`, {
    method: "POST",
  });
  notifyExtensionSessionUpdate("pause", session);
  return session;
}

export async function resumeSession(id: string) {
  const session = await apiFetch<WorkSession>(`/api/sessions/${id}/resume`, {
    method: "POST",
  });
  notifyExtensionSessionUpdate("resume", session);
  return session;
}

export async function updateSession(id: string, input: UpdateSessionInput) {
  const session = await apiFetch<WorkSession>(`/api/sessions/${id}`, {
    ...jsonBody(input),
    method: "PATCH",
  });
  if (input.endedAt) {
    notifyExtensionSessionUpdate("end", session);
  }
  return session;
}

export function finishSession(id: string, notes?: string | null) {
  return updateSession(id, {
    endedAt: new Date().toISOString(),
    ...(notes !== undefined ? { notes } : {}),
  });
}

export async function deleteSession(id: string) {
  const res = await apiFetch<{ success: boolean }>(`/api/sessions/${id}`, {
    method: "DELETE",
  });
  notifyExtensionSessionUpdate("end", null);
  return res;
}

export function getCheckIns() {
  return apiFetch<CheckIn[]>("/api/check-ins");
}

export function createCheckIn(input: CreateCheckInInput) {
  return apiFetch<CheckIn>("/api/check-ins", jsonBody(input));
}

/**
 * Records that a reflection prompt was delivered (rule 6 + DR-5). Delivery
 * is a lifecycle row, not a check-in — a skipped prompt counts against the
 * denominator without inventing an empty reflection.
 */
export function deliverPromptEvent(input: DeliverPromptEventInput) {
  return apiFetch<PromptEvent>("/api/check-ins/prompt-events", jsonBody(input));
}

/** Closes a delivered prompt with the user's one-tap resolution (skip). */
export function resolvePromptEvent(id: string, input: ResolvePromptEventInput) {
  return apiFetch<PromptEvent>(`/api/check-ins/prompt-events/${id}/resolve`, jsonBody(input));
}

export function amendCheckIn(id: string, input: AmendCheckInInput) {
  return apiFetch<CheckIn>(`/api/check-ins/${id}`, {
    ...jsonBody(input),
    method: "PATCH",
  });
}

export function getCheckInAmendments(id: string) {
  return apiFetch<CheckInAmendment[]>(`/api/check-ins/${id}/amendments`);
}
