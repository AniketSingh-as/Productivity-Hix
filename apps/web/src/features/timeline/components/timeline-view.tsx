"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { TimelineBlock, TimelineGapItem, TimelinePartition } from "@repo/types";
import { useQueryClient } from "@tanstack/react-query";
import {
  BarChart2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  List,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Volume2,
} from "lucide-react";
import { syncActivity } from "../api/client";
import { timelineQueries, useTimeline } from "../api/queries";
import { useLiveTelemetry } from "../hooks/use-live-telemetry";
import { CategoriesRulesManager } from "./categories-rules-manager";
import { CreateRuleModal } from "./create-rule-modal";
import { TimelineBreakdown } from "./timeline-breakdown";
import {
  TimelineDrawer,
  type DrawerSelection,
  type RuleDraftFromBlock,
} from "./timeline-drawer";
import { TimelineCategoryIcon } from "./timeline-category-icon";
import { TimelinePartitionChart } from "./timeline-partition-chart";
import {
  ACTIVITY_TYPE_LABELS,
  formatClockTime,
  formatCompactDuration,
  formatDisplayDate,
  formatFriendlyAppName,
  formatTableDuration,
  getBlockVisualMeta,
  getModalityMeta,
  modalityConfig,
} from "./timeline-theme";

export { modalityConfig };

type ActiveTab = "activity" | "breakdown" | "rules";

type StreamEntry =
  | { kind: "block"; startMs: number; endMs: number; block: TimelineBlock }
  | { kind: "gap"; startMs: number; endMs: number; gap: TimelineGapItem };

function shiftLocalDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) return dateStr;
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function getLocalDayBoundsFallback(dateStr: string): { startMs: number; endMs: number } {
  const [y, m, d] = dateStr.split("-").map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) {
    const now = new Date();
    const s = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0).getTime();
    return { startMs: s, endMs: s + 24 * 3600_000 };
  }
  const s = Date.UTC(y, m - 1, d, 0, 0, 0);
  return { startMs: s, endMs: s + 24 * 3600_000 };
}

export function TimelineView() {
  const todayStr = useMemo(() => new Date().toLocaleDateString("en-CA"), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [activeTab, setActiveTab] = useState<ActiveTab>("activity");
  const [searchQuery, setSearchQuery] = useState("");
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [showAwayAndGaps, setShowAwayAndGaps] = useState(true);
  const [showFullDay, setShowFullDay] = useState(false);
  const [selectedHourRange, setSelectedHourRange] = useState<{
    startIndex: number;
    endIndex: number;
  } | null>(null);

  const [drawerSelection, setDrawerSelection] = useState<DrawerSelection | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [ruleModalDraft, setRuleModalDraft] = useState<RuleDraftFromBlock | null>(null);

  const [syncing, setSyncing] = useState(false);

  const queryClient = useQueryClient();
  const timelineQuery = useTimeline(selectedDate);
  const live = useLiveTelemetry({ trackSecondsAgo: true });

  const data = timelineQuery.data;
  const timezone = data?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const blocks = useMemo(() => data?.blocks ?? [], [data?.blocks]);
  const gaps = useMemo(() => data?.gaps ?? [], [data?.gaps]);
  const hourly = useMemo(() => data?.hourly ?? [], [data?.hourly]);

  const partition: TimelinePartition = useMemo(
    () =>
      data?.partition ?? {
        activeMs: data?.totalDurationMs ?? 0,
        awayMs: 0,
        unavailableMs: 0,
        noDataMs: 0,
        totalWindowMs: data?.totalDurationMs ?? 0,
      },
    [data],
  );

  const breakdown = useMemo(
    () =>
      data?.breakdown ?? {
        totalActiveMs: partition.activeMs,
        categories: [],
        applications: [],
      },
    [data?.breakdown, partition.activeMs],
  );

  const isEmptyDay = blocks.length === 0 && gaps.length === 0;

  // Displayed horizontal time-range bar bounds
  const { rangeStartMs, rangeEndMs } = useMemo(() => {
    if (selectedHourRange && hourly.length > 0) {
      const s = hourly[selectedHourRange.startIndex];
      const e = hourly[selectedHourRange.endIndex];
      if (s && e) {
        return { startMs: Date.parse(s.hourStart), endMs: Date.parse(e.hourEnd) };
      }
    }

    const fallback = getLocalDayBoundsFallback(selectedDate);
    const fullStart = data?.window?.fullDayStart
      ? Date.parse(data.window.fullDayStart)
      : fallback.startMs;
    const fullEnd = data?.window?.fullDayEnd ? Date.parse(data.window.fullDayEnd) : fallback.endMs;

    if (showFullDay || isEmptyDay) {
      return { rangeStartMs: fullStart, rangeEndMs: fullEnd };
    }

    const recStartRaw = data?.window?.recordedStartTime ?? data?.window?.startTime;
    const recEndRaw = data?.window?.recordedEndTime ?? data?.window?.endTime;
    if (recStartRaw && recEndRaw) {
      const rs = Date.parse(recStartRaw);
      const re = Date.parse(recEndRaw);
      if (Number.isFinite(rs) && Number.isFinite(re) && re > rs) {
        return {
          rangeStartMs: rs,
          rangeEndMs: Math.max(re, rs + 60 * 60_000),
        };
      }
    }

    return { rangeStartMs: fullStart, rangeEndMs: fullEnd };
  }, [selectedHourRange, hourly, selectedDate, data?.window, showFullDay, isEmptyDay]) as {
    rangeStartMs: number;
    rangeEndMs: number;
  };

  // Normalize destructured windowFilterMs when selectedHourRange exists
  const windowFilterMs = useMemo(() => {
    if (!selectedHourRange || hourly.length === 0) return null;
    const s = hourly[selectedHourRange.startIndex];
    const e = hourly[selectedHourRange.endIndex];
    if (!s || !e) return null;
    return {
      startMs: Date.parse(s.hourStart),
      endMs: Date.parse(e.hourEnd),
    };
  }, [selectedHourRange, hourly]);

  const presentFamilies = useMemo(() => {
    const map = new Map<string, { family: string; durationMs: number }>();
    for (const blk of blocks) {
      if (blk.isAfkBlock) continue;
      const fam = blk.modality.primary?.value ?? "unknown";
      const cur = map.get(fam);
      if (cur) {
        cur.durationMs += blk.wallClockDurationMs;
      } else {
        map.set(fam, { family: fam, durationMs: blk.wallClockDurationMs });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.durationMs - a.durationMs);
  }, [blocks]);

  const filteredStream = useMemo<StreamEntry[]>(() => {
    const items: StreamEntry[] = [];
    for (const b of blocks) {
      items.push({
        kind: "block",
        startMs: Date.parse(b.startTime),
        endMs: Date.parse(b.endTime),
        block: b,
      });
    }
    for (const g of gaps) {
      items.push({
        kind: "gap",
        startMs: Date.parse(g.startTime),
        endMs: Date.parse(g.endTime),
        gap: g,
      });
    }
    items.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

    const q = searchQuery.trim().toLowerCase();

    return items.filter((item) => {
      if (windowFilterMs) {
        if (item.endMs <= windowFilterMs.startMs || item.startMs >= windowFilterMs.endMs) {
          return false;
        }
      }

      if (item.kind === "gap") {
        if (!showAwayAndGaps) return false;
        if (categoryFilter) return false;
        if (!q) return true;
        const gapHay = `no data no activity recorded gap ${item.gap.explanation?.reasonCode ?? ""} ${
          item.gap.explanation?.note ?? ""
        }`.toLowerCase();
        return gapHay.includes(q);
      }

      const b = item.block;
      if (b.isAfkBlock) {
        if (!showAwayAndGaps || categoryFilter) return false;
        if (!q) return true;
        return "away from computer afk idle break".includes(q);
      }

      const mod = b.modality.primary?.value ?? "unknown";
      if (categoryFilter && mod !== categoryFilter) return false;

      if (q) {
        const friendly = formatFriendlyAppName(b.primaryApplication);
        const hay = `${b.primaryApplication} ${friendly} ${b.cleanTitle} ${b.domain ?? ""} ${
          b.modality.context?.value ?? ""
        } ${b.intentLink?.taskTitle ?? ""} ${getModalityMeta(mod).label} ${
          b.activityType ? ACTIVITY_TYPE_LABELS[b.activityType] ?? b.activityType : ""
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [blocks, gaps, windowFilterMs, showAwayAndGaps, categoryFilter, searchQuery]);

  const handleDateChange = (nextDate: string) => {
    setSelectedDate(nextDate);
    setSelectedHourRange(null);
    setShowFullDay(false);
    setCategoryFilter(null);
    setDrawerSelection(null);
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      await syncActivity();
      await queryClient.invalidateQueries({ queryKey: timelineQueries.all() });
    } finally {
      setSyncing(false);
    }
  };

  const handleOpenDrawer = (selection: DrawerSelection, el: HTMLElement) => {
    triggerRef.current = el;
    setDrawerSelection(selection);
  };

  const handleCreateRuleFromBlock = (draft: RuleDraftFromBlock) => {
    setDrawerSelection(null);
    setRuleModalDraft(draft);
    setRuleModalOpen(true);
  };

  const isToday = selectedDate === todayStr;

  const statusText = data?.stale
    ? "Updating"
    : data?.lastSyncedAt
      ? `Synced at ${formatClockTime(data.lastSyncedAt, timezone)}`
      : live.connected && isToday
        ? "Synced"
        : "Saved";

  const activeFilterCount = (categoryFilter ? 1 : 0) + (!showAwayAndGaps ? 1 : 0);

  const getActivitySummaryText = (b: TimelineBlock): string => {
    const mod = b.modality.primary?.value ?? "unknown";
    const meta = getModalityMeta(mod);
    const typeLabel =
      b.activityType && b.activityType !== "unknown" && b.activityType !== "idle_away"
        ? ACTIVITY_TYPE_LABELS[b.activityType] ?? b.activityType
        : meta.shortLabel;
    const contextPart = b.modality.context?.value;
    if (contextPart) return `${typeLabel} · ${contextPart}`;
    if (b.domain && b.cleanTitle && b.cleanTitle !== "Unknown") return b.cleanTitle;
    if (b.cleanTitle && b.cleanTitle !== "Unknown" && mod !== "unknown") {
      return `${typeLabel} · ${b.cleanTitle}`;
    }
    if (mod === "unknown") {
      return b.cleanTitle && b.cleanTitle !== "Unknown" ? b.cleanTitle : "Unclassified";
    }
    return typeLabel;
  };

  return (
    <div className="min-h-screen bg-[var(--tasks-canvas)] text-[var(--tasks-text-primary)]">
      <div className="mx-auto max-w-6xl px-4 sm:px-8 py-6 sm:py-8 space-y-6">
        {/* TOP HEADER (Matches Activity/Breakdown/Rules/Mobile mockups) */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 min-w-0">
            <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight">Timeline</h1>

            {/* Inline Date Selector (Shown on Activity & Breakdown; hidden on Rules per design kit) */}
            {activeTab !== "rules" && (
              <div className="inline-flex items-center gap-1 text-xs text-[var(--tasks-text-primary)]">
                <button
                  type="button"
                  aria-label="Previous day"
                  onClick={() => handleDateChange(shiftLocalDate(selectedDate, -1))}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--tasks-text-secondary)] hover:bg-[var(--tasks-sidebar)] hover:text-[var(--tasks-text-primary)]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <label className="relative inline-flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-[var(--tasks-sidebar)] cursor-pointer">
                  <Calendar className="h-3.5 w-3.5 text-[var(--tasks-text-secondary)]" />
                  <span className="hidden sm:inline font-medium">
                    {formatDisplayDate(selectedDate, "full")}
                  </span>
                  <span className="sm:hidden font-medium">
                    {formatDisplayDate(selectedDate, "short")}
                  </span>
                  <input
                    id="timeline-date-input"
                    name="timelineDate"
                    type="date"
                    aria-label="Select timeline date"
                    value={selectedDate}
                    max={todayStr}
                    onChange={(e) => e.target.value && handleDateChange(e.target.value)}
                    className="absolute inset-0 opacity-0 cursor-pointer"
                  />
                </label>

                <button
                  type="button"
                  aria-label="Next day"
                  disabled={isToday}
                  onClick={() => handleDateChange(shiftLocalDate(selectedDate, 1))}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--tasks-text-secondary)] hover:bg-[var(--tasks-sidebar)] hover:text-[var(--tasks-text-primary)] disabled:opacity-30"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {/* Right Header Action */}
          <div className="flex items-center gap-3 shrink-0">
            {activeTab === "rules" ? (
              <button
                type="button"
                onClick={() => {
                  setRuleModalDraft(null);
                  setRuleModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--tasks-button-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--tasks-button-text)] hover:opacity-95"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New rule</span>
              </button>
            ) : (
              <>
                <span
                  data-testid="timeline-status-pill"
                  className="hidden sm:inline-flex items-center gap-2 text-xs text-[var(--tasks-text-secondary)]"
                >
                  <span
                    className={`inline-block h-2 w-2 rounded-full ${
                      data?.stale
                        ? "bg-[var(--timeline-cat-administration)] animate-pulse"
                        : "bg-[var(--tasks-done)]"
                    }`}
                    aria-hidden="true"
                  />
                  <span>{statusText}</span>
                </span>
                <button
                  type="button"
                  aria-label="Sync timeline"
                  onClick={handleSync}
                  disabled={syncing}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--tasks-divider)] text-[var(--tasks-text-secondary)] hover:bg-[var(--tasks-sidebar)] hover:text-[var(--tasks-text-primary)] disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                </button>
              </>
            )}
          </div>
        </header>

        {/* NAVIGATION TABS (Icon + Label, full-width hairline) */}
        <nav
          aria-label="Timeline sections"
          role="tablist"
          className="flex items-center gap-6 border-b border-[var(--tasks-divider)]"
        >
          {(
            [
              { id: "activity", label: "Activity", Icon: List },
              { id: "breakdown", label: "Breakdown", Icon: BarChart2 },
              { id: "rules", label: "Rules", Icon: SlidersHorizontal },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(id)}
                className={`relative inline-flex items-center gap-2 pb-3 text-[13px] font-medium transition-colors border-b-2 -mb-[1px] ${
                  active
                    ? "border-[var(--tasks-accent)] text-[var(--tasks-text-primary)]"
                    : "border-transparent text-[var(--tasks-text-secondary)] hover:text-[var(--tasks-text-primary)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        {/* LOADING / ERROR STATES */}
        {timelineQuery.isLoading && activeTab !== "rules" && (
          <div className="space-y-4" aria-busy="true">
            <div className="h-16 rounded-lg bg-[var(--tasks-card)] animate-pulse" />
            <div className="h-64 rounded-lg bg-[var(--tasks-card)] animate-pulse" />
          </div>
        )}

        {timelineQuery.isError && activeTab !== "rules" && (
          <div
            role="alert"
            className="rounded-xl border border-red-500/40 bg-red-500/10 p-5 flex items-center justify-between gap-3 text-xs"
          >
            <div>
              <p className="font-semibold text-red-400">Could not load timeline for {selectedDate}</p>
              <p className="mt-0.5 text-[var(--tasks-text-secondary)]">
                {timelineQuery.error instanceof Error
                  ? timelineQuery.error.message
                  : "Network error"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => timelineQuery.refetch()}
              className="rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-card)] px-3 py-1.5 font-medium"
            >
              Retry
            </button>
          </div>
        )}

        {/* TOP HORIZONTAL PROPORTIONAL TIMELINE BAR (Activity & Breakdown) */}
        {!timelineQuery.isLoading && !timelineQuery.isError && activeTab !== "rules" && (
          <TimelinePartitionChart
            blocks={blocks}
            gaps={gaps}
            partition={partition}
            hourly={hourly}
            window={data?.window}
            timezone={timezone}
            isEmpty={isEmptyDay}
            stale={data?.stale}
            lastSyncedAt={data?.lastSyncedAt}
            showFullDay={showFullDay}
            onToggleFullDay={setShowFullDay}
            selectedHourRange={selectedHourRange}
            onSelectHourRange={setSelectedHourRange}
            rangeStartMs={rangeStartMs}
            rangeEndMs={rangeEndMs}
            onRefresh={handleSync}
            onSelectEntry={handleOpenDrawer}
          />
        )}

        {/* TAB 1: ACTIVITY */}
        {!timelineQuery.isLoading && !timelineQuery.isError && activeTab === "activity" && (
          <div>
            {isEmptyDay ? (
              <div className="border-t border-[var(--tasks-divider)] py-16 text-center space-y-4">
                <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--tasks-divider)] text-[var(--tasks-text-secondary)]">
                  <Clock className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-base font-semibold text-[var(--tasks-text-primary)]">
                    No activity recorded for this day
                  </p>
                  <p className="mx-auto max-w-md text-xs text-[var(--tasks-text-secondary)]">
                    Choose another date or check whether a device is connected.
                  </p>
                </div>
                <div className="flex items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => handleDateChange(shiftLocalDate(selectedDate, -1))}
                    className="rounded-lg bg-[var(--tasks-button-bg)] px-4 py-2 text-xs font-semibold text-[var(--tasks-button-text)] hover:opacity-95"
                  >
                    Previous day
                  </button>
                  <Link
                    href="/devices"
                    className="rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-card)] px-4 py-2 text-xs font-medium text-[var(--tasks-text-primary)] hover:bg-[var(--tasks-sidebar)]"
                  >
                    View devices
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-3 border-t border-[var(--tasks-divider)] pt-5">
                {/* Activity Subheader: Count + Search + Filters */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-baseline gap-2.5">
                    <h2 className="text-sm font-semibold text-[var(--tasks-text-primary)]">
                      Activity
                    </h2>
                    <span className="text-xs text-[var(--tasks-text-secondary)]">
                      {filteredStream.length}{" "}
                      {filteredStream.length === 1 ? "interval" : "intervals"}
                    </span>
                    {(categoryFilter || searchQuery || selectedHourRange || !showAwayAndGaps) && (
                      <button
                        type="button"
                        onClick={() => {
                          setCategoryFilter(null);
                          setSearchQuery("");
                          setSelectedHourRange(null);
                          setShowAwayAndGaps(true);
                        }}
                        className="text-xs font-medium text-[var(--tasks-accent)] hover:underline"
                      >
                        Reset
                      </button>
                    )}
                  </div>

                  <div className="relative flex items-center gap-2">
                    {/* Desktop Search */}
                    <div className="relative hidden sm:block">
                      <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--tasks-text-secondary)]" />
                      <input
                        id="activity-search-input"
                        name="activitySearch"
                        type="search"
                        aria-label="Search activity"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search activity"
                        className="w-52 rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-card)]/60 pl-8 pr-3 py-1.5 text-xs placeholder:text-[var(--tasks-text-secondary)]/70 focus:border-[var(--tasks-accent)] focus:outline-none"
                      />
                    </div>

                    {/* Mobile Search Icon Toggle */}
                    <button
                      type="button"
                      aria-label="Toggle activity search"
                      onClick={() => setMobileSearchOpen((v) => !v)}
                      className="sm:hidden inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--tasks-divider)] text-[var(--tasks-text-secondary)]"
                    >
                      <Search className="h-3.5 w-3.5" />
                    </button>

                    {/* Filters Dropdown Button */}
                    <button
                      type="button"
                      aria-expanded={filtersOpen}
                      onClick={() => setFiltersOpen((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 sm:px-3 py-1.5 text-xs font-medium transition-colors ${
                        activeFilterCount > 0 || filtersOpen
                          ? "border-[var(--tasks-accent)] bg-[var(--tasks-selected)] text-[var(--tasks-accent)]"
                          : "border-[var(--tasks-divider)] bg-[var(--tasks-card)]/60 text-[var(--tasks-text-primary)] hover:bg-[var(--tasks-sidebar)]"
                      }`}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">
                        Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
                      </span>
                    </button>

                    {filtersOpen && (
                      <div className="absolute right-0 top-10 z-30 w-64 rounded-xl border border-[var(--tasks-divider)] bg-[var(--tasks-card)] p-3.5 shadow-2xl space-y-3 text-xs">
                        <div className="space-y-1.5">
                          <span className="block font-medium text-[var(--tasks-text-secondary)]">
                            Category
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => setCategoryFilter(null)}
                              className={`rounded-md border px-2 py-1 text-[11px] ${
                                categoryFilter === null
                                  ? "border-[var(--tasks-accent)] bg-[var(--tasks-selected)] text-[var(--tasks-accent)]"
                                  : "border-[var(--tasks-divider)] text-[var(--tasks-text-secondary)]"
                              }`}
                            >
                              All
                            </button>
                            {presentFamilies.map((f) => {
                              const m = getModalityMeta(f.family);
                              const active = categoryFilter === f.family;
                              return (
                                <button
                                  key={f.family}
                                  type="button"
                                  onClick={() => setCategoryFilter(active ? null : f.family)}
                                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] ${
                                    active
                                      ? "border-[var(--tasks-accent)] bg-[var(--tasks-selected)] text-[var(--tasks-accent)]"
                                      : "border-[var(--tasks-divider)] text-[var(--tasks-text-secondary)]"
                                  }`}
                                >
                                  <span
                                    className="h-1.5 w-1.5 rounded-full"
                                    style={{ backgroundColor: m.colorVar }}
                                  />
                                  <span>{m.shortLabel}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <label className="flex items-center gap-2 pt-2 border-t border-[var(--tasks-divider)] cursor-pointer text-[var(--tasks-text-secondary)]">
                          <input
                            type="checkbox"
                            checked={showAwayAndGaps}
                            onChange={(e) => setShowAwayAndGaps(e.target.checked)}
                            className="rounded border-[var(--tasks-divider)]"
                          />
                          <span>Show away &amp; no-data intervals</span>
                        </label>
                      </div>
                    )}
                  </div>
                </div>

                {/* Mobile Search Input when Expanded */}
                {mobileSearchOpen && (
                  <div className="sm:hidden">
                    <input
                      id="activity-mobile-search-input"
                      name="activityMobileSearch"
                      type="search"
                      aria-label="Search mobile activity"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search app, domain, category..."
                      className="w-full rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-card)] px-3 py-2 text-xs focus:border-[var(--tasks-accent)] focus:outline-none"
                    />
                  </div>
                )}

                {filteredStream.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[var(--tasks-text-secondary)] border-t border-[var(--tasks-divider)]">
                    No intervals match the current filters.
                  </div>
                ) : (
                  <>
                    {/* DESKTOP TABLE (Matches Activity-dark/light.png) */}
                    <div
                      role="list"
                      aria-label="Chronological timeline entries"
                      className="hidden sm:block"
                    >
                      <div className="grid grid-cols-[120px_185px_minmax(0,1fr)_104px] gap-4 py-2.5 text-xs font-medium text-[var(--tasks-text-secondary)] border-b border-[var(--tasks-divider)]">
                        <span>Time</span>
                        <span>Application</span>
                        <span>Activity and context</span>
                        <span className="text-right pr-5">Duration</span>
                      </div>

                      <div className="divide-y divide-[var(--tasks-divider)]/75 border-b border-[var(--tasks-divider)]">
                        {filteredStream.map((entry) => {
                          if (entry.kind === "gap") {
                            const g = entry.gap;
                            const isExplained = g.reconciliationState === "EXPLAINED";
                            return (
                              <button
                                key={g.id}
                                type="button"
                                role="listitem"
                                onClick={(e) =>
                                  handleOpenDrawer({ kind: "gap", gap: g }, e.currentTarget)
                                }
                                className="group w-full grid grid-cols-[120px_185px_minmax(0,1fr)_104px] gap-4 items-center py-3 text-left text-[13px] hover:bg-[var(--tasks-sidebar)]/40 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--tasks-accent)]"
                              >
                                <span className="font-mono text-xs tabular-nums text-[var(--tasks-text-secondary)]">
                                  {formatClockTime(g.startTime, timezone)}–
                                  {formatClockTime(g.endTime, timezone)}
                                </span>

                                <span className="inline-flex items-center gap-2.5 min-w-0 text-[var(--tasks-text-secondary)]">
                                  <span
                                    className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px] border border-[var(--tasks-divider)] timeline-hatch-nodata"
                                    aria-hidden="true"
                                  />
                                  <span className="truncate">No data</span>
                                </span>

                                <span className="text-[var(--tasks-text-secondary)] truncate">
                                  {isExplained && g.explanation?.note
                                    ? g.explanation.note
                                    : "No activity recorded"}
                                </span>

                                <span className="flex items-center justify-end gap-2 tabular-nums text-xs text-[var(--tasks-text-secondary)]">
                                  <span>{formatTableDuration(g.durationMs)}</span>
                                  <ChevronRight className="h-3.5 w-3.5 opacity-45 group-hover:opacity-100" />
                                </span>
                              </button>
                            );
                          }

                          const b = entry.block;
                          const mod = b.modality.primary?.value ?? "unknown";
                          const isAway = b.isAfkBlock;
                          const visual = getBlockVisualMeta(b);
                          const appLabel = isAway
                            ? "Away"
                            : formatFriendlyAppName(b.primaryApplication);
                          const summaryLabel = isAway
                            ? "Away from computer"
                            : getActivitySummaryText(b);

                          return (
                            <button
                              key={b.id}
                              type="button"
                              role="listitem"
                              onClick={(e) =>
                                handleOpenDrawer({ kind: "block", block: b }, e.currentTarget)
                              }
                              className="group w-full grid grid-cols-[120px_185px_minmax(0,1fr)_104px] gap-4 items-center py-3 text-left text-[13px] hover:bg-[var(--tasks-sidebar)]/40 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--tasks-accent)]"
                            >
                              <span className="font-mono text-xs tabular-nums text-[var(--tasks-text-secondary)]">
                                {formatClockTime(b.startTime, timezone)}–
                                {formatClockTime(b.endTime, timezone)}
                              </span>

                              <span
                                className={`inline-flex items-center gap-2.5 min-w-0 ${
                                  isAway
                                    ? "text-[var(--tasks-text-secondary)]"
                                    : "font-medium text-[var(--tasks-text-primary)]"
                                }`}
                              >
                                <span
                                  className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px]"
                                  style={{
                                    backgroundColor: visual.bgVar,
                                    color: visual.colorVar,
                                  }}
                                  aria-hidden="true"
                                >
                                  <TimelineCategoryIcon kind={visual.icon} className="h-3 w-3" />
                                </span>
                                <span className="truncate">{appLabel}</span>
                              </span>

                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`truncate ${
                                    isAway || mod === "unknown"
                                      ? "text-[var(--tasks-text-secondary)]"
                                      : "text-[var(--tasks-text-primary)]"
                                  }`}
                                >
                                  {summaryLabel}
                                </span>
                                {b.isAudible && (
                                  <span className="inline-flex items-center gap-1 shrink-0 rounded bg-[var(--timeline-cat-media-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--timeline-cat-media)]">
                                    <Volume2 className="h-2.5 w-2.5" aria-hidden="true" />
                                    <span>Playing</span>
                                  </span>
                                )}
                                {b.intentLink?.taskId && (
                                  <span className="shrink-0 rounded bg-[var(--tasks-selected)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--tasks-accent)]">
                                    {b.intentLink.taskTitle || b.intentLink.taskId}
                                  </span>
                                )}
                                {b.secondaryAudio && b.secondaryAudio.length > 0 && (
                                  <span className="hidden lg:inline-block shrink-0 text-[11px] text-[var(--tasks-text-secondary)]">
                                    · Audio: {b.secondaryAudio[0]!.domain || b.secondaryAudio[0]!.application}
                                  </span>
                                )}
                              </div>

                              <span className="flex items-center justify-end gap-2 tabular-nums text-xs text-[var(--tasks-text-secondary)]">
                                <span>{formatTableDuration(b.wallClockDurationMs)}</span>
                                <ChevronRight className="h-3.5 w-3.5 opacity-45 group-hover:opacity-100" />
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* MOBILE COMPACT 2-LINE LIST WITH 3PX LEFT COLOR BAR (Matches Mobile-dark/light.png) */}
                    <div
                      role="list"
                      aria-label="Mobile chronological timeline entries"
                      className="sm:hidden divide-y divide-[var(--tasks-divider)]/80 border-y border-[var(--tasks-divider)]"
                    >
                      {filteredStream.map((entry) => {
                        if (entry.kind === "gap") {
                          const g = entry.gap;
                          const isExplained = g.reconciliationState === "EXPLAINED";
                          return (
                            <button
                              key={`${g.id}-m`}
                              type="button"
                              onClick={(e) =>
                                handleOpenDrawer({ kind: "gap", gap: g }, e.currentTarget)
                              }
                              className="relative w-full py-3 pl-3.5 pr-1 text-left flex flex-col gap-0.5"
                            >
                              <span
                                className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-full timeline-hatch-nodata border border-[var(--tasks-divider)]"
                                aria-hidden="true"
                              />
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="font-mono tabular-nums text-[var(--tasks-text-secondary)]">
                                    {formatClockTime(g.startTime, timezone)}–
                                    {formatClockTime(g.endTime, timezone)}
                                  </span>
                                  <span className="text-[var(--tasks-text-secondary)] truncate">
                                    No data
                                  </span>
                                </div>
                                <span className="tabular-nums text-[var(--tasks-text-secondary)] shrink-0">
                                  {formatCompactDuration(g.durationMs)}
                                </span>
                              </div>
                              <p className="text-xs text-[var(--tasks-text-secondary)] truncate">
                                {isExplained && g.explanation?.note
                                  ? g.explanation.note
                                  : "No activity recorded"}
                              </p>
                            </button>
                          );
                        }

                        const b = entry.block;
                        const visualM = getBlockVisualMeta(b);
                        const isAway = b.isAfkBlock;

                        return (
                          <button
                            key={`${b.id}-m`}
                            type="button"
                            onClick={(e) =>
                              handleOpenDrawer({ kind: "block", block: b }, e.currentTarget)
                            }
                            className="relative w-full py-3 pl-3.5 pr-1 text-left flex flex-col gap-0.5"
                          >
                            <span
                              className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-full"
                              style={{ backgroundColor: visualM.colorVar }}
                              aria-hidden="true"
                            />
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-mono tabular-nums text-[var(--tasks-text-secondary)]">
                                  {formatClockTime(b.startTime, timezone)}–
                                  {formatClockTime(b.endTime, timezone)}
                                </span>
                                <span className="font-semibold text-[var(--tasks-text-primary)] truncate">
                                  {isAway ? "Away" : formatFriendlyAppName(b.primaryApplication)}
                                </span>
                              </div>
                              <span className="tabular-nums text-[var(--tasks-text-secondary)] shrink-0">
                                {formatCompactDuration(b.wallClockDurationMs)}
                              </span>
                            </div>
                            <p className="text-xs text-[var(--tasks-text-secondary)] truncate">
                              {isAway ? "Away from computer" : getActivitySummaryText(b)}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: BREAKDOWN (Categories + Applications + By hour grid) */}
        {!timelineQuery.isLoading && !timelineQuery.isError && activeTab === "breakdown" && (
          <TimelineBreakdown
            breakdown={breakdown}
            partition={partition}
            hourly={hourly}
            timezone={timezone}
            rangeStartMs={rangeStartMs}
            rangeEndMs={rangeEndMs}
            activeFilterModality={categoryFilter}
            onSelectCategoryForActivity={(fam) => {
              setCategoryFilter(fam);
              setActiveTab("activity");
            }}
            onSelectAppForActivity={(appName) => {
              setSearchQuery(appName);
              setActiveTab("activity");
            }}
            onSelectHourIndex={(hourIdx) => {
              setSelectedHourRange({ startIndex: hourIdx, endIndex: hourIdx });
              setActiveTab("activity");
            }}
          />
        )}

        {/* TAB 3: RULES + BUILT-IN CATEGORIES + RULE EXPLORER */}
        {activeTab === "rules" && (
          <CategoriesRulesManager
            externalCreateOpen={ruleModalOpen && activeTab === "rules" && !ruleModalDraft}
            onCloseExternalCreate={() => setRuleModalOpen(false)}
            onRuleChanged={() => {
              void queryClient.invalidateQueries({ queryKey: timelineQueries.all() });
            }}
          />
        )}
      </div>

      {/* RIGHT DRAWER (Activity details / Correct this interval / Recording gap) */}
      <TimelineDrawer
        selection={drawerSelection}
        timezone={timezone}
        returnFocusTo={triggerRef.current}
        onClose={() => setDrawerSelection(null)}
        onCreateRuleFromBlock={handleCreateRuleFromBlock}
      />

      {/* QUICK NEW RULE MODAL LAUNCHED FROM DRAWER OR HEADER */}
      <CreateRuleModal
        open={ruleModalOpen && (activeTab !== "rules" || Boolean(ruleModalDraft))}
        onClose={() => {
          setRuleModalOpen(false);
          setRuleModalDraft(null);
        }}
        initialDraft={ruleModalDraft}
        onSuccess={() => {
          void queryClient.invalidateQueries({ queryKey: timelineQueries.all() });
        }}
      />
    </div>
  );
}
