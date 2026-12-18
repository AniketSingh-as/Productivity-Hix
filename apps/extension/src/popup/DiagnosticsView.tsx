import { useState } from "react";
import { ArrowLeft, Check, Copy, RefreshCw } from "lucide-react";
import { type ExtensionStatus, triggerSync } from "../api/client";
import { buildRedactedDiagnosticsText } from "./lib/today-selector";

export interface DiagnosticsViewProps {
  status?: ExtensionStatus | null;
  onBack: () => void;
  onRefresh: () => void;
}

function formatIsoShort(iso?: string | null): string {
  if (!iso) return "None";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function extractSafeHost(rawUrl?: string): string {
  if (!rawUrl) return "Unconfigured";
  try {
    return new URL(rawUrl).host;
  } catch {
    return "Invalid origin";
  }
}

export function DiagnosticsView({ status, onBack, onRefresh }: DiagnosticsViewProps) {
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleRetrySync = async () => {
    setSyncing(true);
    setSyncNote(null);
    try {
      const next = await triggerSync();
      onRefresh();
      if (next.lastError?.code) {
        setSyncNote(`Sync ended with code ${next.lastError.code}`);
      } else if (next.eventsQueued === 0) {
        setSyncNote("Queue is up to date.");
      } else {
        setSyncNote(`${next.eventsQueued} records still queued.`);
      }
    } catch {
      setSyncNote("Could not reach background worker for sync.");
    } finally {
      setSyncing(false);
    }
  };

  const handleCopyRedacted = async () => {
    const text = buildRedactedDiagnosticsText(status);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setSyncNote("Clipboard permission denied.");
    }
  };

  const desktopStatus = status?.desktop?.connected
    ? status.desktop.activityWatchRunning
      ? "Connected (AW active)"
      : "Connected (AW idle)"
    : status?.desktop?.paired
      ? "Paired · offline"
      : "Not paired";

  return (
    <main className="content">
      <div className="view-header">
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            className="icon-button"
            onClick={onBack}
            aria-label="Back to More"
          >
            <ArrowLeft size={15} />
          </button>
          <div>
            <h1 className="view-title">Diagnostics</h1>
            <p className="view-subtitle">Connection &amp; upload receipts</p>
          </div>
        </div>
      </div>

      {syncNote ? (
        <div className="banner" role="status">
          <span>{syncNote}</span>
        </div>
      ) : null}

      <section className="diagnostics">
        <div className="diag-row">
          <span className="diag-label">API host</span>
          <span className="diag-value">
            {extractSafeHost(status?.apiUrl)} ·{" "}
            <strong style={{ color: status?.apiReachable ? "var(--success)" : "var(--danger)" }}>
              {status?.apiReachable ? "Reachable" : "Offline"}
            </strong>
          </span>
        </div>

        <div className="diag-row">
          <span className="diag-label">Account</span>
          <span className="diag-value">
            {status?.authenticated ? "Linked" : "Unpaired"}
          </span>
        </div>

        <div className="diag-row">
          <span className="diag-label">Queued records</span>
          <span className="diag-value">{status?.eventsQueued ?? 0}</span>
        </div>

        <div className="diag-row">
          <span className="diag-label">Last successful upload</span>
          <span className="diag-value">
            {status?.lastUpload
              ? `${formatIsoShort(status.lastUpload.timestamp)} (${status.lastUpload.count})`
              : "None yet"}
          </span>
        </div>

        <div className="diag-row">
          <span className="diag-label">Last upload attempt</span>
          <span className="diag-value">
            {status?.lastAttempt
              ? `${formatIsoShort(status.lastAttempt.timestamp)} · ${status.lastAttempt.status ?? "err"}`
              : "None"}
          </span>
        </div>

        <div className="diag-row">
          <span className="diag-label">Last error</span>
          <span className="diag-value">
            {status?.lastError?.code ?? "None"}
          </span>
        </div>

        <div className="diag-row">
          <span className="diag-label">Desktop watcher</span>
          <span className="diag-value">{desktopStatus}</span>
        </div>
      </section>

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <button
          type="button"
          className="primary-button full"
          onClick={() => void handleRetrySync()}
          disabled={syncing}
        >
          <RefreshCw size={14} aria-hidden="true" />
          <span>{syncing ? "Syncing..." : "Retry sync"}</span>
        </button>

        <button
          type="button"
          className="secondary-button full"
          onClick={() => void handleCopyRedacted()}
        >
          {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
          <span>{copied ? "Copied redacted details" : "Copy redacted details"}</span>
        </button>
      </div>

      <p style={{ margin: 0, fontSize: 12, color: "var(--text-muted)" }}>
        Copied diagnostics exclude personal URLs, window titles, installation IDs, and tokens.
      </p>
    </main>
  );
}
