import { apiFetch } from "@shared/api/client";
import type {
  ActivitySummary,
  LearningAssessment,
  RecentActivityProjection,
} from "../types";

export interface ActivitySummaryParams {
  from?: string;
  to?: string;
  date?: string;
  timezone?: string;
  boundary?: string;
}

/**
 * Fetches observed activity summary. When explicit productive-day ISO instants
 * (`from` and `to`) are provided, sends validated interval bounds directly.
 */
export function getActivitySummary(params?: ActivitySummaryParams): Promise<ActivitySummary> {
  const qs = new URLSearchParams();
  if (params?.from && params?.to) {
    qs.set("from", params.from);
    qs.set("to", params.to);
  } else {
    if (params?.date) qs.set("date", params.date);
    if (params?.timezone) qs.set("timezone", params.timezone);
    if (params?.boundary) qs.set("boundary", params.boundary);
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<ActivitySummary>(`/api/activity/summary${suffix}`);
}

export function getRecentActivity(limit = 3): Promise<RecentActivityProjection> {
  const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 10);
  return apiFetch<RecentActivityProjection>(`/api/activity/recent?limit=${safeLimit}`);
}

export function getLearningAssessments(): Promise<LearningAssessment[]> {
  return apiFetch<LearningAssessment[]>("/api/learning/assessments");
}
