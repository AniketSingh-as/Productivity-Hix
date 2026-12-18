"use client";

import React, { useMemo, useState } from "react";
import type {
  TimelineBlock,
  TimelineGapItem,
  TimelineHourBucket,
  TimelinePartition,
  TimelineWindow,
} from "@repo/types";
import { ChevronDown } from "lucide-react";
import {
  formatClockTime,
  formatCompactDuration,
  formatFriendlyAppName,
  formatTableDuration,
  getBlockVisualMeta,
  getModalityMeta,
} from "./timeline-theme";

interface TimelinePartitionChartProps {
  blocks: readonly TimelineBlock[];
  gaps: readonly TimelineGapItem[];
  partition: TimelinePartition;
  hourly: readonly TimelineHourBucket[];
  window?: TimelineWindow;
  timezone: string;
  isEmpty?: boolean;
  stale?: boolean;
  lastSyncedAt?: string | null;
  showFullDay: boolean;
  onToggleFullDay: (nextFullDay: boolean) => void;
  selectedHourRange: { startIndex: number; endIndex: number } | null;
  onSelectHourRange: (range: { startIndex: number; endIndex: number } | null) => void;
  rangeStartMs: number;
  rangeEndMs: number;
  onRefresh?: () => void;
  onSelectEntry?: (
    selection: { kind: "block"; block: TimelineBlock } | { kind: "gap"; gap: TimelineGapItem },
    el: HTMLElement,
  ) => void;
}

interface BarSegment {
  key: string;
  leftPct: number;
  widthPct: number;
  colorVar: string | null;
  isAway: boolean;
  isGap: boolean;
  label: string;
  selection: { kind: "block"; block: TimelineBlock } | { kind: "gap"; gap: TimelineGapItem };
}

interface AxisTick {
  label: string;
  pct: number;
}

function buildAxisTicks(
  rangeStartMs: number,
  rangeEndMs: number,
  timezone: string,
  compact: boolean,
): AxisTick[] {
  const spanMs = Math.max(60_000, rangeEndMs - rangeStartMs);
  const spanHours = spanMs / 3600_000;
  const stepMinutes =
    spanHours >= 18
      ? compact
        ? 360
        : 240
      : spanHours >= 8
        ? compact
          ? 240
          : 120
        : spanHours >= 3
          ? compact
            ? 120
            : 60
          : 30;
  const stepMs = stepMinutes * 60_000;

  const endIsFullDay = spanHours >= 23.5;
  const startClock = formatClockTime(rangeStartMs, timezone);
  const [startH, startM] = startClock.split(":").map((n) => Number.parseInt(n, 10));
  const startTotalMin =
    Number.isFinite(startH) && Number.isFinite(startM) ? startH! * 60 + startM! : 0;
  const modMin = startTotalMin % stepMinutes;
  const firstOffsetMin = modMin === 0 ? stepMinutes : stepMinutes - modMin;

  const ticks: AxisTick[] = [{ label: startClock, pct: 0 }];

  for (
    let ms = rangeStartMs + firstOffsetMin * 60_000;
    ms < rangeEndMs - stepMs * 0.35;
    ms += stepMs
  ) {
    const pct = ((ms - rangeStartMs) / spanMs) * 100;
    if (pct > 6 && pct < 94) {
      ticks.push({ label: formatClockTime(ms, timezone), pct });
    }
  }

  ticks.push({
    label: endIsFullDay ? "24:00" : formatClockTime(rangeEndMs, timezone),
    pct: 100,
  });

  return ticks;
}

export function TimelinePartitionChart({
  blocks,
  gaps,
  partition,
  hourly,
  timezone,
  isEmpty = false,
  stale = false,
  lastSyncedAt = null,
  showFullDay,
  onToggleFullDay,
  selectedHourRange,
  onSelectHourRange,
  rangeStartMs,
  rangeEndMs,
  onRefresh,
  onSelectEntry,
}: TimelinePartitionChartProps) {
  const [hoveredSegment, setHoveredSegment] = useState<BarSegment | null>(null);
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);

  const missingMs = partition.noDataMs + partition.unavailableMs;
  const totalSpanMs = Math.max(60_000, rangeEndMs - rangeStartMs);

  const rangeLabel = useMemo(() => {
    if (isEmpty && !selectedHourRange) return "Full day";
    if (showFullDay && !selectedHourRange) {
      return `${formatClockTime(rangeStartMs, timezone)}–24:00`;
    }
    const endLabel =
      rangeEndMs - rangeStartMs >= 23.5 * 3600_000
        ? "24:00"
        : formatClockTime(rangeEndMs, timezone);
    return `${formatClockTime(rangeStartMs, timezone)}–${endLabel}`;
  }, [isEmpty, showFullDay, selectedHourRange, rangeStartMs, rangeEndMs, timezone]);

  const barSegments = useMemo<BarSegment[]>(() => {
    if (isEmpty) return [];
    const items: BarSegment[] = [];

    for (const blk of blocks) {
      const s = Date.parse(blk.startTime);
      const e = Date.parse(blk.endTime);
      if (!Number.isFinite(s) || !Number.isFinite(e) || e <= rangeStartMs || s >= rangeEndMs) {
        continue;
      }
      const cs = Math.max(s, rangeStartMs);
      const ce = Math.min(e, rangeEndMs);
      if (ce <= cs) continue;

      const mod = blk.modality.primary?.value ?? "unknown";
      const meta = getModalityMeta(mod);
      const visual = getBlockVisualMeta(blk);
      const appName = blk.isAfkBlock ? "Away" : formatFriendlyAppName(blk.primaryApplication);

      items.push({
        key: blk.id,
        leftPct: ((cs - rangeStartMs) / totalSpanMs) * 100,
        widthPct: ((ce - cs) / totalSpanMs) * 100,
        colorVar: visual.colorVar,
        isAway: blk.isAfkBlock,
        isGap: false,
        label: `${appName} · ${visual.subLabel ?? meta.shortLabel} (${formatTableDuration(blk.wallClockDurationMs)})`,
        selection: { kind: "block", block: blk },
      });
    }

    for (const gap of gaps) {
      const s = Date.parse(gap.startTime);
      const e = Date.parse(gap.endTime);
      if (!Number.isFinite(s) || !Number.isFinite(e) || e <= rangeStartMs || s >= rangeEndMs) {
        continue;
      }
      const cs = Math.max(s, rangeStartMs);
      const ce = Math.min(e, rangeEndMs);
      if (ce <= cs) continue;

      items.push({
        key: gap.id,
        leftPct: ((cs - rangeStartMs) / totalSpanMs) * 100,
        widthPct: ((ce - cs) / totalSpanMs) * 100,
        colorVar: null,
        isAway: false,
        isGap: true,
        label: `No data (${formatTableDuration(gap.durationMs)})`,
        selection: { kind: "gap", gap },
      });
    }

    return items.sort((a, b) => a.leftPct - b.leftPct);
  }, [blocks, gaps, isEmpty, rangeStartMs, rangeEndMs, totalSpanMs]);

  const desktopTicks = useMemo(
    () => buildAxisTicks(rangeStartMs, rangeEndMs, timezone, false),
    [rangeStartMs, rangeEndMs, timezone],
  );
  const mobileTicks = useMemo(
    () => buildAxisTicks(rangeStartMs, rangeEndMs, timezone, true),
    [rangeStartMs, rangeEndMs, timezone],
  );

  const selectedWindowResetNeeded = Boolean(selectedHourRange);

  return (
    <section aria-label="Day time partition summary" className="space-y-3">
      {/* Range Selector & Inline Active / Away / No data Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="relative flex items-center gap-3">
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={presetMenuOpen}
            onClick={() => setPresetMenuOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 font-medium tabular-nums text-[var(--tasks-text-primary)] hover:text-[var(--tasks-accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tasks-accent)] rounded"
          >
            <span>{rangeLabel}</span>
            <ChevronDown className="h-3.5 w-3.5 text-[var(--tasks-text-secondary)]" />
          </button>

          {presetMenuOpen && (
            <div
              role="listbox"
              aria-label="Select timeline range"
              className="absolute left-0 top-7 z-30 min-w-[200px] rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-card)] py-1 shadow-xl text-xs"
            >
              <button
                type="button"
                onClick={() => {
                  onSelectHourRange(null);
                  onToggleFullDay(false);
                  setPresetMenuOpen(false);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[var(--tasks-canvas)] text-[var(--tasks-text-primary)]"
              >
                Recorded span
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectHourRange(null);
                  onToggleFullDay(true);
                  setPresetMenuOpen(false);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[var(--tasks-canvas)] text-[var(--tasks-text-primary)]"
              >
                Full day (00:00–24:00)
              </button>
              {hourly.length >= 18 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectHourRange({ startIndex: 8, endIndex: 12 });
                      setPresetMenuOpen(false);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[var(--tasks-canvas)] text-[var(--tasks-text-secondary)]"
                  >
                    Morning (08:00–13:00)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectHourRange({ startIndex: 13, endIndex: 18 });
                      setPresetMenuOpen(false);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[var(--tasks-canvas)] text-[var(--tasks-text-secondary)]"
                  >
                    Afternoon (13:00–19:00)
                  </button>
                </>
              )}
            </div>
          )}

          {!isEmpty && (
            <button
              type="button"
              onClick={() => {
                if (selectedWindowResetNeeded) {
                  onSelectHourRange(null);
                  onToggleFullDay(false);
                } else {
                  onToggleFullDay(!showFullDay);
                }
              }}
              className="font-medium text-[var(--tasks-accent)] hover:underline underline-offset-2"
            >
              {selectedWindowResetNeeded
                ? "Reset range"
                : showFullDay
                  ? "Show recorded span"
                  : "Show full day"}
            </button>
          )}

          {hoveredSegment && (
            <span className="hidden md:inline-block truncate max-w-[260px] text-[11px] text-[var(--tasks-text-secondary)]">
              {hoveredSegment.label}
            </span>
          )}
        </div>

        {/* Inline Summary Legend (no boxed cards) */}
        {!isEmpty && (
          <>
            <div className="hidden sm:flex items-center gap-4 tabular-nums">
              <span className="font-medium text-[var(--tasks-text-primary)]">
                Active {formatCompactDuration(partition.activeMs)}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[var(--tasks-text-secondary)]">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-[3px]"
                  style={{ backgroundColor: "var(--timeline-cat-away)" }}
                  aria-hidden="true"
                />
                <span>Away {formatCompactDuration(partition.awayMs)}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-[var(--tasks-text-secondary)]">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-[3px] border border-[var(--tasks-divider)] timeline-hatch-nodata"
                  aria-hidden="true"
                />
                <span>No data {formatCompactDuration(missingMs)}</span>
              </span>
            </div>

            <span className="sm:hidden tabular-nums font-medium text-[var(--tasks-text-secondary)]">
              {formatCompactDuration(partition.activeMs)} active
            </span>
          </>
        )}
      </div>

      {/* Horizontal Proportional Timeline Bar */}
      <div
        className="relative h-7 sm:h-8 w-full rounded-[6px] border border-[var(--tasks-divider)] bg-[var(--tasks-sidebar)]/70 overflow-hidden"
        onMouseLeave={() => setHoveredSegment(null)}
      >
        {barSegments.map((seg) => (
          <button
            key={seg.key}
            type="button"
            title={seg.label}
            aria-label={seg.label}
            onMouseEnter={() => setHoveredSegment(seg)}
            onClick={(e) => onSelectEntry?.(seg.selection, e.currentTarget)}
            className={`absolute top-0 bottom-0 border-r border-[var(--tasks-canvas)]/70 transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--tasks-accent)] ${
              seg.isGap ? "timeline-hatch-nodata" : ""
            }`}
            style={{
              left: `${seg.leftPct}%`,
              width: `max(2px, ${seg.widthPct}%)`,
              ...(seg.colorVar ? { backgroundColor: seg.colorVar } : {}),
            }}
          />
        ))}
      </div>

      {/* Clock Ticks Row */}
      <div className="hidden sm:block relative h-4 text-[11px] font-mono tabular-nums text-[var(--tasks-text-secondary)]">
        {desktopTicks.map((t, i) => (
          <span
            key={`${t.label}-${i}`}
            className="absolute top-0"
            style={
              t.pct === 0
                ? { left: 0 }
                : t.pct === 100
                  ? { right: 0 }
                  : { left: `${t.pct}%`, transform: "translateX(-50%)" }
            }
          >
            {t.label}
          </span>
        ))}
      </div>
      <div className="block sm:hidden relative h-4 text-[11px] font-mono tabular-nums text-[var(--tasks-text-secondary)]">
        {mobileTicks.map((t, i) => (
          <span
            key={`${t.label}-m-${i}`}
            className="absolute top-0"
            style={
              t.pct === 0
                ? { left: 0 }
                : t.pct === 100
                  ? { right: 0 }
                  : { left: `${t.pct}%`, transform: "translateX(-50%)" }
            }
          >
            {t.label}
          </span>
        ))}
      </div>

      {/* Mobile Away / No data Inline Legend under Bar */}
      {!isEmpty && (
        <div className="flex sm:hidden items-center gap-4 text-xs tabular-nums text-[var(--tasks-text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-[3px]"
              style={{ backgroundColor: "var(--timeline-cat-away)" }}
              aria-hidden="true"
            />
            <span>Away {formatCompactDuration(partition.awayMs)}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-[3px] border border-[var(--tasks-divider)] timeline-hatch-nodata"
              aria-hidden="true"
            />
            <span>No data {formatCompactDuration(missingMs)}</span>
          </span>
        </div>
      )}

      {/* Calm Provisional / Updating Banner */}
      {stale && !isEmpty && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-sidebar)]/55 px-4 py-2.5 text-xs"
        >
          <span className="text-[var(--tasks-text-secondary)]">
            Showing the last saved activity
            {lastSyncedAt ? ` from ${formatClockTime(lastSyncedAt, timezone)}` : ""} while we
            refresh this day.
          </span>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="font-medium text-[var(--tasks-accent)] hover:underline underline-offset-2 shrink-0"
            >
              Refresh
            </button>
          )}
        </div>
      )}
    </section>
  );
}
