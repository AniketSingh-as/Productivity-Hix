import { isProductionBuild, isWithinQuietWindow } from "../lib/env";
import { activityEngine, type ActivityState } from "./activity-engine";
import { reflectionEngine } from "./reflection-engine";
import { showCheckInNotification } from "./notifications";

const SCHEDULER_STORAGE_KEY = "productivehix_scheduler_state";
const STORAGE_KEY = "productivehix_inactivity_engine_state";

interface EngineState {
  lastActiveMs: number;
  lastGapStartMs: number | null;
  lastGapEndMs: number | null;
}

interface InactivityConfig {
  devMode: boolean;
  periodicRemindersEnabled: boolean;
  sleepScheduleEnabled: boolean;
  sleepStart: string;
  sleepEnd: string;
  timezone: string | null;
  suppressCheckInsDuringFocus: boolean;
}

const DEFAULT_CONFIG: InactivityConfig = {
  devMode: false,
  periodicRemindersEnabled: false,
  sleepScheduleEnabled: true,
  sleepStart: "23:58",
  sleepEnd: "08:00",
  timezone: null,
  suppressCheckInsDuringFocus: true,
};

export class InactivityEngine {
  private state: EngineState = {
    lastActiveMs: Date.now(),
    lastGapStartMs: null,
    lastGapEndMs: null,
  };
  private config: InactivityConfig = { ...DEFAULT_CONFIG };
  private loaded = false;
  private readonly ready: Promise<void>;
  private isTriggering = false;
  private previousActivityState: ActivityState = "ACTIVE";

  constructor() {
    this.ready = this.init();
  }

  private async init() {
    await this.loadState();

    activityEngine.subscribe((state, _dtMs, now) => {
      void this.handleTick(state, now);
    });
  }

  private normalizeConfig(raw: Partial<InactivityConfig>): InactivityConfig {
    return {
      ...DEFAULT_CONFIG,
      ...raw,
      devMode: isProductionBuild() ? false : Boolean(raw.devMode),
      sleepScheduleEnabled: raw.sleepScheduleEnabled ?? true,
      sleepStart: raw.sleepStart || "23:58",
      sleepEnd: raw.sleepEnd || "08:00",
      timezone: raw.timezone ?? null,
      suppressCheckInsDuringFocus: raw.suppressCheckInsDuringFocus ?? true,
    };
  }

  private async loadState() {
    const data = await chrome.storage.local.get([STORAGE_KEY, SCHEDULER_STORAGE_KEY]);
    if (data[STORAGE_KEY]) {
      this.state = {
        ...this.state,
        ...(data[STORAGE_KEY] as Partial<EngineState>),
      };
    }

    if (data[SCHEDULER_STORAGE_KEY]) {
      this.config = this.normalizeConfig(
        data[SCHEDULER_STORAGE_KEY] as Partial<InactivityConfig>,
      );
    } else {
      this.config = this.normalizeConfig(DEFAULT_CONFIG);
    }
    this.loaded = true;
  }

  private async saveState() {
    await chrome.storage.local.set({ [STORAGE_KEY]: this.state });
  }

  public async reloadConfig() {
    await this.ready;
    const data = await chrome.storage.local.get(SCHEDULER_STORAGE_KEY);
    if (data[SCHEDULER_STORAGE_KEY]) {
      this.config = this.normalizeConfig({
        ...this.config,
        ...(data[SCHEDULER_STORAGE_KEY] as Partial<InactivityConfig>),
      });
    }
  }

  public getPendingGapContext(): {
    gapStart: string | null;
    gapEnd: string | null;
    durationMinutes: number | null;
  } {
    if (this.state.lastGapStartMs == null || this.state.lastGapEndMs == null) {
      return { gapStart: null, gapEnd: null, durationMinutes: null };
    }
    const durationMinutes = Math.max(
      1,
      Math.round((this.state.lastGapEndMs - this.state.lastGapStartMs) / 60_000),
    );
    return {
      gapStart: new Date(this.state.lastGapStartMs).toISOString(),
      gapEnd: new Date(this.state.lastGapEndMs).toISOString(),
      durationMinutes,
    };
  }

  public async clearPendingGapContext() {
    this.state.lastGapStartMs = null;
    this.state.lastGapEndMs = null;
    await this.saveState();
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

  public async handleWakeupGap(gapMs: number, now: number) {
    await this.ready;
    await this.reloadConfig();
    if (await reflectionEngine.isFocusSessionActive()) {
      this.state.lastActiveMs = now;
      this.previousActivityState = "ACTIVE";
      await this.saveState();
      return;
    }

    const thresholdMs = this.config.devMode ? 15_000 : 15 * 60 * 1000;
    if (gapMs >= thresholdMs) {
      const gapStartMs = this.state.lastActiveMs || now - gapMs;
      await this.triggerAwayReviewNotification(gapStartMs, now);
    }
    this.state.lastActiveMs = now;
    this.previousActivityState = "ACTIVE";
    await this.saveState();
  }

  private async handleTick(activityState: ActivityState, now: number) {
    if (!this.loaded) return;

    if (activityState === "ACTIVE") {
      if (this.previousActivityState === "IDLE") {
        const gapMs = now - this.state.lastActiveMs;
        const thresholdMs = this.config.devMode ? 15_000 : 15 * 60 * 1000;

        if (gapMs >= thresholdMs) {
          await this.triggerAwayReviewNotification(this.state.lastActiveMs, now);
        }
      }

      this.state.lastActiveMs = now;
      if (now % 30_000 < 1_000) {
        void this.saveState();
      }
    }

    this.previousActivityState = activityState;
  }

  private async triggerAwayReviewNotification(gapStartMs: number, gapEndMs: number) {
    if (this.isTriggering) return;
    this.isTriggering = true;
    try {
      if (
        !this.config.periodicRemindersEnabled ||
        this.isWithinSleepSchedule(gapEndMs) ||
        (await reflectionEngine.isFocusSessionActive())
      ) {
        return;
      }

      const gapMs = Math.max(60_000, gapEndMs - gapStartMs);
      this.state.lastGapStartMs = gapStartMs;
      this.state.lastGapEndMs = gapEndMs;
      await this.saveState();

      const gapTotalMinutes = Math.max(1, Math.round(gapMs / 60_000));
      let timeStr: string;
      if (gapTotalMinutes >= 60) {
        const hours = (gapTotalMinutes / 60).toFixed(1).replace(/\.0$/, "");
        timeStr = `${hours} hour${hours === "1" ? "" : "s"}`;
      } else {
        timeStr = `${gapTotalMinutes} minute${gapTotalMinutes === 1 ? "" : "s"}`;
      }

      await showCheckInNotification({
        isAwayReview: true,
        awayTimeStr: timeStr,
      });
    } finally {
      this.isTriggering = false;
    }
  }
}

export const inactivityEngine = new InactivityEngine();
