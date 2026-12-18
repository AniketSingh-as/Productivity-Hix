"use client";

import React, { useMemo } from "react";
import type { TimelineBreakdown, TimelineHourBucket, TimelinePartition } from "@repo/types";
import { ChevronRight } from "lucide-react";
import {
  formatClockTime,
  formatCompactDuration,
  formatFriendlyAppName,
  getModalityMeta,
} from "./timeline-theme";

interface TimelineBreakdownProps {
  breakdown: TimelineBreakdown;
  partition: TimelinePartition;
  hourly: readonly TimelineHourBucket[];
  timezone: string;
  rangeStartMs: number;
  rangeEndMs: number;
  activeFilterModality: string | null;
  onSelectCategoryForActivity: (family: string) => void;
  onSelectAppForActivity?: (appName: string) => void;
  onSelectHourIndex?: (hourIndex: number) => void;
}

export function TimelineBreakdown({
  breakdown,
  hourly,
  timezone,
  rangeStartMs,
  rangeEndMs,
  activeFilterModality,
  onSelectCategoryForActivity,
  onSelectAppForActivity,
  onSelectHourIndex,
}: TimelineBreakdownProps) {
  const totalActiveMs = breakdown.totalActiveMs;

  const groupedApps = useMemo(() => {
    const map = new Map<
      string,
      {
        displayName: string;
        durationMs: number;
        primaryFamily: string;
        rawQuery: string;
      }
    >();

    for (const entry of breakdown.applications) {
      const displayName = formatFriendlyAppName(entry.application);
      const existing = map.get(displayName);
      if (existing) {
        existing.durationMs += entry.durationMs;
      } else {
        map.set(displayName, {
          displayName,
          durationMs: entry.durationMs,
          primaryFamily: entry.family,
          rawQuery: displayName,
        });
      }
    }

    return Array.from(map.values())
      .sort((a, b) => b.durationMs - a.durationMs)
      .slice(0, 10);
  }, [breakdown.applications]);

  const maxCategoryMs = Math.max(1, breakdown.categories[0]?.durationMs ?? 1);
  const maxAppMs = Math.max(1, groupedApps[0]?.durationMs ?? 1);

  const visibleHourBuckets = useMemo(() => {
    const inRange = hourly.filter((h) => {
      const hs = Date.parse(h.hourStart);
      const he = Date.parse(h.hourEnd);
      return he > rangeStartMs && hs < rangeEndMs;
    });
    const nonEmpty = inRange.filter(
      (h) => h.activeMs + h.awayMs + h.noDataMs + h.unavailableMs > 0,
    );
    const list = nonEmpty.length > 0 ? nonEmpty : inRange;
    return list.slice(0, 12);
  }, [hourly, rangeStartMs, rangeEndMs]);

  if (totalActiveMs === 0) {
    return (
      <div className="border-t border-[var(--tasks-divider)] py-12 text-center">
        <p className="text-sm font-medium text-[var(--tasks-text-primary)]">
          No active breakdown yet
        </p>
        <p className="mt-1 text-xs text-[var(--tasks-text-secondary)]">
          Categories and applications appear once active telemetry is recorded.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8 border-t border-[var(--tasks-divider)] pt-6">
      {/* Top 2-Column Categories & Applications Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
        {/* Left: Categories */}
        <section aria-label="Active time by category" className="space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--tasks-text-primary)]">Categories</h2>
            <span className="text-xs tabular-nums text-[var(--tasks-text-secondary)]">
              {formatCompactDuration(totalActiveMs)} active
            </span>
          </div>

          <div className="space-y-2.5">
            {breakdown.categories.map((cat) => {
              const meta = getModalityMeta(cat.family);
              const barPct = Math.max(4, Math.round((cat.durationMs / maxCategoryMs) * 100));
              const isSelected = activeFilterModality === cat.family;
              return (
                <button
                  key={cat.family}
                  type="button"
                  onClick={() => onSelectCategoryForActivity(cat.family)}
                  className={`group w-full flex items-center gap-3 py-1 rounded-md text-left transition-colors hover:bg-[var(--tasks-sidebar)]/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tasks-accent)] ${
                    isSelected ? "bg-[var(--tasks-selected)]/40 px-2 -mx-2" : ""
                  }`}
                >
                  <div className="flex items-center gap-2.5 w-36 sm:w-44 shrink-0 min-w-0">
                    <span
                      className={`inline-block h-2 w-2 shrink-0 rounded-full ${
                        meta.isUnknown ? "border border-dashed bg-transparent" : ""
                      }`}
                      style={
                        meta.isUnknown
                          ? { borderColor: meta.colorVar }
                          : { backgroundColor: meta.colorVar }
                      }
                      aria-hidden="true"
                    />
                    <span className="text-[13px] text-[var(--tasks-text-primary)] truncate">
                      {meta.label}
                    </span>
                  </div>

                  <div className="flex-1 h-1.5 rounded-full bg-[var(--tasks-sidebar)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${barPct}%`,
                        backgroundColor: meta.colorVar,
                      }}
                    />
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                    <span className="text-xs font-medium text-[var(--tasks-text-secondary)] group-hover:text-[var(--tasks-text-primary)]">
                      {formatCompactDuration(cat.durationMs)}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-[var(--tasks-text-secondary)]/60 group-hover:text-[var(--tasks-text-primary)]" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right: Applications */}
        <section aria-label="Active time by application" className="space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--tasks-text-primary)]">Applications</h2>
            <span className="text-xs tabular-nums text-[var(--tasks-text-secondary)]">
              {formatCompactDuration(totalActiveMs)} active
            </span>
          </div>

          <div className="space-y-2.5">
            {groupedApps.map((app) => {
              const meta = getModalityMeta(app.primaryFamily);
              const barPct = Math.max(4, Math.round((app.durationMs / maxAppMs) * 100));
              return (
                <button
                  key={app.displayName}
                  type="button"
                  onClick={() => onSelectAppForActivity?.(app.rawQuery)}
                  className="group w-full flex items-center gap-3 py-1 rounded-md text-left transition-colors hover:bg-[var(--tasks-sidebar)]/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tasks-accent)]"
                >
                  <span className="w-32 sm:w-36 shrink-0 text-[13px] text-[var(--tasks-text-primary)] truncate">
                    {app.displayName}
                  </span>

                  <div className="flex-1 h-1.5 rounded-full bg-[var(--tasks-sidebar)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${barPct}%`,
                        backgroundColor: meta.colorVar,
                      }}
                    />
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                    <span className="text-xs font-medium text-[var(--tasks-text-secondary)] group-hover:text-[var(--tasks-text-primary)]">
                      {formatCompactDuration(app.durationMs)}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-[var(--tasks-text-secondary)]/60 group-hover:text-[var(--tasks-text-primary)]" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Bottom: By hour (Minutes in each hour) */}
      <section aria-label="By hour" className="border-t border-[var(--tasks-divider)] pt-6 space-y-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--tasks-text-primary)]">By hour</h2>
          <span className="text-xs text-[var(--tasks-text-secondary)]">Minutes in each hour</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {visibleHourBuckets.map((bucket) => {
            const totalBucketMs = Math.max(
              1,
              Date.parse(bucket.hourEnd) - Date.parse(bucket.hourStart),
            );
            const activePct = Math.min(100, (bucket.activeMs / totalBucketMs) * 100);
            const awayPct = Math.min(100 - activePct, (bucket.awayMs / totalBucketMs) * 100);
            const noDataMs = bucket.noDataMs + bucket.unavailableMs;
            const noDataPct = Math.min(
              100 - activePct - awayPct,
              (noDataMs / totalBucketMs) * 100,
            );
            const startClock = formatClockTime(bucket.hourStart, timezone);
            const endClock = formatClockTime(bucket.hourEnd, timezone);

            const parts: string[] = [];
            if (bucket.activeMs > 0) parts.push(`${formatCompactDuration(bucket.activeMs)} active`);
            if (bucket.awayMs > 0) parts.push(`${formatCompactDuration(bucket.awayMs)} away`);
            if (noDataMs > 0) parts.push(`${formatCompactDuration(noDataMs)} no data`);

            return (
              <button
                key={bucket.hourStart}
                type="button"
                onClick={() => onSelectHourIndex?.(bucket.hourIndex)}
                className="rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-card)]/65 p-3.5 text-left space-y-2.5 transition-colors hover:border-[var(--tasks-accent)]/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tasks-accent)]"
              >
                <div className="text-xs font-medium tabular-nums text-[var(--tasks-text-primary)]">
                  {startClock}–{endClock}
                </div>

                <div className="h-1.5 w-full rounded-full bg-[var(--tasks-sidebar)] overflow-hidden flex">
                  {activePct > 0 && (
                    <div
                      style={{
                        width: `${activePct}%`,
                        backgroundColor: "var(--timeline-cat-writing)",
                      }}
                    />
                  )}
                  {awayPct > 0 && (
                    <div
                      style={{
                        width: `${awayPct}%`,
                        backgroundColor: "var(--timeline-cat-away)",
                      }}
                    />
                  )}
                  {noDataPct > 0 && (
                    <div
                      className="timeline-hatch-nodata"
                      style={{ width: `${noDataPct}%` }}
                    />
                  )}
                </div>

                <p className="text-[11px] tabular-nums text-[var(--tasks-text-secondary)]">
                  {parts.length > 0 ? parts.join(" · ") : "0m recorded"}
                </p>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
