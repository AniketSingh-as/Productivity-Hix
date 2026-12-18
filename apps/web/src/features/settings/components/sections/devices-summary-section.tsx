"use client";

import React from "react";
import Link from "next/link";
import { useAuthDevices } from "../../api/queries";

function formatSeenRelative(iso: string | null, timezone: string): string {
  if (!iso) return "No signal recorded";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "Unknown";
  try {
    return new Intl.DateTimeFormat("en-GB", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: timezone,
    }).format(dt);
  } catch {
    return dt.toISOString().slice(0, 16).replace("T", " ");
  }
}

function classifyHeartbeat(iso: string | null): "Active" | "Idle / disconnected" | "No signal" {
  if (!iso) return "No signal";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "No signal";
  return Date.now() - ms < 5 * 60_000 ? "Active" : "Idle / disconnected";
}

export function DevicesSummarySection({ timezone }: { timezone: string }) {
  const devicesQuery = useAuthDevices();
  const data = devicesQuery.data;
  const desktops = data?.desktopDevices ?? [];
  const browsers = data?.browserInstallations ?? [];

  return (
    <div className="space-y-8">
      <section aria-labelledby="settings-devices-heading" className="space-y-1">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-border-subtle">
          <div>
            <h2
              id="settings-devices-heading"
              className="text-[20px] font-semibold tracking-tight text-text-primary"
            >
              Devices
            </h2>
            <p className="text-[13px] text-text-secondary mt-1">
              Verified collector connections and last confirmed upload per source.
            </p>
          </div>
          <Link
            href="/devices"
            className="text-[13px] font-medium text-[var(--accent-default)] hover:underline shrink-0 self-start sm:self-center"
          >
            Manage devices
          </Link>
        </div>

        {devicesQuery.isError && !data ? (
          <div
            role="alert"
            className="my-4 rounded-[8px] border border-[var(--color-danger)]/30 bg-[var(--color-danger-subtle)] p-4 flex items-center justify-between gap-3 text-[13px]"
          >
            <span className="text-[var(--color-danger)]">
              Unable to verify paired devices right now.
            </span>
            <button
              type="button"
              onClick={() => void devicesQuery.refetch()}
              className="px-3 py-1 rounded-[6px] border border-border-default bg-bg-card text-text-primary font-medium"
            >
              Retry
            </button>
          </div>
        ) : devicesQuery.isLoading && !data ? (
          <p className="py-4 text-[13px] text-text-secondary">
            Checking paired collectors…
          </p>
        ) : desktops.length === 0 && browsers.length === 0 ? (
          <p className="py-4 text-[13px] text-text-secondary">
            No desktop collectors or browser extensions are paired yet. Open{" "}
            <Link href="/devices" className="text-[var(--accent-default)] hover:underline">
              Manage devices
            </Link>{" "}
            to connect one.
          </p>
        ) : (
          <div className="divide-y divide-border-subtle">
            {desktops.map((d) => {
              const state = classifyHeartbeat(d.lastActiveAt);
              return (
                <div
                  key={d.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[13px]"
                >
                  <div className="space-y-0.5">
                    <div className="text-[15px] font-medium text-text-primary">
                      {d.name} <span className="text-text-secondary font-normal">({d.platform})</span>
                    </div>
                    <p className="text-text-secondary">
                      Last upload: {formatSeenRelative(d.lastActiveAt, timezone)}
                    </p>
                  </div>
                  <span
                    className={`font-medium shrink-0 ${
                      state === "Active"
                        ? "text-[var(--color-truth-observation)]"
                        : state === "No signal"
                        ? "text-text-muted"
                        : "text-text-secondary"
                    }`}
                  >
                    {state}
                  </span>
                </div>
              );
            })}

            {browsers.map((b) => {
              const state = classifyHeartbeat(b.lastSeenAt);
              return (
                <div
                  key={b.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[13px]"
                >
                  <div className="space-y-0.5">
                    <div className="text-[15px] font-medium text-text-primary">
                      {b.browser} extension{" "}
                      <span className="text-text-secondary font-mono text-[12px] font-normal">
                        v{b.version}
                      </span>
                    </div>
                    <p className="text-text-secondary">
                      Last upload: {formatSeenRelative(b.lastSeenAt, timezone)}
                    </p>
                  </div>
                  <span
                    className={`font-medium shrink-0 ${
                      state === "Active"
                        ? "text-[var(--color-truth-observation)]"
                        : state === "No signal"
                        ? "text-text-muted"
                        : "text-text-secondary"
                    }`}
                  >
                    {state}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section aria-labelledby="settings-devices-legend" className="space-y-2 text-[13px] text-text-secondary">
        <h3
          id="settings-devices-legend"
          className="text-[15px] font-semibold text-text-primary"
        >
          How collector states differ
        </h3>
        <ul className="space-y-1.5 list-disc list-inside leading-relaxed">
          <li>
            <strong className="text-text-primary font-medium">Disconnected / idle:</strong> The collector has not uploaded events in the last 5 minutes (computer asleep, closed, or offline).
          </li>
          <li>
            <strong className="text-text-primary font-medium">Paused:</strong> Recording was manually paused inside the browser extension&apos;s More menu or desktop agent.
          </li>
          <li>
            <strong className="text-text-primary font-medium">No signal:</strong> Paired with this account, but no batch has been confirmed yet.
          </li>
        </ul>
      </section>
    </div>
  );
}
