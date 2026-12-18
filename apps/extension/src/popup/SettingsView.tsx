import { useEffect, useState } from "react";
import type { UserPreferences } from "@repo/types";
import { ArrowLeft, ArrowUpRight, Bell, Calendar, Palette, Shield } from "lucide-react";
import {
  type ExtensionStatus,
  getFocusGuardConfig,
  updateFocusGuardConfig,
  updateSchedulerConfig,
} from "../api/client";
import { isProductionBuild } from "../lib/env";
import { openWebDestination, type ThemeMode } from "./lib/today-selector";

export interface SettingsViewProps {
  webUrl: string;
  status?: ExtensionStatus | null;
  preferences?: UserPreferences | null;
  onBack: () => void;
  onRefresh: () => void;
}

const DEFAULT_FOCUS_GUARD_LIMIT = 3;

export function SettingsView({
  webUrl,
  status,
  preferences,
  onBack,
  onRefresh,
}: SettingsViewProps) {
  const [theme, setTheme] = useState<ThemeMode>("system");
  const [periodicReminders, setPeriodicReminders] = useState(
    status?.scheduler ? !status.scheduler.checkInsPaused : false,
  );
  const [afterFocusReflection, setAfterFocusReflection] = useState(
    status?.scheduler?.afterFocusReflection ?? true,
  );
  const [focusGuardEnabled, setFocusGuardEnabled] = useState(false);
  const [focusGuardLimit, setFocusGuardLimit] = useState(DEFAULT_FOCUS_GUARD_LIMIT);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        chrome.storage.local.get(["theme"], (result) => {
          const saved = result?.theme;
          if (saved === "light" || saved === "dark" || saved === "system") {
            setTheme(saved);
            document.documentElement.setAttribute("data-theme", saved);
          }
        });
      }
    } catch {
      // Ignore outside extension storage runtime
    }

    getFocusGuardConfig()
      .then((cfg) => {
        setFocusGuardEnabled(Boolean(cfg.enabled));
        setFocusGuardLimit(cfg.limit ?? DEFAULT_FOCUS_GUARD_LIMIT);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (status?.scheduler?.checkInsPaused !== undefined) {
      setPeriodicReminders(!status.scheduler.checkInsPaused);
    }
    if (status?.scheduler?.afterFocusReflection !== undefined) {
      setAfterFocusReflection(status.scheduler.afterFocusReflection);
    }
  }, [status?.scheduler?.checkInsPaused, status?.scheduler?.afterFocusReflection]);

  const handleThemeChange = (nextTheme: ThemeMode) => {
    setTheme(nextTheme);
    document.documentElement.setAttribute("data-theme", nextTheme);
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        void chrome.storage.local.set({ theme: nextTheme });
      }
    } catch {
      // Ignore outside extension runtime
    }
  };

  const handleTogglePeriodic = async () => {
    const nextValue = !periodicReminders;
    const previous = periodicReminders;
    setPeriodicReminders(nextValue);
    setSaveError(null);
    setSaveNotice(null);
    try {
      await updateSchedulerConfig({ periodicRemindersEnabled: nextValue });
      setSaveNotice("Saved local reminder setting.");
      onRefresh();
    } catch {
      setPeriodicReminders(previous);
      setSaveError("Could not update reminder setting.");
    }
  };

  const handleToggleAfterFocus = async () => {
    const nextValue = !afterFocusReflection;
    const previous = afterFocusReflection;
    setAfterFocusReflection(nextValue);
    setSaveError(null);
    setSaveNotice(null);
    try {
      await updateSchedulerConfig({ afterFocusReflection: nextValue });
      setSaveNotice("Saved focus debrief preference.");
      onRefresh();
    } catch {
      setAfterFocusReflection(previous);
      setSaveError("Could not update focus debrief setting.");
    }
  };

  const handleFocusGuardChange = async (patch: { enabled?: boolean; limit?: number }) => {
    const prevEnabled = focusGuardEnabled;
    const prevLimit = focusGuardLimit;
    if (patch.enabled !== undefined) setFocusGuardEnabled(patch.enabled);
    if (patch.limit !== undefined) setFocusGuardLimit(patch.limit);
    setSaveError(null);
    setSaveNotice(null);

    try {
      const res = await updateFocusGuardConfig(patch);
      setFocusGuardEnabled(Boolean(res.config.enabled));
      setFocusGuardLimit(res.config.limit);
      setSaveNotice("Saved Focus Guard setting.");
    } catch {
      setFocusGuardEnabled(prevEnabled);
      setFocusGuardLimit(prevLimit);
      setSaveError("Could not update Focus Guard configuration.");
    }
  };

  const prodBuild = isProductionBuild();
  const scheduleSummary = preferences
    ? `${preferences.timezone ?? "Automatic timezone"} · Day starts ${preferences.dayBoundary}`
    : "Configured on web";

  return (
    <main className="content">
      <div className="view-header">
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            className="icon-button"
            onClick={onBack}
            aria-label="Back to More"
          >
            <ArrowLeft size={15} />
          </button>
          <div>
            <h1 className="view-title">Device settings</h1>
            <p className="view-subtitle">Local to this browser</p>
          </div>
        </div>
      </div>

      {saveError ? <div className="banner error">{saveError}</div> : null}
      {saveNotice ? <div className="banner">{saveNotice}</div> : null}

      <section className="settings-card">
        <div className="setting-row">
          <div className="setting-icon">
            <Bell size={14} aria-hidden="true" />
          </div>
          <div className="setting-copy">
            <strong>Check-in reminders</strong>
            <span>
              {prodBuild
                ? "Notifies every 50 min while active (respects web quiet hours)"
                : "Notifies on active cadence (respects web quiet hours)"}
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={periodicReminders}
            aria-label="Toggle check-in reminders"
            className={`toggle ${periodicReminders ? "on" : ""}`}
            onClick={() => void handleTogglePeriodic()}
          >
            <span className="toggle-thumb" />
          </button>
        </div>

        <div className="setting-row">
          <div className="setting-icon">
            <Bell size={14} aria-hidden="true" />
          </div>
          <div className="setting-copy">
            <strong>Post-focus debrief</strong>
            <span>Prompt to reflect when a focus session finishes</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={afterFocusReflection}
            aria-label="Toggle post-focus debrief"
            className={`toggle ${afterFocusReflection ? "on" : ""}`}
            onClick={() => void handleToggleAfterFocus()}
          >
            <span className="toggle-thumb" />
          </button>
        </div>

        <div className="setting-row" style={{ alignItems: "flex-start", paddingTop: 10, paddingBottom: 10 }}>
          <div className="setting-icon">
            <Shield size={14} aria-hidden="true" />
          </div>
          <div className="setting-copy">
            <strong>Focus Guard</strong>
            <span>
              Parks distracting tabs during active focus (reads open tab URLs when enabled; default off).
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={focusGuardEnabled}
            aria-label="Toggle Focus Guard"
            className={`toggle ${focusGuardEnabled ? "on" : ""}`}
            onClick={() => void handleFocusGuardChange({ enabled: !focusGuardEnabled })}
          >
            <span className="toggle-thumb" />
          </button>
        </div>

        <div className="setting-row">
          <div className="setting-icon" style={{ opacity: 0 }} aria-hidden="true" />
          <div className="setting-copy">
            <label htmlFor="focus-guard-limit-select" style={{ fontSize: 13, color: "var(--text-secondary)" }}>
              Allowed open tabs during focus
            </label>
          </div>
          <select
            id="focus-guard-limit-select"
            className="select-input"
            style={{ width: "auto", minWidth: 88, padding: "5px 8px" }}
            value={focusGuardLimit}
            onChange={(event) => void handleFocusGuardChange({ limit: Number(event.target.value) })}
          >
            {[1, 2, 3, 4, 5, 6, 8, 10].map((num) => (
              <option key={num} value={num}>
                {num} {num === 1 ? "tab" : "tabs"}
              </option>
            ))}
          </select>
        </div>

        <div className="setting-row">
          <div className="setting-icon">
            <Palette size={14} aria-hidden="true" />
          </div>
          <div className="setting-copy">
            <label htmlFor="extension-theme-select">Appearance</label>
            <span>Popup color theme on this browser</span>
          </div>
          <select
            id="extension-theme-select"
            className="select-input"
            style={{ width: "auto", minWidth: 96, padding: "5px 8px" }}
            value={theme}
            onChange={(event) => handleThemeChange(event.target.value as ThemeMode)}
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>
      </section>

      <section className="surface-card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
          <div className="setting-icon">
            <Calendar size={14} aria-hidden="true" />
          </div>
          <div className="setting-copy">
            <strong>Account schedule &amp; quiet hours</strong>
            <span>{scheduleSummary}</span>
          </div>
        </div>
        <p style={{ margin: 0, fontSize: 12, color: "var(--text-muted)" }}>
          Time zone, productive day start, and quiet hours apply across all your devices and are managed
          on the web to prevent conflicting edits.
        </p>
        <button
          type="button"
          className="secondary-button full"
          onClick={() => openWebDestination(webUrl, "/settings?section=general")}
        >
          <span>Open web Settings</span>
          <ArrowUpRight size={13} aria-hidden="true" />
        </button>
      </section>
    </main>
  );
}
