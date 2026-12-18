import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ActivityModality } from "./generated/prisma/enums.js";
import { disconnectDb, getDb, type Database } from "./index.js";

interface CatalogEntryJson {
  id: string;
  order: number;
  field: "host" | "app";
  value: string;
  path: string | null;
  title: string | null;
  family: ActivityModality;
  group: string;
  type: string;
  context: string | null;
}

interface CatalogFileJson {
  version: string;
  families: Record<string, string>;
  entries: CatalogEntryJson[];
}

const CATEGORY_SEED: Array<{
  id: ActivityModality;
  label: string;
  shortLabel: string;
  description: string;
  sortOrder: number;
  permittedTypes: string[];
  colorDark: string;
  colorLight: string;
  subtleBgDark: string;
  subtleBgLight: string;
  sensorManaged: boolean;
}> = [
  {
    id: ActivityModality.development,
    label: "Development",
    shortLabel: "Development",
    description: "Code editors, IDEs, test/debug views, and pull request reviews",
    sortOrder: 1,
    permittedTypes: ["coding", "debugging", "code_review"],
    colorDark: "#B6A2F7",
    colorLight: "#7050C3",
    subtleBgDark: "rgba(182, 162, 247, 0.14)",
    subtleBgLight: "rgba(112, 80, 195, 0.11)",
    sensorManaged: false,
  },
  {
    id: ActivityModality.reading_research,
    label: "Reading and research",
    shortLabel: "Reading & research",
    description: "API docs, technical articles, tutorials, and reference guides",
    sortOrder: 2,
    permittedTypes: ["research", "documentation", "tutorial"],
    colorDark: "#79B9EF",
    colorLight: "#337FC0",
    subtleBgDark: "rgba(121, 185, 239, 0.14)",
    subtleBgLight: "rgba(51, 127, 192, 0.11)",
    sensorManaged: false,
  },
  {
    id: ActivityModality.writing_documentation,
    label: "Writing and docs",
    shortLabel: "Writing & docs",
    description: "Documents, specifications, notes, spreadsheets, and project plans",
    sortOrder: 3,
    permittedTypes: ["writing", "planning"],
    colorDark: "#6DCBB4",
    colorLight: "#238474",
    subtleBgDark: "rgba(109, 203, 180, 0.14)",
    subtleBgLight: "rgba(35, 132, 116, 0.11)",
    sensorManaged: false,
  },
  {
    id: ActivityModality.communication,
    label: "Communication",
    shortLabel: "Communication",
    description: "Team chat, email, direct messages, and video or audio calls",
    sortOrder: 4,
    permittedTypes: ["communication", "meeting"],
    colorDark: "#F0B27C",
    colorLight: "#B7612E",
    subtleBgDark: "rgba(240, 178, 124, 0.14)",
    subtleBgLight: "rgba(183, 97, 46, 0.11)",
    sensorManaged: false,
  },
  {
    id: ActivityModality.administration,
    label: "Administration",
    shortLabel: "Administration",
    description: "Cloud consoles, file management, billing, and account operations",
    sortOrder: 5,
    permittedTypes: ["administration"],
    colorDark: "#E5C96B",
    colorLight: "#967318",
    subtleBgDark: "rgba(229, 201, 107, 0.14)",
    subtleBgLight: "rgba(150, 115, 24, 0.11)",
    sensorManaged: false,
  },
  {
    id: ActivityModality.media_consumption,
    label: "Media",
    shortLabel: "Media",
    description: "Streaming video pages, music services, podcasts, and media players",
    sortOrder: 6,
    permittedTypes: ["media"],
    colorDark: "#EA8B9C",
    colorLight: "#B8435B",
    subtleBgDark: "rgba(234, 139, 156, 0.14)",
    subtleBgLight: "rgba(184, 67, 91, 0.11)",
    sensorManaged: false,
  },
  {
    id: ActivityModality.gaming,
    label: "Gaming",
    shortLabel: "Gaming",
    description: "Board sites, web game pages, desktop games, and game launchers",
    sortOrder: 7,
    permittedTypes: ["gaming"],
    colorDark: "#E091E2",
    colorLight: "#9C39A1",
    subtleBgDark: "rgba(224, 145, 226, 0.14)",
    subtleBgLight: "rgba(156, 57, 161, 0.11)",
    sensorManaged: false,
  },
  {
    id: ActivityModality.system_maintenance,
    label: "System",
    shortLabel: "System",
    description: "Operating system utilities, device diagnostics, and settings",
    sortOrder: 8,
    permittedTypes: [],
    colorDark: "#8E97A8",
    colorLight: "#586375",
    subtleBgDark: "rgba(142, 151, 168, 0.14)",
    subtleBgLight: "rgba(88, 99, 117, 0.11)",
    sensorManaged: false,
  },
  {
    id: ActivityModality.idle_away,
    label: "Away",
    shortLabel: "Away",
    description: "Sensor-confirmed physical absence (OS AFK >= 60s or screen lock)",
    sortOrder: 9,
    permittedTypes: ["idle_away"],
    colorDark: "#6B6E7B",
    colorLight: "#999B97",
    subtleBgDark: "rgba(107, 110, 123, 0.18)",
    subtleBgLight: "rgba(153, 155, 151, 0.22)",
    sensorManaged: true,
  },
  {
    id: ActivityModality.unknown,
    label: "Unclassified",
    shortLabel: "Unclassified",
    description: "Deliberately mixed-use sources or observations without sufficient evidence",
    sortOrder: 10,
    permittedTypes: ["unknown"],
    colorDark: "#9598A4",
    colorLight: "#737673",
    subtleBgDark: "rgba(149, 152, 164, 0.16)",
    subtleBgLight: "rgba(115, 118, 115, 0.16)",
    sensorManaged: false,
  },
];

function resolveCatalogPath(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "../prisma/catalog.json");
}

export async function seedSystemCatalog(
  db: Database = getDb(),
): Promise<{ categoriesCount: number; rulesCount: number; version: string }> {
  const raw = fs.readFileSync(resolveCatalogPath(), "utf8");
  const catalog = JSON.parse(raw) as CatalogFileJson;

  for (const cat of CATEGORY_SEED) {
    await db.activityCategory.upsert({
      where: { id: cat.id },
      create: cat,
      update: {
        label: cat.label,
        shortLabel: cat.shortLabel,
        description: cat.description,
        sortOrder: cat.sortOrder,
        permittedTypes: cat.permittedTypes,
        colorDark: cat.colorDark,
        colorLight: cat.colorLight,
        subtleBgDark: cat.subtleBgDark,
        subtleBgLight: cat.subtleBgLight,
        sensorManaged: cat.sensorManaged,
      },
    });
  }

  const now = new Date();
  const payload = JSON.stringify(
    catalog.entries.map((entry) => ({
      id: entry.id,
      catalog_version: catalog.version,
      sort_order: entry.order,
      match_field: entry.field,
      match_value: entry.value,
      path_pattern: entry.path,
      title_pattern: entry.title,
      family: entry.family,
      group_name: entry.group,
      activity_type: entry.type,
      context_label: entry.context,
      is_enabled_by_default: true,
    })),
  );

  await db.$executeRaw`
    INSERT INTO "system_catalog_rules" (
      "id",
      "catalog_version",
      "sort_order",
      "match_field",
      "match_value",
      "path_pattern",
      "title_pattern",
      "family",
      "group_name",
      "activity_type",
      "context_label",
      "is_enabled_by_default",
      "created_at",
      "updated_at"
    )
    SELECT
      x."id",
      x."catalog_version",
      x."sort_order",
      x."match_field",
      x."match_value",
      x."path_pattern",
      x."title_pattern",
      x."family"::"ActivityModality",
      x."group_name",
      x."activity_type",
      x."context_label",
      x."is_enabled_by_default",
      ${now},
      ${now}
    FROM jsonb_to_recordset(${payload}::jsonb) AS x(
      "id" text,
      "catalog_version" text,
      "sort_order" integer,
      "match_field" text,
      "match_value" text,
      "path_pattern" text,
      "title_pattern" text,
      "family" text,
      "group_name" text,
      "activity_type" text,
      "context_label" text,
      "is_enabled_by_default" boolean
    )
    ON CONFLICT ("id") DO UPDATE SET
      "catalog_version" = EXCLUDED."catalog_version",
      "sort_order" = EXCLUDED."sort_order",
      "match_field" = EXCLUDED."match_field",
      "match_value" = EXCLUDED."match_value",
      "path_pattern" = EXCLUDED."path_pattern",
      "title_pattern" = EXCLUDED."title_pattern",
      "family" = EXCLUDED."family",
      "group_name" = EXCLUDED."group_name",
      "activity_type" = EXCLUDED."activity_type",
      "context_label" = EXCLUDED."context_label",
      "updated_at" = EXCLUDED."updated_at"
  `;

  return {
    categoriesCount: CATEGORY_SEED.length,
    rulesCount: catalog.entries.length,
    version: catalog.version,
  };
}

const isMain =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  seedSystemCatalog()
    .then((summary) => {
      console.log(
        `Seeded ${summary.categoriesCount} activity categories and ${summary.rulesCount} system catalog rules (v${summary.version}).`,
      );
    })
    .catch((error) => {
      console.error("Failed to seed system catalog:", error);
      process.exitCode = 1;
    })
    .finally(() => disconnectDb());
}
