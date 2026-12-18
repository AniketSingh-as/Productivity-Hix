"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Bell,
  HelpCircle,
  Keyboard,
  Laptop,
  Layers,
  Shield,
  SlidersHorizontal,
  Sparkles,
  User,
} from "lucide-react";
import { ApiClientError } from "@shared/api/client";
import { PageContainer } from "@shared/components/layout";
import { useTheme } from "@shared/lib/theme-provider";
import { normalizeIanaTimezone } from "@repo/types";
import {
  useUpdateUserPreferences,
  useUserPreferences,
} from "../api/queries";
import type { SettingsSectionId, UserPreferencesUpdateInput } from "../types";
import {
  GeneralSection,
  type PreferenceSaveBannerState,
} from "./sections/general-section";
import { NotificationsSection } from "./sections/notifications-section";
import { PrivacySection } from "./sections/privacy-section";
import { ClassificationSection } from "./sections/classification-section";
import { DevicesSummarySection } from "./sections/devices-summary-section";
import { AiInsightsSection } from "./sections/ai-insights-section";
import { AccountSection } from "./sections/account-section";
import { ShortcutsSection } from "./sections/shortcuts-section";
import { HelpSection } from "./sections/help-section";

interface SectionNavItem {
  id: SettingsSectionId;
  label: string;
  group: "primary" | "secondary";
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}

const SECTION_ITEMS: readonly SectionNavItem[] = [
  { id: "general", label: "General", group: "primary", icon: SlidersHorizontal },
  { id: "notifications", label: "Notifications", group: "primary", icon: Bell },
  { id: "privacy", label: "Privacy and data", group: "primary", icon: Shield },
  { id: "classification", label: "Activity rules", group: "primary", icon: Layers },
  { id: "devices", label: "Devices", group: "primary", icon: Laptop },
  { id: "ai", label: "AI and insights", group: "primary", icon: Sparkles },
  { id: "account", label: "Account", group: "secondary", icon: User },
  { id: "shortcuts", label: "Shortcuts", group: "secondary", icon: Keyboard },
  { id: "help", label: "Help", group: "secondary", icon: HelpCircle },
];

const VALID_SECTION_IDS = new Set<SettingsSectionId>(SECTION_ITEMS.map((item) => item.id));

function parseSectionParam(raw: string | null): SettingsSectionId {
  if (raw && VALID_SECTION_IDS.has(raw as SettingsSectionId)) {
    return raw as SettingsSectionId;
  }
  return "general";
}

export function SettingsView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { theme, setTheme } = useTheme();

  const preferencesQuery = useUserPreferences();
  const updatePreferences = useUpdateUserPreferences();
  const detailHeadingRef = useRef<HTMLDivElement>(null);

  const section: SettingsSectionId = parseSectionParam(searchParams?.get("section") ?? null);

  // Per-section draft preservation across section navigation and failed retries
  const [draftBoundary, setDraftBoundary] = useState<string | null>(null);
  const [draftQuietStart, setDraftQuietStart] = useState<string | null>(null);
  const [draftQuietEnd, setDraftQuietEnd] = useState<string | null>(null);
  const [saveBanner, setSaveBanner] = useState<PreferenceSaveBannerState>({ status: "idle" });
  const savedTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (savedTimeoutRef.current !== null) {
        window.clearTimeout(savedTimeoutRef.current);
      }
    };
  }, []);

  const detectedTimezone = useMemo(() => {
    try {
      const raw = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      return normalizeIanaTimezone(raw) ?? "UTC";
    } catch {
      return "UTC";
    }
  }, []);

  const effectiveTimezone = useMemo(
    () =>
      normalizeIanaTimezone(preferencesQuery.data?.timezone) ??
      normalizeIanaTimezone(detectedTimezone) ??
      "UTC",
    [preferencesQuery.data?.timezone, detectedTimezone],
  );

  const selectSection = useCallback(
    (nextId: SettingsSectionId) => {
      const params = new URLSearchParams(searchParams?.toString() ?? "");
      params.set("section", nextId);
      const basePath = pathname || "/settings";
      router.push(`${basePath}?${params.toString()}`, { scroll: false });
      window.requestAnimationFrame(() => {
        detailHeadingRef.current?.focus();
      });
    },
    [pathname, router, searchParams],
  );

  const runPreferenceMutation = useCallback(
    async (
      patch: UserPreferencesUpdateInput,
      failedScope: "dayBoundary" | "timezone" | "notifications",
    ) => {
      if (savedTimeoutRef.current !== null) {
        window.clearTimeout(savedTimeoutRef.current);
        savedTimeoutRef.current = null;
      }
      setSaveBanner({ status: "saving" });

      try {
        await updatePreferences.mutateAsync(patch);
        if ("dayBoundary" in patch) setDraftBoundary(null);
        if ("quietHoursStart" in patch || "quietHoursEnd" in patch) {
          setDraftQuietStart(null);
          setDraftQuietEnd(null);
        }
        setSaveBanner({ status: "saved" });
        savedTimeoutRef.current = window.setTimeout(() => {
          setSaveBanner((cur) => (cur.status === "saved" ? { status: "idle" } : cur));
        }, 2400);
      } catch (err) {
        const isConflict = err instanceof ApiClientError && err.status === 409;
        // Roll back visible draft boundary on dayBoundary failure so user sees saved time is still active,
        // while keeping attempted value in Retry CTA
        if (failedScope === "dayBoundary" || isConflict) {
          setDraftBoundary(null);
        }
        if (isConflict) {
          setDraftQuietStart(null);
          setDraftQuietEnd(null);
        }
        setSaveBanner({
          status: "error",
          isConflict,
          failedScope,
          attemptedBoundary: patch.dayBoundary,
          attemptedTimezone: "timezone" in patch ? patch.timezone ?? null : undefined,
          error: err instanceof Error ? err.message : "Could not save preferences.",
          onRetry: () => {
            void runPreferenceMutation(patch, failedScope);
          },
        });
      }
    },
    [updatePreferences],
  );

  const primaryNav = SECTION_ITEMS.filter((s) => s.group === "primary");
  const secondaryNav = SECTION_ITEMS.filter((s) => s.group === "secondary");

  return (
    <PageContainer maxWidth="content" className="space-y-6 pb-12">
      {/* Header */}
      <header className="pb-4 border-b border-border-subtle">
        <h1 className="text-[28px] leading-[1.2] font-semibold tracking-tight text-text-primary">
          Settings
        </h1>
      </header>

      {/* Narrow-width section picker (< 960px) */}
      <div className="min-[960px]:hidden">
        <label htmlFor="settings-mobile-section-picker" className="sr-only">
          Settings section
        </label>
        <select
          id="settings-mobile-section-picker"
          aria-label="Settings section"
          value={section}
          onChange={(e) => selectSection(e.target.value as SettingsSectionId)}
          className="w-full px-3 py-2.5 rounded-[8px] border border-border-default bg-bg-card text-[14px] font-medium text-text-primary focus:border-[var(--accent-default)] focus:outline-none"
        >
          {SECTION_ITEMS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>

      {/* Desktop 2-column layout: 232px single-line nav + 760-840px detail column (gap 48px) */}
      <div className="min-[960px]:grid min-[960px]:grid-cols-[232px_minmax(0,1fr)] min-[960px]:gap-12 items-start">
        <nav
          aria-label="Settings sections"
          className="hidden min-[960px]:block w-[232px] sticky top-6 space-y-1"
        >
          {primaryNav.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => selectSection(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-[8px] text-[14px] whitespace-nowrap transition-colors ${
                  active
                    ? "bg-[var(--bg-active)] text-[var(--accent-default)] font-medium"
                    : "text-text-secondary hover:text-text-primary hover:bg-bg-secondary"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden={true} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          <div className="my-3 border-t border-border-subtle" role="separator" />

          {secondaryNav.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => selectSection(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-[8px] text-[14px] whitespace-nowrap transition-colors ${
                  active
                    ? "bg-[var(--bg-active)] text-[var(--accent-default)] font-medium"
                    : "text-text-secondary hover:text-text-primary hover:bg-bg-secondary"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden={true} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div
          ref={detailHeadingRef}
          tabIndex={-1}
          className="max-w-[840px] min-w-0 outline-none"
        >
          {section === "general" && (
            <GeneralSection
              preferences={preferencesQuery.data}
              preferencesLoading={preferencesQuery.isLoading}
              preferencesError={preferencesQuery.isError}
              onRetryLoad={() => void preferencesQuery.refetch()}
              saveState={saveBanner}
              detectedTimezone={detectedTimezone}
              draftBoundary={draftBoundary}
              onBoundaryDraftChange={setDraftBoundary}
              onSaveTimezone={(timezone) => void runPreferenceMutation({ timezone }, "timezone")}
              onSaveBoundary={(dayBoundary) =>
                void runPreferenceMutation({ dayBoundary }, "dayBoundary")
              }
              theme={theme}
              setTheme={setTheme}
              onOpenNotifications={() => selectSection("notifications")}
            />
          )}

          {section === "notifications" && (
            <NotificationsSection
              preferences={preferencesQuery.data}
              preferencesLoading={preferencesQuery.isLoading}
              preferencesError={preferencesQuery.isError}
              onRetryLoad={() => void preferencesQuery.refetch()}
              saveState={saveBanner}
              detectedTimezone={detectedTimezone}
              draftQuietStart={draftQuietStart}
              draftQuietEnd={draftQuietEnd}
              onDraftQuietWindowChange={(start, end) => {
                setDraftQuietStart(start);
                setDraftQuietEnd(end);
              }}
              onSavePreferences={(patch, scope) => void runPreferenceMutation(patch, scope)}
            />
          )}

          {section === "privacy" && <PrivacySection />}
          {section === "classification" && <ClassificationSection />}
          {section === "devices" && <DevicesSummarySection timezone={effectiveTimezone} />}
          {section === "ai" && <AiInsightsSection />}
          {section === "account" && <AccountSection />}
          {section === "shortcuts" && <ShortcutsSection />}
          {section === "help" && (
            <HelpSection
              preferences={preferencesQuery.data}
              effectiveTimezone={effectiveTimezone}
              theme={theme}
            />
          )}
        </div>
      </div>
    </PageContainer>
  );
}
