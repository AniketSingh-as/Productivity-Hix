import {
  getDefaultApiOrigin,
  getDefaultWebOrigin,
  isProductionBuild,
  validateOriginUrl,
} from "../lib/env";

export type ExtensionSettings = {
  apiUrl: string;
  webUrl: string;
  installationId: string;
  deviceToken?: string;
  userId?: string;
  trackingPaused: boolean;
  eventsCreated: number;
  eventsUploaded: number;
  focusGuardEnabled: boolean;
  focusGuardLimit: number;
  lastPreferencesRevision?: number | null;
  lastEvent?: {
    domain: string;
    pageTitle: string;
    timestamp: string;
    eventId: string;
    durationMs?: number;
  } | null;
  lastUpload?: {
    timestamp: string;
    count: number;
    status: number;
  } | null;
  lastAttempt?: {
    timestamp: string;
    status: number | null;
    error: string | null;
  } | null;
  lastError?: {
    timestamp: string;
    code: string;
    message: string;
  } | null;
};

const SETTINGS_KEY = "productivehix_settings";
const DEV_FALLBACK_USER_ID = "00000000-0000-0000-0000-000000000001";
let generatedInstallationId: string | undefined;

export async function getSettings(): Promise<ExtensionSettings> {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  const current = stored[SETTINGS_KEY] as Partial<ExtensionSettings> | undefined;

  let installationId = current?.installationId;
  if (!installationId || !installationId.startsWith("browser-ext-")) {
    installationId = generatedInstallationId ??= `browser-ext-${crypto.randomUUID()}`;
  }

  const defaultApiUrl = getDefaultApiOrigin();
  const apiUrl =
    current?.apiUrl && current.apiUrl !== "http://localhost:4000"
      ? validateOriginUrl(current.apiUrl, defaultApiUrl)
      : defaultApiUrl;

  const defaultWebUrl = getDefaultWebOrigin();
  const webUrl = validateOriginUrl(current?.webUrl, defaultWebUrl);

  const isProd = isProductionBuild();
  const resolvedUserId =
    current?.userId ?? (isProd ? undefined : DEV_FALLBACK_USER_ID);

  // Fresh installs default Focus Guard OFF; preserve an explicit stored boolean.
  const trackingPaused = current?.trackingPaused ?? false;
  const focusGuardEnabled =
    typeof current?.focusGuardEnabled === "boolean"
      ? current.focusGuardEnabled
      : false;

  const settings: ExtensionSettings = {
    apiUrl,
    webUrl,
    installationId,
    deviceToken: current?.deviceToken,
    userId: resolvedUserId,
    trackingPaused,
    eventsCreated: current?.eventsCreated ?? 0,
    eventsUploaded: current?.eventsUploaded ?? 0,
    focusGuardEnabled,
    focusGuardLimit: current?.focusGuardLimit ?? 3,
    lastPreferencesRevision: current?.lastPreferencesRevision ?? null,
    lastEvent: current?.lastEvent ?? null,
    lastUpload: current?.lastUpload ?? null,
    lastAttempt: current?.lastAttempt ?? null,
    lastError: current?.lastError ?? null,
  };

  if (
    current?.installationId !== installationId ||
    current?.apiUrl !== apiUrl ||
    current?.webUrl !== webUrl
  ) {
    await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
  }
  return settings;
}

export async function updateSettings(
  patch: Partial<ExtensionSettings>,
): Promise<ExtensionSettings> {
  const current = await getSettings();
  const settings: ExtensionSettings = { ...current, ...patch };
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
  return settings;
}

export async function recordEventCreated(event: {
  domain: string;
  pageTitle: string;
  timestamp: string;
  eventId: string;
  durationMs?: number;
}) {
  const settings = await getSettings();
  await updateSettings({
    eventsCreated: settings.eventsCreated + 1,
    lastEvent: event,
  });
}

/**
 * Updates `lastUpload` ONLY when server acceptance is proven (`count >= 0` on 2xx).
 * Never invoked for failed HTTP responses.
 */
export async function recordUploadCompleted(count: number, status: number) {
  const settings = await getSettings();
  const nowIso = new Date().toISOString();
  await updateSettings({
    eventsUploaded: settings.eventsUploaded + Math.max(0, count),
    lastUpload: {
      timestamp: nowIso,
      count,
      status,
    },
    lastAttempt: {
      timestamp: nowIso,
      status,
      error: null,
    },
    lastError: null,
  });
}

/**
 * Records a failed sync attempt without clobbering `lastUpload`.
 */
export async function recordUploadAttemptFailure(
  status: number | null,
  code: string,
  message: string,
) {
  const nowIso = new Date().toISOString();
  await updateSettings({
    lastAttempt: {
      timestamp: nowIso,
      status,
      error: code,
    },
    lastError: {
      timestamp: nowIso,
      code,
      message,
    },
  });
}

/**
 * Deterministic DEV authentication path (explicitly disabled in production builds).
 */
export async function ensureDevAuth(): Promise<{ deviceToken: string; userId: string } | null> {
  if (isProductionBuild()) {
    return null;
  }

  const settings = await getSettings();
  if (settings.deviceToken) {
    return {
      deviceToken: settings.deviceToken,
      userId: settings.userId || DEV_FALLBACK_USER_ID,
    };
  }

  try {
    const url = `${settings.apiUrl.replace(/\/$/, "")}/api/auth/extension/dev-token`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        installationId: settings.installationId,
        clientName: "ProductiveHix Browser Extension",
        browser: "chromium",
      }),
    });

    if (!response.ok) {
      console.warn(`[DEV AUTH] Request failed (${response.status})`);
      return null;
    }

    const data = (await response.json()) as {
      deviceToken: string;
      userId: string;
      installationId: string;
    };
    await updateSettings({
      deviceToken: data.deviceToken,
      userId: data.userId,
    });
    return { deviceToken: data.deviceToken, userId: data.userId };
  } catch (err) {
    console.warn(`[DEV AUTH] Failed to connect to API:`, err);
    return null;
  }
}
