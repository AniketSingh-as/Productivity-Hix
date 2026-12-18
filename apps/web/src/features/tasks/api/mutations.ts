"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createTask, updateTask, deleteTask } from "./client";
import { taskQueries } from "./queries";
import type { CreateTaskInput, UpdateTaskInput } from "../types";
import type { Task } from "@repo/types";

export function useCreateTaskMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTaskInput) => createTask(input),
    onSuccess: (created) => {
      const snapshots = queryClient.getQueriesData<Task[]>({
        queryKey: taskQueries.lists(),
      });
      for (const [key, data] of snapshots) {
        if (!data) continue;
        queryClient.setQueryData<Task[]>(key, (old) =>
          old && !old.some((t) => t.id === created.id) ? [created, ...old] : old
        );
      }
      queryClient.invalidateQueries({ queryKey: taskQueries.lists() });
      queryClient.invalidateQueries({ queryKey: ["plans"] });
    },
  });
}

export function useUpdateTaskMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateTaskInput }) => updateTask(id, input),
    onMutate: ({ id, input }) => {
      void queryClient.cancelQueries({ queryKey: taskQueries.lists() });
      const snapshots = queryClient.getQueriesData<Task[]>({
        queryKey: taskQueries.lists(),
      });
      const optimisticCompletedAt =
        input.status === "done"
          ? new Date().toISOString()
          : input.status
          ? null
          : undefined;
      for (const [key, data] of snapshots) {
        if (!data) continue;
        queryClient.setQueryData<Task[]>(key, (old) =>
          old
            ? old.map((t) =>
                t.id === id
                  ? {
                      ...t,
                      ...input,
                      ...(optimisticCompletedAt !== undefined
                        ? { completedAt: optimisticCompletedAt }
                        : {}),
                    }
                  : t
              )
            : old
        );
      }
      return { snapshots };
    },
    onError: (_error, _variables, context) => {
      if (context?.snapshots) {
        for (const [key, data] of context.snapshots) {
          queryClient.setQueryData(key, data);
        }
      }
    },
    onSuccess: (updated, variables) => {
      const snapshots = queryClient.getQueriesData<Task[]>({
        queryKey: taskQueries.lists(),
      });
      for (const [key, data] of snapshots) {
        if (!data) continue;
        queryClient.setQueryData<Task[]>(key, (old) =>
          old ? old.map((t) => (t.id === updated.id ? updated : t)) : old
        );
      }
      queryClient.invalidateQueries({ queryKey: taskQueries.lists() });
      queryClient.invalidateQueries({ queryKey: taskQueries.detail(variables.id).queryKey });
      queryClient.invalidateQueries({ queryKey: ["plans"] });
    },
  });
}

export function useDeleteTaskMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteTask(id),
    onMutate: (id) => {
      void queryClient.cancelQueries({ queryKey: taskQueries.lists() });
      const snapshots = queryClient.getQueriesData<Task[]>({
        queryKey: taskQueries.lists(),
      });
      for (const [key, data] of snapshots) {
        if (!data) continue;
        queryClient.setQueryData<Task[]>(key, (old) =>
          old ? old.filter((t) => t.id !== id) : old
        );
      }
      return { snapshots };
    },
    onError: (_error, _id, context) => {
      if (context?.snapshots) {
        for (const [key, data] of context.snapshots) {
          queryClient.setQueryData(key, data);
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskQueries.lists() });
      queryClient.invalidateQueries({ queryKey: ["plans"] });
    },
  });
}

/**
 * Board drag-to-column move: optimistic PATCH with rollback.
 *
 * Blast radius (explicit per maintainability standard):
 * - Optimistically rewrites EVERY `["tasks","list"]` cache entry (the board
 *   fetches unfiltered, but other filtered lists may be cached) so the card
 *   lifts into its column instantly.
 * - On error: restores every snapshot taken in onMutate (drag snaps back),
 *   then invalidates lists so the server truth re-renders anyway.
 * - On success: invalidates ["tasks","list"] + the task's detail (schedule
 *   history) + ["plans"] (Today plan rows move with productiveDate), exactly
 *   like useUpdateTaskMutation. Does NOT touch sessions — a drag never
 *   mutates or starts/stops any session (rule 4).
 */
export function useTaskBoardMoveMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateTaskInput }) => updateTask(id, input),
    onMutate: ({ id, input }) => {
      void queryClient.cancelQueries({ queryKey: taskQueries.lists() });
      const snapshots = queryClient.getQueriesData<Task[]>({
        queryKey: taskQueries.lists(),
      });
      for (const [key, data] of snapshots) {
        if (!data) continue;
        queryClient.setQueryData<Task[]>(key, (old) =>
          old ? old.map((t) => (t.id === id ? { ...t, ...input } : t)) : old
        );
      }
      return { snapshots };
    },
    onError: (_error, _variables, context) => {
      if (context?.snapshots) {
        for (const [key, data] of context.snapshots) {
          queryClient.setQueryData(key, data);
        }
      }
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: taskQueries.detail(variables.id).queryKey });
      queryClient.invalidateQueries({ queryKey: ["plans"] });
    },
    // Always converge on the server after a move (also covers the optimistic
    // write racing a background refetch).
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: taskQueries.lists() });
    },
  });
}
