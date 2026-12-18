"use client";

import { useEffect, useRef } from "react";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isAuthError } from "@shared/api/client";
import type {
  AtomicOverrideCorrectionInput,
  AttributionTaskLinkCreateInput,
  AttributionTaskLinkDeleteInput,
  GapExplanationCreateInput,
} from "@repo/validation";
import {
  createAtomicOverrideCorrection,
  explainTimelineGap,
  getSystemCatalog,
  getTimeline,
  linkBlockToTask,
  unlinkBlockFromTask,
  updateCatalogRuleException,
} from "./client";
import { useLiveTelemetry } from "../hooks/use-live-telemetry";

export const timelineQueries = {
  all: () => ["activity", "timeline"] as const,
  day: (date?: string) => {
    const isToday = !date || date === new Date().toLocaleDateString("en-CA");
    return queryOptions({
      queryKey: [...timelineQueries.all(), date] as const,
      queryFn: ({ signal }) => {
        const timezone =
          typeof window !== "undefined"
            ? Intl.DateTimeFormat().resolvedOptions().timeZone
            : "UTC";
        return getTimeline(date, timezone, signal);
      },
      staleTime: isToday ? 15_000 : Infinity,
      refetchInterval: (query) => {
        if (!isToday || isAuthError(query.state.error)) return false;
        return 30_000;
      },
    });
  },
  catalog: (search?: string, family?: string) =>
    queryOptions({
      queryKey: ["activity-rules", "catalog", search ?? "", family ?? "all"] as const,
      queryFn: ({ signal }) => getSystemCatalog({ search, family }, signal),
      staleTime: 60_000,
    }),
};

export function useTimeline(date?: string) {
  const isToday = !date || date === new Date().toLocaleDateString("en-CA");
  const queryClient = useQueryClient();
  const live = useLiveTelemetry({ trackSecondsAgo: false });
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (!isToday || !live.connected || live.eventCount === 0) return;

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      const todayStr = new Date().toLocaleDateString("en-CA");
      queryClient.invalidateQueries({ queryKey: timelineQueries.day(todayStr).queryKey });
      queryClient.invalidateQueries({ queryKey: timelineQueries.day(undefined).queryKey });
    }, 5000);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [isToday, live.eventCount, live.connected, queryClient]);

  return useQuery(timelineQueries.day(date));
}

export function useSystemCatalog(search?: string, family?: string) {
  return useQuery(timelineQueries.catalog(search, family));
}

export function useToggleCatalogRuleException() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ catalogRuleId, disabled }: { catalogRuleId: string; disabled: boolean }) =>
      updateCatalogRuleException(catalogRuleId, disabled),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["activity-rules", "catalog"] });
      void queryClient.invalidateQueries({ queryKey: timelineQueries.all() });
    },
  });
}

export function useAtomicOverrideCorrection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AtomicOverrideCorrectionInput) => createAtomicOverrideCorrection(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["activity-rules", "overrides"] });
      void queryClient.invalidateQueries({ queryKey: timelineQueries.all() });
    },
  });
}

export function useLinkBlockToTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AttributionTaskLinkCreateInput) => linkBlockToTask(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["activity-rules", "overrides"] });
      void queryClient.invalidateQueries({ queryKey: timelineQueries.all() });
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
  });
}

export function useUnlinkBlockFromTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AttributionTaskLinkDeleteInput) => unlinkBlockFromTask(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["activity-rules", "overrides"] });
      void queryClient.invalidateQueries({ queryKey: timelineQueries.all() });
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
  });
}

export function useExplainTimelineGap() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: GapExplanationCreateInput) => explainTimelineGap(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: timelineQueries.all() });
    },
  });
}
