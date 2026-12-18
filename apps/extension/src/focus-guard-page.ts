const params = new URLSearchParams(window.location.search);
const targetUrl = params.get("targetUrl") || "";
const taskTitle = params.get("taskTitle") || "Active focus session";
const limit = Number.parseInt(params.get("limit") || "3", 10);

if (typeof chrome !== "undefined" && chrome.storage?.local) {
  chrome.storage.local.get(["theme"], (res) => {
    if (res?.theme === "light" || res?.theme === "dark" || res?.theme === "system") {
      document.documentElement.setAttribute("data-theme", res.theme);
    }
  });
}

const headingEl = document.getElementById("guard-heading");
if (headingEl) headingEl.textContent = "Your tab limit is active";

const descEl = document.getElementById("guard-desc");
if (descEl) {
  descEl.textContent = `Focus Guard allows ${limit} tabs for this session.`;
}

const titleEl = document.getElementById("session-title");
if (titleEl) titleEl.textContent = taskTitle;

const destEl = document.getElementById("dest-url");
const isBlankOrNewTab =
  !targetUrl || targetUrl === "about:blank" || /^(chrome|edge):\/\/newtab\/?/.test(targetUrl);
if (destEl) {
  if (isBlankOrNewTab) {
    destEl.textContent = "New Tab";
  } else {
    try {
      const parsed = new URL(targetUrl);
      destEl.textContent = parsed.hostname.replace(/^www\./, "") || targetUrl;
    } catch {
      destEl.textContent = targetUrl;
    }
  }
}

const guardStatus = document.getElementById("guard-status");

for (const [id, action] of [
  ["btn-swap", "swap"],
  ["btn-close", "close"],
  ["btn-allow", "open"],
] as const) {
  document.getElementById(id)?.addEventListener("click", async () => {
    try {
      const response = await chrome.runtime.sendMessage({
        type: "focus-guard-action",
        action,
      });
      if (response?.success) return;
    } catch {
      // Tab may already have been restored or closed
    }
    if (guardStatus) {
      guardStatus.textContent =
        action === "open"
          ? "All focus tabs are in use. Close a working tab or choose Swap with an allowed tab."
          : "The tab could not be changed. Try again.";
    }
  });
}
