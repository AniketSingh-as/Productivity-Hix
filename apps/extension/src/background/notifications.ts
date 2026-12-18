import type { WorkSession } from "@repo/types";

export const CHECKIN_NOTIFICATION_PREFIX = "productivehix-checkin-";
export const LEGACY_NOTIFICATION_ID = "productivehix-hourly-reflection";

// 1x1 transparent PNG data URL fallback guaranteed to never fail in any environment
const FOCUS_NOTIFICATION_PREFIX = CHECKIN_NOTIFICATION_PREFIX + "focus-";

const FALLBACK_ICON_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function getNotificationIconUrl(): string {
  try {
    if (typeof chrome !== "undefined" && chrome.runtime?.getURL) {
      return chrome.runtime.getURL("icon-128.png");
    }
  } catch {}
  return "icon-128.png";
}

export async function showNativeCheckInNotification(options: {
  activeMinutes?: number;
  dominantContext?: string;
  isAwayReview?: boolean;
  awayTimeStr?: string;
  notificationId?: string;
  customTitle?: string;
  customMessage?: string;
}): Promise<string> {
  if (typeof chrome === "undefined" || !chrome.notifications?.create) {
    return LEGACY_NOTIFICATION_ID;
  }

  let title = options.customTitle || "ProductiveHix";
  let message = options.customMessage || "";

  if (!options.customMessage) {
    if (options.isAwayReview) {
      title = "ProductiveHix — Welcome back";
      message = `You were inactive for ${options.awayTimeStr || "a while"}. What was the reason?`;
    } else {
      const activeMin = options.activeMinutes ?? 50;
      message = options.dominantContext
        ? `You've been active for ~${activeMin}m (mainly in ${options.dominantContext}). Quick check-in?`
        : `You've been active for ~${activeMin}m. Time for a quick reflection?`;
    }
  }

  const iconUrl = getNotificationIconUrl();
  
  // Unique notification ID per trigger (away / focus / periodic)
  const tag = options.isAwayReview ? "away-" : "";
  const notificationId = options.notificationId ?? `${CHECKIN_NOTIFICATION_PREFIX}${tag}${Date.now()}`;

  return new Promise((resolve) => {
    const notificationOptions: chrome.notifications.NotificationOptions<true> = {
      type: "basic",
      iconUrl,
      title,
      message,
      buttons: [{ title: "Reflect" }, { title: "Later" }],
      priority: 2,
      requireInteraction: true,
    };

    chrome.notifications.create(notificationId, notificationOptions, (createdId) => {
      if (chrome.runtime?.lastError) {
        console.warn("[NOTIFICATION] Creation with buttons/iconUrl failed:", chrome.runtime.lastError.message);
        // Fallback with base64 Data URL and no buttons to guarantee delivery on all OSes
        const fallbackOptions: chrome.notifications.NotificationOptions<true> = {
          type: "basic",
          iconUrl: FALLBACK_ICON_DATA_URL,
          title,
          message,
          priority: 2,
          requireInteraction: true,
        };
        chrome.notifications.create(notificationId, fallbackOptions, (fallbackId) => {
          if (chrome.runtime?.lastError) {
            console.error("[NOTIFICATION] Fallback creation failed:", chrome.runtime.lastError.message);
          } else {
            console.log("[NOTIFICATION] Created fallback notification:", fallbackId || notificationId);
          }
          resolve(fallbackId || notificationId);
        });
        return;
      }
      console.log("[NOTIFICATION] Created native notification:", createdId || notificationId);
      resolve(createdId || notificationId);
    });
  });
}

export const showCheckInNotification = showNativeCheckInNotification;

export async function showFocusEndedNotification(session: WorkSession): Promise<void> {
  if (!session.endedAt) return;
  const notificationId = FOCUS_NOTIFICATION_PREFIX + session.id;
  await chrome.storage.local.set({
    [notificationId]: {
      workSessionId: session.id,
      taskId: session.taskId ?? null,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
    },
  });
  const taskTitle = session.taskTitle;
  await showNativeCheckInNotification({
    customTitle: "ProductiveHix ? Focus Session Complete",
    customMessage: taskTitle
      ? `You just wrapped up your focus session on "${taskTitle}". Time for a quick reflection?`
      : "You just wrapped up your focus session. Time for a quick reflection?",
    notificationId,
  });
}

async function handleReflectAction(notificationId: string) {
  const isFocus = notificationId.startsWith(FOCUS_NOTIFICATION_PREFIX);
  const stored = isFocus ? await chrome.storage.local.get(notificationId) : {};
  const focusContext = stored[notificationId];
  if (isFocus && !focusContext) return;

  const isAway = notificationId.startsWith(CHECKIN_NOTIFICATION_PREFIX + "away-");
  const targetMode = isFocus ? "focus-debrief" : isAway ? "inactivity" : "hourly";

  await chrome.storage.local.set({ openToTab: "reflect", reflectMode: targetMode, reflectFocusContext: focusContext ?? null });
  void chrome.notifications.clear(notificationId);
  if (isFocus) {
    void chrome.storage.local.remove(notificationId);
  } else if (!isAway) {
    const { reflectionEngine } = await import("./reflection-engine");
    void reflectionEngine.recordNotificationClicked();
  }

  // Broadcast to popup in real-time if it is already open
  try {
    if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
      chrome.runtime.sendMessage({
        type: "NAVIGATE_POPUP",
        tab: "reflect",
        mode: targetMode,
        focusContext,
      }).catch(() => {});
    }
  } catch {
    // Ignore
  }

  // Bring normal browser window to focus
  let targetWindowId: number | undefined;
  try {
    if (typeof chrome !== "undefined" && chrome.windows?.getAll) {
      const windows = await chrome.windows.getAll({ windowTypes: ["normal"] });
      const targetWindow = windows.find((w) => w.focused) || windows[0];
      if (targetWindow?.id) {
        targetWindowId = targetWindow.id;
        await chrome.windows.update(targetWindow.id, { focused: true, drawAttention: true });
      }
    }
  } catch {
    // Window focus optional
  }

  // 1. Primary Action: Try opening the main extension popup directly
  try {
    if (typeof chrome !== "undefined" && typeof chrome.action?.openPopup === "function") {
      if (targetWindowId) {
        try {
          await chrome.action.openPopup({ windowId: targetWindowId });
          return;
        } catch {
          // If windowId option rejected, try without options
        }
      }
      await chrome.action.openPopup();
      return;
    }
  } catch {
    // Expected in Chrome service workers when user did not click directly on extension toolbar
  }

  // 2. Fallback: Only if extension popup cannot be opened directly, open in-page overlay
  try {
    if (typeof chrome !== "undefined" && chrome.tabs?.query) {
      const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      const activeTab = tabs[0] || (targetWindowId ? (await chrome.tabs.query({ active: true, windowId: targetWindowId }))[0] : null);
      if (activeTab?.id && activeTab.url && !activeTab.url.startsWith("chrome://")) {
        const modalUrl = chrome.runtime.getURL(`popup.html?standalone=true&inModal=true&tab=reflect&mode=${targetMode}`);
        await chrome.tabs.sendMessage(activeTab.id, {
          type: "SHOW_REFLECTION_MODAL",
          mode: targetMode,
          url: modalUrl,
        });
        return;
      }
    }
  } catch (err) {
    console.warn("[NOTIFICATION] In-page modal trigger skipped:", err);
  }

  // Visual prompt on the extension icon indicating reflection is ready
  try {
    if (typeof chrome !== "undefined" && chrome.action?.setBadgeText) {
      await chrome.action.setBadgeText({ text: "!" });
      await chrome.action.setBadgeBackgroundColor({ color: "#27272a" });
    }
  } catch {
    // Ignore
  }
}

async function handleLaterAction(notificationId: string) {
  try {
    if (typeof chrome !== "undefined" && chrome.notifications?.clear) {
      chrome.notifications.clear(notificationId);
    }
  } catch {
    // Ignore
  }

  if (notificationId.startsWith(FOCUS_NOTIFICATION_PREFIX)) {
    await chrome.storage.local.remove(notificationId);
    return;
  }
  if (notificationId.startsWith(CHECKIN_NOTIFICATION_PREFIX + "away-")) return;

  // Snooze the reminder on the live engine (ReflectionEngine drives the
  // cadence; the old CheckInScheduler is retired and silently ignored this).
  try {
    const { reflectionEngine } = await import("./reflection-engine");
    await reflectionEngine.snooze();
  } catch {
    // Ignore: engine module unavailable (e.g. unit test context)
  }
}

// Notification button click handler
if (typeof chrome !== "undefined" && chrome.notifications?.onButtonClicked) {
  chrome.notifications.onButtonClicked.addListener((notificationId, buttonIndex) => {
    if (notificationId.startsWith(CHECKIN_NOTIFICATION_PREFIX) || notificationId === LEGACY_NOTIFICATION_ID) {
      if (buttonIndex === 0) {
        handleReflectAction(notificationId);
      } else if (buttonIndex === 1) {
        handleLaterAction(notificationId);
      }
    }
  });
}

// Notification body click handler
if (typeof chrome !== "undefined" && chrome.notifications?.onClicked) {
  chrome.notifications.onClicked.addListener((notificationId) => {
    if (notificationId.startsWith(CHECKIN_NOTIFICATION_PREFIX) || notificationId === LEGACY_NOTIFICATION_ID) {
      handleReflectAction(notificationId);
    }
  });
}



if (typeof chrome !== "undefined" && chrome.notifications?.onClosed) {
  chrome.notifications.onClosed.addListener((id) => {
    if (id.startsWith(FOCUS_NOTIFICATION_PREFIX)) void chrome.storage.local.remove(id);
  });
}
