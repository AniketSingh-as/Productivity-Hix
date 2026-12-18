import type { UserActivityRule } from "@features/settings/types";
import type { SystemCatalogRuleDTO } from "../api/client";

export interface RuleTesterObservation {
  application: string;
  url: string;
  title: string;
  isAfk: boolean;
}

export interface RuleTesterExample {
  label: string;
  obs: RuleTesterObservation;
}

export interface RuleTesterResult {
  family: string;
  familyLabel: string;
  type: string;
  context: string | null;
  group: string;
  selectedRuleId: string;
  selectedRuleName: string;
  tier: "sensor" | "personal" | "catalog" | "fallback";
  matchedIds: string[];
  proofText: string;
}

export const RULE_TESTER_EXAMPLES: readonly RuleTesterExample[] = [
  {
    label: "VS Code TypeScript coding",
    obs: { application: "Code.exe", url: "", title: "projection.ts - ProductiveHix", isAfk: false },
  },
  {
    label: "GitHub pull requests",
    obs: { application: "Chrome", url: "https://github.com/owner/repo/pulls", title: "Pull requests", isAfk: false },
  },
  {
    label: "TanStack React Query docs",
    obs: {
      application: "Chrome",
      url: "https://tanstack.com/query/latest/docs/framework/react/overview",
      title: "Overview | TanStack Query",
      isAfk: false,
    },
  },
  {
    label: "TanStack Router docs",
    obs: { application: "Chrome", url: "https://tanstack.com/router/latest/docs", title: "", isAfk: false },
  },
  {
    label: "YouTube coding course",
    obs: {
      application: "Chrome",
      url: "https://www.youtube.com/watch?v=test",
      title: "Rust Async Tutorial - YouTube",
      isAfk: false,
    },
  },
  {
    label: "YouTube Music playback",
    obs: { application: "Chrome", url: "https://music.youtube.com/watch", title: "", isAfk: false },
  },
  {
    label: "Netflix video playback",
    obs: { application: "Chrome", url: "https://www.netflix.com/watch/12345", title: "", isAfk: false },
  },
  {
    label: "Lichess board game",
    obs: {
      application: "Chrome",
      url: "https://lichess.org/abcd1234",
      title: "Rapid Chess - lichess.org",
      isAfk: false,
    },
  },
  {
    label: "Google Docs writing",
    obs: { application: "Chrome", url: "https://docs.google.com/document/d/abc/edit", title: "Spec", isAfk: false },
  },
  {
    label: "Word document",
    obs: { application: "WINWORD.exe", url: "", title: "Architecture Notes.docx", isAfk: false },
  },
  {
    label: "AWS cloud console",
    obs: { application: "Chrome", url: "https://console.aws.amazon.com", title: "", isAfk: false },
  },
  {
    label: "Ambiguous browser title",
    obs: { application: "chrome.exe", url: "", title: "Subway Surfers review", isAfk: false },
  },
  {
    label: "Rust Book (/stable/book/)",
    obs: {
      application: "Chrome",
      url: "https://doc.rust-lang.org/stable/book/ch01-00-getting-started.html",
      title: "Getting Started - The Rust Programming Language",
      isAfk: false,
    },
  },
  {
    label: "Express.js documentation",
    obs: {
      application: "Chrome",
      url: "https://expressjs.com/en/guide/routing.html",
      title: "Express routing",
      isAfk: false,
    },
  },
  {
    label: "Node.js API docs",
    obs: {
      application: "Chrome",
      url: "https://nodejs.org/docs/latest/api/fs.html",
      title: "File system | Node.js",
      isAfk: false,
    },
  },
  {
    label: "Wikipedia research",
    obs: {
      application: "Chrome",
      url: "https://en.wikipedia.org/wiki/Rust_(programming_language)",
      title: "Rust (programming language) - Wikipedia",
      isAfk: false,
    },
  },
  {
    label: "ChatGPT session thread",
    obs: {
      application: "Chrome",
      url: "https://chatgpt.com/c/674a9e-architecture",
      title: "ChatGPT",
      isAfk: false,
    },
  },
  {
    label: "Atlas Notes (file manager)",
    obs: { application: "atlas.exe", url: "", title: "Atlas", isAfk: false },
  },
  {
    label: "qBittorrent transfers",
    obs: { application: "qbittorrent.exe", url: "", title: "qBittorrent v5.0", isAfk: false },
  },
  {
    label: "VLC local video playback",
    obs: { application: "vlc.exe", url: "", title: "systems-lecture.mp4 - VLC media player", isAfk: false },
  },
  {
    label: "Confirmed away on device",
    obs: { application: "Code.exe", url: "", title: "projection.ts", isAfk: true },
  },
];

const FAMILY_LABELS: Record<string, string> = {
  development: "Development",
  reading_research: "Reading & research",
  writing_documentation: "Writing & docs",
  communication: "Communication",
  administration: "Administration",
  media_consumption: "Media",
  gaming: "Gaming",
  idle_away: "Away",
  system_maintenance: "System",
  unknown: "Unclassified",
};

function safeRegexMatch(pattern: string | null | undefined, target: string): boolean {
  if (!pattern) return true;
  if (pattern.length > 260) return false;
  try {
    return new RegExp(pattern, "i").test(target);
  } catch {
    return false;
  }
}

function normalizeAppNameForMatch(rawApp: string): string {
  return (rawApp || "")
    .trim()
    .split(/[\\/]/)
    .pop()!
    .replace(/\.exe$/i, "")
    .toLowerCase();
}

function parseUrlParts(rawUrl: string): { host: string; path: string; full: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { host: "", path: "", full: "" };
  const candidate = trimmed.includes("://") ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(candidate);
    if (u.protocol !== "http:" && u.protocol !== "https:") {
      return { host: "", path: "", full: "" };
    }
    return {
      host: u.hostname.replace(/^www\./, "").replace(/\.$/, "").toLowerCase(),
      path: u.pathname.slice(0, 1024),
      full: candidate,
    };
  } catch {
    return { host: "", path: "", full: "" };
  }
}

export function evaluateRuleExplorerCase(params: {
  observation: RuleTesterObservation;
  personalRules: readonly UserActivityRule[];
  catalogEntries: readonly SystemCatalogRuleDTO[];
}): RuleTesterResult {
  const { observation, personalRules, catalogEntries } = params;
  if (observation.isAfk) {
    return {
      family: "idle_away",
      familyLabel: FAMILY_LABELS.idle_away!,
      type: "idle_away",
      context: null,
      group: "Confirmed away",
      selectedRuleId: "sensor.afk",
      selectedRuleName: "OS idle / screen lock",
      tier: "sensor",
      matchedIds: [],
      proofText: "Device absence takes precedence over personal rules and catalog patterns.",
    };
  }

  const { host, path, full } = parseUrlParts(observation.url);
  const normApp = normalizeAppNameForMatch(observation.application);
  const title = (observation.title || "").slice(0, 512);
  const hasUrlOrHost = host.length > 0;

  // 1. Check active personal user rules first
  const matchingPersonal = [...personalRules]
    .filter((r) => r.isEnabled)
    .filter((r) => {
      const hasAny =
        Boolean(r.applicationPattern) ||
        Boolean(r.domainPattern) ||
        Boolean(r.urlPattern) ||
        Boolean(r.titlePattern);
      if (!hasAny) return false;
      if (r.applicationPattern && !safeRegexMatch(r.applicationPattern, observation.application) && !safeRegexMatch(r.applicationPattern, normApp)) {
        return false;
      }
      if (r.domainPattern && (!host || !safeRegexMatch(r.domainPattern, host))) return false;
      if (r.urlPattern && (!full || (!safeRegexMatch(r.urlPattern, full) && !safeRegexMatch(r.urlPattern, path)))) {
        return false;
      }
      if (r.titlePattern && !safeRegexMatch(r.titlePattern, title)) return false;
      return true;
    })
    .sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));

  if (matchingPersonal.length > 0) {
    const win = matchingPersonal[0]!;
    const fam = win.assignedModality || "unknown";
    return {
      family: fam,
      familyLabel: FAMILY_LABELS[fam] ?? fam,
      type: win.assignedActivityType || "unknown",
      context: win.assignedContext || null,
      group: "Your rule",
      selectedRuleId: win.id,
      selectedRuleName: win.name,
      tier: "personal",
      matchedIds: matchingPersonal.map((m) => m.name),
      proofText:
        matchingPersonal.length > 1
          ? `Your rule "${win.name}" (#${win.priority}) won above ${matchingPersonal.length - 1} other personal rules.`
          : `Matched your personal rule "${win.name}" (#${win.priority}) ahead of the built-in catalog.`,
    };
  }

  // 2. Check enabled built-in catalog entries
  const matchingCatalog = catalogEntries
    .filter((entry) => !entry.disabled)
    .filter((entry) => {
      if (entry.field === "host") {
        if (!host || host !== entry.value.toLowerCase()) return false;
      } else {
        if (hasUrlOrHost || normApp !== entry.value.toLowerCase()) return false;
      }
      if (entry.path && !safeRegexMatch(entry.path, path)) return false;
      if (entry.title && !safeRegexMatch(entry.title, title)) return false;
      return true;
    })
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

  if (matchingCatalog.length > 0) {
    const win = matchingCatalog[0]!;
    return {
      family: win.family,
      familyLabel: FAMILY_LABELS[win.family] ?? win.family,
      type: win.type,
      context: win.context,
      group: win.group,
      selectedRuleId: win.id,
      selectedRuleName: win.id,
      tier: "catalog",
      matchedIds: matchingCatalog.map((m) => m.id),
      proofText:
        matchingCatalog.length > 1
          ? `Also matched ${matchingCatalog.slice(1).map((m) => m.id).join(", ")}. Order ${win.order} wins.`
          : "One built-in pattern matched.",
    };
  }

  return {
    family: "unknown",
    familyLabel: FAMILY_LABELS.unknown!,
    type: "unknown",
    context: null,
    group: "Insufficient evidence",
    selectedRuleId: "fallback",
    selectedRuleName: "fallback",
    tier: "fallback",
    matchedIds: [],
    proofText: "No personal or built-in rule matched this observation.",
  };
}
