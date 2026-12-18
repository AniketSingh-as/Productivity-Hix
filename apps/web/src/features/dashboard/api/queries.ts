"use client";

import { keepPreviousData, queryOptions, useQuery } from "@tanstack/react-query";
import { isAuthError } from "@shared/api/client";
import {
  getActivitySummary,
  getLearningAssessments,
  getRecentActivity,
} from "./client";

export interface DashboardSummaryQueryParams {
  date: string;
  timezone: string;
  boundary: string;
  from: string;
  to: string;
  enabled?: boolean;
}

export const dashboardQueries = {
  all: () => ["dashboard"] as const,
  activitySummary: (params: DashboardSummaryQueryParams) =>
    queryOptions({
      queryKey: [
        "activity",
        "summary",
        "productive-day",
        params.date,
        params.timezone,
        params.boundary,
      ] as const,
      queryFn: () =>
        getActivitySummary({
          from: params.from,
          to: params.to,
          date: params.date,
          timezone: params.timezone,
          boundary: params.boundary,
        }),
      enabled: params.enabled ?? true,
      placeholderData: keepPreviousData,
      staleTime: 10_000,
      refetchInterval: (query) => (isAuthError(query.state.error) ? false : 15_000),
    }),
  recentActivity: (limit = 3, enabled = true) =>
    queryOptions({
      queryKey: ["activity", "recent", limit] as const,
      queryFn: () => getRecentActivity(limit),
      enabled,
      placeholderData: keepPreviousData,
      staleTime: 10_000,
      refetchInterval: (query) => (isAuthError(query.state.error) ? false : 15_000),
    }),
  learningAssessments: (enabled = true) =>
    queryOptions({
      queryKey: ["learning", "assessments"] as const,
      queryFn: getLearningAssessments,
      enabled,
      placeholderData: keepPreviousData,
      staleTime: 30_000,
    }),
};

export function useDashboardActivitySummary(params: DashboardSummaryQueryParams) {
  return useQuery(dashboardQueries.activitySummary(params));
}

export function useActivitySummary(timezone?: string) {
  return useQuery({
    queryKey: ["activity", "summary", "today", timezone ?? "default"] as const,
    queryFn: () => getActivitySummary({ timezone }),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
    refetchInterval: (query) => (isAuthError(query.state.error) ? false : 15_000),
  });
}

export function useRecentActivity(limit = 3, enabled = true) {
  return useQuery(dashboardQueries.recentActivity(limit, enabled));
}

export function useLearningAssessments(enabled = true) {
  return useQuery(dashboardQueries.learningAssessments(enabled));
}
