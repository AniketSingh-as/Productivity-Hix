"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Check, Copy } from "lucide-react";
import type { UserPreferences } from "@repo/types";
import type { ThemeMode } from "@shared/lib/theme-provider";
import { useAuthDevices } from "../../api/queries";

interface HelpSectionProps {
  preferences: UserPreferences | undefined;
  effectiveTimezone: string;
  theme: ThemeMode;
}

const WORKING_GUIDES = [
  {
    title: "Plan your day",
    description: "Set daily goals, arrange tasks, and inspect estimates in Today.",
    href: "/today",
    cta: "Open Today",
  },
  {
    title: "Connect a device",
    description: "Authorize desktop agents and check extension heartbeats in Devices.",
    href: "/devices",
    cta: "Open Devices",
  },
  {
    title: "Troubleshoot missing time",
    description: "Inspect recorded blocks, unknown gaps, and classification rules in Timeline.",
    href: "/timeline",
    cta: "Open Timeline",
  },
] as const;

export function HelpSection({
  preferences,
  effectiveTimezone,
  theme,
}: HelpSectionProps) {
  const devicesQuery = useAuthDevices();
  const [copied, setCopied] = useState(false);

  const handleCopySummary = async () => {
    const summaryLines = [
      "ProductiveHix Diagnostic Summary (Redacted)",
      `Theme (browser-local): ${theme}`,
      `Effective timezone: ${effectiveTimezone} (${preferences?.timezone ? "fixed" : "automatic"})`,
      `Day rollover boundary: ${preferences?.dayBoundary ?? "unknown"}`,
      `Quiet hours: ${
        preferences
          ? preferences.quietHoursEnabled
            ? `enabled (${preferences.quietHoursStart} - ${preferences.quietHoursEnd})`
            : "disabled"
          : "unavailable"
      }`,
      `Preferences revision: ${preferences?.revision ?? "unknown"}`,
      `Desktop collectors paired: ${devicesQuery.data?.desktopDevices.length ?? "unknown"}`,
      `Browser extensions paired: ${devicesQuery.data?.browserInstallations.length ?? "unknown"}`,
      "Excluded: tokens, browsing history, window titles, hosts, and cookies.",
    ].join("\n");

    try {
      await navigator.clipboard.writeText(summaryLines);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-8">
      <section aria-labelledby="settings-help-heading" className="space-y-1">
        <h2
          id="settings-help-heading"
          className="text-[20px] font-semibold tracking-tight text-text-primary pb-3 border-b border-border-subtle"
        >
          Help
        </h2>

        <div className="divide-y divide-border-subtle border-b border-border-subtle">
          {WORKING_GUIDES.map((guide) => (
            <div
              key={guide.href}
              className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
            >
              <div className="space-y-1">
                <span className="text-[15px] font-medium text-text-primary block">
                  {guide.title}
                </span>
                <p className="text-[13px] text-text-secondary">
                  {guide.description}
                </p>
              </div>
              <Link
                href={guide.href}
                className="text-[13px] font-medium text-[var(--accent-default)] hover:underline shrink-0 self-start sm:self-center"
              >
                {guide.cta}
              </Link>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="settings-help-diag-heading" className="space-y-3">
        <h3
          id="settings-help-diag-heading"
          className="text-[15px] font-semibold text-text-primary"
        >
          Diagnostic summary
        </h3>
        <p className="text-[13px] text-text-secondary leading-relaxed">
          Copy a safe diagnostic snapshot with schedule configuration and collector counts. Auth tokens, hosts, window titles, and browsing history are never included.
        </p>
        <button
          type="button"
          onClick={() => void handleCopySummary()}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[8px] border border-border-default bg-bg-card text-[13px] font-medium text-text-primary hover:bg-bg-secondary"
        >
          {copied ? (
            <>
              <Check className="w-4 h-4 text-[var(--color-truth-observation)]" aria-hidden="true" />
              <span>Copied safe summary</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4 text-text-secondary" aria-hidden="true" />
              <span>Copy diagnostic summary</span>
            </>
          )}
        </button>
      </section>
    </div>
  );
}
