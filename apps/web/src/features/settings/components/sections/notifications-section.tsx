"use client";

import React, { useMemo, useState } from "react";
import { Check } from "lucide-react";
import { normalizeIanaTimezone, type UserPreferences } from "@repo/types";
import { formatTimeTo12Hour } from "@repo/validation";
import { SwitchControl } from "./switch-control";
import type { PreferenceSaveBannerState } from "./general-section";

interface NotificationsSectionProps {
  preferences: UserPreferences | undefined;
  preferencesLoading: boolean;
  preferencesError: boolean;
  onRetryLoad: () => void;
  saveState: PreferenceSaveBannerState;
  detectedTimezone: string;
  draftQuietStart: string | null;
  draftQuietEnd: string | null;
  onDraftQuietWindowChange: (start: string | null, end: string | null) => void;
  onSavePreferences: (
    patch: {
      quietHoursEnabled?: boolean;
      quietHoursStart?: string;
      quietHoursEnd?: string;
      suppressCheckInsDuringFocus?: boolean;
    },
    failedScope: "notifications",
  ) => void;
}

const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function NotificationsSection({
  preferences,
  preferencesLoading,
  preferencesError,
  onRetryLoad,
  saveState,
  detectedTimezone,
  draftQuietStart,
  draftQuietEnd,
  onDraftQuietWindowChange,
  onSavePreferences,
}: NotificationsSectionProps) {
  const [validationError, setValidationError] = useState<string | null>(null);
  const [showExtensionSteps, setShowExtensionSteps] = useState(false);

  const effectiveTimezone = useMemo(
    () =>
      normalizeIanaTimezone(preferences?.timezone) ??
      normalizeIanaTimezone(detectedTimezone) ??
      "UTC",
    [preferences?.timezone, detectedTimezone],
  );

  const savedEnabled = preferences?.quietHoursEnabled ?? false;
  const savedStart = preferences?.quietHoursStart ?? "23:58";
  const savedEnd = preferences?.quietHoursEnd ?? "08:00";
  const savedSuppressFocus = preferences?.suppressCheckInsDuringFocus ?? true;

  const startValue = draftQuietStart ?? savedStart;
  const endValue = draftQuietEnd ?? savedEnd;
  const isOvernight = endValue < startValue;

  const handleToggleQuietHours = (nextEnabled: boolean) => {
    if (nextEnabled && startValue === endValue) {
      setValidationError(
        "Quiet hours start and end times cannot be the same when enabled. Adjust the times below first.",
      );
      return;
    }
    setValidationError(null);
    onSavePreferences(
      nextEnabled
        ? {
            quietHoursEnabled: true,
            quietHoursStart: startValue,
            quietHoursEnd: endValue,
          }
        : {
            quietHoursEnabled: false,
          },
      "notifications",
    );
  };

  const handleWindowChange = (nextStart: string, nextEnd: string) => {
    onDraftQuietWindowChange(nextStart, nextEnd);
    if (!HHMM_RE.test(nextStart) || !HHMM_RE.test(nextEnd)) {
      setValidationError("Enter valid start and end times in HH:MM format.");
      return;
    }
    if (savedEnabled && nextStart === nextEnd) {
      setValidationError(
        "Quiet hours start and end times cannot be the same when enabled.",
      );
      return;
    }
    setValidationError(null);
    // Atomic update of both endpoints together
    onSavePreferences(
      {
        quietHoursStart: nextStart,
        quietHoursEnd: nextEnd,
      },
      "notifications",
    );
  };

  return (
    <div className="space-y-8">
      <section aria-labelledby="settings-notifications-heading" className="space-y-1">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-border-subtle">
          <h2
            id="settings-notifications-heading"
            className="text-[20px] font-semibold tracking-tight text-text-primary"
          >
            Notifications
          </h2>
          {saveState.status === "saving" && (
            <span className="text-[12px] font-medium text-[var(--accent-default)]">
              Saving…
            </span>
          )}
          {saveState.status === "saved" && (
            <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--color-truth-observation)]">
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              Saved
            </span>
          )}
        </div>

        {preferencesError && !preferences ? (
          <div
            role="alert"
            className="my-4 rounded-[8px] border border-[var(--color-danger)]/30 bg-[var(--color-danger-subtle)] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
          >
            <div className="space-y-0.5">
              <p className="text-[14px] font-medium text-[var(--color-danger)]">
                Couldn&apos;t load notification settings
              </p>
              <p className="text-[13px] text-text-secondary">
                Saved notification schedules cannot be displayed until preferences load.
              </p>
            </div>
            <button
              type="button"
              onClick={onRetryLoad}
              className="px-3.5 py-1.5 rounded-[8px] border border-border-strong bg-bg-card text-[13px] font-medium text-text-primary hover:bg-bg-secondary shrink-0 self-start sm:self-center"
            >
              Retry
            </button>
          </div>
        ) : preferencesLoading && !preferences ? (
          <p className="py-4 text-[13px] text-text-secondary">
            Loading notification preferences…
          </p>
        ) : (
          <div className="divide-y divide-border-subtle">
            {/* Quiet hours switch */}
            <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="notifications-quiet-switch"
                  className="text-[15px] font-medium text-text-primary block"
                >
                  Quiet hours
                </label>
                <p className="text-[13px] text-text-secondary">
                  Silence routine check-ins during this window. Activity recording and focus timers stay unchanged.
                </p>
              </div>
              <SwitchControl
                id="notifications-quiet-switch"
                checked={savedEnabled}
                label="Quiet hours"
                onCheckedChange={handleToggleQuietHours}
              />
            </div>

            {/* Paired quiet window */}
            <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <span className="text-[15px] font-medium text-text-primary block">
                  {isOvernight ? "Every night" : "Quiet window"}
                </span>
                <p className="text-[13px] text-text-secondary leading-relaxed">
                  Uses {effectiveTimezone}.{" "}
                  {startValue === endValue
                    ? "Start and end match."
                    : isOvernight
                    ? `Overnight window (${formatTimeTo12Hour(startValue)} to ${formatTimeTo12Hour(endValue)} next day).`
                    : `Same-day window (${formatTimeTo12Hour(startValue)} to ${formatTimeTo12Hour(endValue)}).`}{" "}
                  {!savedEnabled && "Currently off; saved times are preserved."}
                </p>
                {validationError && (
                  <p role="alert" className="text-[12px] text-[var(--color-danger)]">
                    {validationError}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <input
                  type="time"
                  step={60}
                  aria-label="Quiet hours start"
                  value={startValue}
                  onChange={(e) => handleWindowChange(e.target.value, endValue)}
                  className="px-3 py-2 rounded-[8px] border border-border-default bg-bg-card text-[13px] font-medium text-text-primary font-mono tabular-nums focus:border-[var(--accent-default)] focus:outline-none"
                />
                <span className="text-[13px] text-text-secondary">to</span>
                <input
                  type="time"
                  step={60}
                  aria-label="Quiet hours end"
                  value={endValue}
                  onChange={(e) => handleWindowChange(startValue, e.target.value)}
                  className="px-3 py-2 rounded-[8px] border border-border-default bg-bg-card text-[13px] font-medium text-text-primary font-mono tabular-nums focus:border-[var(--accent-default)] focus:outline-none"
                />
              </div>
            </div>

            {/* During focus sessions */}
            <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="notifications-focus-suppress-switch"
                  className="text-[15px] font-medium text-text-primary block"
                >
                  During focus sessions
                </label>
                <p className="text-[13px] text-text-secondary">
                  Silence routine check-ins while a deliberate focus timer runs.
                </p>
              </div>
              <SwitchControl
                id="notifications-focus-suppress-switch"
                checked={savedSuppressFocus}
                label="Silence routine check-ins during focus sessions"
                onCheckedChange={(next) =>
                  onSavePreferences(
                    { suppressCheckInsDuringFocus: next },
                    "notifications",
                  )
                }
              />
            </div>
          </div>
        )}
      </section>

      {saveState.status === "error" && saveState.failedScope === "notifications" && (
        <div
          role="alert"
          className="rounded-[8px] border border-[var(--color-danger)]/30 bg-[var(--accent-subtle)] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div className="space-y-0.5 text-[13px]">
            <p className="font-semibold text-[var(--color-danger)]">
              {saveState.isConflict
                ? "Notification settings changed in another tab or device."
                : "Couldn't save notification settings."}
            </p>
            <p className="text-text-secondary">
              {saveState.error ?? "Previous saved schedule remains active."}
            </p>
          </div>
          {saveState.onRetry && (
            <button
              type="button"
              onClick={saveState.onRetry}
              className="px-4 py-1.5 rounded-[8px] border border-border-default bg-bg-card text-[13px] font-medium text-text-primary hover:bg-bg-secondary shrink-0 self-start sm:self-center"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Extension-only frequency instructions */}
      <section aria-labelledby="settings-notifications-browser-heading" className="space-y-1">
        <h2
          id="settings-notifications-browser-heading"
          className="text-[20px] font-semibold tracking-tight text-text-primary pb-3 border-b border-border-subtle"
        >
          On this browser
        </h2>
        <div className="py-4 border-b border-border-subtle space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <span className="text-[15px] font-medium text-text-primary block">
                Check-in reminders
              </span>
              <p className="text-[13px] text-text-secondary">
                Adjust check-in frequency and pause window from More in the browser extension.
              </p>
            </div>
            <button
              type="button"
              aria-expanded={showExtensionSteps}
              onClick={() => setShowExtensionSteps((v) => !v)}
              className="text-[13px] font-medium text-[var(--accent-default)] hover:underline shrink-0 self-start sm:self-center"
            >
              {showExtensionSteps ? "Hide steps" : "How to find it"}
            </button>
          </div>

          {showExtensionSteps && (
            <ol className="rounded-[8px] border border-border-subtle bg-bg-card px-4 py-3 text-[13px] text-text-secondary space-y-1.5 list-decimal list-inside">
              <li>Click the ProductiveHix icon in your browser toolbar.</li>
              <li>Open the <strong className="text-text-primary font-medium">More</strong> tab, then select <strong className="text-text-primary font-medium">Settings</strong>.</li>
              <li>Set the check-in cadence or pause browser recording directly on this device.</li>
            </ol>
          )}
        </div>
      </section>
    </div>
  );
}
