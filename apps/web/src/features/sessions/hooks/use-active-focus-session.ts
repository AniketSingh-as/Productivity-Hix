"use client";

import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiClientError } from "@shared/api/client";
import { updateTask } from "@features/tasks/api/client";
import { taskQueries } from "@features/tasks/api/queries";
import type { WorkSession } from "../types";
import {
  resolveFocusPayload,
  type FocusTarget,
} from "../lib/focus-target";
import { writeStoredFocusTaskId } from "../lib/focus-selection-storage";
import {
  createSession,
  deleteSession,
  finishSession,
  pauseSession,
  resumeSession,
} from "../api/client";
import { sessionQueries, useActiveSession } from "../api/queries";

export type ActiveFocusStatus = "loading" | "error" | "idle" | "active";

/**
 * Computes authoritative elapsed focus seconds from a live `WorkSession`.
 * Clock skew is clamped at 0 so a client clock slightly behind the server
 * never produces negative elapsed seconds. Paused sessions freeze at
 * banked `durationSeconds`.
 */
export function computeLiveElapsedSeconds(
  session: Pick<
    WorkSession,
    "startedAt" | "endedAt" | "durationSeconds" | "isPaused" | "lastResumedAt"
  > | null | undefined,
  nowMs: number = Date.now(),
): number {
  if (!session) return 0;
  const banked = Math.max(0, Math.floor(session.durationSeconds ?? 0));
  if (session.endedAt || session.isPaused) return banked;
  const anchorIso = session.lastResumedAt ?? session.startedAt;
  const anchorMs = Date.parse(anchorIso);
  if (!Number.isFinite(anchorMs)) return banked;
  const segment = Math.max(0, Math.floor((nowMs - anchorMs) / 1000));
  return banked + segment;
}

export interface ActiveFocusController {
  status: ActiveFocusStatus;
  session: WorkSession | null;
  isPaused: boolean;
  isPending: boolean;
  isStaleError: boolean;
  elapsedSeconds: number;
  error: string | null;
  partialStatusTaskId: string | null;
  refetchActive: () => Promise<unknown>;
  clearError: () => void;
  startFocus: (
    target: FocusTarget,
    targetDurationMinutes?: number | null,
    notes?: string | null,
  ) => Promise<WorkSession | null>;
  retryTaskInProgress: () => Promise<boolean>;
  pauseFocus: () => Promise<boolean>;
  resumeFocus: () => Promise<boolean>;
  finishFocus: (notes?: string | null) => Promise<WorkSession | null>;
  discardFocus: () => Promise<boolean>;
}

/**
 * Shared authoritative live focus controller backed by `GET /api/sessions/active`.
 *
 * Guarantees:
 * - Unresolved initial state or unresolved error never falls back to an idle "Start" affordance.
 * - Background refetch keeps last known `session` cleanly and exposes `isStaleError`.
 * - Single 1s display tick runs ONLY when an unpaused active session exists, always re-deriving
 *   elapsed time from canonical server timestamps (`durationSeconds` + `lastResumedAt ?? startedAt`).
 * - Partial success (session started, `PATCH /api/tasks/:id` failed) preserves the live session
 *   and offers an explicit retry without discarding or duplicating the session.
 */
export function useActiveFocusSession(): ActiveFocusController {
  const queryClient = useQueryClient();
  const activeQuery = useActiveSession();
  const serverSession = activeQuery.data;

  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [partialStatusTaskId, setPartialStatusTaskId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const activeSession =
    serverSession && !serverSession.endedAt ? serverSession : null;
  const isPaused = Boolean(activeSession?.isPaused);

  // Sync on window focus, visibility, and reconnect
  useEffect(() => {
    const resync = () => {
      setNowMs(Date.now());
      void queryClient.invalidateQueries({ queryKey: sessionQueries.active().queryKey });
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") resync();
    };
    window.addEventListener("focus", resync);
    window.addEventListener("online", resync);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", resync);
      window.removeEventListener("online", resync);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [queryClient]);

  // Display tick ONLY while an unpaused active session exists
  useEffect(() => {
    if (!activeSession || isPaused) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeSession, isPaused]);

  const invalidateSessionQueries = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: sessionQueries.active().queryKey }),
      queryClient.invalidateQueries({ queryKey: sessionQueries.lists() }),
    ]);
  }, [queryClient]);

  const startFocus = useCallback(
    async (
      target: FocusTarget,
      targetDurationMinutes?: number | null,
      notes?: string | null,
    ): Promise<WorkSession | null> => {
      if (isPending || activeSession) return null;
      setError(null);
      setPartialStatusTaskId(null);
      setIsPending(true);
      try {
        const payload = resolveFocusPayload(target, targetDurationMinutes ?? null, notes);
        const created = await createSession({
          taskId: payload.taskId,
          targetDurationMinutes: payload.targetDurationMinutes,
          notes: payload.notes,
          startedAt: new Date().toISOString(),
        });
        queryClient.setQueryData(sessionQueries.active().queryKey, created);
        writeStoredFocusTaskId(null);
        setNowMs(Date.now());

        if (target.kind === "task") {
          try {
            await updateTask(target.taskId, { status: "in_progress" });
            void queryClient.invalidateQueries({ queryKey: taskQueries.lists() });
            void queryClient.invalidateQueries({ queryKey: ["plans"] });
          } catch {
            setPartialStatusTaskId(target.taskId);
            setError("Focus started, but task status could not be updated.");
          }
        }
        await invalidateSessionQueries();
        return created;
      } catch (err) {
        await invalidateSessionQueries();
        if (err instanceof ApiClientError && err.status === 409) {
          writeStoredFocusTaskId(null);
          setError("A focus session is already active.");
        } else {
          setError(
            err instanceof Error ? err.message : "Could not start focus session.",
          );
        }
        return null;
      } finally {
        setIsPending(false);
      }
    },
    [activeSession, invalidateSessionQueries, isPending, queryClient],
  );

  const retryTaskInProgress = useCallback(async (): Promise<boolean> => {
    if (!partialStatusTaskId || isPending) return false;
    setIsPending(true);
    setError(null);
    try {
      await updateTask(partialStatusTaskId, { status: "in_progress" });
      setPartialStatusTaskId(null);
      void queryClient.invalidateQueries({ queryKey: taskQueries.lists() });
      void queryClient.invalidateQueries({ queryKey: ["plans"] });
      return true;
    } catch {
      setError("Still unable to mark task in progress.");
      return false;
    } finally {
      setIsPending(false);
    }
  }, [isPending, partialStatusTaskId, queryClient]);

  const pauseFocus = useCallback(async (): Promise<boolean> => {
    if (!activeSession || isPending) return false;
    setError(null);
    setIsPending(true);
    try {
      const updated = await pauseSession(activeSession.id);
      queryClient.setQueryData(sessionQueries.active().queryKey, updated);
      await invalidateSessionQueries();
      return true;
    } catch {
      setError("Could not pause the session. Please try again.");
      return false;
    } finally {
      setIsPending(false);
    }
  }, [activeSession, invalidateSessionQueries, isPending, queryClient]);

  const resumeFocus = useCallback(async (): Promise<boolean> => {
    if (!activeSession || isPending) return false;
    setError(null);
    setIsPending(true);
    try {
      const updated = await resumeSession(activeSession.id);
      queryClient.setQueryData(sessionQueries.active().queryKey, updated);
      setNowMs(Date.now());
      await invalidateSessionQueries();
      return true;
    } catch {
      setError("Could not resume the session. Please try again.");
      return false;
    } finally {
      setIsPending(false);
    }
  }, [activeSession, invalidateSessionQueries, isPending, queryClient]);

  const finishFocus = useCallback(
    async (notes?: string | null): Promise<WorkSession | null> => {
      if (!activeSession || isPending) return null;
      setError(null);
      setIsPending(true);
      try {
        const trimmed = notes?.trim();
        const finished = await finishSession(
          activeSession.id,
          trimmed ? trimmed : undefined,
        );
        queryClient.setQueryData(sessionQueries.active().queryKey, null);
        setPartialStatusTaskId(null);
        await Promise.all([
          invalidateSessionQueries(),
          queryClient.invalidateQueries({ queryKey: taskQueries.lists() }),
          queryClient.invalidateQueries({ queryKey: ["plans"] }),
          queryClient.invalidateQueries({ queryKey: ["activity"] }),
        ]);
        return finished;
      } catch {
        setError("Could not finish the session. Please try again.");
        return null;
      } finally {
        setIsPending(false);
      }
    },
    [activeSession, invalidateSessionQueries, isPending, queryClient],
  );

  const discardFocus = useCallback(async (): Promise<boolean> => {
    if (!activeSession || isPending) return false;
    setError(null);
    setIsPending(true);
    try {
      await deleteSession(activeSession.id);
      queryClient.setQueryData(sessionQueries.active().queryKey, null);
      setPartialStatusTaskId(null);
      await Promise.all([
        invalidateSessionQueries(),
        queryClient.invalidateQueries({ queryKey: taskQueries.lists() }),
      ]);
      return true;
    } catch {
      setError("Could not discard the session. Please try again.");
      return false;
    } finally {
      setIsPending(false);
    }
  }, [activeSession, invalidateSessionQueries, isPending, queryClient]);

  const status: ActiveFocusStatus =
    activeSession !== null
      ? "active"
      : activeQuery.isLoading && serverSession === undefined
      ? "loading"
      : activeQuery.isError && serverSession === undefined
      ? "error"
      : "idle";

  const isStaleError = Boolean(activeQuery.isError && serverSession !== undefined);

  const elapsedSeconds = computeLiveElapsedSeconds(activeSession, nowMs);

  return {
    status,
    session: activeSession,
    isPaused,
    isPending,
    isStaleError,
    elapsedSeconds,
    error,
    partialStatusTaskId,
    refetchActive: () => activeQuery.refetch(),
    clearError: () => setError(null),
    startFocus,
    retryTaskInProgress,
    pauseFocus,
    resumeFocus,
    finishFocus,
    discardFocus,
  };
}
