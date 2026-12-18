"use client";

import { useRef } from "react";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiClientError, isAuthError } from "@shared/api/client";
import type { UserPreferences, UserPreferencesUpdateInput } from "../types";
import {
  getAIStatus,
  getActivityOverrides,
  getActivityRules,
  getAuthDevices,
  getUserPreferences,
  revokeDevice,
  updateUserPreferences,
} from "./client";
import { planQueries } from "@features/today/api/queries";
import { timelineQueries } from "@features/timeline/api/queries";
import { taskQueries } from "@features/tasks/api/queries";

export const settingsQueries = {
  all: () => ["settings"] as const,
  preferences: () =>
    queryOptions({
      queryKey: ["user", "preferences"] as const,
      queryFn: getUserPreferences,
      staleTime: 30_000,
    }),
  rules: () =>
    queryOptions({
      queryKey: ["activity-rules", "rules"] as const,
      queryFn: getActivityRules,
      staleTime: 10_000,
    }),
  overrides: () =>
    queryOptions({
      queryKey: ["activity-rules", "overrides"] as const,
      queryFn: getActivityOverrides,
      staleTime: 10_000,
    }),
  devices: () =>
    queryOptions({
      queryKey: ["auth", "devices"] as const,
      queryFn: getAuthDevices,
      staleTime: 15_000,
      refetchInterval: (query) => (isAuthError(query.state.error) ? false : 30_000),
    }),
  aiStatus: () =>
    queryOptions({
      queryKey: ["ai", "status"] as const,
      queryFn: getAIStatus,
      staleTime: 60_000,
    }),
};

export function useUserPreferences() {
  return useQuery(settingsQueries.preferences());
}

export function useActivityRules() {
  return useQuery(settingsQueries.rules());
}

export function useActivityOverrides() {
  return useQuery(settingsQueries.overrides());
}

export function useAuthDevices() {
  return useQuery(settingsQueries.devices());
}

export function useAIStatus() {
  return useQuery(settingsQueries.aiStatus());
}

export function useRevokeDeviceMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, id }: { kind: "desktop" | "browser"; id: string }) =>
      revokeDevice(kind, id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: settingsQueries.devices().queryKey });
      void queryClient.invalidateQueries({ queryKey: ["activity", "recent"] });
    },
  });
}

/**
 * Serialized preference updater with revision conflict protection and
 * reversible cache rollback on failure. Prevents out-of-order network responses
 * from clobbering newer user selections.
 */
export function useUpdateUserPreferences() {
  const queryClient = useQueryClient();
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const latestWriteIdRef = useRef(0);

  return useMutation({
    mutationFn: (data: UserPreferencesUpdateInput) => {
      const writeId = ++latestWriteIdRef.current;
      const run = queueRef.current
        .catch(() => undefined)
        .then(async () => {
          const current = queryClient.getQueryData<UserPreferences>(
            settingsQueries.preferences().queryKey,
          );
          const payload: UserPreferencesUpdateInput = {
            ...data,
            revision: data.revision ?? current?.revision,
          };
          const updated = await updateUserPreferences(payload);
          return { updated, writeId };
        });
      queueRef.current = run;
      return run.then((res) => res.updated);
    },
    onMutate: async (newPrefs) => {
      await queryClient.cancelQueries({ queryKey: settingsQueries.preferences().queryKey });
      const previous = queryClient.getQueryData<UserPreferences>(
        settingsQueries.preferences().queryKey,
      );
      if (previous) {
        queryClient.setQueryData<UserPreferences>(settingsQueries.preferences().queryKey, {
          ...previous,
          ...newPrefs,
        });
      }
      return { previous };
    },
    onError: (err, _newPrefs, context) => {
      if (
        err instanceof ApiClientError &&
        err.status === 409 &&
        err.details?.currentPreferences
      ) {
        queryClient.setQueryData(
          settingsQueries.preferences().queryKey,
          err.details.currentPreferences as UserPreferences,
        );
        return;
      }
      if (context?.previous) {
        queryClient.setQueryData(settingsQueries.preferences().queryKey, context.previous);
      }
    },
    onSuccess: (updated) => {
      const cached = queryClient.getQueryData<UserPreferences>(
        settingsQueries.preferences().queryKey,
      );
      if (
        cached?.revision != null &&
        updated.revision != null &&
        updated.revision < cached.revision
      ) {
        return;
      }
      queryClient.setQueryData(settingsQueries.preferences().queryKey, updated);
    },
    onSettled: (_data, err) => {
      const isConflictWithPayload =
        err instanceof ApiClientError &&
        err.status === 409 &&
        Boolean(err.details?.currentPreferences);
      if (!isConflictWithPayload) {
        void queryClient.invalidateQueries({ queryKey: settingsQueries.preferences().queryKey });
      }
      void queryClient.invalidateQueries({ queryKey: planQueries.all() });
      void queryClient.invalidateQueries({ queryKey: taskQueries.lists() });
      void queryClient.invalidateQueries({ queryKey: timelineQueries.all() });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}
