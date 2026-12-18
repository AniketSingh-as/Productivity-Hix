import { isProductionBuild, isWithinQuietWindow } from "../lib/env";
import { activityEngine, type ActivityState } from "./activity-engine";
import { showCheckInNotification } from "./notifications";

const STORAGE_KEY = "productivehix_reflection_engine_state";
const SCHEDULER_STORAGE_KEY = "productivehix_scheduler_state";

interface EngineState {
  activeTimeMs: number;
  lastNotificationSentAt: number | null;
  lastNotificationClickedAt: number | null;
  lastCompletedCheckInAt: number | null;
  cooldownUntil: number | null;
  pendingWindowStart: number | null;
  pendingWindowEnd: number | null;
  pendingPromptEventId: string | null;
}

interface ReflectionConfig {
  devMode: boolean;
  periodicRemindersEnabled: boolean;
  afterFocusReflection: boolean;
  suppressCheckInsDuringFocus: boolean;
  devIntervalSeconds: number;
  checkInsPaused: boolean;
  sleepScheduleEnabled: boolean;
  sleepStart: string;
  sleepEnd: string;
  timezone: string | null;
  revision?: number;
  nextTriggerAt?: number | null;
  activeSecondsInWindow?: number;
  checkInCooldownUntil?: string | null;
}

const DEFAULT_STATE: EngineState = {
  activeTimeMs: 0,
  lastNotificationSentAt: null,
  lastNotificationClickedAt: null,
  lastCompletedCheckInAt: null,
  cooldownUntil: null,
  pendingWindowStart: null,
  pendingWindowEnd: null,
  pendingPromptEventId: null,
};

const DEFAULT_CONFIG: ReflectionConfig = {
  devMode: false,
  periodicRemindersEnabled: false,
  afterFocusReflection: true,
  suppressCheckInsDuringFocus: true,
  devIntervalSeconds: 3000,
  checkInsPaused: true,
  sleepScheduleEnabled: true,
  sleepStart: "23:58",
  sleepEnd: "08:00",
  timezone: null,
};

export class ReflectionEngine {
  private state: EngineState = { ...DEFAULT_STATE };
  private config: ReflectionConfig = { ...DEFAULT_CONFIG };
  private loaded = false;
  private readonly ready: Promise<void>;
  private isTriggering = false;
  private previousActivityState: ActivityState = "IDLE";

  constructor() {
    this.ready = this.init();
  }

  private async init() {
    await this.loadState();

    activityEngine.subscribe((state, dtMs, now) => {
      void this.handleTick(state, dtMs, now);
    });
  }

  private normalizeConfigForRuntime(raw: Partial<ReflectionConfig>): ReflectionConfig {
    const isProd = isProductionBuild();
    return {
      ...DEFAULT_CONFIG,
      ...raw,
      // Production builds never use accelerated dev cadences
      devMode: isProd ? false : Boolean(raw.devMode),
      devIntervalSeconds: isProd
        ? 50 * 60
        : (raw.devIntervalSeconds ?? DEFAULT_CONFIG.devIntervalSeconds),
      suppressCheckInsDuringFocus: raw.suppressCheckInsDuringFocus ?? true,
      sleepScheduleEnabled: raw.sleepScheduleEnabled ?? true,
      sleepStart: raw.sleepStart || "23:58",
      sleepEnd: raw.sleepEnd || "08:00",
      timezone: raw.timezone ?? null,
    };
  }

  private async loadState() {
    const data = await chrome.storage.local.get([STORAGE_KEY, SCHEDULER_STORAGE_KEY]);
    if (data[STORAGE_KEY]) {
      this.state = { ...DEFAULT_STATE, ...(data[STORAGE_KEY] as Partial<EngineState>) };
    }

    if (data[SCHEDULER_STORAGE_KEY]) {
      const saved = data[SCHEDULER_STORAGE_KEY] as Partial<ReflectionConfig>;
      this.config = this.normalizeConfigForRuntime(saved);
      if (saved.periodicRemindersEnabled === undefined) {
        this.config.periodicRemindersEnabled = false;
        this.config.devMode = false;
        this.state.activeTimeMs = 0;
      }
    } else {
      this.config = this.normalizeConfigForRuntime(DEFAULT_CONFIG);
    }

    this.loaded = true;
    if (!this.config.periodicRemindersEnabled) {
      chrome.notifications?.getAll?.((notifications) => {
        for (const id of Object.keys(notifications)) {
          if (
            id === "productivehix-hourly-reflection" ||
            /^productivehix-checkin-\d+$/.test(id) ||
            id.startsWith("focus-target-")
          ) {
            void chrome.notifications.clear(id);
          }
        }
      });
    }
  }

  private async saveState() {
    await chrome.storage.local.set({ [STORAGE_KEY]: this.state });
  }

  public async reloadConfig() {
    const data = await chrome.storage.local.get(SCHEDULER_STORAGE_KEY);
    if (data[SCHEDULER_STORAGE_KEY]) {
      this.config = this.normalizeConfigForRuntime({
        ...this.config,
        ...(data[SCHEDULER_STORAGE_KEY] as Partial<ReflectionConfig>),
      });

      if (!this.config.checkInCooldownUntil) {
        this.state.cooldownUntil = null;
        await this.saveState();
      }
    }
  }

  public async updateConfig(
    patch: Partial<ReflectionConfig> & {
      quietHoursEnabled?: boolean;
      quietHoursStart?: string;
      quietHoursEnd?: string;
      resetCooldown?: boolean;
      customIntervalSeconds?: number;
    },
  ) {
    await this.ready;

    // Ignore stale preference revisions if a newer account revision is already applied
    if (
      patch.revision != null &&
      this.config.revision != null &&
      patch.revision < this.config.revision
    ) {
      return;
    }

    const next: ReflectionConfig & { customIntervalSeconds?: number } = {
      ...this.config,
      ...patch,
    };

    if (patch.quietHoursEnabled !== undefined) {
      next.sleepScheduleEnabled = patch.quietHoursEnabled;
    }
    if (patch.quietHoursStart) {
      next.sleepStart = patch.quietHoursStart;
    }
    if (patch.quietHoursEnd) {
      next.sleepEnd = patch.quietHoursEnd;
    }
    if (patch.timezone !== undefined) {
      next.timezone = patch.timezone;
    }
    if (patch.periodicRemindersEnabled !== undefined) {
      next.checkInsPaused = !patch.periodicRemindersEnabled;
    } else if (patch.checkInsPaused !== undefined) {
      next.periodicRemindersEnabled = !patch.checkInsPaused;
    }
    if (patch.resetCooldown || patch.periodicRemindersEnabled !== undefined) {
      this.state.cooldownUntil = null;
      this.state.activeTimeMs = 0;
    }

    this.config = this.normalizeConfigForRuntime(next);

    const intervalSec = this.config.devMode
      ? Math.max(5, this.config.devIntervalSeconds || 10)
      : 50 * 60;
    this.config.nextTriggerAt = Date.now() + intervalSec * 1000;
    this.config.activeSecondsInWindow = 0;

    await chrome.storage.local.set({ [SCHEDULER_STORAGE_KEY]: this.config });
    await this.saveState();
  }

  public async resetTimer(seconds?: number) {
    await this.ready;
    const isProd = isProductionBuild();
    if (!isProd && seconds) {
      this.config.devIntervalSeconds = seconds;
      this.config.devMode = true;
    }
    const intervalSec =
      !isProd && seconds
        ? seconds
        : this.config.devMode
          ? this.config.devIntervalSeconds || 10
          : 50 * 60;
    this.state.activeTimeMs = 0;
    this.state.cooldownUntil = null;
    this.config.nextTriggerAt = Date.now() + intervalSec * 1000;
    this.config.activeSecondsInWindow = 0;
    await chrome.storage.local.set({ [SCHEDULER_STORAGE_KEY]: this.config });
    await this.saveState();
  }

  public getSchedulerStatus() {
    const intervalSec = this.config.devMode
      ? Math.max(5, this.config.devIntervalSeconds || 10)
      : 50 * 60;
    const activeSec = Math.floor(this.state.activeTimeMs / 1000);
    const activeRemainingSec = Math.max(0, intervalSec - activeSec);
    const cooldownRemainingSec = this.state.cooldownUntil
      ? Math.max(0, Math.ceil((this.state.cooldownUntil - Date.now()) / 1000))
      : 0;
    const remainingSec = Math.max(activeRemainingSec, cooldownRemainingSec);
    const nextTriggerAt = Date.now() + remainingSec * 1000;

    return {
      ...this.config,
      quietHoursEnabled: this.config.sleepScheduleEnabled,
      quietHoursStart: this.config.sleepStart,
      quietHoursEnd: this.config.sleepEnd,
      checkInsPaused: !this.config.periodicRemindersEnabled,
      activeSecondsInWindow: activeSec,
      nextTriggerAt,
      remainingSecondsUntilTrigger: remainingSec,
      lastNotificationSentAt: this.state.lastNotificationSentAt
        ? new Date(this.state.lastNotificationSentAt).toISOString()
        : null,
      lastNotificationClickedAt: this.state.lastNotificationClickedAt
        ? new Date(this.state.lastNotificationClickedAt).toISOString()
        : null,
      lastCompletedCheckIn: this.state.lastCompletedCheckInAt
        ? new Date(this.state.lastCompletedCheckInAt).toISOString()
        : null,
      checkInCooldownUntil: this.state.cooldownUntil
        ? new Date(this.state.cooldownUntil).toISOString()
        : null,
      eligibility: {
        eligible:
          this.config.periodicRemindersEnabled &&
          remainingSec <= 0 &&
          !this.isWithinSleepSchedule(Date.now()),
        reason: !this.config.periodicRemindersEnabled
          ? "Check-in reminders are off on this browser"
          : this.isWithinSleepSchedule(Date.now())
            ? "Paused during quiet hours"
            : remainingSec <= 0
              ? "Active time threshold reached"
              : cooldownRemainingSec > activeRemainingSec
                ? `In cooldown (${cooldownRemainingSec}s remaining)`
                : `Accumulating active time (${activeRemainingSec}s remaining)`,
        remainingSeconds: remainingSec,
      },
    };
  }

  public async handleWakeupGap(gapMs: number, now: number) {
    if (!this.loaded) await this.loadState();
    const thresholdMs = this.config.devMode ? 15_000 : 15 * 60 * 1000;
    if (gapMs >= thresholdMs) {
      // Never deliver a wake backlog burst of stale reminders
      this.state.activeTimeMs = 0;
      this.state.cooldownUntil = now + (this.config.devMode ? 5_000 : 2 * 60 * 1000);
      await this.saveState();
    }
  }

  public async resetFocusAccumulation() {
    await this.ready;
    this.state.activeTimeMs = 0;
    await this.saveState();
  }

  public async forceReset() {
    this.state.activeTimeMs = 0;
    this.state.cooldownUntil = null;
    this.state.pendingWindowStart = null;
    this.state.pendingWindowEnd = null;
    this.state.pendingPromptEventId = null;
    await this.saveState();
  }

  public getPendingWindow(): { windowStart: string | null; windowEnd: string | null } {
    const start = this.state.pendingWindowStart;
    const end = this.state.pendingWindowEnd;
    return {
      windowStart: start !== null && start !== undefined ? new Date(start).toISOString() : null,
      windowEnd: end !== null && end !== undefined ? new Date(end).toISOString() : null,
    };
  }

  public getPendingPrompt(): {
    windowStart: string | null;
    windowEnd: string | null;
    promptEventId: string | null;
  } {
    return { ...this.getPendingWindow(), promptEventId: this.state.pendingPromptEventId };
  }

  public async recordCheckInCompleted() {
    this.state.lastCompletedCheckInAt = Date.now();
    this.state.pendingWindowStart = null;
    this.state.pendingWindowEnd = null;
    this.state.pendingPromptEventId = null;
    await this.saveState();
  }

  public async snooze(seconds?: number) {
    const snoozeSec = seconds ?? (this.config.devMode ? 60 : 15 * 60);
    const until = Date.now() + snoozeSec * 1000;
    this.state.cooldownUntil = until;
    this.config.checkInCooldownUntil = new Date(until).toISOString();
    this.config.nextTriggerAt = until;
    await chrome.storage.local.set({ [SCHEDULER_STORAGE_KEY]: this.config });
    await this.saveState();
  }

  public async recordNotificationClicked() {
    this.state.lastNotificationClickedAt = Date.now();
    await this.saveState();
  }

  public async forceTrigger() {
    await this.ready;
    return this.triggerNotification(Date.now());
  }

  private isWithinSleepSchedule(nowMs: number): boolean {
    if (!this.config.sleepScheduleEnabled) return false;
    return isWithinQuietWindow(
      nowMs,
      this.config.sleepStart || "23:58",
      this.config.sleepEnd || "08:00",
      this.config.timezone,
    );
  }

  private async handleTick(activityState: ActivityState, dtMs: number, now: number) {
    if (!this.loaded) return;
    if (!this.config.periodicRemindersEnabled) return;

    if (this.isWithinSleepSchedule(now)) {
      this.previousActivityState = activityState;
      return;
    }

    if (await this.isFocusSessionActive()) {
      this.previousActivityState = activityState;
      this.state.activeTimeMs = 0;
      return;
    }

    if (activityState === "ACTIVE") {
      // Bound any anomalous dt step (e.g. wakeup lag) so we never burst
      this.state.activeTimeMs += Math.min(dtMs, 5_000);
    }

    const requiredMs = this.config.devMode
      ? Math.max(3000, (this.config.devIntervalSeconds || 10) * 1000)
      : 50 * 60 * 1000;

    if (this.state.activeTimeMs >= requiredMs) {
      await this.evaluateEligibility(now);
    } else if (this.previousActivityState === "ACTIVE" && activityState === "IDLE") {
      const pauseThresholdMs = this.config.devMode ? requiredMs : 25 * 60 * 1000;
      if (this.state.activeTimeMs >= pauseThresholdMs) {
        await this.evaluateEligibility(now);
      }
    }

    this.previousActivityState = activityState;

    if (now % 30_000 < 1_000) {
      void this.saveState();
    }
  }

  private async evaluateEligibility(now: number) {
    if (this.state.cooldownUntil && now < this.state.cooldownUntil) {
      return;
    }
    if (this.isWithinSleepSchedule(now)) {
      return;
    }
    await this.triggerNotification(now);
  }

  public async isFocusSessionActive(): Promise<boolean> {
    const { focusGuard } = await import("./focus-guard");
    await focusGuard.ready();
    return focusGuard.isSessionActive();
  }

  private async triggerNotification(now: number): Promise<boolean> {
    if (this.isTriggering) return false;
    this.isTriggering = true;

    try {
      if (await this.isFocusSessionActive()) {
        this.state.activeTimeMs = 0;
        return false;
      }

      const activeMinutes = Math.max(1, Math.round(this.state.activeTimeMs / 60_000));

      await showCheckInNotification({
        activeMinutes,
        isAwayReview: false,
      });

      this.state.activeTimeMs = 0;
      this.state.lastNotificationSentAt = now;
      this.state.pendingWindowEnd = now;
      this.state.pendingWindowStart = this.state.lastCompletedCheckInAt;
      this.state.pendingPromptEventId = await this.deliverPeriodicPrompt();

      const intervalSec = this.config.devMode
        ? Math.max(5, this.config.devIntervalSeconds || 10)
        : 50 * 60;
      const cooldownMs = this.config.devMode ? 2_000 : Math.min(15 * 60 * 1000, intervalSec * 1000);
      this.state.cooldownUntil = now + cooldownMs;

      this.config.checkInCooldownUntil = new Date(this.state.cooldownUntil).toISOString();
      this.config.nextTriggerAt = now + intervalSec * 1000;
      this.config.activeSecondsInWindow = 0;
      await chrome.storage.local.set({ [SCHEDULER_STORAGE_KEY]: this.config });

      await this.saveState();
      return true;
    } finally {
      this.isTriggering = false;
    }
  }

  private async deliverPeriodicPrompt(): Promise<string | null> {
    try {
      const { deliverPromptEvent } = await import("../api/client");
      const record = await deliverPromptEvent({ type: "PERIODIC" });
      return record?.id ?? null;
    } catch {
      return null;
    }
  }

  public async skipPendingPrompt() {
    const id = this.state.pendingPromptEventId;
    this.state.pendingPromptEventId = null;
    this.state.pendingWindowStart = null;
    this.state.pendingWindowEnd = null;
    await this.saveState();
    if (id) {
      try {
        const { apiClient } = await import("../api/client");
        await apiClient.resolvePromptEvent(id, { resolution: "SKIPPED" });
      } catch {
        // Offline skip
      }
    }
  }
}

export const reflectionEngine = new ReflectionEngine();
