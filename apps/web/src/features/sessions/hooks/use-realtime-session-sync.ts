"use client";

import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getBrowserDevUserId, getWebSocketBaseUrl } from "@shared/api/client";
import { sessionQueries } from "../api/queries";
import { taskQueries } from "@features/tasks";
import { settingsQueries, type UserPreferences } from "@features/settings";
import { timelineQueries } from "@features/timeline";
import { planQueries } from "@features/today";

/**
 * Maintains one authenticated real-time WebSocket connection for cross-surface sync.
 * Invalidates canonical typed query factories (`sessionQueries`, `taskQueries`,
 * `settingsQueries.preferences()`, `planQueries`, `timelineQueries`, `analytics`,
 * `activity`, `devices`) and guards `preferences:updated` against stale echoes.
 */
export function useRealtimeSessionSync(): void {
  const queryClient = useQueryClient();
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    let unmounted = false;
    let retryDelay = 3000;

    function invalidateScheduleDependents() {
      void queryClient.invalidateQueries({ queryKey: planQueries.all() });
      void queryClient.invalidateQueries({ queryKey: taskQueries.lists() });
      void queryClient.invalidateQueries({ queryKey: timelineQueries.all() });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
      void queryClient.invalidateQueries({ queryKey: ["patterns"] });
    }

    function connect() {
      if (typeof window === "undefined" || unmounted) return;
      if (
        wsRef.current &&
        (wsRef.current.readyState === WebSocket.OPEN ||
          wsRef.current.readyState === WebSocket.CONNECTING)
      ) {
        return;
      }

      const wsUrl = getWebSocketBaseUrl();
      const devUserId = getBrowserDevUserId();
      const url = devUserId ? `${wsUrl}?userId=${encodeURIComponent(devUserId)}` : wsUrl;

      try {
        const ws = new WebSocket(url);
        wsRef.current = ws;

        ws.onopen = () => {
          retryDelay = 3000;
          // Reconcile state smoothly on reconnect
          void queryClient.invalidateQueries({ queryKey: sessionQueries.active().queryKey });
          void queryClient.invalidateQueries({ queryKey: settingsQueries.preferences().queryKey });
        };

        ws.onmessage = (event) => {
          if (unmounted) return;
          try {
            const msg = JSON.parse(event.data);
            if (
              msg.type === "session:started" ||
              msg.type === "session:paused" ||
              msg.type === "session:resumed" ||
              msg.type === "session:ended"
            ) {
              void queryClient.invalidateQueries({ queryKey: sessionQueries.all() });
              void queryClient.invalidateQueries({ queryKey: taskQueries.lists() });
              void queryClient.invalidateQueries({ queryKey: planQueries.all() });
              void queryClient.invalidateQueries({ queryKey: timelineQueries.all() });
              void queryClient.invalidateQueries({ queryKey: ["activity"] });
              void queryClient.invalidateQueries({ queryKey: ["analytics"] });
              void queryClient.invalidateQueries({ queryKey: ["patterns"] });
            } else if (msg.type === "preferences:updated") {
              const prefKey = settingsQueries.preferences().queryKey;
              const incoming = msg.preferences as UserPreferences | undefined;
              const cached = queryClient.getQueryData<UserPreferences>(prefKey);
              const incomingRev = incoming?.revision ?? 0;
              const cachedRev = cached?.revision ?? 0;

              // Prevent older socket echoes from overwriting newer optimistic/confirmed writes
              if (incoming && (cached === undefined || incomingRev >= cachedRev)) {
                queryClient.setQueryData(prefKey, incoming);
              }
              void queryClient.invalidateQueries({ queryKey: prefKey });
              invalidateScheduleDependents();
            } else if (msg.type === "device:authorized" || msg.type === "device:sync") {
              void queryClient.invalidateQueries({ queryKey: ["auth", "devices"] });
              void queryClient.invalidateQueries({ queryKey: ["activity", "recent"] });
              void queryClient.invalidateQueries({ queryKey: ["activity", "summary"] });
            }
          } catch {
            // Ignore malformed socket frames
          }
        };

        ws.onclose = (ev) => {
          if (wsRef.current === ws) {
            wsRef.current = null;
          }
          if (!unmounted && ev.code !== 1008) {
            const delay = retryDelay;
            retryDelay = Math.min(30_000, delay * 2);
            reconnectTimeoutRef.current = setTimeout(connect, delay);
          }
        };

        ws.onerror = () => {
          try {
            ws.close();
          } catch {}
        };
      } catch {
        if (!unmounted) {
          reconnectTimeoutRef.current = setTimeout(connect, 5000);
        }
      }
    }

    const handleWakeOrFocus = () => {
      if (document.visibilityState === "hidden") return;
      connect();
      void queryClient.invalidateQueries({ queryKey: sessionQueries.active().queryKey });
      void queryClient.invalidateQueries({ queryKey: settingsQueries.preferences().queryKey });
      void queryClient.invalidateQueries({ queryKey: planQueries.all() });
    };

    connect();
    if (typeof window !== "undefined") {
      window.addEventListener("focus", handleWakeOrFocus);
      window.addEventListener("online", handleWakeOrFocus);
      document.addEventListener("visibilitychange", handleWakeOrFocus);
    }

    return () => {
      unmounted = true;
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", handleWakeOrFocus);
        window.removeEventListener("online", handleWakeOrFocus);
        document.removeEventListener("visibilitychange", handleWakeOrFocus);
      }
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {}
      }
    };
  }, [queryClient]);
}
