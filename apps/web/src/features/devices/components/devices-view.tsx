"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Globe,
  Laptop,
  Radio,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
} from "lucide-react";
import { getWebSocketBaseUrl } from "@shared/api/client";
import { PageContainer } from "@shared/components/layout";
import { syncActivity, useLiveTelemetry } from "@features/timeline";
import { useAuthDevices, useRevokeDeviceMutation } from "@features/settings";
import { verifyDeviceCode } from "../api/client";

function formatSeenAt(iso: string | null): string {
  if (!iso) return "No upload recorded yet";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Unknown";
  return d.toLocaleString();
}

export function DevicesView() {
  const telemetry = useLiveTelemetry();
  const devicesQuery = useAuthDevices();
  const revokeDevice = useRevokeDeviceMutation();

  const [pairingCode, setPairingCode] = useState("");
  const [pairingLoading, setPairingLoading] = useState(false);
  const [pairingSuccess, setPairingSuccess] = useState(false);
  const [pairingError, setPairingError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [revokingKey, setRevokingKey] = useState<string | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  const isConnected = telemetry.connected;
  const isRecentlyActive =
    telemetry.secondsAgo !== null && telemetry.secondsAgo < 15;

  const desktopDevices = devicesQuery.data?.desktopDevices ?? [];
  const browserInstallations = devicesQuery.data?.browserInstallations ?? [];
  const hasDesktopConnected = desktopDevices.length > 0;
  const hasBrowserConnected = browserInstallations.length > 0;

  const handlePair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pairingCode.trim()) return;
    setPairingLoading(true);
    setPairingError(null);
    try {
      await verifyDeviceCode(pairingCode.trim().toUpperCase());
      setPairingSuccess(true);
      void devicesQuery.refetch();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to authorize device. Verify the code.";
      setPairingError(msg);
    } finally {
      setPairingLoading(false);
    }
  };

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      await syncActivity();
      void devicesQuery.refetch();
    } catch {
      // Non-fatal
    } finally {
      setSyncing(false);
    }
  };

  const handleRevoke = async (kind: "desktop" | "browser", id: string) => {
    const key = `${kind}:${id}`;
    setRevokingKey(key);
    setRevokeError(null);
    try {
      await revokeDevice.mutateAsync({ kind, id });
    } catch (err) {
      setRevokeError(
        err instanceof Error ? err.message : "Could not revoke device authorization.",
      );
    } finally {
      setRevokingKey(null);
    }
  };

  return (
    <PageContainer maxWidth="content" className="space-y-8 pb-12">
      {/* Header */}
      <header className="pb-4 border-b border-border-subtle">
        <h1 className="text-[28px] leading-[1.2] font-semibold tracking-tight text-text-primary">
          Devices
        </h1>
        <p className="text-[14px] text-text-secondary mt-1">
          Authorized collectors, heartbeat telemetry, and pairing diagnostics
        </p>
      </header>

      {revokeError && (
        <div
          role="alert"
          className="rounded-[8px] border border-[var(--color-danger)]/30 bg-[var(--color-danger-subtle)] px-4 py-3 text-[13px] text-[var(--color-danger)]"
        >
          {revokeError}
        </div>
      )}

      {/* 2-Column Grid */}
      <div className="grid grid-cols-12 gap-6">
        {/* Left Column: Paired Desktop & Extension Sources + Pairing */}
        <div className="col-span-12 lg:col-span-6 space-y-6">
          {/* Desktop Agents */}
          <section className="bg-bg-card border border-border-subtle rounded-[8px] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-[8px] bg-bg-secondary border border-border-subtle flex items-center justify-center text-[var(--accent-default)]">
                  <Laptop size={16} aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-[15px] font-semibold text-text-primary">
                    Desktop Collectors
                  </h2>
                  <p className="text-[12px] text-text-secondary">
                    Paired native desktop agents
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[6px] text-[12px] font-medium border border-border-default bg-bg-secondary text-text-primary">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    hasDesktopConnected && isRecentlyActive
                      ? "bg-[var(--color-truth-observation)]"
                      : "bg-text-muted"
                  }`}
                />
                {!hasDesktopConnected
                  ? "None paired"
                  : isRecentlyActive
                  ? "Live"
                  : isConnected
                  ? "Idle"
                  : "Disconnected"}
              </span>
            </div>

            {devicesQuery.isError ? (
              <div className="text-[13px] text-[var(--color-danger)] flex items-center justify-between">
                <span>Could not load paired desktop collectors.</span>
                <button
                  type="button"
                  onClick={() => void devicesQuery.refetch()}
                  className="underline font-medium"
                >
                  Retry
                </button>
              </div>
            ) : desktopDevices.length === 0 ? (
              <p className="text-[13px] text-text-secondary">
                No desktop agent is paired with this account yet.
              </p>
            ) : (
              <div className="divide-y divide-border-subtle border-t border-b border-border-subtle">
                {desktopDevices.map((d) => (
                  <div key={d.id} className="py-3 flex items-center justify-between gap-3 text-[13px]">
                    <div className="min-w-0">
                      <p className="font-medium text-text-primary truncate">
                        {d.name} ({d.platform})
                      </p>
                      <p className="text-[12px] text-text-secondary truncate">
                        {d.osVersion ? `${d.osVersion} · ` : ""}Last seen: {formatSeenAt(d.lastActiveAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={revokingKey === `desktop:${d.id}`}
                      onClick={() => void handleRevoke("desktop", d.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-border-default text-[12px] text-text-secondary hover:text-[var(--color-danger)] hover:border-[var(--color-danger)]/40 disabled:opacity-50 shrink-0"
                    >
                      <Trash2 size={12} aria-hidden="true" />
                      <span>Revoke</span>
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-[8px] bg-bg-secondary border border-border-subtle p-3.5 space-y-2 text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-secondary">Current Foreground App</span>
                <span className="font-mono text-text-primary truncate max-w-[220px]">
                  {telemetry.activeApp || "None observed"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-secondary">Realtime Socket</span>
                <span className="font-mono text-[var(--accent-default)] truncate max-w-[220px]">
                  {isConnected ? getWebSocketBaseUrl() : "Disconnected"}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={handleManualSync}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 rounded-[8px] border border-border-default bg-bg-secondary px-3 py-1.5 text-[13px] font-medium text-text-primary hover:bg-bg-tertiary disabled:opacity-50"
              >
                <RefreshCw
                  size={13}
                  className={syncing ? "animate-spin" : ""}
                  aria-hidden="true"
                />
                Force Resync
              </button>
              <span className="text-[12px] text-text-secondary font-mono tabular-nums">
                {telemetry.secondsAgo !== null
                  ? `Last heartbeat ${telemetry.secondsAgo}s ago`
                  : "Awaiting heartbeat"}
              </span>
            </div>
          </section>

          {/* Browser Extensions */}
          <section className="bg-bg-card border border-border-subtle rounded-[8px] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-[8px] bg-bg-secondary border border-border-subtle flex items-center justify-center text-text-secondary">
                  <Globe size={16} aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-[15px] font-semibold text-text-primary">
                    Browser Extensions
                  </h2>
                  <p className="text-[12px] text-text-secondary">
                    Paired ProductiveHix browser collectors
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[6px] text-[12px] font-medium border border-border-default bg-bg-secondary text-text-primary">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    hasBrowserConnected ? "bg-[var(--color-truth-observation)]" : "bg-text-muted"
                  }`}
                />
                {hasBrowserConnected ? `${browserInstallations.length} paired` : "None paired"}
              </span>
            </div>

            {browserInstallations.length === 0 ? (
              <p className="text-[13px] text-text-secondary">
                No browser extension installation paired yet.
              </p>
            ) : (
              <div className="divide-y divide-border-subtle border-t border-b border-border-subtle">
                {browserInstallations.map((b) => (
                  <div key={b.id} className="py-3 flex items-center justify-between gap-3 text-[13px]">
                    <div className="min-w-0">
                      <p className="font-medium text-text-primary truncate">
                        {b.browser} extension <span className="font-mono text-[12px]">v{b.version}</span>
                      </p>
                      <p className="text-[12px] text-text-secondary truncate">
                        Last seen: {formatSeenAt(b.lastSeenAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={revokingKey === `browser:${b.id}`}
                      onClick={() => void handleRevoke("browser", b.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-border-default text-[12px] text-text-secondary hover:text-[var(--color-danger)] hover:border-[var(--color-danger)]/40 disabled:opacity-50 shrink-0"
                    >
                      <Trash2 size={12} aria-hidden="true" />
                      <span>Revoke</span>
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-[8px] bg-bg-secondary border border-border-subtle p-3.5 space-y-2 text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-secondary">Live Observed Domain</span>
                <span className="font-mono text-[var(--accent-default)] truncate max-w-[220px]">
                  {telemetry.activeDomain || "No browser activity in live stream"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-secondary">URL Query Handling</span>
                <span className="text-text-primary">
                  Query parameters omitted; paths/titles require collector opt-out
                </span>
              </div>
            </div>
          </section>

          {/* Desktop Bridge Pairing */}
          <section className="bg-bg-card border border-border-subtle rounded-[8px] p-5 space-y-3.5">
            <div className="flex items-center gap-2">
              <ShieldCheck size={16} className="text-[var(--accent-default)]" aria-hidden="true" />
              <h2 className="text-[15px] font-semibold text-text-primary">
                Pair New Desktop Collector
              </h2>
            </div>
            <p className="text-[13px] text-text-secondary leading-relaxed">
              Enter the authorization code displayed by your desktop collector to link its telemetry to your account.
            </p>

            {pairingSuccess ? (
              <div className="flex items-center gap-2 p-3 rounded-[8px] bg-bg-secondary text-text-primary border border-border-strong text-[13px]">
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>Device authorized. Telemetry stream registered.</span>
              </div>
            ) : (
              <form
                onSubmit={handlePair}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  type="text"
                  value={pairingCode}
                  onChange={(e) => setPairingCode(e.target.value.toUpperCase())}
                  placeholder="PHIX-XXXX"
                  maxLength={10}
                  aria-label="Device pairing code"
                  className="flex-1 rounded-[8px] border border-border-default bg-bg-secondary px-3 py-2 font-mono text-[13px] tracking-wider text-text-primary outline-none focus:border-[var(--accent-default)] uppercase"
                />
                <button
                  type="submit"
                  disabled={pairingLoading || !pairingCode.trim()}
                  className="rounded-[8px] bg-[var(--accent-cta)] text-[var(--accent-foreground)] px-4 py-2 text-[13px] font-medium hover:opacity-90 disabled:opacity-50"
                >
                  {pairingLoading ? "Verifying…" : "Authorize Device"}
                </button>
              </form>
            )}

            {pairingError && (
              <div className="flex items-center gap-2 text-[13px] text-[var(--color-danger)]">
                <AlertCircle size={14} aria-hidden="true" />
                <span>{pairingError}</span>
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Live Event Stream & Verified Pipeline */}
        <div className="col-span-12 lg:col-span-6 space-y-6">
          <section className="bg-bg-card border border-border-subtle rounded-[8px] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Terminal size={15} className="text-[var(--accent-default)]" aria-hidden="true" />
                <h2 className="text-[14px] font-semibold text-text-primary">
                  Recent Realtime Stream (Session Buffer)
                </h2>
              </div>
              <div className="flex items-center gap-2 text-[12px] text-text-secondary font-mono tabular-nums">
                <Radio size={12} aria-hidden="true" />
                <span>{telemetry.eventCount} events</span>
              </div>
            </div>

            <div className="rounded-[8px] bg-bg-default border border-border-subtle p-3 space-y-2 max-h-[380px] overflow-y-auto font-mono text-[12px]">
              {telemetry.recentEvents.length > 0 ? (
                telemetry.recentEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-2.5 rounded-[6px] bg-bg-card border border-border-subtle flex flex-col gap-1 text-text-secondary"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--accent-default)] font-semibold">
                        [{ev.source}:{ev.type}]
                      </span>
                      <span className="text-text-muted tabular-nums">
                        {new Date(ev.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                          hour12: false,
                        })}
                      </span>
                    </div>
                    <span className="text-text-primary truncate font-medium">
                      {ev.title}
                    </span>
                  </div>
                ))
              ) : (
                <div className="p-6 text-center text-text-secondary text-[13px] space-y-1">
                  <p>No realtime telemetry events received in this tab yet.</p>
                </div>
              )}
            </div>
          </section>

          <section className="bg-bg-card border border-border-subtle rounded-[8px] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Database size={15} className="text-[var(--accent-default)]" aria-hidden="true" />
              <h2 className="text-[14px] font-semibold text-text-primary">
                Verified Ingestion &amp; Storage Topology
              </h2>
            </div>
            <div className="divide-y divide-border-subtle text-[13px]">
              <div className="py-2.5 flex justify-between gap-2">
                <span className="text-text-secondary">Batch Ingestion</span>
                <span className="text-text-primary font-medium">HTTPS JSON (/api/telemetry/batch)</span>
              </div>
              <div className="py-2.5 flex justify-between gap-2">
                <span className="text-text-secondary">Source of Truth</span>
                <span className="text-text-primary font-medium">PostgreSQL via Prisma</span>
              </div>
              <div className="py-2.5 flex justify-between gap-2">
                <span className="text-text-secondary">Analytical Store</span>
                <span className="text-text-primary font-mono text-[12px]">DuckDB (data/analytics.duckdb)</span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </PageContainer>
  );
}
