"use client";

import React from "react";
import Link from "next/link";
import type { ActivitySummary } from "@repo/types";
import type { RecentActivityProjection } from "../types";
import {
  formatClockHHMM,
  formatObservedActiveTime,
  redactRecentContext,
  resolveActivityDotColor,
} from "../lib/home-metrics";

interface RecentActivityListProps {
  recentData: RecentActivityProjection | undefined;
  recentLoading: boolean;
  recentError: boolean;
  timezone: string;
  onRetryRecent: () => void;
}

function RecentActivityRows({
  recentData,
  recentLoading,
  recentError,
  timezone,
  onRetryRecent,
}: RecentActivityListProps) {
  if (recentError && !recentData) {
    return (
      <div className="py-3 flex items-center justify-between gap-3 text-[13px] text-text-secondary">
        <span>Recent activity unavailable.</span>
        <button
          type="button"
          onClick={onRetryRecent}
          className="font-medium text-[var(--accent-default)] hover:underline"
        >
          Retry
        </button>
      </div>
    );
  }

  if (recentLoading && !recentData) {
    return (
      <p className="py-3 text-[13px] text-text-secondary">
        Checking recent activity…
      </p>
    );
  }

  const items = recentData?.items ?? [];
  const hasDevices =
    (recentData?.desktopDeviceCount ?? 0) > 0 ||
    (recentData?.browserInstallationCount ?? 0) > 0;

  if (items.length === 0) {
    if (!hasDevices && recentData) {
      return (
        <div className="py-3 flex items-center justify-between gap-3 text-[13px] text-text-secondary">
          <span>No collectors connected yet.</span>
          <Link
            href="/devices"
            className="font-medium text-[var(--accent-default)] hover:underline shrink-0"
          >
            View devices
          </Link>
        </div>
      );
    }
    return (
      <p className="py-3 text-[13px] text-text-secondary">
        No recent observations confirmed today.
      </p>
    );
  }

  return (
    <div className="divide-y divide-border-subtle">
      {items.slice(0, 3).map((entry) => {
        const primaryLabel =
          entry.application && entry.application !== "unknown"
            ? entry.application
            : entry.domain ?? "Activity";
        const contextLabel = redactRecentContext(entry.contextLabel, entry.domain);

        return (
          <div
            key={entry.id}
            className="py-2.5 grid grid-cols-[minmax(0,112px)_minmax(0,1fr)_auto] items-center gap-3 text-[13px]"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${resolveActivityDotColor(entry)}`}
                aria-hidden="true"
              />
              <span className="font-medium text-text-primary truncate">
                {primaryLabel}
              </span>
            </div>
            <span className="text-text-secondary truncate">{contextLabel}</span>
            <span className="text-text-secondary tabular-nums font-mono shrink-0">
              {formatClockHHMM(entry.startedAt, timezone)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

interface DashboardActivityRailProps {
  recentData: RecentActivityProjection | undefined;
  recentLoading: boolean;
  recentError: boolean;
  summaryData: ActivitySummary | undefined;
  summaryLoading: boolean;
  summaryError: boolean;
  timezone: string;
  variant: "rail" | "no-plan-split";
  onRetryRecent: () => void;
  onRetrySummary: () => void;
}

export function DashboardActivityRail({
  recentData,
  recentLoading,
  recentError,
  summaryData,
  summaryLoading,
  summaryError,
  timezone,
  variant,
  onRetryRecent,
  onRetrySummary,
}: DashboardActivityRailProps) {
  const activeFormatted = formatObservedActiveTime(summaryData?.activeTime);

  const renderSummaryValue = () => {
    if (summaryError && !summaryData) {
      return (
        <span className="inline-flex items-center gap-2 text-[13px]">
          <span className="text-text-secondary">Unavailable</span>
          <button
            type="button"
            onClick={onRetrySummary}
            className="font-medium text-[var(--accent-default)] hover:underline"
          >
            Retry
          </button>
        </span>
      );
    }
    if (summaryLoading && !summaryData) {
      return <span className="text-text-secondary">—</span>;
    }
    return activeFormatted ?? "0m";
  };

  if (variant === "no-plan-split") {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.27fr)_minmax(0,1fr)] gap-8 pt-6">
        <section aria-labelledby="home-recent-activity-heading" className="space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h2
              id="home-recent-activity-heading"
              className="text-[18px] font-semibold tracking-tight text-text-primary"
            >
              Recent activity
            </h2>
            <Link
              href="/timeline"
              className="text-[13px] font-medium text-[var(--accent-default)] hover:underline"
            >
              Open Timeline
            </Link>
          </div>
          <RecentActivityRows
            recentData={recentData}
            recentLoading={recentLoading}
            recentError={recentError}
            timezone={timezone}
            onRetryRecent={onRetryRecent}
          />
        </section>

        <section
          aria-labelledby="home-today-so-far-heading"
          className="space-y-3 lg:border-l lg:border-border-subtle lg:pl-8 min-w-0"
        >
          <h2
            id="home-today-so-far-heading"
            className="text-[18px] font-semibold tracking-tight text-text-primary"
          >
            Today so far
          </h2>
          <div className="space-y-1">
            {summaryError && !summaryData ? (
              <div className="flex items-center gap-3">
                <span className="text-[20px] font-semibold text-text-secondary">
                  Unavailable
                </span>
                <button
                  type="button"
                  onClick={onRetrySummary}
                  className="text-[13px] font-medium text-[var(--accent-default)] hover:underline"
                >
                  Retry
                </button>
              </div>
            ) : (
              <div
                className="text-[28px] sm:text-[32px] leading-[1.15] font-semibold text-text-primary font-mono tabular-nums"
                data-testid="home-observed-activity-total"
              >
                {summaryLoading && !summaryData ? "—" : activeFormatted ?? "0m"}
              </div>
            )}
            <p className="text-[13px] text-text-secondary">Recorded computer activity</p>
          </div>
          <p className="text-[13px] text-text-secondary pt-1">
            Your plan can stay empty while you work.
          </p>
        </section>
      </div>
    );
  }

  return (
    <section aria-labelledby="home-recent-activity-heading" className="space-y-3 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <h2
          id="home-recent-activity-heading"
          className="text-[18px] font-semibold tracking-tight text-text-primary"
        >
          Recent activity
        </h2>
        <Link
          href="/timeline"
          className="text-[13px] font-medium text-[var(--accent-default)] hover:underline"
        >
          Open Timeline
        </Link>
      </div>

      <RecentActivityRows
        recentData={recentData}
        recentLoading={recentLoading}
        recentError={recentError}
        timezone={timezone}
        onRetryRecent={onRetryRecent}
      />

      <div className="border-t border-border-subtle pt-3 flex items-center justify-between gap-3 text-[14px]">
        <span className="text-text-secondary">Recorded computer activity</span>
        <span
          className="font-semibold text-text-primary font-mono tabular-nums"
          data-testid="home-observed-activity-total"
        >
          {renderSummaryValue()}
        </span>
      </div>
    </section>
  );
}
