"use client";

import React from "react";
import Link from "next/link";
import { Radio, ArrowRight } from "lucide-react";
import { useTimeline } from "@features/timeline/api/queries";
import { useLiveTelemetry } from "@features/timeline/hooks/use-live-telemetry";
import { useActivitySummary } from "@features/dashboard/api/queries";
import { DataBadge, Kicker, ListRow, Panel } from "@shared/components/primitives";

export interface DockedTelemetryPanelProps {
  targetDate?: string;
  className?: string;
}

export function DockedTelemetryPanel({
  targetDate,
  className = "",
}: DockedTelemetryPanelProps) {
  const telemetry = useLiveTelemetry();
  const timelineQuery = useTimeline(targetDate);
  const activityQuery = useActivitySummary();

  const timelineData = timelineQuery.data;
  const currentActivity = timelineData?.currentActivity;
  const activeApp = telemetry.activeApp || currentActivity?.application || null;
  const activeDomain = telemetry.activeDomain || currentActivity?.domain || null;
  const activeTitle = telemetry.windowTitle || telemetry.activeTabTitle || currentActivity?.title || null;

  const totalActiveMinutes = activityQuery.data?.activeTime
    ? Math.round(activityQuery.data.activeTime / 60)
    : timelineData?.totalDurationMs
    ? Math.round(timelineData.totalDurationMs / 60000)
    : 0;

  const formatHoursMinutes = (totalMinutes: number) => {
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    if (h === 0) return `${m}m`;
    if (m === 0) return `${h}h`;
    return `${h}h ${m}m`;
  };

  // Recent segments
  const segments = timelineData?.segments ?? [];
  const recentItems = segments.slice(-8).reverse();

  // Modality rollups from TimelineSummary
  const summary = timelineData?.summary;
  const modalityRollups: Array<{ label: string; durMs: number; toneClass: string }> = [
    { label: "Development", durMs: summary?.developmentMs ?? 0, toneClass: "bg-accent-default" },
    { label: "Reading & Research", durMs: summary?.readingResearchMs ?? 0, toneClass: "bg-truth-observation" },
    { label: "Writing & Docs", durMs: summary?.writingDocumentationMs ?? 0, toneClass: "bg-truth-intention" },
    { label: "Communication", durMs: summary?.communicationModalityMs ?? 0, toneClass: "bg-truth-reflection" },
    { label: "Media & Other", durMs: summary?.mediaConsumptionMs ?? 0, toneClass: "bg-text-muted" },
  ].filter((m) => m.durMs > 0);

  return (
    <div
      className={`h-full flex flex-col bg-bg-card border-l border-border-subtle overflow-hidden ${className}`}
    >
      {/* Header */}
      <div className="p-4 border-b border-border-subtle space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                telemetry.connected ? "bg-truth-observation" : "bg-border-strong"
              }`}
            />
            <Kicker>Observed Telemetry</Kicker>
          </div>
          <DataBadge variant={telemetry.connected ? "success" : "neutral"}>
            {telemetry.connected ? "Sensor Active" : "Waiting"}
          </DataBadge>
        </div>

        {/* Current live window / application */}
        <div className="p-2.5 rounded-[var(--radius-sm)] bg-bg-secondary border border-border-subtle">
          <div className="flex items-center gap-1.5 text-[12px] text-text-secondary mb-1">
            <Radio
              size={12}
              className={
                telemetry.connected ? "text-truth-observation shrink-0" : "text-text-muted shrink-0"
              }
            />
            <span className="font-medium">Active Window</span>
          </div>
          {activeApp || activeDomain ? (
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-text-primary truncate">
                {activeDomain || activeApp}
              </div>
              {activeTitle && activeTitle !== activeApp && (
                <div className="text-[12px] text-text-muted truncate mt-0.5">
                  {activeTitle}
                </div>
              )}
            </div>
          ) : (
            <p className="text-[12px] text-text-muted">No active window signal detected</p>
          )}
        </div>
      </div>

      {/* Body: Activity breakdown & chronological stream */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Total Time Tile */}
        <Panel dense className="bg-bg-secondary">
          <div className="flex items-center justify-between gap-2">
            <div className="space-y-0.5">
              <Kicker>Objective Computer Time</Kicker>
              <div className="text-xl font-mono tabular-nums font-semibold text-truth-observation">
                {formatHoursMinutes(totalActiveMinutes)}
              </div>
            </div>
            <div className="text-right">
              <span className="text-[11px] text-text-muted block">Sensor</span>
              <span className="text-[12px] font-medium text-text-secondary">ActivityWatch</span>
            </div>
          </div>
        </Panel>

        {/* Modality breakdown (if available) */}
        {modalityRollups.length > 0 && (
          <div className="space-y-2">
            <Kicker>Modalities</Kicker>
            <div className="space-y-2">
              {modalityRollups.map((m) => {
                const durMin = Math.round(m.durMs / 60000);
                const pct =
                  totalActiveMinutes > 0
                    ? Math.min(100, Math.round((durMin / totalActiveMinutes) * 100))
                    : 0;

                return (
                  <div key={m.label} className="space-y-1">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-text-secondary flex items-center gap-1.5 min-w-0 truncate">
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${m.toneClass}`} />
                        <span className="truncate">{m.label}</span>
                      </span>
                      <span className="font-mono tabular-nums text-[12px] text-text-muted shrink-0">
                        {formatHoursMinutes(durMin)} ({pct}%)
                      </span>
                    </div>
                    <div className="w-full bg-bg-secondary h-1 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-150 ${m.toneClass}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Chronological Stream */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Kicker>Recent Observations</Kicker>
            <span className="text-[12px] text-text-muted font-mono tabular-nums">
              {recentItems.length}
            </span>
          </div>

          {recentItems.length === 0 ? (
            <Panel dense className="bg-bg-secondary text-center text-[12px] text-text-muted">
              No recent activity blocks captured yet today.
            </Panel>
          ) : (
            <Panel padded={false} className="overflow-hidden">
              <div className="divide-y divide-border-subtle">
                {recentItems.map((seg, idx) => {
                  const durationMin = Math.max(1, Math.round(seg.durationMs / 60000));
                  return (
                    <ListRow key={seg.id || `${seg.start}-${idx}`} interactive={false} className="py-2 px-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-medium text-text-primary truncate">
                          {seg.application || seg.title || "Activity"}
                        </div>
                        {seg.title && seg.title !== seg.application && (
                          <div className="text-[12px] text-text-muted truncate">
                            {seg.title}
                          </div>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-mono tabular-nums text-[12px] text-text-secondary block">
                          {durationMin}m
                        </span>
                        <span className="text-[11px] uppercase tracking-wider text-text-muted block">
                          {seg.category}
                        </span>
                      </div>
                    </ListRow>
                  );
                })}
              </div>
            </Panel>
          )}
        </div>
      </div>

      {/* Footer link to full timeline */}
      <div className="p-3 border-t border-border-subtle bg-bg-card shrink-0">
        <Link
          href="/timeline"
          className="w-full h-9 flex items-center justify-center gap-1.5 px-3 rounded-[var(--radius-sm)] text-[13px] font-medium text-text-secondary hover:text-text-primary bg-bg-secondary border border-border-default hover:border-border-hover transition-colors duration-150"
        >
          <span>Open Full Timeline Mirror</span>
          <ArrowRight size={13} />
        </Link>
      </div>
    </div>
  );
}
