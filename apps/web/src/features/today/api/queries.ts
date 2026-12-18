"use client";

import { keepPreviousData, queryOptions, useQuery } from "@tanstack/react-query";
import { resolveProductiveDay } from "@repo/types";
import { getTodayPlan, getTomorrowPlan, getPlan } from "./client";

export interface TodayPlanQueryOptions {
  timezone?: string;
  boundary?: string;
  enabled?: boolean;
}

export const planQueries = {
  all: () => ["plans"] as const,
  today: (date?: string, options?: TodayPlanQueryOptions) => {
    const timezone =
      options?.timezone ??
      (typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined);
    const boundary = options?.boundary;
    const localDate = date ?? resolveProductiveDay(new Date(), { timezone, boundary });
    return queryOptions({
      queryKey: boundary
        ? ([...planQueries.all(), "today", localDate, timezone ?? "default", boundary] as const)
        : ([...planQueries.all(), "today", localDate] as const),
      queryFn: () => getTodayPlan(localDate, { timezone, boundary }),
      enabled: options?.enabled ?? true,
      placeholderData: keepPreviousData,
      refetchOnWindowFocus: true,
      staleTime: 15_000,
    });
  },
  tomorrow: () => {
    const timezone =
      typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined;
    return queryOptions({
      queryKey: [...planQueries.all(), "tomorrow"] as const,
      queryFn: () => getTomorrowPlan({ timezone }),
      placeholderData: keepPreviousData,
      refetchOnWindowFocus: true,
      staleTime: 30_000,
    });
  },
  byDate: (date: string) =>
    queryOptions({
      queryKey: [...planQueries.all(), "by-date", date] as const,
      queryFn: () => getPlan(date),
      enabled: Boolean(date),
      staleTime: 30_000,
    }),
};

export function useTodayPlan(date?: string, options?: TodayPlanQueryOptions) {
  return useQuery(planQueries.today(date, options));
}

export function useTomorrowPlan() {
  return useQuery(planQueries.tomorrow());
}

export function usePlan(date: string) {
  return useQuery(planQueries.byDate(date));
}
