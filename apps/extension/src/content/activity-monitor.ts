/**
 * Lightweight browser interaction collector for ProductiveHix.
 * Captures user presence/activity without capturing keystrokes, form data, or PII.
 * Listeners attach ONLY when not in incognito and when recording is unpaused.
 */

let lastEventTime = 0;
const THROTTLE_MS = 2000;
let listenersAttached = false;
const PASSIVE_OPTIONS: AddEventListenerOptions = { passive: true, capture: true };
const EVENT_NAMES = [
  "mousemove",
  "mousedown",
  "keydown",
  "scroll",
  "wheel",
  "touchstart",
] as const;

function isIncognitoContext(): boolean {
  try {
    return Boolean(chrome.extension?.inIncognitoContext);
  } catch {
    return false;
  }
}

function signalActivity() {
  if (isIncognitoContext()) return;
  const now = Date.now();
  if (now - lastEventTime >= THROTTLE_MS) {
    lastEventTime = now;
    try {
      chrome.runtime
        .sendMessage({
          type: "browser-activity-signal",
          timestamp: now,
        })
        .catch(() => {
          // Background worker might be suspended or context invalidated
        });
    } catch {
      // Extension context invalidated
    }
  }
}

function attachActivityListeners() {
  if (listenersAttached || isIncognitoContext()) return;
  listenersAttached = true;
  for (const name of EVENT_NAMES) {
    window.addEventListener(name, signalActivity, PASSIVE_OPTIONS);
  }
  signalActivity();
}

function detachActivityListeners() {
  if (!listenersAttached) return;
  listenersAttached = false;
  for (const name of EVENT_NAMES) {
    window.removeEventListener(name, signalActivity, PASSIVE_OPTIONS);
  }
}

// Query background recording policy before wiring passive event listeners
if (!isIncognitoContext()) {
  try {
    chrome.runtime
      .sendMessage({ type: "get-recording-policy" })
      .then((res: { trackingPaused?: boolean } | undefined) => {
        if (!res?.trackingPaused) {
          attachActivityListeners();
        }
      })
      .catch(() => {
        // Leave detached until worker wakes or explicitly unpaused
      });
  } catch {
    // Extension context invalidated
  }
}

// In-page reflection modal (Loom / Grammarly overlay pattern)
let modalHost: HTMLElement | null = null;

function showReflectionModal(url: string) {
  if (modalHost && document.contains(modalHost)) {
    return;
  }

  const host = document.createElement("div");
  host.id = "productivehix-reflection-overlay";
  host.style.position = "fixed";
  host.style.top = "14px";
  host.style.right = "16px";
  host.style.width = "390px";
  host.style.height = "580px";
  host.style.maxHeight = "calc(100vh - 28px)";
  host.style.maxWidth = "calc(100vw - 32px)";
  host.style.zIndex = "2147483647";
  host.style.boxShadow =
    "0 20px 50px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.12)";
  host.style.borderRadius = "12px";
  host.style.overflow = "hidden";
  host.style.transition = "transform 0.18s ease, opacity 0.16s ease";
  host.style.transform = "translateY(-8px)";
  host.style.opacity = "0";
  host.style.background = "#1C1D21";

  const shadow = host.attachShadow({ mode: "open" });

  const iframe = document.createElement("iframe");
  iframe.src = url;
  iframe.style.width = "100%";
  iframe.style.height = "100%";
  iframe.style.border = "none";
  iframe.style.display = "block";
  iframe.style.background = "#1C1D21";
  shadow.appendChild(iframe);

  const container = document.body || document.documentElement;
  container.appendChild(host);
  modalHost = host;

  requestAnimationFrame(() => {
    host.style.transform = "translateY(0)";
    host.style.opacity = "1";
  });
}

function closeReflectionModal() {
  if (!modalHost || !modalHost.parentNode) {
    modalHost = null;
    return;
  }
  const host = modalHost;
  modalHost = null;
  host.style.transform = "translateY(-8px)";
  host.style.opacity = "0";
  setTimeout(() => {
    host.remove();
  }, 180);
}

chrome.runtime.onMessage.addListener(
  (message: { type?: string; url?: string; trackingPaused?: boolean }) => {
    if (message?.type === "SHOW_REFLECTION_MODAL" && message.url) {
      showReflectionModal(message.url);
    } else if (message?.type === "CLOSE_REFLECTION_MODAL") {
      closeReflectionModal();
    } else if (message?.type === "PRODUCTIVEHIX_RECORDING_STATE") {
      if (message.trackingPaused) {
        detachActivityListeners();
      } else {
        attachActivityListeners();
      }
    }
  },
);

window.addEventListener("message", (event) => {
  if (event.data?.type === "PRODUCTIVEHIX_CLOSE_MODAL") {
    closeReflectionModal();
  } else if (event.data?.type === "PRODUCTIVEHIX_SESSION_UPDATE") {
    const { action, session } = event.data;
    try {
      if (action === "start" || action === "resume") {
        chrome.runtime.sendMessage({ type: "session:started_local", session }).catch(() => {});
      } else if (action === "pause") {
        chrome.runtime.sendMessage({ type: "session:paused_local", session }).catch(() => {});
      } else if (action === "end") {
        chrome.runtime.sendMessage({ type: "session:ended_local" }).catch(() => {});
      }
    } catch {
      // Ignored
    }
  }
});

window.addEventListener(
  "keydown",
  (e) => {
    if (e.key === "Escape" && modalHost) {
      closeReflectionModal();
    }
  },
  { capture: true },
);
