import type { ActivityModality, TimelineBlock } from "@repo/types";

export type TimelineIconKind =
  | "code"
  | "bug"
  | "review"
  | "book"
  | "search"
  | "tutorial"
  | "writing"
  | "chat"
  | "folder"
  | "download"
  | "admin"
  | "video"
  | "music"
  | "local_media"
  | "game"
  | "settings"
  | "away"
  | "unknown";

export interface BlockVisualMeta {
  colorVar: string;
  bgVar: string;
  icon: TimelineIconKind;
  subLabel: string | null;
}

export interface ModalityThemeMeta {
  label: string;
  shortLabel: string;
  colorVar: string;
  bgVar: string;
  color: string;
  bg: string;
  isAway?: boolean;
  isUnknown?: boolean;
  sensorManaged?: boolean;
  permittedTypes: readonly string[];
}

export const MODALITY_ORDER: readonly ActivityModality[] = [
  "development",
  "reading_research",
  "writing_documentation",
  "communication",
  "administration",
  "media_consumption",
  "gaming",
  "system_maintenance",
  "idle_away",
  "unknown",
] as const;

export const USER_ASSIGNABLE_MODALITIES: readonly ActivityModality[] = [
  "development",
  "reading_research",
  "writing_documentation",
  "communication",
  "administration",
  "media_consumption",
  "gaming",
  "system_maintenance",
  "unknown",
] as const;

export const ACTIVITY_TYPE_LABELS: Record<string, string> = {
  coding: "Coding",
  debugging: "Debugging",
  code_review: "Code review",
  documentation: "Documentation",
  research: "Research",
  tutorial: "Tutorial",
  writing: "Writing",
  planning: "Planning",
  communication: "Communication",
  meeting: "Meeting",
  administration: "Administration",
  media: "Media",
  gaming: "Gaming",
  idle_away: "Away",
  unknown: "Unclassified",
};

export const PERMITTED_TYPES_BY_FAMILY: Record<string, readonly string[]> = {
  development: ["coding", "debugging", "code_review"],
  reading_research: ["research", "documentation", "tutorial"],
  writing_documentation: ["writing", "planning"],
  communication: ["communication", "meeting"],
  administration: ["administration"],
  media_consumption: ["media"],
  gaming: ["gaming"],
  system_maintenance: [],
  idle_away: ["idle_away"],
  unknown: ["unknown"],
};

export const modalityConfig: Record<string, ModalityThemeMeta> = {
  development: {
    label: "Development",
    shortLabel: "Development",
    colorVar: "var(--timeline-cat-development)",
    bgVar: "var(--timeline-cat-development-bg)",
    color: "text-[var(--timeline-cat-development)]",
    bg: "bg-[var(--timeline-cat-development-bg)]",
    permittedTypes: PERMITTED_TYPES_BY_FAMILY.development!,
  },
  reading_research: {
    label: "Reading and research",
    shortLabel: "Reading & research",
    colorVar: "var(--timeline-cat-reading)",
    bgVar: "var(--timeline-cat-reading-bg)",
    color: "text-[var(--timeline-cat-reading)]",
    bg: "bg-[var(--timeline-cat-reading-bg)]",
    permittedTypes: PERMITTED_TYPES_BY_FAMILY.reading_research!,
  },
  writing_documentation: {
    label: "Writing and docs",
    shortLabel: "Writing & docs",
    colorVar: "var(--timeline-cat-writing)",
    bgVar: "var(--timeline-cat-writing-bg)",
    color: "text-[var(--timeline-cat-writing)]",
    bg: "bg-[var(--timeline-cat-writing-bg)]",
    permittedTypes: PERMITTED_TYPES_BY_FAMILY.writing_documentation!,
  },
  communication: {
    label: "Communication",
    shortLabel: "Communication",
    colorVar: "var(--timeline-cat-communication)",
    bgVar: "var(--timeline-cat-communication-bg)",
    color: "text-[var(--timeline-cat-communication)]",
    bg: "bg-[var(--timeline-cat-communication-bg)]",
    permittedTypes: PERMITTED_TYPES_BY_FAMILY.communication!,
  },
  administration: {
    label: "Administration",
    shortLabel: "Administration",
    colorVar: "var(--timeline-cat-administration)",
    bgVar: "var(--timeline-cat-administration-bg)",
    color: "text-[var(--timeline-cat-administration)]",
    bg: "bg-[var(--timeline-cat-administration-bg)]",
    permittedTypes: PERMITTED_TYPES_BY_FAMILY.administration!,
  },
  media_consumption: {
    label: "Media",
    shortLabel: "Media",
    colorVar: "var(--timeline-cat-media)",
    bgVar: "var(--timeline-cat-media-bg)",
    color: "text-[var(--timeline-cat-media)]",
    bg: "bg-[var(--timeline-cat-media-bg)]",
    permittedTypes: PERMITTED_TYPES_BY_FAMILY.media_consumption!,
  },
  gaming: {
    label: "Gaming",
    shortLabel: "Gaming",
    colorVar: "var(--timeline-cat-gaming)",
    bgVar: "var(--timeline-cat-gaming-bg)",
    color: "text-[var(--timeline-cat-gaming)]",
    bg: "bg-[var(--timeline-cat-gaming-bg)]",
    permittedTypes: PERMITTED_TYPES_BY_FAMILY.gaming!,
  },
  system_maintenance: {
    label: "System and maintenance",
    shortLabel: "System",
    colorVar: "var(--timeline-cat-system)",
    bgVar: "var(--timeline-cat-system-bg)",
    color: "text-[var(--timeline-cat-system)]",
    bg: "bg-[var(--timeline-cat-system-bg)]",
    permittedTypes: PERMITTED_TYPES_BY_FAMILY.system_maintenance!,
  },
  idle_away: {
    label: "Away",
    shortLabel: "Away",
    colorVar: "var(--timeline-cat-away)",
    bgVar: "var(--timeline-cat-away-bg)",
    color: "text-[var(--timeline-cat-away)]",
    bg: "bg-[var(--timeline-cat-away-bg)]",
    isAway: true,
    sensorManaged: true,
    permittedTypes: PERMITTED_TYPES_BY_FAMILY.idle_away!,
  },
  unknown: {
    label: "Unclassified",
    shortLabel: "Unclassified",
    colorVar: "var(--timeline-cat-unknown)",
    bgVar: "var(--timeline-cat-unknown-bg)",
    color: "text-[var(--timeline-cat-unknown)]",
    bg: "bg-[var(--timeline-cat-unknown-bg)]",
    isUnknown: true,
    permittedTypes: PERMITTED_TYPES_BY_FAMILY.unknown!,
  },
};

export function getModalityMeta(modality: string | null | undefined): ModalityThemeMeta {
  return modalityConfig[modality ?? "unknown"] ?? modalityConfig.unknown!;
}

export function formatExactDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0s";
  if (ms < 1000) return "<1s";
  if (ms < 60_000) return `${Math.floor(ms / 1000)}s`;
  const totalMinutes = Math.floor(ms / 60_000);
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${minutes}m`;
}

export function formatCompactDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0m";
  if (ms < 60_000) return "< 1m";
  const totalMinutes = Math.round(ms / 60_000);
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}

export function formatTableDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0 min";
  if (ms < 60_000) return `${Math.max(1, Math.round(ms / 1000))}s`;
  const totalMinutes = Math.round(ms / 60_000);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}

export function formatElapsedPrecision(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0s";
  const totalSeconds = Math.round(ms / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
  }
  return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

export function formatDisplayDate(dateStr: string, variant: "full" | "short" = "full"): string {
  const parts = dateStr.split("-").map((n) => Number.parseInt(n, 10));
  const y = parts[0];
  const m = parts[1];
  const d = parts[2];
  if (!y || !m || !d) return dateStr;
  const utc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  try {
    if (variant === "short") {
      return utc.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      });
    }
    const weekday = utc.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
    const day = utc.toLocaleDateString("en-GB", { day: "numeric", timeZone: "UTC" });
    const month = utc.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
    const year = utc.getUTCFullYear();
    return `${weekday}, ${day} ${month} ${year}`;
  } catch {
    return dateStr;
  }
}

export function formatFriendlyAppName(rawApp: string | null | undefined): string {
  if (!rawApp) return "Unknown";
  const clean = rawApp.trim().split(/[\\/]/).pop() ?? rawApp.trim();
  const base = clean.replace(/\.exe$/i, "");
  const lower = base.toLowerCase();
  const aliases: Record<string, string> = {
    code: "VS Code",
    "visual studio code": "VS Code",
    "code - insiders": "VS Code Insiders",
    "antigravity ide": "Antigravity IDE",
    antigravity: "Antigravity IDE",
    chrome: "Chrome",
    "google chrome": "Chrome",
    brave: "Brave",
    "brave browser": "Brave",
    msedge: "Edge",
    firefox: "Firefox",
    slack: "Slack",
    notion: "Notion",
    discord: "Discord",
    winword: "Word",
    excel: "Excel",
    powerpnt: "PowerPoint",
    explorer: "File Explorer",
    windowsterminal: "Terminal",
    atlas: "Atlas Notes",
    "atlas notes": "Atlas Notes",
    qbittorrent: "qBittorrent",
    taskmgr: "Task Manager",
    "task manager": "Task Manager",
    systemsettings: "Windows Settings",
    "system settings": "Windows Settings",
    "windows settings": "Windows Settings",
    "telegram desktop": "Telegram",
    telegram: "Telegram",
    "whatsapp.root": "WhatsApp",
    whatsapp: "WhatsApp",
    vlc: "VLC",
    spotify: "Spotify",
    figma: "Figma",
  };
  return aliases[lower] ?? base;
}

/**
 * Resolves the cohesive category color + tonal sub-shade + generic semantic glyph
 * without redistributing third-party trademarked logos.
 */
export function getBlockVisualMeta(block: Pick<TimelineBlock, "isAfkBlock" | "activityType" | "primaryApplication" | "domain" | "matchedSystemGroup" | "modality">): BlockVisualMeta {
  if (block.isAfkBlock) {
    return {
      colorVar: "var(--timeline-cat-away)",
      bgVar: "var(--timeline-cat-away-bg)",
      icon: "away",
      subLabel: "Sensor-detected absence",
    };
  }

  const mod = block.modality.primary?.value ?? "unknown";
  const baseMeta = getModalityMeta(mod);
  const actType = block.activityType ?? "";
  const appLower = (block.primaryApplication || "").toLowerCase();
  const groupLower = (block.matchedSystemGroup || "").toLowerCase();
  const contextLower = (block.modality.context?.value || "").toLowerCase();
  const domainLower = (block.domain || "").toLowerCase();

  if (mod === "development") {
    if (actType === "debugging") {
      return { colorVar: "var(--timeline-sub-debugging)", bgVar: "var(--timeline-sub-debugging-bg)", icon: "bug", subLabel: "Debugging" };
    }
    if (actType === "code_review") {
      return { colorVar: "var(--timeline-sub-review)", bgVar: "var(--timeline-sub-review-bg)", icon: "review", subLabel: "Code review" };
    }
    return { colorVar: baseMeta.colorVar, bgVar: baseMeta.bgVar, icon: "code", subLabel: "Coding" };
  }

  if (mod === "reading_research") {
    if (actType === "tutorial") {
      return { colorVar: "var(--timeline-sub-tutorial)", bgVar: "var(--timeline-sub-tutorial-bg)", icon: "tutorial", subLabel: "Tutorial" };
    }
    if (actType === "research" || domainLower.includes("wikipedia") || domainLower.includes("chatgpt")) {
      return { colorVar: "var(--timeline-sub-research)", bgVar: "var(--timeline-sub-research-bg)", icon: "search", subLabel: "Research" };
    }
    return { colorVar: baseMeta.colorVar, bgVar: baseMeta.bgVar, icon: "book", subLabel: "Documentation" };
  }

  if (mod === "writing_documentation") {
    return { colorVar: baseMeta.colorVar, bgVar: baseMeta.bgVar, icon: "writing", subLabel: actType === "planning" ? "Planning" : "Writing & notes" };
  }

  if (mod === "communication") {
    return { colorVar: baseMeta.colorVar, bgVar: baseMeta.bgVar, icon: "chat", subLabel: actType === "meeting" ? "Meeting" : "Messaging" };
  }

  if (mod === "administration") {
    if (appLower.includes("qbittorrent") || groupLower.includes("download")) {
      return { colorVar: "var(--timeline-sub-downloads)", bgVar: "var(--timeline-sub-downloads-bg)", icon: "download", subLabel: "Downloads & transfers" };
    }
    if (
      appLower.includes("atlas") ||
      appLower.includes("explorer") ||
      groupLower.includes("file") ||
      contextLower.includes("atlas") ||
      contextLower.includes("explorer")
    ) {
      return { colorVar: "var(--timeline-sub-files)", bgVar: "var(--timeline-sub-files-bg)", icon: "folder", subLabel: "File management" };
    }
    return { colorVar: "var(--timeline-sub-admin-console)", bgVar: "var(--timeline-sub-admin-console-bg)", icon: "admin", subLabel: "Administration" };
  }

  if (mod === "media_consumption") {
    if (
      appLower.includes("vlc") ||
      groupLower.includes("local media") ||
      groupLower.includes("video file") ||
      contextLower.includes("local media") ||
      contextLower.includes("video preview")
    ) {
      return { colorVar: "var(--timeline-sub-vlc)", bgVar: "var(--timeline-sub-vlc-bg)", icon: "local_media", subLabel: "Local media player" };
    }
    if (
      appLower.includes("spotify") ||
      domainLower.includes("spotify") ||
      domainLower.includes("music.") ||
      contextLower === "music" ||
      contextLower === "podcast" ||
      groupLower.includes("audio") ||
      groupLower.includes("music")
    ) {
      return { colorVar: "var(--timeline-sub-music)", bgVar: "var(--timeline-sub-music-bg)", icon: "music", subLabel: "Music & audio" };
    }
    return { colorVar: baseMeta.colorVar, bgVar: baseMeta.bgVar, icon: "video", subLabel: "Streaming video" };
  }

  if (mod === "gaming") {
    return { colorVar: baseMeta.colorVar, bgVar: baseMeta.bgVar, icon: "game", subLabel: "Gaming" };
  }

  if (mod === "system_maintenance") {
    return { colorVar: baseMeta.colorVar, bgVar: baseMeta.bgVar, icon: "settings", subLabel: "System utility" };
  }

  return { colorVar: baseMeta.colorVar, bgVar: baseMeta.bgVar, icon: "unknown", subLabel: "Unclassified" };
}

export function formatClockTime(isoOrMs: string | number, timezone?: string, includeSeconds = false): string {
  const date = typeof isoOrMs === "number" ? new Date(isoOrMs) : new Date(isoOrMs);
  if (Number.isNaN(date.getTime())) return "--:--";
  try {
    return date.toLocaleTimeString("en-GB", {
      timeZone: timezone || undefined,
      hour: "2-digit",
      minute: "2-digit",
      ...(includeSeconds ? { second: "2-digit" } : {}),
      hour12: false,
    });
  } catch {
    return date.toISOString().slice(11, includeSeconds ? 19 : 16);
  }
}

export function formatProvenanceLabel(provenance: string | null | undefined): string {
  switch (provenance) {
    case "USER_OVERRIDE":
      return "Block correction";
    case "USER_RULE":
      return "Personal rule";
    case "CONTEXT_HEURISTIC":
      return "Built-in catalog";
    case "SENSOR_OBSERVED":
      return "OS sensor";
    case "ACTIVE_SESSION_AFFINITY":
      return "Focus session";
    case "INFERRED":
      return "Inferred";
    default:
      return "Unclassified";
  }
}

export function formatChannelLabel(sourceChannel: string | null | undefined): string {
  switch (sourceChannel) {
    case "BROWSER_EXTENSION":
      return "Browser extension";
    case "DESKTOP_AGENT":
      return "Desktop agent";
    case "SYSTEM_AFK":
      return "Idle / AFK sensor";
    default:
      return "Recorded telemetry";
  }
}
