"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { RotateCcw, X } from "lucide-react";
import {
  downloadAccountExport,
  downloadTelemetryExport,
  triggerBlobDownload,
} from "../../api/client";
import type { ExportProgressState } from "../../types";

const IDLE_EXPORT: ExportProgressState = {
  status: "idle",
  bytesReceived: 0,
  eventsCount: null,
  truncated: false,
  snapshotBefore: null,
  nextCursor: null,
  error: null,
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function PrivacySection() {
  const [activityPanelOpen, setActivityPanelOpen] = useState(false);
  const [accountPanelOpen, setAccountPanelOpen] = useState(false);

  const [telemetryFormat, setTelemetryFormat] = useState<"ndjson" | "json">("ndjson");
  const [telemetryRange, setTelemetryRange] = useState<"all" | "7d" | "30d">("30d");

  const [telemetryState, setTelemetryState] = useState<ExportProgressState>(IDLE_EXPORT);
  const [accountState, setAccountState] = useState<ExportProgressState>(IDLE_EXPORT);

  const telemetryAbortRef = useRef<AbortController | null>(null);
  const accountAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      telemetryAbortRef.current?.abort();
      accountAbortRef.current?.abort();
    };
  }, []);

  const handleStartTelemetryExport = async () => {
    telemetryAbortRef.current?.abort();
    const controller = new AbortController();
    telemetryAbortRef.current = controller;

    let from: string | undefined;
    if (telemetryRange === "7d") {
      from = new Date(Date.now() - 7 * 86_400_000).toISOString();
    } else if (telemetryRange === "30d") {
      from = new Date(Date.now() - 30 * 86_400_000).toISOString();
    }

    setTelemetryState({ ...IDLE_EXPORT, status: "running" });

    try {
      const result = await downloadTelemetryExport({
        format: telemetryFormat,
        from,
        limit: 5000,
        signal: controller.signal,
        onProgress: ({ bytesReceived, eventsCount }) => {
          setTelemetryState((prev) => ({
            ...prev,
            status: "running",
            bytesReceived,
            eventsCount,
          }));
        },
      });
      triggerBlobDownload(result.blob, result.filename);
      setTelemetryState({
        status: "done",
        bytesReceived: result.bytesReceived,
        eventsCount: result.eventsCount,
        truncated: result.truncated,
        snapshotBefore: result.snapshotBefore,
        nextCursor: result.nextCursor,
        error: null,
      });
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        setTelemetryState((prev) => ({
          ...prev,
          status: "cancelled",
          error: null,
        }));
        return;
      }
      setTelemetryState((prev) => ({
        ...prev,
        status: "error",
        error: err instanceof Error ? err.message : "Could not export activity history.",
      }));
    }
  };

  const handleCancelTelemetryExport = () => {
    telemetryAbortRef.current?.abort();
  };

  const handleStartAccountExport = async () => {
    accountAbortRef.current?.abort();
    const controller = new AbortController();
    accountAbortRef.current = controller;

    setAccountState({ ...IDLE_EXPORT, status: "running" });
    try {
      const result = await downloadAccountExport({
        signal: controller.signal,
        onProgress: ({ bytesReceived }) => {
          setAccountState((prev) => ({
            ...prev,
            status: "running",
            bytesReceived,
          }));
        },
      });
      triggerBlobDownload(result.blob, result.filename);
      setAccountState({
        status: "done",
        bytesReceived: result.bytesReceived,
        eventsCount: null,
        truncated: result.truncated,
        snapshotBefore: result.snapshotBefore,
        nextCursor: null,
        error: null,
      });
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        setAccountState((prev) => ({
          ...prev,
          status: "cancelled",
          error: null,
        }));
        return;
      }
      setAccountState((prev) => ({
        ...prev,
        status: "error",
        error: err instanceof Error ? err.message : "Could not export account data.",
      }));
    }
  };

  const handleCancelAccountExport = () => {
    accountAbortRef.current?.abort();
  };

  return (
    <div className="space-y-8">
      {/* Privacy and collection disclosure */}
      <section aria-labelledby="settings-privacy-heading" className="space-y-1">
        <h2
          id="settings-privacy-heading"
          className="text-[20px] font-semibold tracking-tight text-text-primary pb-3 border-b border-border-subtle"
        >
          Privacy and data
        </h2>

        <div className="divide-y divide-border-subtle">
          <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <span className="text-[15px] font-medium text-text-primary block">
                Browser activity
              </span>
              <p className="text-[13px] text-text-secondary">
                The extension can send a site, page title, and URL path (with query parameters removed when configured).
              </p>
            </div>
            <Link
              href="/devices"
              className="text-[13px] font-medium text-[var(--accent-default)] hover:underline shrink-0 self-start sm:self-center"
            >
              View devices
            </Link>
          </div>

          <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <span className="text-[15px] font-medium text-text-primary block">
                Desktop activity
              </span>
              <p className="text-[13px] text-text-secondary">
                Connected computers can report foreground app names and window titles.
              </p>
            </div>
            <Link
              href="/devices"
              className="text-[13px] font-medium text-[var(--accent-default)] hover:underline shrink-0 self-start sm:self-center"
            >
              View devices
            </Link>
          </div>

          <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <span className="text-[15px] font-medium text-text-primary block">
                Private window exclusion
              </span>
              <p className="text-[13px] text-text-secondary">
                Check the active collector before relying on this protection. Query parameters may be stripped without hiding page titles or desktop window titles.
              </p>
            </div>
            <span className="text-[13px] font-medium text-[var(--color-danger)] shrink-0 self-start sm:self-center">
              Unverified
            </span>
          </div>

          <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <span className="text-[15px] font-medium text-text-primary block">
                Analytical store location
              </span>
              <p className="text-[13px] text-text-secondary">
                API DuckDB analytics cache defaults to <code className="font-mono text-[12px]">data/analytics.duckdb</code> relative to the API working directory (or <code className="font-mono text-[12px]">DUCKDB_PATH</code> if configured).
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Separate Exports with Scope, Sensitivity, Format, Progress, Cancel, Retry */}
      <section aria-labelledby="settings-export-heading" className="space-y-1">
        <h2
          id="settings-export-heading"
          className="text-[20px] font-semibold tracking-tight text-text-primary pb-3 border-b border-border-subtle"
        >
          Export
        </h2>

        <div className="divide-y divide-border-subtle">
          {/* Activity history export */}
          <div className="py-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-1">
                <span className="text-[15px] font-medium text-text-primary block">
                  Activity history
                </span>
                <p className="text-[13px] text-text-secondary">
                  Contains recorded activity events and may include sensitive window or page titles.
                </p>
              </div>
              <button
                type="button"
                aria-expanded={activityPanelOpen}
                onClick={() => setActivityPanelOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[8px] border border-border-default bg-bg-card text-[13px] font-medium text-text-primary hover:bg-bg-secondary shrink-0 self-start sm:self-center"
              >
                <RotateCcw className="w-3.5 h-3.5 text-text-secondary" aria-hidden="true" />
                <span>Review export</span>
              </button>
            </div>

            {activityPanelOpen && (
              <div className="rounded-[8px] border border-border-default bg-bg-card p-4 space-y-3 text-[13px]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <span className="font-medium text-text-primary block">Scope &amp; limits</span>
                    <p className="text-text-secondary mt-0.5">
                      Consistent snapshot up to 5,000 events per file (max 25,000 supported by API). Truncation is disclosed explicitly if reached.
                    </p>
                  </div>
                  <div>
                    <span className="font-medium text-text-primary block">Sensitivity</span>
                    <p className="text-text-secondary mt-0.5">
                      Includes stored event timestamps, app/domain metadata, and stored titles; device secrets are excluded.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <label className="flex items-center gap-2 text-text-secondary">
                    <span>Range</span>
                    <select
                      aria-label="Activity export range"
                      value={telemetryRange}
                      onChange={(e) => setTelemetryRange(e.target.value as "all" | "7d" | "30d")}
                      disabled={telemetryState.status === "running"}
                      className="px-2.5 py-1 rounded-[6px] border border-border-default bg-bg-default text-text-primary"
                    >
                      <option value="7d">Last 7 days</option>
                      <option value="30d">Last 30 days</option>
                      <option value="all">All recorded (bounded)</option>
                    </select>
                  </label>

                  <label className="flex items-center gap-2 text-text-secondary">
                    <span>Format</span>
                    <select
                      aria-label="Activity export format"
                      value={telemetryFormat}
                      onChange={(e) => setTelemetryFormat(e.target.value as "ndjson" | "json")}
                      disabled={telemetryState.status === "running"}
                      className="px-2.5 py-1 rounded-[6px] border border-border-default bg-bg-default text-text-primary"
                    >
                      <option value="ndjson">NDJSON (streaming)</option>
                      <option value="json">JSON</option>
                    </select>
                  </label>

                  <div className="flex items-center gap-2 ml-auto">
                    {telemetryState.status === "running" ? (
                      <button
                        type="button"
                        onClick={handleCancelTelemetryExport}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-border-strong bg-bg-secondary text-text-primary font-medium hover:bg-bg-tertiary"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                        Cancel export
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleStartTelemetryExport()}
                        className="px-3.5 py-1.5 rounded-[8px] bg-[var(--accent-cta)] text-[var(--accent-foreground)] font-medium hover:opacity-90"
                      >
                        {telemetryState.status === "error" ? "Retry download" : "Download activity"}
                      </button>
                    )}
                  </div>
                </div>

                {telemetryState.status === "running" && (
                  <p className="text-text-secondary tabular-nums">
                    Downloading stream… {formatBytes(telemetryState.bytesReceived)}
                    {telemetryState.eventsCount != null ? ` (${telemetryState.eventsCount} events)` : ""}
                  </p>
                )}

                {telemetryState.status === "done" && (
                  <div className="space-y-1 text-text-secondary">
                    <p className="text-[var(--color-truth-observation)] font-medium">
                      Download complete ({formatBytes(telemetryState.bytesReceived)}
                      {telemetryState.eventsCount != null ? `, ${telemetryState.eventsCount} events` : ""}).
                    </p>
                    {telemetryState.truncated && (
                      <p className="text-[var(--color-warning)]">
                        Export stopped at the 5,000-event batch limit. Additional older events exist (next cursor: {telemetryState.nextCursor ?? "available"}).
                      </p>
                    )}
                  </div>
                )}

                {telemetryState.status === "cancelled" && (
                  <p className="text-text-secondary">Activity export cancelled.</p>
                )}

                {telemetryState.status === "error" && (
                  <div role="alert" className="text-[var(--color-danger)]">
                    {telemetryState.error}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Account data export */}
          <div className="py-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-1">
                <span className="text-[15px] font-medium text-text-primary block">
                  Account data
                </span>
                <p className="text-[13px] text-text-secondary">
                  Includes plans, tasks, sessions, check-ins, learning records, rules, and device labels in JSON.
                </p>
              </div>
              <button
                type="button"
                aria-expanded={accountPanelOpen}
                onClick={() => setAccountPanelOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[8px] border border-border-default bg-bg-card text-[13px] font-medium text-text-primary hover:bg-bg-secondary shrink-0 self-start sm:self-center"
              >
                <RotateCcw className="w-3.5 h-3.5 text-text-secondary" aria-hidden="true" />
                <span>Review export</span>
              </button>
            </div>

            {accountPanelOpen && (
              <div className="rounded-[8px] border border-border-default bg-bg-card p-4 space-y-3 text-[13px]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <span className="font-medium text-text-primary block">Scope &amp; format</span>
                    <p className="text-text-secondary mt-0.5">
                      JSON snapshot before export start, up to 5,000 rows per collection (allowlisted columns).
                    </p>
                  </div>
                  <div>
                    <span className="font-medium text-text-primary block">Sensitivity</span>
                    <p className="text-text-secondary mt-0.5">
                      Contains your notes, check-ins, and reflections; token hashes, OAuth secrets, and device secrets are excluded.
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  {accountState.status === "running" ? (
                    <button
                      type="button"
                      onClick={handleCancelAccountExport}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-border-strong bg-bg-secondary text-text-primary font-medium hover:bg-bg-tertiary"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      Cancel export
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleStartAccountExport()}
                      className="px-3.5 py-1.5 rounded-[8px] bg-[var(--accent-cta)] text-[var(--accent-foreground)] font-medium hover:opacity-90"
                    >
                      {accountState.status === "error" ? "Retry download" : "Download account JSON"}
                    </button>
                  )}
                </div>

                {accountState.status === "running" && (
                  <p className="text-text-secondary tabular-nums">
                    Preparing download…
                  </p>
                )}

                {accountState.status === "done" && (
                  <div className="space-y-1 text-text-secondary">
                    <p className="text-[var(--color-truth-observation)] font-medium">
                      Download complete ({formatBytes(accountState.bytesReceived)}).
                    </p>
                    {accountState.truncated && (
                      <p className="text-[var(--color-warning)]">
                        One or more collections reached the 5,000-row snapshot cap.
                      </p>
                    )}
                  </div>
                )}

                {accountState.status === "cancelled" && (
                  <p className="text-text-secondary">Account export cancelled.</p>
                )}

                {accountState.status === "error" && (
                  <div role="alert" className="text-[var(--color-danger)]">
                    {accountState.error}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
