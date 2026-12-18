import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  ChevronRight,
  Lock,
  Monitor,
  Sliders,
  Terminal,
  User,
} from "lucide-react";
import { type ExtensionStatus, setTrackingPaused } from "../../api/client";
import { openWebDestination } from "../lib/today-selector";

export interface MoreTabProps {
  webUrl: string;
  status?: ExtensionStatus | null;
  onOpenSettings: () => void;
  onOpenDiagnostics: () => void;
}

export function MoreTab({ webUrl, status, onOpenSettings, onOpenDiagnostics }: MoreTabProps) {
  const queryClient = useQueryClient();

  const toggleRecording = useMutation({
    mutationFn: (paused: boolean) => setTrackingPaused(paused),
    onSuccess: (nextStatus) => {
      queryClient.setQueryData(["extension-status"], nextStatus);
      void queryClient.invalidateQueries({ queryKey: ["extension-status"] });
    },
  });

  const trackingPaused = Boolean(status?.trackingPaused);
  const eventsQueued = status?.eventsQueued ?? 0;

  return (
    <main className="content">
      <div className="view-header">
        <div>
          <h1 className="view-title">Browser controls</h1>
          <p className="view-subtitle">Recording, diagnostics and destinations</p>
        </div>
      </div>

      <section className="surface-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <div className="setting-copy">
            <strong>Browser recording</strong>
            <span>{trackingPaused ? "Paused in this browser" : "Recording active tabs"}</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={!trackingPaused}
            aria-label="Toggle browser recording"
            className={`toggle ${!trackingPaused ? "on" : ""}`}
            onClick={() => toggleRecording.mutate(!trackingPaused)}
            disabled={toggleRecording.isPending || !status}
          >
            <span className="toggle-thumb" />
          </button>
        </div>

        <p style={{ margin: 0, fontSize: 12, color: "var(--text-muted)" }}>
          Only affects this browser. Queued records continue syncing cleanly; manual focus sessions and
          desktop agents run independently.
        </p>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 6,
            paddingTop: 8,
            borderTop: "1px solid var(--border-subtle)",
          }}
        >
          <span className={`connection-label ${trackingPaused ? "warn" : "good"}`}>
            {trackingPaused ? "Paused" : "Recording"}
          </span>
          <span className={`connection-label ${status?.authenticated ? "good" : "muted"}`}>
            {status?.authenticated ? "Account linked" : "Unpaired"}
          </span>
          <span className={`connection-label ${status?.apiReachable ? "good" : "bad"}`}>
            {status?.apiReachable ? "API reachable" : "API offline"}
          </span>
          <span className={`connection-label ${eventsQueued > 0 ? "warn" : "muted"}`}>
            {eventsQueued} queued
          </span>
        </div>
      </section>

      <section className="settings-card">
        <button
          type="button"
          className="setting-row"
          style={{ width: "100%", textAlign: "left" }}
          onClick={onOpenSettings}
        >
          <div className="setting-icon">
            <Sliders size={14} aria-hidden="true" />
          </div>
          <div className="setting-copy">
            <strong>Device settings</strong>
            <span>Reminders, Focus Guard limit, extension theme</span>
          </div>
          <ChevronRight size={15} color="var(--text-muted)" aria-hidden="true" />
        </button>

        <button
          type="button"
          className="setting-row"
          style={{ width: "100%", textAlign: "left" }}
          onClick={onOpenDiagnostics}
        >
          <div className="setting-icon">
            <Terminal size={14} aria-hidden="true" />
          </div>
          <div className="setting-copy">
            <strong>Diagnostics</strong>
            <span>Sync state, upload attempts, desktop status</span>
          </div>
          <ChevronRight size={15} color="var(--text-muted)" aria-hidden="true" />
        </button>

        <div className="setting-row">
          <div className="setting-icon">
            <Monitor size={14} aria-hidden="true" />
          </div>
          <div className="setting-copy">
            <strong>Desktop watcher</strong>
            <span>
              {status?.desktop?.connected
                ? status.desktop.activityWatchRunning
                  ? "Connected · ActivityWatch running"
                  : "Connected · ActivityWatch idle"
                : status?.desktop?.paired
                  ? "Paired · offline"
                  : "Not paired"}
            </span>
          </div>
          <span className={`connection-label ${status?.desktop?.connected ? "good" : "muted"}`}>
            {status?.desktop?.connected ? "Online" : "Offline"}
          </span>
        </div>

        <button
          type="button"
          className="setting-row"
          style={{ width: "100%", textAlign: "left" }}
          onClick={() => openWebDestination(webUrl, "/settings?section=privacy")}
        >
          <div className="setting-icon">
            <Lock size={14} aria-hidden="true" />
          </div>
          <div className="setting-copy">
            <strong>Privacy and exports</strong>
            <span>Data retention, private browsing &amp; downloads</span>
          </div>
          <ArrowUpRight size={14} color="var(--text-muted)" aria-hidden="true" />
        </button>

        <button
          type="button"
          className="setting-row"
          style={{ width: "100%", textAlign: "left" }}
          onClick={() => openWebDestination(webUrl, "/settings?section=account")}
        >
          <div className="setting-icon">
            <User size={14} aria-hidden="true" />
          </div>
          <div className="setting-copy">
            <strong>Account</strong>
            <span>Manage sign-in, linked devices &amp; schedule</span>
          </div>
          <ArrowUpRight size={14} color="var(--text-muted)" aria-hidden="true" />
        </button>
      </section>

      <button
        type="button"
        className="primary-button full"
        onClick={() => openWebDestination(webUrl, "/")}
      >
        <span>Open ProductiveHix</span>
        <ArrowUpRight size={14} aria-hidden="true" />
      </button>
    </main>
  );
}
