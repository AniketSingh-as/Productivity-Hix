import type { ActivityModality } from "@repo/types";

export type SemanticActivityType =
  | "coding"
  | "debugging"
  | "code_review"
  | "documentation"
  | "research"
  | "tutorial"
  | "writing"
  | "planning"
  | "communication"
  | "meeting"
  | "administration"
  | "media"
  | "gaming"
  | "idle_away"
  | "unknown";

export interface ActivityFamilyMeta {
  id: ActivityModality;
  label: string;
  shortLabel: string;
  description: string;
  permittedTypes: readonly SemanticActivityType[];
  /** WCAG AA compliant mark colors matching Timeline Design Kit & globals.css */
  colorDark: string;
  colorLight: string;
  subtleBgDark: string;
  subtleBgLight: string;
  sensorManaged?: boolean;
}

export const ACTIVITY_FAMILY_ORDER: readonly ActivityModality[] = [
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

export const USER_ASSIGNABLE_FAMILIES: readonly ActivityModality[] = [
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

export const PERMITTED_TYPES_BY_FAMILY: Record<ActivityModality, readonly SemanticActivityType[]> = {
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
} as const;

export const ACTIVITY_TYPE_LABELS: Record<SemanticActivityType, string> = {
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

export const ACTIVITY_FAMILY_DEFINITIONS: Record<ActivityModality, ActivityFamilyMeta> = {
  development: {
    id: "development",
    label: "Development",
    shortLabel: "Development",
    description: "Code editors, IDEs, test/debug views, and pull request reviews",
    permittedTypes: PERMITTED_TYPES_BY_FAMILY.development,
    colorDark: "#B6A2F7",
    colorLight: "#7050C3",
    subtleBgDark: "rgba(182, 162, 247, 0.14)",
    subtleBgLight: "rgba(112, 80, 195, 0.11)",
  },
  reading_research: {
    id: "reading_research",
    label: "Reading and research",
    shortLabel: "Reading & research",
    description: "API docs, technical articles, tutorials, and reference guides",
    permittedTypes: PERMITTED_TYPES_BY_FAMILY.reading_research,
    colorDark: "#79B9EF",
    colorLight: "#337FC0",
    subtleBgDark: "rgba(121, 185, 239, 0.14)",
    subtleBgLight: "rgba(51, 127, 192, 0.11)",
  },
  writing_documentation: {
    id: "writing_documentation",
    label: "Writing and docs",
    shortLabel: "Writing & docs",
    description: "Documents, specifications, notes, spreadsheets, and project plans",
    permittedTypes: PERMITTED_TYPES_BY_FAMILY.writing_documentation,
    colorDark: "#6DCBB4",
    colorLight: "#238474",
    subtleBgDark: "rgba(109, 203, 180, 0.14)",
    subtleBgLight: "rgba(35, 132, 116, 0.11)",
  },
  communication: {
    id: "communication",
    label: "Communication",
    shortLabel: "Communication",
    description: "Team chat, email, direct messages, and video or audio calls",
    permittedTypes: PERMITTED_TYPES_BY_FAMILY.communication,
    colorDark: "#F0B27C",
    colorLight: "#B7612E",
    subtleBgDark: "rgba(240, 178, 124, 0.14)",
    subtleBgLight: "rgba(183, 97, 46, 0.11)",
  },
  administration: {
    id: "administration",
    label: "Administration",
    shortLabel: "Administration",
    description: "Cloud consoles, file management, billing, and account operations",
    permittedTypes: PERMITTED_TYPES_BY_FAMILY.administration,
    colorDark: "#E5C96B",
    colorLight: "#967318",
    subtleBgDark: "rgba(229, 201, 107, 0.14)",
    subtleBgLight: "rgba(150, 115, 24, 0.11)",
  },
  media_consumption: {
    id: "media_consumption",
    label: "Media",
    shortLabel: "Media",
    description: "Streaming video pages, music services, podcasts, and media players",
    permittedTypes: PERMITTED_TYPES_BY_FAMILY.media_consumption,
    colorDark: "#EA8B9C",
    colorLight: "#B8435B",
    subtleBgDark: "rgba(234, 139, 156, 0.14)",
    subtleBgLight: "rgba(184, 67, 91, 0.11)",
  },
  gaming: {
    id: "gaming",
    label: "Gaming",
    shortLabel: "Gaming",
    description: "Board sites, web game pages, desktop games, and game launchers",
    permittedTypes: PERMITTED_TYPES_BY_FAMILY.gaming,
    colorDark: "#E091E2",
    colorLight: "#9C39A1",
    subtleBgDark: "rgba(224, 145, 226, 0.14)",
    subtleBgLight: "rgba(156, 57, 161, 0.11)",
  },
  system_maintenance: {
    id: "system_maintenance",
    label: "System",
    shortLabel: "System",
    description: "Operating system utilities, device diagnostics, and settings",
    permittedTypes: PERMITTED_TYPES_BY_FAMILY.system_maintenance,
    colorDark: "#8E97A8",
    colorLight: "#586375",
    subtleBgDark: "rgba(142, 151, 168, 0.14)",
    subtleBgLight: "rgba(88, 99, 117, 0.11)",
  },
  idle_away: {
    id: "idle_away",
    label: "Away",
    shortLabel: "Away",
    description: "Sensor-confirmed physical absence (OS AFK >= 60s or screen lock)",
    permittedTypes: PERMITTED_TYPES_BY_FAMILY.idle_away,
    colorDark: "#6B6E7B",
    colorLight: "#999B97",
    subtleBgDark: "rgba(107, 110, 123, 0.18)",
    subtleBgLight: "rgba(153, 155, 151, 0.22)",
    sensorManaged: true,
  },
  unknown: {
    id: "unknown",
    label: "Unclassified",
    shortLabel: "Unclassified",
    description: "Deliberately mixed-use sources or observations without sufficient evidence",
    permittedTypes: PERMITTED_TYPES_BY_FAMILY.unknown,
    colorDark: "#9598A4",
    colorLight: "#737673",
    subtleBgDark: "rgba(149, 152, 164, 0.16)",
    subtleBgLight: "rgba(115, 118, 115, 0.16)",
  },
};

export function isActivityTypePermittedForFamily(
  family: ActivityModality,
  activityType: SemanticActivityType | null | undefined,
): boolean {
  if (!activityType) return true;
  if (activityType === "unknown") return family !== "idle_away";
  return PERMITTED_TYPES_BY_FAMILY[family]?.includes(activityType) ?? false;
}
