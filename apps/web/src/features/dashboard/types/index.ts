import type { ActivitySummary, LearningAssessment, ProductivityPattern } from "@repo/types";

export interface RecentActivityEntry {
  id: string;
  source: "desktop" | "browser" | "unknown";
  application: string;
  domain: string | null;
  category: string;
  contextLabel: string;
  title: string | null;
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
}

export interface RecentActivityProjection {
  items: RecentActivityEntry[];
  lastConfirmedAt: string | null;
  desktopLastActiveAt: string | null;
  browserLastSeenAt: string | null;
  desktopDeviceCount: number;
  browserInstallationCount: number;
}

export type { ActivitySummary, LearningAssessment, ProductivityPattern };
