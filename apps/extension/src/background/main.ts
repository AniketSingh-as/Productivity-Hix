import { normalizeBrowserIdleEvent, type BrowserActivityEvent } from "@repo/telemetry";
import type { CheckInCreateInput } from "@repo/validation";
import type { CheckIn } from "@repo/types";
import { apiClient } from "../api/client";
import { getSettings, updateSettings, ensureDevAuth } from "../storage/settings";
import { getDesktopStatus } from "./desktop";
import { ExtensionQueue } from "./queue";
import { ExtensionSyncManager } from "./sync";
import { isExcludedTabUrl, TabTracker } from "./tabs";
import { activityEngine } from "./activity-engine";
import { reflectionEngine } from "./reflection-engine";
import { inactivityEngine } from "./inactivity-engine";
import { checkInQueue } from "./checkin-queue";
import { focusGuard } from "./focus-guard";
import "./availability-manager";

const queue = new ExtensionQueue();
const tracker = new TabTracker();
const syncManager = new ExtensionSyncManager(queue);

let flushTimeout: ReturnType<typeof setTimeout> | null = null;
let trackingGeneration = 0;

function triggerDebouncedFlush(delayMs = 1500) {
  if (flushTimeout) clearTimeout(flushTimeout);
  flushTimeout = setTimeout(() => {
    void syncManager.flushQueue();
    void checkInQueue.flush();
  }, delayMs);
}

async function enqueueEvents(events: BrowserActivityEvent[]) {
  if (events.length === 0) return;
  await queue.enqueue(events);
  triggerDebouncedFlush();
}

/**
 * Evaluates a deferred tab/activity callback ONLY after confirming recording
 * is allowed AND generation token still matches (pre-flight + post-flight gate).
 */
async function withTrackingGate(
  fn: () => Promise<BrowserActivityEvent | BrowserActivityEvent[] | null>,
  options?: { isIncognito?: boolean; url?: string | null; markBrowserActivity?: boolean },
): Promise<void> {
  if (options?.isIncognito) return;
  if (options?.url !== undefined && isExcludedTabUrl(options.url)) return;

  const settings = await getSettings();
  if (settings.trackingPaused) return;
  const gen = trackingGeneration;

  if (options?.markBrowserActivity) {
    activityEngine.registerBrowserActivity();
  }

  const result = await fn();
  const after = await getSettings();
  if (after.trackingPaused || gen !== trackingGeneration) {
    return;
  }

  if (Array.isArray(result)) {
    await enqueueEvents(result);
  } else if (result) {
    await enqueueEvents([result]);
  }
}

async function syncPreferencesFromApi(): Promise<void> {
  try {
    const prefs = await apiClient.getUserPreferences();
    if (!prefs) return;
    await reflectionEngine.updateConfig({
      quietHoursEnabled: prefs.quietHoursEnabled,
      quietHoursStart: prefs.quietHoursStart,
      quietHoursEnd: prefs.quietHoursEnd,
      timezone: prefs.timezone ?? null,
      suppressCheckInsDuringFocus: prefs.suppressCheckInsDuringFocus,
      revision: prefs.revision,
    });
    await inactivityEngine.reloadConfig();
    if (prefs.revision != null) {
      await updateSettings({ lastPreferencesRevision: prefs.revision });
    }
  } catch {
    // Offline or unauthenticated
  }
}

async function broadcastRecordingStateToTabs(trackingPaused: boolean): Promise<void> {
  try {
    if (!chrome.tabs?.query) return;
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (tab.id !== undefined) {
        chrome.tabs
          .sendMessage(tab.id, { type: "PRODUCTIVEHIX_RECORDING_STATE", trackingPaused })
          .catch(() => {});
      }
    }
  } catch {
    // Non-fatal
  }
}

async function initialize() {
  const settings = await getSettings();
  tracker.setInstallationId(settings.installationId);

  if (!settings.deviceToken) {
    void ensureDevAuth().then((auth) => {
      if (auth) void focusGuard.refreshSession();
    });
  }

  await tracker.loadPersistedState();

  if (!settings.trackingPaused) {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (tab && !tab.incognito && tab.url && !isExcludedTabUrl(tab.url)) {
      await withTrackingGate(() => tracker.handleTabActivated(tab), {
        isIncognito: tab.incognito,
        url: tab.url,
      });
    }
  }

  void checkInQueue.flush();
  void syncPreferencesFromApi();
}

focusGuard.registerTabListeners();
void focusGuard.init();
void chrome.alarms.clear("focus-target-alarm");
void initialize();

// Active tab switch
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!tab?.url || tab.incognito || isExcludedTabUrl(tab.url)) return;
    await withTrackingGate(() => tracker.handleTabActivated(tab), {
      isIncognito: tab.incognito,
      url: tab.url,
      markBrowserActivity: true,
    });
  } catch {
    // Tab closed between event and lookup
  }
});

// Tab URL, title, or audible transitions
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (!tab.url || tab.incognito || isExcludedTabUrl(tab.url)) return;
  await withTrackingGate(() => tracker.handleTabUpdated(tabId, changeInfo, tab), {
    isIncognito: tab.incognito,
    url: tab.url,
  });
});

// Closed background audible tab
chrome.tabs.onRemoved.addListener(async (tabId) => {
  await withTrackingGate(() => tracker.handleTabRemoved(tabId));
});

// Window focus changed
chrome.windows.onFocusChanged.addListener(async (windowId) => {
  await withTrackingGate(() => tracker.handleWindowFocusChanged(windowId));
});

// Idle state changed
chrome.idle.onStateChanged.addListener(async (state) => {
  const settings = await getSettings();
  if (settings.trackingPaused) return;
  const idleEvent = normalizeBrowserIdleEvent(
    settings.installationId,
    state === "active" ? "active" : "idle",
  );
  await queue.enqueue([idleEvent]);
  triggerDebouncedFlush();

  if (state === "active") {
    activityEngine.registerDesktopActivity();
  }
});

chrome.alarms.create("productivehix-sync", { periodInMinutes: 1 });
chrome.alarms.create("productivehix-heartbeat", { periodInMinutes: 0.5 });

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "productivehix-sync") {
    void syncManager.flushQueue();
    void checkInQueue.flush();
    void focusGuard.refreshSession();
    void syncPreferencesFromApi();
  } else if (alarm.name === "productivehix-heartbeat") {
    void withTrackingGate(() => tracker.handlePeriodicHeartbeatAll());
  }
});

async function statusResponse() {
  const settings = await getSettings();
  const [desktop, apiReachable, queueSize, pendingCheckIns] = await Promise.all([
    getDesktopStatus(),
    apiClient.isReachable(),
    syncManager.getQueueSize(),
    checkInQueue.count(),
  ]);

  const schedulerData = reflectionEngine.getSchedulerStatus();

  return {
    installationId: settings.installationId,
    authenticated: Boolean(settings.deviceToken),
    webUrl: settings.webUrl,
    apiUrl: settings.apiUrl,
    deviceToken: settings.deviceToken ? `${settings.deviceToken.slice(0, 12)}...` : undefined,
    trackingPaused: settings.trackingPaused,
    eventsCreated: settings.eventsCreated,
    eventsQueued: queueSize,
    eventsUploaded: settings.eventsUploaded,
    lastEvent: settings.lastEvent,
    lastUpload: settings.lastUpload,
    lastAttempt: settings.lastAttempt ?? null,
    lastError: settings.lastError ?? null,
    queueSize,
    apiReachable,
    desktop,
    currentActivity: settings.trackingPaused ? null : tracker.getCurrentActivity(),
    scheduler: {
      ...schedulerData,
      pendingCheckIns,
    },
  };
}

async function handleSubmitCheckIn(payload: CheckInCreateInput): Promise<{
  success: boolean;
  queuedOffline: boolean;
  checkIn?: CheckIn;
  error?: string;
}> {
  const isOnline = await apiClient.isReachable();

  if (isOnline) {
    try {
      const result = await apiClient.request<CheckIn>("/api/check-ins", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (result?.id) {
        await reflectionEngine.forceReset();
        await reflectionEngine.recordCheckInCompleted();
        await inactivityEngine.clearPendingGapContext();
        return { success: true, queuedOffline: false, checkIn: result };
      }
    } catch {
      // Queue on failure
    }
  }

  await checkInQueue.enqueue(payload);
  await reflectionEngine.forceReset();
  await reflectionEngine.recordCheckInCompleted();
  await inactivityEngine.clearPendingGapContext();
  return { success: true, queuedOffline: true };
}

chrome.runtime.onMessage.addListener((message: any, sender, sendResponse) => {
  if (message.type === "get-recording-policy") {
    void getSettings().then((s) =>
      sendResponse({ trackingPaused: s.trackingPaused }),
    );
    return true;
  }

  if (message.type === "browser-activity-signal") {
    if (sender.tab?.incognito || isExcludedTabUrl(sender.url)) {
      sendResponse({ received: false });
      return true;
    }
    void getSettings().then((settings) => {
      if (!settings.trackingPaused) {
        activityEngine.registerBrowserActivity(message.timestamp || Date.now());
        sendResponse({ received: true });
      } else {
        sendResponse({ received: false });
      }
    });
    return true;
  }

  if (message.type === "get-status") {
    void statusResponse().then(sendResponse);
    return true;
  }

  if (message.type === "set-tracking" && typeof message.trackingPaused === "boolean") {
    trackingGeneration += 1;
    const paused = Boolean(message.trackingPaused);
    void tracker
      .resetTrackingState()
      .then(() => updateSettings({ trackingPaused: paused }))
      .then(() => broadcastRecordingStateToTabs(paused))
      .then(() => statusResponse())
      .then(sendResponse);
    return true;
  }

  if (message.type === "trigger-sync") {
    void syncManager
      .flushQueue({ force: true })
      .then(() => checkInQueue.flush())
      .then(() => statusResponse())
      .then(sendResponse);
    return true;
  }

  if (message.type === "trigger-auth") {
    void ensureDevAuth().then(() => statusResponse()).then(sendResponse);
    return true;
  }

  if (message.type === "trigger-checkin-notification") {
    void reflectionEngine.forceTrigger().then(async (sent) => {
      const res = await statusResponse();
      sendResponse({ sent, state: res.scheduler });
    });
    return true;
  }

  if (message.type === "reset-scheduler-timer") {
    void reflectionEngine.resetTimer(message.seconds).then(async () => {
      const res = await statusResponse();
      sendResponse({ success: true, state: res.scheduler });
    });
    return true;
  }

  if (message.type === "update-scheduler-config") {
    void reflectionEngine.updateConfig(message.config || {}).then(async () => {
      await inactivityEngine.reloadConfig();
      const res = await statusResponse();
      sendResponse({ success: true, state: res.scheduler });
    });
    return true;
  }

  if (message.type === "submit-checkin" && message.payload) {
    void handleSubmitCheckIn(message.payload).then(sendResponse);
    return true;
  }

  if (message.type === "get-reflection-prompt") {
    sendResponse(reflectionEngine.getPendingPrompt());
    return true;
  }

  if (message.type === "skip-reflection-prompt") {
    void reflectionEngine.skipPendingPrompt();
    sendResponse({ success: true });
    return true;
  }

  if (message.type === "get-inactivity-gap") {
    sendResponse(inactivityEngine.getPendingGapContext());
    return true;
  }

  if (message.type === "get-active-session" || message.type === "refresh-active-session") {
    const session =
      message.type === "refresh-active-session"
        ? focusGuard.refreshSession()
        : focusGuard.ready().then(() => focusGuard.getCurrentSession());
    void session.then(sendResponse);
    return true;
  }

  if (
    ["session:started_local", "session:resumed_local", "session:paused_local"].includes(
      message.type,
    )
  ) {
    void focusGuard.ready().then(() => {
      if (message.session) focusGuard.setSession(message.session);
      else void focusGuard.refreshSession();
      sendResponse({ success: true });
    });
    return true;
  }

  if (
    message.type === "session:ending_local" ||
    message.type === "session:end_failed_local"
  ) {
    const save =
      message.type === "session:ending_local"
        ? focusGuard.suppressEndedNotificationFor(message.sessionId)
        : focusGuard.cancelLocalEnd(message.sessionId);
    void save.then(() => sendResponse({ success: true }), () => sendResponse({ success: false }));
    return true;
  }

  if (message.type === "session:ended_local") {
    void focusGuard.ready().then(() => {
      if (focusGuard.getCurrentSession()?.id === message.sessionId) {
        focusGuard.setSession(null);
      }
      sendResponse({ success: true });
    });
    return true;
  }

  if (message.type === "focus-guard-action") {
    const page = chrome.runtime.getURL("focus-guard.html");
    const tabId = sender.tab?.id;
    if (
      tabId === undefined ||
      !sender.url?.startsWith(page + "?") ||
      !["swap", "close", "open"].includes(message.action)
    ) {
      return false;
    }
    void focusGuard
      .ready()
      .then(() => focusGuard.handleGuardAction(tabId, message.action))
      .then((success) => sendResponse({ success }));
    return true;
  }

  if (message.type === "get-focus-guard-config") {
    void focusGuard.ready().then(() => sendResponse(focusGuard.getConfig()));
    return true;
  }

  if (message.type === "update-focus-guard-config" && message.config) {
    void focusGuard
      .ready()
      .then(() => focusGuard.updateConfig(message.config))
      .then((config) => sendResponse({ success: true, config }));
    return true;
  }

  return false;
});
