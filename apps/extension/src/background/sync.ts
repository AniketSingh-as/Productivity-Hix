import type { BatchIngestionResult, TelemetryBatch } from "@repo/telemetry";
import type { ExtensionQueue } from "./queue";
import {
  ensureDevAuth,
  getSettings,
  recordUploadAttemptFailure,
  recordUploadCompleted,
  updateSettings,
} from "../storage/settings";

export function classifySyncError(status: number | null): string {
  if (status === null) return "network";
  if (status === 401 || status === 403) return "unauthorized";
  if (status === 400 || status === 422) return "validation";
  if (status >= 500) return "server";
  return `http_${status}`;
}

export class ExtensionSyncManager {
  private isSyncing = false;
  private consecutiveFailures = 0;
  private nextAllowedSyncAt = 0;

  constructor(private readonly queue: ExtensionQueue) {}

  getQueueSize() {
    return this.queue.size();
  }

  /**
   * Flushes buffered browser telemetry events.
   * Note: Even when `trackingPaused` is true (recording stopped), pre-pause
   * already-queued records continue uploading when authorized and online,
   * while `main.ts` ensures zero new records are enqueued while paused.
   */
  async flushQueue(options?: { force?: boolean }): Promise<number> {
    if (this.isSyncing) return 0;
    const now = Date.now();
    if (!options?.force && now < this.nextAllowedSyncAt) {
      return 0;
    }

    this.isSyncing = true;

    try {
      let settings = await getSettings();

      if (!settings.deviceToken) {
        const auth = await ensureDevAuth();
        if (auth) {
          settings = await getSettings();
        }
      }

      if (!settings.deviceToken && !settings.userId) {
        await recordUploadAttemptFailure(
          401,
          "unauthorized",
          "Extension is not paired with an account.",
        );
        return 0;
      }

      const pending = await this.queue.peek(50);
      if (pending.length === 0) return 0;

      const batch: TelemetryBatch = {
        installationId: settings.installationId,
        source: "browser",
        sentAt: new Date().toISOString(),
        events: pending,
      };

      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (settings.deviceToken) {
        headers["x-device-token"] = settings.deviceToken;
        headers.Authorization = `Bearer ${settings.deviceToken}`;
      }
      if (settings.userId) {
        headers["x-user-id"] = settings.userId;
      }

      const endpoint = `${settings.apiUrl.replace(/\/$/, "")}/api/telemetry/batch`;
      const response = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(batch),
      });

      if (!response.ok) {
        this.consecutiveFailures += 1;
        const backoffMs = Math.min(300_000, 2_000 * 2 ** (this.consecutiveFailures - 1));
        this.nextAllowedSyncAt = Date.now() + backoffMs;
        const code = classifySyncError(response.status);
        await recordUploadAttemptFailure(
          response.status,
          code,
          `Upload rejected with HTTP ${response.status}`,
        );

        if (response.status === 401 && settings.deviceToken) {
          await updateSettings({ deviceToken: undefined });
          await ensureDevAuth();
        }
        return 0;
      }

      const responseBody = (await response.json().catch(() => null)) as
        | BatchIngestionResult
        | null;

      if (!responseBody || typeof responseBody !== "object") {
        this.consecutiveFailures += 1;
        await recordUploadAttemptFailure(
          response.status,
          "malformed_response",
          "Server returned malformed upload confirmation.",
        );
        return 0;
      }

      const hasExplicitIds =
        Array.isArray(responseBody.acceptedIds) || Array.isArray(responseBody.duplicateIds);

      let confirmedAckIds: string[] = [];
      if (hasExplicitIds) {
        confirmedAckIds = [
          ...(responseBody.acceptedIds ?? []),
          ...(responseBody.duplicateIds ?? []),
        ];
      } else if (
        typeof responseBody.rejected === "number" &&
        responseBody.rejected === 0 &&
        typeof responseBody.accepted === "number" &&
        typeof responseBody.duplicates === "number" &&
        responseBody.accepted + responseBody.duplicates === pending.length
      ) {
        // Explicit atomic full-batch confirmation when server confirmed zero rejections
        confirmedAckIds = pending.map((e) => e.eventId);
      }

      let acknowledged = 0;
      if (confirmedAckIds.length > 0) {
        acknowledged = await this.queue.acknowledge(confirmedAckIds);
      }

      // Drop unrecoverable rejected events returned by server schema validation so valid later events don't deadlock behind them
      const permanentRejectIds = (responseBody.rejectedDetails ?? [])
        .map((r) => r.eventId)
        .filter((id): id is string => Boolean(id));
      if (permanentRejectIds.length > 0) {
        await this.queue.acknowledge(permanentRejectIds);
      }

      if (acknowledged > 0) {
        this.consecutiveFailures = 0;
        this.nextAllowedSyncAt = 0;
        await recordUploadCompleted(acknowledged, response.status);
        await chrome.storage.local.set({
          productivehix_last_sync: new Date().toISOString(),
        });
      } else if (permanentRejectIds.length > 0) {
        await recordUploadAttemptFailure(
          response.status,
          "partial_rejection",
          `${permanentRejectIds.length} malformed event(s) rejected by server.`,
        );
      }

      return acknowledged;
    } catch (err) {
      this.consecutiveFailures += 1;
      const backoffMs = Math.min(300_000, 2_000 * 2 ** (this.consecutiveFailures - 1));
      this.nextAllowedSyncAt = Date.now() + backoffMs;
      await recordUploadAttemptFailure(
        null,
        "network",
        err instanceof Error ? err.message : "Network error during upload.",
      );
      return 0;
    } finally {
      this.isSyncing = false;
    }
  }
}
