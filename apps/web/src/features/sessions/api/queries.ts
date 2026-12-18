"use client";

import { keepPreviousData, queryOptions, useQuery } from "@tanstack/react-query";
import { isAuthError } from "@shared/api/client";
import { getSessions, getActiveSession, getCheckInAmendments, getSessionsObservedBatched } from "./client";
import type { SessionListFilters } from "../types";

export const sessionQueries = {
  all: () => ["sessions"] as const,
  lists: () => [...sessionQueries.all(), "list"] as const,
  list: (filters?: SessionListFilters) =>
    queryOptions({
      queryKey: [...sessionQueries.lists(), filters ?? {}] as const,
      queryFn: () => getSessions(filters),
      placeholderData: keepPreviousData,
      staleTime: 10_000,
      refetchInterval: (query) => (isAuthError(query.state.error) ? false : 15_000),
    }),
  active: () =>
    queryOptions({
      queryKey: [...sessionQueries.all(), "active"] as const,
      queryFn: getActiveSession,
      placeholderData: keepPreviousData,
      staleTime: 5_000,
      refetchInterval: (query) => {
        if (isAuthError(query.state.error)) return false;
        // Poll tighter only when an unended session is active; WS pushes session changes too.
        return query.state.data && !query.state.data.endedAt ? 5_000 : 15_000;
      },
    }),
  observed: (ids: string[]) => {
    const key = Array.from(new Set(ids)).sort().join(",");
    return queryOptions({
      queryKey: [...sessionQueries.all(), "observed", key] as const,
      queryFn: () => getSessionsObservedBatched(ids),
      enabled: ids.length > 0,
      staleTime: 60_000,
    });
  },
  checkIns: () => [...sessionQueries.all(), "check-ins"] as const,
  amendments: (checkInId: string | null) =>
    queryOptions({
      queryKey: [...sessionQueries.checkIns(), checkInId, "amendments"] as const,
      queryFn: () => (checkInId ? getCheckInAmendments(checkInId) : []),
      enabled: Boolean(checkInId),
      staleTime: 10_000,
    }),
};

export function useSessionsList(filters?: SessionListFilters) {
  return useQuery(sessionQueries.list(filters));
}

export function useActiveSession() {
  return useQuery(sessionQueries.active());
}

export function useSessionsObserved(ids: string[]) {
  return useQuery(sessionQueries.observed(ids));
}

export function useCheckInAmendments(checkInId: string | null) {
  return useQuery(sessionQueries.amendments(checkInId));
}
