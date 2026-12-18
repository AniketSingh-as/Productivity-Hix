import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classifyObservation,
  resolveBlockSemantics,
  suggestFromCatalog,
  getSystemCatalog,
  previewRuleAgainstObservations,
  type ClassificationOverrideRecord as OverrideRecord,
} from "./classify.js";
import { isActivityTypePermittedForFamily, PERMITTED_TYPES_BY_FAMILY } from "./taxonomy.js";

test("curated catalog schema checks: 440 unique IDs, no idle_away entries, valid regexes and types", () => {
  const catalog = getSystemCatalog();
  const ids = new Set(catalog.entries.map((e) => e.id));
  assert.equal(ids.size, catalog.entries.length);
  assert.equal(catalog.entries.length, 440);

  for (const entry of catalog.entries) {
    assert.ok(entry.family in catalog.families);
    assert.notEqual(entry.family, "idle_away");
    assert.ok(
      entry.type === "unknown" || PERMITTED_TYPES_BY_FAMILY[entry.family].includes(entry.type),
      `Invalid type ${entry.type} for family ${entry.family} on ${entry.id}`,
    );
    if (entry.path) new RegExp(entry.path, "i");
    if (entry.title) new RegExp(entry.title, "i");
    if (!entry.title && !entry.path) {
      const obs =
        entry.field === "host"
          ? { application: "Chrome", title: "", url: `https://www.${entry.value}/` }
          : { application: `${entry.value}.EXE`, title: "" };
      assert.equal(
        suggestFromCatalog(obs).id,
        entry.id,
        `Unqualified default check for ${entry.id}`,
      );
    }
    if (entry.field === "host") {
      assert.equal(
        suggestFromCatalog({ application: "Chrome", title: "", domain: `${entry.value}.invalid` })
          .id,
        "fallback",
      );
    }
  }
});

const KIT_SCENARIOS: Array<{
  label: string;
  obs: {
    application: string;
    title: string;
    domain?: string | null;
    url?: string | null;
    isAfk?: boolean;
  };
  expect: { family: string; type: string; context: string | null };
}> = [
  {
    label: "Subway Surfers on Poki",
    obs: {
      title: "Subway Surfers",
      url: "https://poki.com/en/g/subway-surfers",
      application: "Chrome",
    },
    expect: { family: "gaming", type: "gaming", context: "Subway Surfers" },
  },
  {
    label: "Subway Surfers window",
    obs: { title: "", application: "Subway Surfers.exe" },
    expect: { family: "gaming", type: "gaming", context: "Subway Surfers" },
  },
  {
    label: "A different Poki game",
    obs: { title: "", url: "https://poki.com/en/g/subway-surfers-blast", application: "Chrome" },
    expect: { family: "gaming", type: "unknown", context: null },
  },
  {
    label: "Chess board",
    obs: { title: "", url: "https://www.chess.com/game/live/123", application: "Chrome" },
    expect: { family: "gaming", type: "gaming", context: "Chess" },
  },
  {
    label: "Chess article",
    obs: { title: "", url: "https://chess.com/article/view/openings", application: "Chrome" },
    expect: { family: "reading_research", type: "research", context: "Chess" },
  },
  {
    label: "Chess lesson",
    obs: { title: "", url: "https://chess.com/lessons/beginner", application: "Chrome" },
    expect: { family: "reading_research", type: "tutorial", context: "Chess" },
  },
  {
    label: "Steam launcher",
    obs: { title: "", application: "Steam.exe" },
    expect: { family: "gaming", type: "unknown", context: null },
  },
  {
    label: "Game window",
    obs: { title: "", application: "cs2.exe" },
    expect: { family: "gaming", type: "gaming", context: "Counter-Strike 2" },
  },
  {
    label: "VS Code video preview",
    obs: { title: "movie.mp4 - ProductiveHix - Visual Studio Code", application: "Code.exe" },
    expect: { family: "media_consumption", type: "media", context: "Video preview" },
  },
  {
    label: "VS Code source file",
    obs: { title: "index.ts - ProductiveHix - Visual Studio Code", application: "Code.exe" },
    expect: { family: "development", type: "coding", context: null },
  },
  {
    label: "Editor without a file",
    obs: { title: "", application: "Code.exe" },
    expect: { family: "development", type: "unknown", context: null },
  },
  {
    label: "Debugger in editor",
    obs: { title: "Debug Console - Visual Studio Code", application: "Code.exe" },
    expect: { family: "development", type: "debugging", context: null },
  },
  {
    label: "Diff in editor",
    obs: { title: "git diff - Visual Studio Code", application: "Code.exe" },
    expect: { family: "development", type: "code_review", context: null },
  },
  {
    label: "Misleading extension",
    obs: { title: "movie.mp4.ts - Example", application: "Code.exe" },
    expect: { family: "development", type: "coding", context: null },
  },
  {
    label: "GitHub review",
    obs: { title: "", url: "https://github.com/acme/repo/pull/42/files", application: "Chrome" },
    expect: { family: "development", type: "code_review", context: "Pull request" },
  },
  {
    label: "GitHub list",
    obs: { title: "", url: "https://github.com/pulls", application: "Chrome" },
    expect: { family: "development", type: "unknown", context: "Pull requests" },
  },
  {
    label: "TanStack Router",
    obs: { title: "", url: "https://tanstack.com/router/latest/docs", application: "Chrome" },
    expect: { family: "reading_research", type: "documentation", context: "TanStack Router" },
  },
  {
    label: "TanStack React Query",
    obs: {
      title: "",
      url: "https://tanstack.com/query/latest/docs/framework/react/overview",
      application: "Chrome",
    },
    expect: { family: "reading_research", type: "documentation", context: "React Query" },
  },
  {
    label: "TanStack without framework",
    obs: { title: "", url: "https://tanstack.com/query/latest", application: "Chrome" },
    expect: { family: "reading_research", type: "documentation", context: "TanStack Query" },
  },
  {
    label: "Netflix catalog",
    obs: { title: "", url: "https://netflix.com/browse", application: "Chrome" },
    expect: { family: "media_consumption", type: "unknown", context: null },
  },
  {
    label: "Netflix player",
    obs: { title: "", url: "https://www.netflix.com/watch/12345", application: "Chrome" },
    expect: { family: "media_consumption", type: "media", context: "Netflix video" },
  },
  {
    label: "YouTube course",
    obs: {
      title: "Rust Async Tutorial - YouTube",
      url: "https://www.youtube.com/watch?v=test",
      application: "Chrome",
    },
    expect: { family: "reading_research", type: "tutorial", context: null },
  },
  {
    label: "YouTube Music",
    obs: { title: "", url: "https://music.youtube.com/watch", application: "Chrome" },
    expect: { family: "media_consumption", type: "media", context: "Music" },
  },
  {
    label: "YouTube trailer",
    obs: { title: "A movie trailer", url: "https://youtube.com/watch", application: "Chrome" },
    expect: { family: "media_consumption", type: "media", context: "Video" },
  },
  {
    label: "YouTube home",
    obs: { title: "", url: "https://youtube.com/", application: "Chrome" },
    expect: { family: "media_consumption", type: "unknown", context: null },
  },
  {
    label: "Spotify podcast",
    obs: { title: "", url: "https://open.spotify.com/episode/123", application: "Chrome" },
    expect: { family: "media_consumption", type: "media", context: "Podcast" },
  },
  {
    label: "Local player with unknown playback",
    obs: { title: "", application: "vlc.exe" },
    expect: { family: "media_consumption", type: "unknown", context: null },
  },
  {
    label: "DM vs feed",
    obs: { title: "", url: "https://instagram.com/direct/inbox", application: "Chrome" },
    expect: { family: "communication", type: "communication", context: null },
  },
  {
    label: "Google search",
    obs: { title: "", url: "https://google.com/search?q=youtube.com", application: "Chrome" },
    expect: { family: "unknown", type: "unknown", context: null },
  },
  {
    label: "AI chat home",
    obs: { title: "", url: "https://chatgpt.com", application: "Chrome" },
    expect: { family: "unknown", type: "unknown", context: null },
  },
  {
    label: "Lookalike domain",
    obs: { title: "", url: "https://notyoutube.com/watch", application: "Chrome" },
    expect: { family: "unknown", type: "unknown", context: null },
  },
  {
    label: "Misleading suffix",
    obs: { title: "", url: "https://chess.com.invalid/game/live/123", application: "Chrome" },
    expect: { family: "unknown", type: "unknown", context: null },
  },
  {
    label: "OS away overrides IDE",
    obs: { title: "main.py", application: "Code.exe", isAfk: true },
    expect: { family: "idle_away", type: "idle_away", context: null },
  },
  {
    label: "System tool",
    obs: { title: "", application: "Taskmgr.exe" },
    expect: { family: "system_maintenance", type: "unknown", context: null },
  },
  {
    label: "Ambiguous browser title",
    obs: { title: "Subway Surfers review", application: "chrome.exe" },
    expect: { family: "unknown", type: "unknown", context: null },
  },
  {
    label: "Office document",
    obs: { title: "", application: "WINWORD.exe" },
    expect: { family: "writing_documentation", type: "unknown", context: null },
  },
  {
    label: "Cloud console",
    obs: { title: "", url: "https://console.aws.amazon.com", application: "Chrome" },
    expect: { family: "administration", type: "unknown", context: null },
  },
  {
    label: "No match",
    obs: { title: "", application: "Unknown.exe" },
    expect: { family: "unknown", type: "unknown", context: null },
  },
];

test("all 38 kit scenarios pass identically via suggestFromCatalog", () => {
  for (const s of KIT_SCENARIOS) {
    const res = suggestFromCatalog(s.obs);
    assert.equal(res.family, s.expect.family, `${s.label} / family`);
    assert.equal(res.type, s.expect.type, `${s.label} / type`);
    assert.equal(res.context, s.expect.context, `${s.label} / context`);
  }
});

test("OS confirmed AFK cannot be overridden by personal IDE rules", () => {
  const res = classifyObservation(
    { application: "Code.exe", title: "main.py", isAfk: true },
    {
      rules: [
        {
          id: "editor",
          name: "Editor",
          priority: 1,
          isEnabled: true,
          applicationPattern: "Code",
          domainPattern: null,
          titlePattern: null,
          urlPattern: null,
          assignedModality: "development",
          assignedContext: "Work",
          defaultRelevance: null,
        },
      ],
    },
  );
  assert.equal(res.modality, "idle_away");
  assert.equal(res.activityType, "idle_away");
  assert.equal(res.provenance, "SENSOR_OBSERVED");
});

test("YouTube tutorial maps to reading_research + tutorial (spec decision replacing legacy media_consumption)", () => {
  const r = resolveBlockSemantics({
    start: 0,
    end: 15 * 60_000,
    application: "Chrome",
    domain: "youtube.com",
    url: "https://www.youtube.com/watch?v=test",
    title: "Rust Async Tutorial for Beginners - YouTube",
    isAfk: false,
    source: "browser",
  });
  assert.equal(r.primaryModality, "reading_research");
  assert.equal(r.activityType, "tutorial");
});

test("GitHub PR review resolves development + code_review + PR #42 when safely extractable", () => {
  const r = resolveBlockSemantics({
    start: 0,
    end: 10 * 60_000,
    application: "Chrome",
    domain: "github.com",
    url: "https://github.com/acme/repo/pull/42/files",
    title: "Pull request #42",
    isAfk: false,
    source: "browser",
  });
  assert.equal(r.primaryModality, "development");
  assert.equal(r.activityType, "code_review");
  assert.equal(r.context, "PR #42");
});

test("context-only user rule complements system classification without wiping family/type", () => {
  const r = classifyObservation(
    {
      application: "Chrome",
      domain: "youtube.com",
      url: "https://www.youtube.com/watch?v=abc",
      title: "TanStack Query v5 Tutorial",
    },
    {
      rules: [
        {
          id: "rule-1",
          name: "YT tutorials",
          priority: 10,
          isEnabled: true,
          applicationPattern: null,
          domainPattern: "youtube\\.com",
          titlePattern: null,
          urlPattern: null,
          assignedModality: null,
          assignedContext: "React Query",
          defaultRelevance: null,
        },
      ],
    },
  );
  assert.equal(r.modality, "reading_research");
  assert.equal(r.activityType, "tutorial");
  assert.equal(r.context, "React Query");
  assert.equal(r.contextProvenance, "USER_RULE");
});

test("personal rule changing family discards incompatible system activity type and subject", () => {
  const r = classifyObservation(
    {
      application: "Chrome",
      domain: "chess.com",
      url: "https://www.chess.com/game/live/123",
      title: "Live Chess",
    },
    {
      rules: [
        {
          id: "rule-coach",
          name: "Chess coaching",
          priority: 5,
          isEnabled: true,
          applicationPattern: null,
          domainPattern: "^chess\\.com$",
          titlePattern: null,
          urlPattern: null,
          assignedModality: "communication",
          assignedContext: null,
          defaultRelevance: null,
        },
      ],
    },
  );
  assert.equal(r.modality, "communication");
  assert.equal(r.activityType, "unknown");
  assert.equal(r.context, null);
});

test("per-account disabled system rule exception falls back cleanly to next or unknown", () => {
  const disabledBoard = new Set(["host.chess.com.board"]);
  const fallbackHost = suggestFromCatalog(
    { application: "Chrome", url: "https://www.chess.com/game/live/123", title: "" },
    disabledBoard,
  );
  assert.equal(fallbackHost.id, "host.chess.com");
  assert.equal(fallbackHost.family, "gaming");
  assert.equal(fallbackHost.type, "unknown");

  const disabledAll = new Set(["host.chess.com.board", "host.chess.com"]);
  const fallbackUnknown = suggestFromCatalog(
    { application: "Chrome", url: "https://www.chess.com/game/live/123", title: "" },
    disabledAll,
  );
  assert.equal(fallbackUnknown.id, "fallback");
  assert.equal(fallbackUnknown.family, "unknown");
  assert.equal(fallbackUnknown.type, "unknown");
});

test("override beats rule and classifier without leaking incompatible game context", () => {
  const override: OverrideRecord = {
    id: "ov1",
    targetTimeWindowStart: 0,
    targetTimeWindowEnd: 60 * 60_000,
    targetApplication: "Code.exe",
    targetClaimFamily: "CLASSIFICATION",
    targetClaimType: "MODALITY_PRIMARY",
    overriddenValue: "gaming",
  };
  const r = resolveBlockSemantics(
    {
      start: 0,
      end: 60_000,
      application: "Code.exe",
      title: "main.ts - ProductiveHix - Visual Studio Code",
    },
    { rules: [], overrides: [override] },
  );
  assert.equal(r.primaryModality, "gaming");
  assert.equal(r.primaryProvenance, "USER_OVERRIDE");
  assert.equal(r.activityType, "unknown");
  assert.equal(r.context, null);
  assert.equal(r.primaryConfidence, null);
});

test("domain/url mismatch rejects host classification", () => {
  const res = suggestFromCatalog({
    application: "Chrome",
    domain: "youtube.com",
    url: "https://notyoutube.com/watch",
    title: "",
  });
  assert.equal(res.family, "unknown");
});

test("isActivityTypePermittedForFamily enforces valid family-type pairs", () => {
  assert.equal(isActivityTypePermittedForFamily("development", "code_review"), true);
  assert.equal(isActivityTypePermittedForFamily("gaming", "coding"), false);
  assert.equal(isActivityTypePermittedForFamily("system_maintenance", "unknown"), true);
  assert.equal(isActivityTypePermittedForFamily("idle_away", "coding"), false);
});

test("previewRuleAgainstObservations uses real evaluator and reports matched/changed counts", () => {
  const res = previewRuleAgainstObservations(
    {
      id: "draft-1",
      name: "Poki",
      priority: 10,
      isEnabled: true,
      applicationPattern: null,
      domainPattern: "^poki\\.com$",
      titlePattern: null,
      urlPattern: null,
      assignedModality: "reading_research",
      assignedActivityType: "research",
      assignedContext: "Game Design",
      defaultRelevance: null,
    },
    [
      {
        id: "obs-1",
        startTime: "2026-12-17T10:00:00.000Z",
        application: "Chrome",
        domain: "poki.com",
        url: "https://poki.com/en/g/subway-surfers",
        title: "Subway Surfers",
      },
      {
        id: "obs-2",
        startTime: "2026-12-17T11:00:00.000Z",
        application: "Code.exe",
        title: "index.ts",
      },
    ],
    [],
  );
  assert.equal(res.matchedCount, 1);
  assert.equal(res.changedCount, 1);
  assert.equal(res.samples[0]?.proposedLabel, "Reading & research · Game Design");
});

test("expanded user apps, docs, Rust Playbook, Wikipedia, ChatGPT sessions, qBittorrent, Atlas Notes, and VLC media files classify accurately", () => {
  const checks: Array<{
    obs: { application: string; title: string; url?: string };
    family: string;
    type: string;
    context: string | null;
  }> = [
    { obs: { application: "atlas.exe", title: "Atlas" }, family: "administration", type: "administration", context: "Atlas Notes" },
    { obs: { application: "qbittorrent.exe", title: "qBittorrent v5.0" }, family: "administration", type: "administration", context: "qBittorrent" },
    { obs: { application: "explorer.exe", title: "Downloads" }, family: "administration", type: "administration", context: "File Explorer" },
    { obs: { application: "Taskmgr.exe", title: "" }, family: "system_maintenance", type: "unknown", context: null },
    { obs: { application: "SystemSettings.exe", title: "Settings" }, family: "system_maintenance", type: "unknown", context: "Windows Settings" },
    { obs: { application: "Telegram Desktop.exe", title: "Saved Messages" }, family: "communication", type: "communication", context: "Telegram" },
    { obs: { application: "WhatsApp.Root", title: "WhatsApp" }, family: "communication", type: "communication", context: "WhatsApp" },
    { obs: { application: "Notion.exe", title: "Q4 Roadmap" }, family: "writing_documentation", type: "unknown", context: "Notion" },
    { obs: { application: "Chrome", url: "https://en.wikipedia.org/wiki/Rust_(programming_language)", title: "Rust - Wikipedia" }, family: "reading_research", type: "research", context: "Wikipedia" },
    { obs: { application: "Chrome", url: "https://expressjs.com/en/guide/routing.html", title: "Express routing" }, family: "reading_research", type: "documentation", context: "Express" },
    { obs: { application: "Chrome", url: "https://nodejs.org/docs/latest/api/fs.html", title: "File system | Node.js" }, family: "reading_research", type: "documentation", context: "Node.js" },
    { obs: { application: "Chrome", url: "https://doc.rust-lang.org/stable/book/ch01-00-getting-started.html", title: "Getting Started - The Rust Programming Language" }, family: "reading_research", type: "documentation", context: "Rust Book" },
    { obs: { application: "Chrome", url: "https://chatgpt.com/c/674a9e-session", title: "Architecture thread" }, family: "reading_research", type: "research", context: "ChatGPT" },
    { obs: { application: "Chrome", url: "https://youtu.be/dQw4w9WgXcQ", title: "Video" }, family: "media_consumption", type: "media", context: "Video" },
    { obs: { application: "vlc.exe", title: "systems-lecture.mp4 - VLC media player" }, family: "media_consumption", type: "media", context: "Local media" },
  ];

  for (const tc of checks) {
    const res = suggestFromCatalog(tc.obs);
    assert.equal(res.family, tc.family, `family mismatch for ${tc.obs.url ?? tc.obs.application}`);
    assert.equal(res.type, tc.type, `type mismatch for ${tc.obs.url ?? tc.obs.application}`);
    assert.equal(res.context, tc.context, `context mismatch for ${tc.obs.url ?? tc.obs.application}`);
  }
});
