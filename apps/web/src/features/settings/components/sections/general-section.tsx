"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, Check, ChevronDown, Search } from "lucide-react";
import {
  isValidIanaTimezone,
  normalizeIanaTimezone,
  resolveNextProductiveRollover,
  type UserPreferences,
} from "@repo/types";
import { formatTimeTo12Hour, PREFERRED_TIMEZONES } from "@repo/validation";
import type { ThemeMode } from "@shared/lib/theme-provider";

export interface PreferenceSaveBannerState {
  status: "idle" | "saving" | "saved" | "error";
  error?: string;
  isConflict?: boolean;
  failedScope?: "dayBoundary" | "timezone" | "notifications";
  attemptedBoundary?: string;
  attemptedTimezone?: string | null;
  onRetry?: () => void;
}

interface GeneralSectionProps {
  preferences: UserPreferences | undefined;
  preferencesLoading: boolean;
  preferencesError: boolean;
  onRetryLoad: () => void;
  saveState: PreferenceSaveBannerState;
  detectedTimezone: string;
  draftBoundary: string | null;
  onBoundaryDraftChange: (value: string | null) => void;
  onSaveTimezone: (timezone: string | null) => void;
  onSaveBoundary: (dayBoundary: string) => void;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  onOpenNotifications: () => void;
}

function getAllValidIanaZones(): string[] {
  const canonicalPreferred = PREFERRED_TIMEZONES.map((z) => z.value);
  try {
    const supportedFn = (Intl as { supportedValuesOf?: (key: string) => string[] })
      .supportedValuesOf;
    if (typeof supportedFn === "function") {
      const merged = new Set<string>([...canonicalPreferred, ...supportedFn("timeZone")]);
      return Array.from(merged);
    }
  } catch {
    // Fallback cleanly
  }
  return canonicalPreferred;
}

const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function GeneralSection({
  preferences,
  preferencesLoading,
  preferencesError,
  onRetryLoad,
  saveState,
  detectedTimezone,
  draftBoundary,
  onBoundaryDraftChange,
  onSaveTimezone,
  onSaveBoundary,
  theme,
  setTheme,
  onOpenNotifications,
}: GeneralSectionProps) {
  const [tzOpen, setTzOpen] = useState(false);
  const [tzSearch, setTzSearch] = useState("");
  const [tzValidationError, setTzValidationError] = useState<string | null>(null);
  const [boundaryError, setBoundaryError] = useState<string | null>(null);
  const tzPopoverRef = useRef<HTMLDivElement>(null);
  const tzSearchRef = useRef<HTMLInputElement>(null);

  const allZones = useMemo(() => getAllValidIanaZones(), []);

  useEffect(() => {
    if (!tzOpen) return;
    tzSearchRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setTzOpen(false);
        setTzValidationError(null);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (tzPopoverRef.current && !tzPopoverRef.current.contains(e.target as Node)) {
        setTzOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [tzOpen]);

  const savedTimezone = preferences?.timezone ?? null;
  const effectiveTimezone = useMemo(
    () => normalizeIanaTimezone(savedTimezone) ?? normalizeIanaTimezone(detectedTimezone) ?? "UTC",
    [savedTimezone, detectedTimezone],
  );
  const savedBoundary = preferences?.dayBoundary ?? "00:00";
  const displayedBoundary = draftBoundary ?? savedBoundary;

  const rollover = useMemo(() => {
    const validDraft = HHMM_RE.test(displayedBoundary) ? displayedBoundary : savedBoundary;
    return resolveNextProductiveRollover(new Date(), {
      timezone: effectiveTimezone,
      boundary: validDraft,
    });
  }, [displayedBoundary, savedBoundary, effectiveTimezone]);

  const filteredZones = useMemo(() => {
    const q = tzSearch.trim().toLowerCase();
    if (!q) return allZones;
    const normalizedAlias = normalizeIanaTimezone(tzSearch.trim());
    return allZones.filter((z) => {
      if (z.toLowerCase().includes(q)) return true;
      if (normalizedAlias && z.toLowerCase() === normalizedAlias.toLowerCase()) return true;
      return false;
    });
  }, [allZones, tzSearch]);

  const handleSelectCustomSearchZone = () => {
    const raw = tzSearch.trim();
    if (!raw) return;
    const canonical = normalizeIanaTimezone(raw) ?? raw;
    if (!isValidIanaTimezone(canonical)) {
      setTzValidationError("Unknown time zone. Choose Automatic or a valid IANA time zone.");
      return;
    }
    setTzValidationError(null);
    setTzOpen(false);
    setTzSearch("");
    onSaveTimezone(canonical);
  };

  const handleBoundaryInput = (next: string) => {
    onBoundaryDraftChange(next);
    if (!HHMM_RE.test(next)) {
      setBoundaryError("Enter a valid 24-hour HH:MM time (00:00–23:59).");
      return;
    }
    setBoundaryError(null);
    if (next !== savedBoundary) {
      onSaveBoundary(next);
    }
  };

  const timezoneDisplayLabel =
    savedTimezone == null
      ? `Automatic · ${effectiveTimezone}`
      : effectiveTimezone;

  return (
    <div className="space-y-8">
      {/* Your day */}
      <section aria-labelledby="settings-general-day-heading" className="space-y-1">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-border-subtle">
          <h2
            id="settings-general-day-heading"
            className="text-[20px] font-semibold tracking-tight text-text-primary"
          >
            Your day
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
                Couldn&apos;t load your saved schedule preferences
              </p>
              <p className="text-[13px] text-text-secondary">
                Defaults are withheld until the server responds so unconfirmed values aren&apos;t shown as saved.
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
            Loading schedule preferences…
          </p>
        ) : (
          <div className="divide-y divide-border-subtle">
            {/* Time zone */}
            <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <label
                  htmlFor="settings-timezone-trigger"
                  className="text-[15px] font-medium text-text-primary block"
                >
                  Time zone
                </label>
                <p className="text-[13px] text-text-secondary leading-relaxed">
                  {savedTimezone == null
                    ? `Use the time zone on this device (${effectiveTimezone}) for tasks, plans, and Timeline.`
                    : `Fixed to ${effectiveTimezone} across travel for tasks, plans, and Timeline.`}
                </p>
              </div>

              <div className="relative shrink-0" ref={tzPopoverRef}>
                <button
                  id="settings-timezone-trigger"
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={tzOpen}
                  onClick={() => setTzOpen((v) => !v)}
                  className="w-full sm:w-auto min-w-[220px] inline-flex items-center justify-between gap-2 px-3 py-2 rounded-[8px] border border-border-default bg-bg-card hover:border-border-strong text-[13px] font-medium text-text-primary"
                >
                  <span className="truncate">{timezoneDisplayLabel}</span>
                  <ChevronDown className="w-4 h-4 text-text-muted shrink-0" aria-hidden="true" />
                </button>

                {tzOpen && (
                  <div
                    role="dialog"
                    aria-label="Choose time zone"
                    className="sm:right-0 mt-1.5 w-full sm:w-80 rounded-[8px] border border-border-strong bg-bg-card shadow-lg z-40 overflow-hidden"
                  >
                    <div className="p-2 border-b border-border-subtle space-y-1.5">
                      <div className="flex items-center gap-2 px-2.5 h-8 rounded-[6px] border border-border-default bg-bg-default">
                        <Search className="w-3.5 h-3.5 text-text-muted shrink-0" aria-hidden="true" />
                        <input
                          ref={tzSearchRef}
                          type="text"
                          value={tzSearch}
                          onChange={(e) => {
                            setTzSearch(e.target.value);
                            if (tzValidationError) setTzValidationError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              if (filteredZones.length === 1) {
                                setTzOpen(false);
                                setTzSearch("");
                                setTzValidationError(null);
                                onSaveTimezone(filteredZones[0]!);
                              } else {
                                handleSelectCustomSearchZone();
                              }
                            }
                          }}
                          placeholder="Search IANA zone (e.g. Asia/Kolkata)"
                          aria-label="Search time zone"
                          className="w-full bg-transparent text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none"
                        />
                      </div>
                      {tzValidationError && (
                        <p role="alert" className="text-[12px] text-[var(--color-danger)] px-1">
                          {tzValidationError}
                        </p>
                      )}
                    </div>

                    <div role="listbox" aria-label="Time zones" className="max-h-60 overflow-y-auto divide-y divide-border-subtle">
                      <button
                        type="button"
                        role="option"
                        aria-selected={savedTimezone == null}
                        onClick={() => {
                          setTzOpen(false);
                          setTzSearch("");
                          setTzValidationError(null);
                          onSaveTimezone(null);
                        }}
                        className={`w-full px-3 py-2 text-left text-[13px] flex items-center justify-between gap-2 hover:bg-bg-secondary ${
                          savedTimezone == null
                            ? "bg-[var(--bg-active)] text-text-primary font-medium"
                            : "text-text-primary"
                        }`}
                      >
                        <span className="truncate">Automatic ({detectedTimezone})</span>
                        {savedTimezone == null && (
                          <Check className="w-3.5 h-3.5 text-[var(--accent-default)] shrink-0" aria-hidden="true" />
                        )}
                      </button>

                      {filteredZones.map((zone) => {
                        const selected = savedTimezone === zone;
                        return (
                          <button
                            key={zone}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            onClick={() => {
                              setTzOpen(false);
                              setTzSearch("");
                              setTzValidationError(null);
                              onSaveTimezone(zone);
                            }}
                            className={`w-full px-3 py-2 text-left text-[13px] flex items-center justify-between gap-2 hover:bg-bg-secondary ${
                              selected
                                ? "bg-[var(--bg-active)] text-text-primary font-medium"
                                : "text-text-secondary"
                            }`}
                          >
                            <span className="truncate">{zone}</span>
                            {selected && (
                              <Check className="w-3.5 h-3.5 text-[var(--accent-default)] shrink-0" aria-hidden="true" />
                            )}
                          </button>
                        );
                      })}

                      {filteredZones.length === 0 && (
                        <div className="px-3 py-3 text-[12px] text-text-muted">
                          No matching IANA time zone. Press Enter to validate custom entry.
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Start a new day at (minute precision) */}
            <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <label
                  htmlFor="settings-day-boundary-input"
                  className="text-[15px] font-medium text-text-primary block"
                >
                  Start a new day at
                </label>
                <p className="text-[13px] text-text-secondary leading-relaxed">
                  Tasks and plans follow this time (supports minute precision).
                </p>
                {boundaryError && (
                  <p role="alert" className="text-[12px] text-[var(--color-danger)]">
                    {boundaryError}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <input
                  id="settings-day-boundary-input"
                  type="time"
                  step={60}
                  value={displayedBoundary}
                  onChange={(e) => handleBoundaryInput(e.target.value)}
                  className="w-full sm:w-40 px-3 py-2 rounded-[8px] border border-border-default bg-bg-card text-[13px] font-medium text-text-primary font-mono tabular-nums focus:border-[var(--accent-default)] focus:outline-none"
                />
              </div>
            </div>

            {/* Live Rollover Preview */}
            <div className="py-4">
              <div
                className="rounded-[8px] border border-[var(--accent-default)]/20 bg-[var(--accent-subtle)] px-4 py-3 flex items-start gap-3"
                data-testid="settings-rollover-preview"
              >
                <Calendar
                  className="w-4 h-4 text-[var(--accent-default)] mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <div className="space-y-0.5 text-[13px]">
                  <p className="font-medium text-text-primary">
                    {rollover.currentWeekday}&apos;s plan stays open until {rollover.nextRolloverWeekday} at{" "}
                    {formatTimeTo12Hour(rollover.boundary)}.
                  </p>
                  <p className="text-text-secondary">
                    Quiet hours control reminders separately.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Appearance (local to this browser) */}
      <section aria-labelledby="settings-general-appearance-heading" className="space-y-1">
        <h2
          id="settings-general-appearance-heading"
          className="text-[20px] font-semibold tracking-tight text-text-primary pb-3 border-b border-border-subtle"
        >
          Appearance
        </h2>
        <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border-subtle">
          <div className="space-y-1">
            <span className="text-[15px] font-medium text-text-primary block">Theme</span>
            <p className="text-[13px] text-text-secondary">
              Applies to this browser.
            </p>
          </div>
          <div
            role="radiogroup"
            aria-label="Theme"
            className="grid grid-cols-3 rounded-[8px] border border-border-default bg-bg-card p-1 w-full sm:w-auto"
          >
            {(["light", "dark", "system"] as const).map((mode) => {
              const active = theme === mode;
              const label =
                mode === "light" ? "Light" : mode === "dark" ? "Dark" : "System";
              return (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setTheme(mode)}
                  className={`px-3.5 py-1.5 rounded-[6px] text-[13px] font-medium transition-colors ${
                    active
                      ? "bg-[var(--bg-active)] text-[var(--accent-default)] font-semibold"
                      : "text-text-secondary hover:text-text-primary"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Save error box with explicit Retry & preserved saved state */}
      {saveState.status === "error" &&
        (saveState.failedScope === "dayBoundary" || saveState.failedScope === "timezone") && (
          <div
            role="alert"
            className="rounded-[8px] border border-[var(--color-danger)]/30 bg-[var(--accent-subtle)] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
          >
            <div className="space-y-0.5 text-[13px]">
              <p className="font-semibold text-[var(--color-danger)]">
                {saveState.isConflict
                  ? "Settings changed in another tab or device."
                  : saveState.failedScope === "dayBoundary"
                  ? "Couldn't save the new day start."
                  : "Couldn't save the time zone."}
              </p>
              <p className="text-text-secondary">
                {saveState.failedScope === "dayBoundary" && saveState.attemptedBoundary
                  ? `Your saved time is still ${formatTimeTo12Hour(savedBoundary)}. Retry to apply ${formatTimeTo12Hour(saveState.attemptedBoundary)}.`
                  : saveState.error ?? "Your previous setting remains active."}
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

      {/* Footer link to Notifications */}
      <div className="flex flex-wrap items-center gap-4 text-[13px] pt-1">
        <span className="text-text-secondary">Looking for quiet hours?</span>
        <button
          type="button"
          onClick={onOpenNotifications}
          className="font-medium text-[var(--accent-default)] hover:underline"
        >
          Open Notifications
        </button>
      </div>
    </div>
  );
}
