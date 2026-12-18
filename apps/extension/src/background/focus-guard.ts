import type { WorkSession } from "@repo/types";
import { apiClient } from "../api/client";
import { getSettings, updateSettings } from "../storage/settings";
import { showFocusEndedNotification } from "./notifications";

const EXEMPT_HOSTS = [
  "accounts.google.com",
  "login.microsoftonline.com",
  "auth0.com",
  "appleid.apple.com",
  "supabase.co",
  "localhost",
  "127.0.0.1",
];

export const FOCUS_SESSION_STORAGE_KEY = "productivehix_active_focus_session";
export const FOCUS_GUARD_ALLOWED_TABS_KEY = "productivehix_focus_guard_allowed_tabs";
const LOCAL_END_INTENT_KEY = "productivehix_local_focus_end";
const LAST_FOCUS_REFLECTION_KEY = "productivehix_last_focus_reflection";

export class FocusGuardManager {
  // Opt-in for new installs; restored from explicit stored preference
  private enabled = false;
  private limit = 3;
  private currentSession: WorkSession | null = null;
  private allowedTabIds = new Set<number>();
  private socket: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectBackoffMs = 2000;
  private isConnecting = false;
  private revision = 0;
  private guardRevision = 0;
  private initialization?: Promise<void>;
  private refresh?: Promise<WorkSession | null>;
  private tabOperations: Promise<unknown> = Promise.resolve();

  getCurrentSession(): WorkSession | null {
    return this.currentSession;
  }

  isSessionActive(): boolean {
    return this.currentSession !== null;
  }

  private isEnforcing(): boolean {
    return this.enabled && this.currentSession !== null && !this.currentSession.isPaused;
  }

  getConfig(): { enabled: boolean; limit: number } {
    return { enabled: this.enabled, limit: this.limit };
  }

  async updateConfig(config: {
    enabled?: boolean;
    limit?: number;
  }): Promise<{ enabled: boolean; limit: number }> {
    if (typeof config.enabled === "boolean") this.enabled = config.enabled;
    if (typeof config.limit === "number" && Number.isInteger(config.limit) && config.limit >= 1) {
      this.limit = config.limit;
    }
    this.guardRevision++;
    await updateSettings({ focusGuardEnabled: this.enabled, focusGuardLimit: this.limit });
    await this.auditExistingTabs();
    return this.getConfig();
  }

  ready(): Promise<void> {
    return (this.initialization ??= this.restoreState());
  }

  private async restoreState(): Promise<void> {
    const [settings, stored] = await Promise.all([
      getSettings(),
      chrome.storage.local.get([FOCUS_SESSION_STORAGE_KEY, FOCUS_GUARD_ALLOWED_TABS_KEY]),
    ]);
    this.enabled = settings.focusGuardEnabled;
    this.limit = settings.focusGuardLimit;
    const saved = stored[FOCUS_SESSION_STORAGE_KEY] as WorkSession | undefined;
    if (saved && !saved.endedAt) {
      this.currentSession = saved;
      const allowed = stored[FOCUS_GUARD_ALLOWED_TABS_KEY];
      if (allowed?.sessionId === saved.id && Array.isArray(allowed.ids)) {
        this.allowedTabIds = new Set(allowed.ids);
      } else if (Array.isArray(allowed)) {
        this.allowedTabIds = new Set(allowed);
      }
    }
    this.updateBadge();
  }

  init(): Promise<WorkSession | null> {
    return this.ready().then(() => {
      void this.connectWebSocket();
      return this.refreshSession().finally(() => void this.auditExistingTabs());
    });
  }

  refreshSession(): Promise<WorkSession | null> {
    if (!this.refresh) {
      this.refresh = this.reconcileSession().finally(() => {
        this.refresh = undefined;
      });
    }
    return this.refresh;
  }

  private async reconcileSession(): Promise<WorkSession | null> {
    await this.ready();
    const revision = this.revision;
    const previous = this.currentSession;
    try {
      const session = await apiClient.getActiveSession();
      if (revision !== this.revision) return this.currentSession;
      if (previous && previous.id !== session?.id) {
        const history = await apiClient.getSessionsStartedAt(previous.startedAt);
        if (revision !== this.revision) return this.currentSession;
        const ended = history.find((item) => item.id === previous.id && item.endedAt);
        if (ended) await this.handleRemoteSessionEnded({ session: ended });
        if (this.currentSession && this.currentSession.id !== previous.id) {
          return this.currentSession;
        }
      }
      this.setSession(session);
    } catch {
      // Preserve last known session while API is unreachable
    }
    return this.currentSession;
  }

  async suppressEndedNotificationFor(sessionId: string): Promise<void> {
    await chrome.storage.local.set({
      [LOCAL_END_INTENT_KEY]: { sessionId, expiresAt: Date.now() + 120_000 },
    });
  }

  async cancelLocalEnd(sessionId: string): Promise<void> {
    const stored = await chrome.storage.local.get(LOCAL_END_INTENT_KEY);
    if (stored[LOCAL_END_INTENT_KEY]?.sessionId === sessionId) {
      await chrome.storage.local.remove(LOCAL_END_INTENT_KEY);
    }
  }

  async handleRemoteSessionEnded(payload: {
    session?: WorkSession;
    sessionId?: string;
    discarded?: boolean;
  }): Promise<boolean> {
    const id = payload.session?.id ?? payload.sessionId;
    if (!id || id !== this.currentSession?.id) return false;
    this.setSession(null);
    if (payload.discarded || !payload.session?.endedAt) return false;

    const stored = await chrome.storage.local.get([
      LOCAL_END_INTENT_KEY,
      LAST_FOCUS_REFLECTION_KEY,
      "productivehix_scheduler_state",
    ]);
    const local = stored[LOCAL_END_INTENT_KEY];
    if (local?.sessionId === id && local.expiresAt > Date.now()) return false;
    if (
      stored[LAST_FOCUS_REFLECTION_KEY] === id ||
      stored.productivehix_scheduler_state?.afterFocusReflection === false
    ) {
      return false;
    }

    await chrome.storage.local.set({ [LAST_FOCUS_REFLECTION_KEY]: id });
    await showFocusEndedNotification(payload.session);
    return true;
  }

  setSession(session: WorkSession | null): void {
    if (session?.endedAt) return;
    const previous = this.currentSession;
    const changed = previous?.id !== session?.id;
    const transition =
      changed || Boolean(previous?.isPaused) !== Boolean(session?.isPaused);
    this.revision++;
    if (transition) this.guardRevision++;
    this.currentSession = session;
    if (changed) this.allowedTabIds.clear();

    if (session) {
      void chrome.storage.local.set({ [FOCUS_SESSION_STORAGE_KEY]: session });
    } else if (previous) {
      void chrome.storage.local.remove([
        FOCUS_SESSION_STORAGE_KEY,
        FOCUS_GUARD_ALLOWED_TABS_KEY,
      ]);
    }

    if (!transition) return;
    this.updateBadge();
    void this.auditExistingTabs();
    if (session && changed) {
      import("./reflection-engine")
        .then(({ reflectionEngine }) => reflectionEngine.resetFocusAccumulation())
        .catch(() => {});
    }

    void chrome.runtime?.sendMessage?.({ type: "session:updated", session }).catch(() => {});
  }

  private persistAllowedTabs(): void {
    const sessionId = this.currentSession?.id;
    if (sessionId) {
      void chrome.storage.local.set({
        [FOCUS_GUARD_ALLOWED_TABS_KEY]: {
          sessionId,
          ids: Array.from(this.allowedTabIds),
        },
      });
    }
  }

  private queueTabOperation<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.tabOperations.then(operation);
    this.tabOperations = next.catch((error) =>
      console.warn("[FOCUS GUARD] Tab operation failed:", error),
    );
    return next;
  }

  private tabUrl(tab: chrome.tabs.Tab): string {
    return tab.pendingUrl || tab.url || "";
  }

  private guardUrl(tab: chrome.tabs.Tab): URL | null {
    const page = chrome.runtime.getURL("focus-guard.html");
    const url = this.tabUrl(tab);
    return url === page || url.startsWith(page + "?") ? new URL(url) : null;
  }

  private countsTowardLimit(tab: chrome.tabs.Tab): boolean {
    if (tab.pinned) return false;
    // Never touch incognito or internal non-newtab pages
    if (tab.incognito) return false;
    const raw = this.tabUrl(tab);
    if (!raw || raw === "about:blank") return false;
    if (/^(chrome|edge):\/\/newtab\/?$/.test(raw)) {
      return true;
    }
    try {
      const url = new URL(raw);
      if (url.protocol !== "https:" && url.protocol !== "http:" && url.protocol !== "file:") {
        return false;
      }
      if (url.hostname === "github.com" && url.pathname === "/login") return false;
      return !EXEMPT_HOSTS.some(
        (host) => url.hostname === host || url.hostname.endsWith("." + host),
      );
    } catch {
      return false;
    }
  }

  private async restoreTab(tabId: number, guard: URL): Promise<void> {
    const target = guard.searchParams.get("targetUrl") || "";
    let destination = "chrome://newtab/";
    if (/^(https?:|file:)/.test(target)) {
      destination = target;
    }
    try {
      await chrome.tabs.update(tabId, { url: destination });
    } catch (error) {
      if (destination !== "chrome://newtab/") {
        console.warn("[FOCUS GUARD] Could not restore parked tab destination; preserving tab.", error);
        return;
      }
      await chrome.tabs.update(tabId, { url: "about:blank" }).catch(() => {});
    }
  }

  private async park(tab: chrome.tabs.Tab): Promise<void> {
    if (tab.id === undefined || !this.currentSession) return;
    const query = new URLSearchParams({
      targetUrl: this.tabUrl(tab),
      taskTitle:
        this.currentSession.taskTitle ||
        this.currentSession.notes ||
        "Active Focus",
      sessionId: this.currentSession.id,
      limit: String(this.limit),
    });
    await chrome.tabs
      .update(tab.id, { url: chrome.runtime.getURL("focus-guard.html?" + query) })
      .catch(() => {});
  }

  auditExistingTabs(): Promise<void> {
    if (!chrome.tabs?.query) return Promise.resolve();
    return this.queueTabOperation(async () => {
      const tabs = await chrome.tabs.query({ windowType: "normal" });
      if (!this.isEnforcing()) {
        for (const tab of tabs) {
          if (this.isEnforcing()) break;
          const guard = this.guardUrl(tab);
          if (guard && tab.id !== undefined) {
            await this.restoreTab(tab.id, guard).catch(() => {});
          }
        }
        return;
      }
      const revision = this.guardRevision;
      const eligible = tabs.filter(
        (tab) => tab.id !== undefined && this.countsTowardLimit(tab),
      );
      const existing = eligible.filter((tab) => this.allowedTabIds.has(tab.id!));
      const remaining = eligible.filter((tab) => !this.allowedTabIds.has(tab.id!));
      remaining.sort(
        (a, b) =>
          Number(b.active ?? false) - Number(a.active ?? false) ||
          (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0),
      );
      this.allowedTabIds = new Set(
        [...existing, ...remaining].slice(0, this.limit).map((tab) => tab.id!),
      );
      this.persistAllowedTabs();

      for (const tab of eligible) {
        if (!this.isEnforcing() || revision !== this.guardRevision) break;
        if (!this.allowedTabIds.has(tab.id!)) {
          const current = await chrome.tabs.get(tab.id!).catch(() => null);
          if (
            current &&
            this.isEnforcing() &&
            revision === this.guardRevision &&
            this.countsTowardLimit(current)
          ) {
            await this.park(current);
          }
        }
      }
    });
  }

  private checkTabLimit(tabId: number): Promise<void> {
    return this.queueTabOperation(async () => {
      if (!this.isEnforcing()) return;
      const revision = this.guardRevision;
      const tabs = await chrome.tabs.query({ windowType: "normal" });
      if (!this.isEnforcing() || revision !== this.guardRevision) return;
      const eligible = tabs.filter((tab) => this.countsTowardLimit(tab));
      const eligibleIds = new Set(eligible.map((tab) => tab.id));
      this.allowedTabIds = new Set(
        Array.from(this.allowedTabIds).filter((id) => eligibleIds.has(id)),
      );
      const tab = eligible.find((candidate) => candidate.id === tabId);
      if (tab && !this.allowedTabIds.has(tabId)) {
        if (this.allowedTabIds.size < this.limit) this.allowedTabIds.add(tabId);
        else if (this.tabUrl(tab)) await this.park(tab);
      }
      this.persistAllowedTabs();
    });
  }

  registerTabListeners(): void {
    chrome.tabs.onCreated.addListener((tab) => {
      if (tab.id !== undefined) void this.ready().then(() => this.checkTabLimit(tab.id!));
    });
    chrome.tabs.onUpdated.addListener((id, change) => {
      if (change.url || change.status === "loading" || change.pinned !== undefined) {
        void this.ready().then(() => this.checkTabLimit(id));
      }
    });
    chrome.tabs.onRemoved.addListener((id) => {
      void this.ready().then(() =>
        this.queueTabOperation(async () => {
          if (this.allowedTabIds.delete(id)) this.persistAllowedTabs();
        }),
      );
    });
  }

  handleGuardAction(
    tabId: number,
    action: "swap" | "close" | "open",
  ): Promise<boolean> {
    return this.queueTabOperation(async () => {
      const tab = await chrome.tabs.get(tabId);
      const guard = this.guardUrl(tab);
      if (!guard) return false;
      if (action === "close") {
        await chrome.tabs.remove(tabId);
        return true;
      }
      if (this.isEnforcing()) {
        const sessionId = this.currentSession?.id;
        const tabs = await chrome.tabs.query({ windowType: "normal" });
        if (!this.isEnforcing() || this.currentSession?.id !== sessionId) return false;
        const allowed = tabs.filter(
          (candidate) =>
            candidate.id !== undefined &&
            this.allowedTabIds.has(candidate.id) &&
            this.countsTowardLimit(candidate),
        );
        if (allowed.length >= this.limit) {
          if (action !== "swap") return false;
          const oldest = allowed
            .filter((candidate) => !candidate.active)
            .sort((a, b) => (a.lastAccessed ?? 0) - (b.lastAccessed ?? 0))[0];
          if (oldest?.id === undefined) return false;
          await chrome.tabs.remove(oldest.id);
          this.allowedTabIds.delete(oldest.id);
        }
        if (this.currentSession?.id === sessionId) this.allowedTabIds.add(tabId);
      }
      try {
        await this.restoreTab(tabId, guard);
      } catch {
        this.allowedTabIds.delete(tabId);
        this.persistAllowedTabs();
        return false;
      }
      this.persistAllowedTabs();
      return true;
    }).catch(() => false);
  }

  private updateBadge(): void {
    if (typeof chrome === "undefined" || !chrome.action?.setBadgeText) return;

    if (!this.currentSession) {
      void chrome.action.setBadgeText({ text: "" });
      return;
    }

    if (this.currentSession.isPaused) {
      void chrome.action.setBadgeText({ text: "||" });
      void chrome.action.setBadgeBackgroundColor({ color: "#E5C96B" });
    } else {
      void chrome.action.setBadgeText({ text: "ON" });
      void chrome.action.setBadgeBackgroundColor({ color: "#5F50C7" });
    }
  }

  private async connectWebSocket(): Promise<void> {
    if (this.isConnecting) return;
    if (
      this.socket &&
      (this.socket.readyState === WebSocket.OPEN ||
        this.socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    this.isConnecting = true;
    try {
      const isReachable = await apiClient.isReachable();
      if (!isReachable) {
        this.scheduleReconnect();
        return;
      }

      const settings = await getSettings();
      const apiUrl = settings.apiUrl;
      const wsUrl = apiUrl.replace(/^http/, "ws");
      const token = settings.deviceToken || "";
      const userId = settings.userId || "";
      const endpoint = `${wsUrl.replace(/\/$/, "")}/ws?token=${encodeURIComponent(token)}&userId=${encodeURIComponent(userId)}`;

      const ws = new WebSocket(endpoint);
      this.socket = ws;

      ws.onopen = () => {
        this.reconnectBackoffMs = 2000;
        void this.refreshSession();
      };

      ws.onmessage = async (event) => {
        try {
          const data = JSON.parse(event.data);
          if (
            data.type === "session:started" ||
            data.type === "session:resumed" ||
            data.type === "session:paused"
          ) {
            if (data.session) this.setSession(data.session);
          } else if (data.type === "session:ended") {
            await this.handleRemoteSessionEnded(data);
          } else if (data.type === "preferences:updated" && data.preferences) {
            try {
              const { reflectionEngine } = await import("./reflection-engine");
              const { inactivityEngine } = await import("./inactivity-engine");
              await reflectionEngine.updateConfig({
                quietHoursEnabled: data.preferences.quietHoursEnabled,
                quietHoursStart: data.preferences.quietHoursStart,
                quietHoursEnd: data.preferences.quietHoursEnd,
                timezone: data.preferences.timezone ?? null,
                suppressCheckInsDuringFocus: data.preferences.suppressCheckInsDuringFocus,
                revision: data.preferences.revision,
              });
              await inactivityEngine.reloadConfig();
              if (data.preferences.revision != null) {
                await updateSettings({
                  lastPreferencesRevision: data.preferences.revision,
                });
              }
            } catch {
              // Non-fatal
            }
          }
        } catch {
          // Malformed socket frame ignored
        }
      };

      ws.onclose = () => {
        this.socket = null;
        this.scheduleReconnect();
      };

      ws.onerror = () => {
        try {
          ws.close();
        } catch {
          // Ignore close error
        }
        this.socket = null;
      };
    } catch {
      this.scheduleReconnect();
    } finally {
      this.isConnecting = false;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    const delay = this.reconnectBackoffMs;
    this.reconnectBackoffMs = Math.min(this.reconnectBackoffMs * 1.5, 30_000);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connectWebSocket();
    }, delay);
    if (typeof this.reconnectTimer === "object" && "unref" in this.reconnectTimer) {
      this.reconnectTimer.unref();
    }
  }
}

export const focusGuard = new FocusGuardManager();
