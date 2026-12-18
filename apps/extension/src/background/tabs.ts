import { normalizeBrowserTabEvent, sanitizeUrl, type BrowserActivityEvent } from "@repo/telemetry";
import { recordEventCreated } from "../storage/settings";

type BackgroundAudibleEntry = {
  url: string;
  title: string;
  startTime: number;
  incognito: boolean;
};

type StoredTabState = {
  tabId: number | null;
  url: string | null;
  title: string | null;
  activeStartTime: number;
  lastEvidenceTime?: number;
  windowFocused: boolean;
  audible?: boolean;
  incognito?: boolean;
  backgroundAudibleTabs?: Record<string, BackgroundAudibleEntry>;
};

const TAB_STATE_KEY = "productivehix_tab_state";

/**
 * Defensive browser continuity threshold.
 * When the browser service worker resumes after machine suspension, sleep,
 * or prolonged idle, any restored state with an evidence gap older than this threshold
 * is capped/reset to prevent generating multi-hour continuous activity intervals.
 */
export const MAX_BROWSER_CONTINUITY_GAP_MS = 5 * 60 * 1000;

export function isExcludedTabUrl(url: string | undefined | null): boolean {
  if (!url) return true;
  return (
    url.startsWith("chrome://") ||
    url.startsWith("chrome-extension://") ||
    url.startsWith("edge://") ||
    url.startsWith("devtools://") ||
    url.startsWith("about:")
  );
}

export class TabTracker {
  private currentTabId: number | null = null;
  private currentUrl: string | null = null;
  private currentTitle: string | null = null;
  private activeStartTime: number = Date.now();
  private lastEvidenceTime: number = Date.now();
  private windowFocused: boolean = true;
  private currentAudible: boolean = false;
  private currentIncognito: boolean = false;
  private backgroundAudibleTabs: Record<string, BackgroundAudibleEntry> = {};
  private installationId = "browser-ext-default";

  setInstallationId(id: string): void {
    this.installationId = id;
  }

  /**
   * Clears in-progress tab spans (used on pause and resume so gaps across
   * a paused interval are never collapsed into continuous activity).
   */
  async resetTrackingState(): Promise<void> {
    const now = Date.now();
    this.currentTabId = null;
    this.currentUrl = null;
    this.currentTitle = null;
    this.currentAudible = false;
    this.currentIncognito = false;
    this.activeStartTime = now;
    this.lastEvidenceTime = now;
    this.backgroundAudibleTabs = {};
    await this.savePersistedState();
  }

  async loadPersistedState(): Promise<void> {
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        const stored = await chrome.storage.local.get(TAB_STATE_KEY);
        const state = stored[TAB_STATE_KEY] as StoredTabState | undefined;
        if (state) {
          this.currentTabId = state.tabId;
          this.currentUrl = state.url;
          this.currentTitle = state.title;
          const now = Date.now();
          const lastEvidence = state.lastEvidenceTime || state.activeStartTime || now;
          const gap = now - lastEvidence;
          if (gap > MAX_BROWSER_CONTINUITY_GAP_MS) {
            this.activeStartTime = now;
            this.lastEvidenceTime = now;
            this.backgroundAudibleTabs = {};
          } else {
            this.activeStartTime = state.activeStartTime || now;
            this.lastEvidenceTime = now;
            this.backgroundAudibleTabs = state.backgroundAudibleTabs ?? {};
          }
          this.windowFocused = state.windowFocused ?? true;
          this.currentAudible = state.audible ?? false;
          this.currentIncognito = state.incognito ?? false;
        }
      }
    } catch {
      // Storage lookup fallback
    }
  }

  private async savePersistedState(): Promise<void> {
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        const state: StoredTabState = {
          tabId: this.currentTabId,
          url: this.currentUrl,
          title: this.currentTitle,
          activeStartTime: this.activeStartTime,
          lastEvidenceTime: this.lastEvidenceTime,
          windowFocused: this.windowFocused,
          audible: this.currentAudible,
          incognito: this.currentIncognito,
          backgroundAudibleTabs: this.backgroundAudibleTabs,
        };
        await chrome.storage.local.set({ [TAB_STATE_KEY]: state });
      }
    } catch {
      // Storage persist fallback
    }
  }

  private createEvent(
    url: string,
    title: string,
    startTime: number,
    endTime: number,
    flags?: { audible?: boolean; focused?: boolean; incognito?: boolean },
  ): BrowserActivityEvent | null {
    if (isExcludedTabUrl(url)) return null;
    const durationMs = Math.max(0, endTime - startTime);
    if (durationMs < 1000) return null;

    const event = normalizeBrowserTabEvent(this.installationId, {
      url,
      title,
      timestamp: new Date(startTime).toISOString(),
      durationMs,
      audible: flags?.audible,
      focused: flags?.focused,
      incognito: flags?.incognito,
    });

    void recordEventCreated({
      domain: event.data.domain,
      pageTitle: event.data.pageTitle,
      timestamp: event.timestamp,
      eventId: event.eventId,
      durationMs: event.durationMs,
    });

    return event;
  }

  async handleTabActivated(tab: chrome.tabs.Tab): Promise<BrowserActivityEvent | null> {
    await this.loadPersistedState();
    const now = Date.now();
    let previousEvent: BrowserActivityEvent | null = null;

    if (this.windowFocused && this.currentUrl && this.currentTitle) {
      previousEvent = this.createEvent(
        this.currentUrl,
        this.currentTitle,
        this.activeStartTime,
        now,
        {
          audible: this.currentAudible,
          focused: true,
          incognito: this.currentIncognito,
        },
      );
    }

    if (tab.id !== undefined) {
      const key = String(tab.id);
      const bg = this.backgroundAudibleTabs[key];
      if (bg) {
        if (!previousEvent) {
          previousEvent = this.createEvent(bg.url, bg.title, bg.startTime, now, {
            audible: true,
            focused: false,
            incognito: bg.incognito,
          });
        }
        delete this.backgroundAudibleTabs[key];
      }
    }

    if (isExcludedTabUrl(tab.url)) {
      this.currentTabId = null;
      this.currentUrl = null;
      this.currentTitle = null;
      this.currentAudible = false;
      this.currentIncognito = false;
    } else {
      this.currentTabId = tab.id ?? null;
      this.currentUrl = tab.url ?? null;
      this.currentTitle = tab.title ?? null;
      this.currentAudible = tab.audible ?? false;
      this.currentIncognito = tab.incognito ?? false;
    }
    this.activeStartTime = now;
    this.lastEvidenceTime = now;
    this.windowFocused = true;

    await this.savePersistedState();
    return previousEvent;
  }

  async handleTabUpdated(
    tabId: number,
    changeInfo: chrome.tabs.TabChangeInfo,
    tab: chrome.tabs.Tab,
  ): Promise<BrowserActivityEvent | null> {
    await this.loadPersistedState();
    const now = Date.now();

    if (tabId === this.currentTabId) {
      const audibleChanged =
        changeInfo.audible !== undefined && Boolean(tab.audible) !== this.currentAudible;

      if (changeInfo.url || changeInfo.title || audibleChanged) {
        return this.handleTabActivated(tab);
      }
      return null;
    }

    const key = String(tabId);
    const existing = this.backgroundAudibleTabs[key];
    const isAudible = Boolean(tab.audible);
    let closedBgEvent: BrowserActivityEvent | null = null;

    if (existing) {
      const urlChanged = Boolean(changeInfo.url && tab.url && changeInfo.url !== existing.url);
      if (!isAudible || urlChanged) {
        closedBgEvent = this.createEvent(existing.url, existing.title, existing.startTime, now, {
          audible: true,
          focused: false,
          incognito: existing.incognito,
        });
        if (isAudible && tab.url && !isExcludedTabUrl(tab.url)) {
          this.backgroundAudibleTabs[key] = {
            url: tab.url,
            title: tab.title ?? existing.title,
            startTime: now,
            incognito: Boolean(tab.incognito),
          };
        } else {
          delete this.backgroundAudibleTabs[key];
        }
        await this.savePersistedState();
        return closedBgEvent;
      }

      if (changeInfo.title) {
        existing.title = changeInfo.title;
        await this.savePersistedState();
      }
      return null;
    }

    if (isAudible && tab.url && !isExcludedTabUrl(tab.url)) {
      this.backgroundAudibleTabs[key] = {
        url: tab.url,
        title: tab.title ?? "",
        startTime: now,
        incognito: Boolean(tab.incognito),
      };
      await this.savePersistedState();
    }

    return null;
  }

  async handleTabRemoved(tabId: number): Promise<BrowserActivityEvent | null> {
    await this.loadPersistedState();
    const now = Date.now();
    const key = String(tabId);
    const existing = this.backgroundAudibleTabs[key];
    if (!existing) return null;

    const evt = this.createEvent(existing.url, existing.title, existing.startTime, now, {
      audible: true,
      focused: false,
      incognito: existing.incognito,
    });
    delete this.backgroundAudibleTabs[key];
    await this.savePersistedState();
    return evt;
  }

  async handleWindowFocusChanged(windowId: number): Promise<BrowserActivityEvent | null> {
    await this.loadPersistedState();
    const now = Date.now();
    this.lastEvidenceTime = now;

    if (windowId === chrome.windows.WINDOW_ID_NONE) {
      if (this.windowFocused && this.currentUrl && this.currentTitle) {
        const event = this.createEvent(
          this.currentUrl,
          this.currentTitle,
          this.activeStartTime,
          now,
          {
            audible: this.currentAudible,
            focused: true,
            incognito: this.currentIncognito,
          },
        );
        if (this.currentAudible && this.currentTabId !== null) {
          this.backgroundAudibleTabs[String(this.currentTabId)] = {
            url: this.currentUrl,
            title: this.currentTitle,
            startTime: now,
            incognito: this.currentIncognito,
          };
        }
        this.windowFocused = false;
        await this.savePersistedState();
        return event;
      }
      this.windowFocused = false;
      await this.savePersistedState();
      return null;
    }

    this.windowFocused = true;
    try {
      const [activeTab] = await chrome.tabs.query({ active: true, windowId });
      if (activeTab?.url && !isExcludedTabUrl(activeTab.url)) {
        if (activeTab.id !== undefined) {
          delete this.backgroundAudibleTabs[String(activeTab.id)];
        }
        this.currentTabId = activeTab.id ?? null;
        this.currentUrl = activeTab.url;
        this.currentTitle = activeTab.title ?? null;
        this.currentAudible = activeTab.audible ?? false;
        this.currentIncognito = activeTab.incognito ?? false;
        this.activeStartTime = now;
      }
    } catch {
      this.activeStartTime = now;
    }

    await this.savePersistedState();
    return null;
  }

  async handlePeriodicHeartbeatAll(): Promise<BrowserActivityEvent[]> {
    await this.loadPersistedState();
    const now = Date.now();
    this.lastEvidenceTime = now;
    const events: BrowserActivityEvent[] = [];

    try {
      if (typeof chrome !== "undefined" && chrome.windows?.getLastFocused) {
        const lastWin = await chrome.windows.getLastFocused();
        if (lastWin && !lastWin.focused) {
          if (this.windowFocused && this.currentUrl && this.currentTitle) {
            const evt = this.createEvent(
              this.currentUrl,
              this.currentTitle,
              this.activeStartTime,
              now,
              {
                audible: this.currentAudible,
                focused: true,
                incognito: this.currentIncognito,
              },
            );
            if (evt) events.push(evt);
            if (this.currentAudible && this.currentTabId !== null) {
              this.backgroundAudibleTabs[String(this.currentTabId)] = {
                url: this.currentUrl,
                title: this.currentTitle,
                startTime: now,
                incognito: this.currentIncognito,
              };
            }
          }
          this.windowFocused = false;
        }
      }
    } catch {
      // Ignore window inspection errors
    }

    if (this.windowFocused && this.currentUrl && this.currentTitle) {
      const elapsed = now - this.activeStartTime;
      if (elapsed >= 30_000) {
        const evt = this.createEvent(
          this.currentUrl,
          this.currentTitle,
          this.activeStartTime,
          now,
          {
            audible: this.currentAudible,
            focused: true,
            incognito: this.currentIncognito,
          },
        );
        if (evt) events.push(evt);
        this.activeStartTime = now;
      }
    }

    for (const [key, entry] of Object.entries(this.backgroundAudibleTabs)) {
      if (now - entry.startTime >= 30_000) {
        const bgEvt = this.createEvent(entry.url, entry.title, entry.startTime, now, {
          audible: true,
          focused: false,
          incognito: entry.incognito,
        });
        if (bgEvt) events.push(bgEvt);
        this.backgroundAudibleTabs[key] = { ...entry, startTime: now };
      }
    }

    await this.savePersistedState();
    return events;
  }

  async handlePeriodicHeartbeat(): Promise<BrowserActivityEvent | null> {
    const events = await this.handlePeriodicHeartbeatAll();
    return events[0] ?? null;
  }

  getCurrentActivity(): {
    domain: string;
    pageTitle: string;
    durationMs: number;
    audible?: boolean;
  } | null {
    if (!this.currentUrl) return null;
    return {
      domain: sanitizeUrl(this.currentUrl).domain,
      pageTitle: this.currentTitle || "Untitled page",
      durationMs: Math.max(0, Date.now() - this.activeStartTime),
      audible: this.currentAudible,
    };
  }
}
