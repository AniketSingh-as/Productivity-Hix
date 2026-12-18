import {
  ApiClientError,
  apiFetch,
  getApiBaseUrl,
  getBrowserDevUserId,
  jsonBody,
} from "@shared/api/client";
import type {
  AIStatusResponse,
  AuthDeviceListResponse,
  UserPreferences,
  UserPreferencesUpdateInput,
  UserActivityRule,
  UserActivityOverride,
  UserActivityRuleCreateInput,
  UserActivityRuleUpdateInput,
  UserOverrideCreateInput,
} from "../types";

export function getUserPreferences(): Promise<UserPreferences> {
  return apiFetch<UserPreferences>("/api/user/preferences");
}

export function updateUserPreferences(
  data: UserPreferencesUpdateInput,
): Promise<UserPreferences> {
  return apiFetch<UserPreferences>("/api/user/preferences", {
    method: "PATCH",
    ...jsonBody(data),
  });
}

export function getActivityRules(): Promise<{ rules: UserActivityRule[] }> {
  return apiFetch<{ rules: UserActivityRule[] }>("/api/activity-rules/rules");
}

export function createActivityRule(
  data: UserActivityRuleCreateInput,
): Promise<{ rule: UserActivityRule }> {
  return apiFetch<{ rule: UserActivityRule }>("/api/activity-rules/rules", {
    method: "POST",
    ...jsonBody(data),
  });
}

export function updateActivityRule(
  id: string,
  data: UserActivityRuleUpdateInput,
): Promise<{ rule: UserActivityRule }> {
  return apiFetch<{ rule: UserActivityRule }>(
    `/api/activity-rules/rules/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      ...jsonBody(data),
    },
  );
}

export function deleteActivityRule(id: string): Promise<{ deleted: boolean }> {
  return apiFetch<{ deleted: boolean }>(
    `/api/activity-rules/rules/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
    },
  );
}

export function getActivityOverrides(): Promise<{ overrides: UserActivityOverride[] }> {
  return apiFetch<{ overrides: UserActivityOverride[] }>("/api/activity-rules/overrides");
}

export function createActivityOverride(
  data: UserOverrideCreateInput,
): Promise<{ override: UserActivityOverride }> {
  return apiFetch<{ override: UserActivityOverride }>("/api/activity-rules/overrides", {
    method: "POST",
    ...jsonBody(data),
  });
}

export function deleteActivityOverride(id: string): Promise<{ deleted: boolean }> {
  return apiFetch<{ deleted: boolean }>(
    `/api/activity-rules/overrides/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
    },
  );
}

export function getAuthDevices(): Promise<AuthDeviceListResponse> {
  return apiFetch<AuthDeviceListResponse>("/api/auth/devices");
}

export function revokeDevice(
  kind: "desktop" | "browser",
  id: string,
): Promise<{ revoked: boolean; kind: string; id: string }> {
  return apiFetch<{ revoked: boolean; kind: string; id: string }>(
    `/api/auth/devices/${kind}/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

export function getAIStatus(): Promise<AIStatusResponse> {
  return apiFetch<AIStatusResponse>("/api/ai/status");
}

export function exportTelemetry(): Promise<unknown> {
  return apiFetch<unknown>("/api/export/telemetry");
}

export interface StreamExportOptions {
  from?: string;
  to?: string;
  limit?: number;
  format?: "ndjson" | "json";
  signal?: AbortSignal;
  onProgress?: (progress: { bytesReceived: number; eventsCount: number | null }) => void;
}

export interface ExportDownloadResult {
  filename: string;
  blob: Blob;
  bytesReceived: number;
  eventsCount: number | null;
  truncated: boolean;
  snapshotBefore: string | null;
  nextCursor: string | null;
}

function buildAuthHeaders(): Record<string, string> {
  const devUserId = getBrowserDevUserId();
  return devUserId ? { "x-user-id": devUserId } : {};
}

export async function downloadTelemetryExport(
  options: StreamExportOptions = {},
): Promise<ExportDownloadResult> {
  const format = options.format ?? "ndjson";
  const qs = new URLSearchParams();
  qs.set("format", format);
  if (options.from) qs.set("from", options.from);
  if (options.to) qs.set("to", options.to);
  if (typeof options.limit === "number") qs.set("limit", String(options.limit));

  const response = await fetch(`${getApiBaseUrl()}/api/export/telemetry?${qs.toString()}`, {
    method: "GET",
    credentials: "include",
    headers: buildAuthHeaders(),
    signal: options.signal,
  });

  if (!response.ok) {
    const errBody = await response.json().catch(() => null);
    throw new ApiClientError(
      errBody?.error ?? `Activity export failed (${response.status})`,
      response.status,
      errBody && typeof errBody === "object" ? (errBody as Record<string, unknown>) : undefined,
    );
  }

  let bytesReceived = 0;
  let eventsCount: number | null = format === "ndjson" ? 0 : null;
  let truncated = false;
  let snapshotBefore: string | null = null;
  let nextCursor: string | null = null;
  const chunks: Uint8Array[] = [];

  if (response.body && typeof response.body.getReader === "function") {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let tailLine = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        bytesReceived += value.byteLength;

        if (format === "ndjson") {
          const chunkText = tailLine + decoder.decode(value, { stream: true });
          const lines = chunkText.split("\n");
          tailLine = lines.pop() ?? "";
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;
            try {
              const parsed = JSON.parse(line) as {
                type?: string;
                truncated?: boolean;
                snapshotBefore?: string;
                nextCursor?: string | null;
                returnedCount?: number;
              };
              if (parsed.type === "export_meta") {
                truncated = Boolean(parsed.truncated);
                snapshotBefore = parsed.snapshotBefore ?? null;
                nextCursor = parsed.nextCursor ?? null;
                if (typeof parsed.returnedCount === "number") {
                  eventsCount = parsed.returnedCount;
                }
              } else {
                eventsCount = (eventsCount ?? 0) + 1;
              }
            } catch {
              eventsCount = (eventsCount ?? 0) + 1;
            }
          }
        }
        options.onProgress?.({ bytesReceived, eventsCount });
      }
    }

    if (format === "ndjson" && tailLine.trim()) {
      try {
        const parsed = JSON.parse(tailLine.trim()) as {
          type?: string;
          truncated?: boolean;
          snapshotBefore?: string;
          nextCursor?: string | null;
          returnedCount?: number;
        };
        if (parsed.type === "export_meta") {
          truncated = Boolean(parsed.truncated);
          snapshotBefore = parsed.snapshotBefore ?? null;
          nextCursor = parsed.nextCursor ?? null;
          if (typeof parsed.returnedCount === "number") {
            eventsCount = parsed.returnedCount;
          }
        }
      } catch {
        // Ignore partial trailing line
      }
    }
  } else {
    const text = await response.text();
    const encoded = new TextEncoder().encode(text);
    chunks.push(encoded);
    bytesReceived = encoded.byteLength;
    options.onProgress?.({ bytesReceived, eventsCount: null });
  }

  const blob = new Blob(chunks as BlobPart[], {
    type: format === "ndjson" ? "application/x-ndjson" : "application/json",
  });

  if (format === "json") {
    try {
      const parsed = JSON.parse(await blob.text()) as {
        snapshotBefore?: string;
        meta?: { truncated?: boolean; nextCursor?: string | null; returnedCount?: number };
      };
      snapshotBefore = parsed.snapshotBefore ?? null;
      truncated = Boolean(parsed.meta?.truncated);
      nextCursor = parsed.meta?.nextCursor ?? null;
      if (typeof parsed.meta?.returnedCount === "number") {
        eventsCount = parsed.meta.returnedCount;
      }
    } catch {
      // Best-effort metadata inspection
    }
  }

  const dateSlug = new Date().toISOString().slice(0, 10);
  const ext = format === "ndjson" ? "ndjson" : "json";
  return {
    filename: `productivehix-telemetry-${dateSlug}.${ext}`,
    blob,
    bytesReceived,
    eventsCount,
    truncated,
    snapshotBefore,
    nextCursor,
  };
}

export async function downloadAccountExport(options: {
  signal?: AbortSignal;
  onProgress?: (progress: { bytesReceived: number }) => void;
} = {}): Promise<ExportDownloadResult> {
  const response = await fetch(`${getApiBaseUrl()}/api/export`, {
    method: "GET",
    credentials: "include",
    headers: buildAuthHeaders(),
    signal: options.signal,
  });

  if (!response.ok) {
    const errBody = await response.json().catch(() => null);
    throw new ApiClientError(
      errBody?.error ?? `Account export failed (${response.status})`,
      response.status,
      errBody && typeof errBody === "object" ? (errBody as Record<string, unknown>) : undefined,
    );
  }

  const text = await response.text();
  const encoded = new TextEncoder().encode(text);
  options.onProgress?.({ bytesReceived: encoded.byteLength });

  let truncated = false;
  let snapshotBefore: string | null = null;
  try {
    const parsed = JSON.parse(text) as {
      snapshotBefore?: string;
      meta?: { truncated?: boolean };
    };
    truncated = Boolean(parsed.meta?.truncated);
    snapshotBefore = parsed.snapshotBefore ?? null;
  } catch {
    // Non-fatal
  }

  const dateSlug = new Date().toISOString().slice(0, 10);
  return {
    filename: `productivehix-account-${dateSlug}.json`,
    blob: new Blob([encoded], { type: "application/json" }),
    bytesReceived: encoded.byteLength,
    eventsCount: null,
    truncated,
    snapshotBefore,
    nextCursor: null,
  };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
