"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  resolveNextProductiveRollover,
  resolveProductiveDayInterval,
  type UserPreferences,
} from "@repo/types";
import { resolveTodayContext } from "@features/today";
import { taskQueries } from "@features/tasks";
import { planQueries } from "@features/today";

export function useProductiveDayClock(preferences: UserPreferences | undefined) {
  const queryClient = useQueryClient();
  const [now, setNow] = useState<Date>(() => new Date());

  const context = useMemo(
    () => resolveTodayContext(preferences, now),
    [preferences, now],
  );

  const interval = useMemo(
    () => resolveProductiveDayInterval(context.targetDate, context.dayOptions),
    [context.targetDate, context.dayOptions],
  );

  const lastDateRef = useRef(context.targetDate);

  // When effective productive day rolls over, invalidate date-scoped queries once.
  useEffect(() => {
    if (lastDateRef.current !== context.targetDate) {
      lastDateRef.current = context.targetDate;
      void queryClient.invalidateQueries({ queryKey: planQueries.all() });
      void queryClient.invalidateQueries({ queryKey: taskQueries.lists() });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
    }
  }, [context.targetDate, queryClient]);

  // Schedule exact boundary rollover + wake/focus/reconnect re-check
  useEffect(() => {
    const checkRollover = () => {
      setNow(new Date());
    };

    const nextRollover = resolveNextProductiveRollover(now, context.dayOptions);
    const delayMs = Math.min(
      Math.max(1_000, nextRollover.nextRolloverAt.getTime() - now.getTime() + 100),
      2_147_483_647,
    );
    const timer = window.setTimeout(checkRollover, delayMs);

    const onVisibility = () => {
      if (document.visibilityState === "visible") checkRollover();
    };
    window.addEventListener("focus", checkRollover);
    window.addEventListener("online", checkRollover);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", checkRollover);
      window.removeEventListener("online", checkRollover);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [now, context.dayOptions]);

  return {
    now,
    ...context,
    fromIso: interval.start.toISOString(),
    toIso: interval.end.toISOString(),
  };
}
