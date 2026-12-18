// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { TimelineBlock, TimelineResponse } from "@repo/types";
import { TimelineView } from "./timeline-view";
import * as timelineClient from "../api/client";
import * as settingsClient from "@features/settings/api/client";
import * as tasksClient from "@features/tasks/api/client";
import * as liveTelemetryHook from "../hooks/use-live-telemetry";

function makeFixtureTimeline(overrides: Partial<TimelineResponse> = {}): TimelineResponse {
  const blkDev: TimelineBlock = {
    id: "blk-1",
    startTime: "2026-12-17T09:00:00.000Z",
    endTime: "2026-12-17T11:00:00.000Z",
    wallClockDurationMs: 120 * 60_000,
    observedActiveDurationMs: 120 * 60_000,
    pausedDurationMs: 0,
    track: "FOREGROUND",
    primaryApplication: "Code.exe",
    cleanTitle: "projection.ts — ProductiveHix",
    domain: null,
    sanitizedUrl: null,
    sourceChannel: "DESKTOP_AGENT",
    rawEventCount: 14,
    observationSetFingerprint: "fp-dev",
    isAfkBlock: false,
    activityType: "coding",
    modality: {
      primary: {
        value: "development",
        confidence: null,
        provenance: "CONTEXT_HEURISTIC",
        authority: "SYSTEM",
        evidence: [{ evidenceType: "SYSTEM_CATALOG", evidenceReference: "app.vscode", weight: 1 }],
      },
      secondary: [],
      context: {
        value: "ProductiveHix",
        provenance: "CONTEXT_HEURISTIC",
        authority: "SYSTEM",
      },
    },
    intentLink: null,
    attention: null,
    coverageGaps: [],
    pendingInterpretation: false,
    matchedSystemRuleId: "app.vscode",
    matchedSystemGroup: "Editors",
    secondaryAudio: [
      {
        application: "Chrome",
        domain: "youtube.com",
        title: "Lofi Hip Hop Radio",
        sanitizedUrl: "https://www.youtube.com/watch",
        durationMs: 30 * 60_000,
      },
    ],
  };

  const blkAfk: TimelineBlock = {
    id: "blk-afk",
    startTime: "2026-12-17T11:00:00.000Z",
    endTime: "2026-12-17T11:10:00.000Z",
    wallClockDurationMs: 10 * 60_000,
    observedActiveDurationMs: 0,
    pausedDurationMs: 10 * 60_000,
    track: "BREAK",
    primaryApplication: "System",
    cleanTitle: "Away from computer",
    domain: null,
    sanitizedUrl: null,
    sourceChannel: "SYSTEM_AFK",
    rawEventCount: 1,
    observationSetFingerprint: "fp-afk",
    isAfkBlock: true,
    activityType: "idle_away",
    modality: {
      primary: {
        value: "idle_away",
        confidence: null,
        provenance: "SENSOR_OBSERVED",
        authority: "SYSTEM",
      },
      secondary: [],
      context: null,
    },
    intentLink: null,
    attention: null,
    coverageGaps: [],
    pendingInterpretation: false,
  };

  const blkUnknown: TimelineBlock = {
    id: "blk-2",
    startTime: "2026-12-17T12:00:00.000Z",
    endTime: "2026-12-17T13:00:00.000Z",
    wallClockDurationMs: 60 * 60_000,
    observedActiveDurationMs: 60 * 60_000,
    pausedDurationMs: 0,
    track: "BROWSER",
    primaryApplication: "Chrome",
    cleanTitle: "Internal Tooling Console",
    domain: "intranet.internal",
    sanitizedUrl: "https://intranet.internal/dashboard",
    sourceChannel: "BROWSER_EXTENSION",
    rawEventCount: 4,
    observationSetFingerprint: "fp-unk",
    isAfkBlock: false,
    activityType: "unknown",
    modality: {
      primary: {
        value: "unknown",
        confidence: null,
        provenance: "CONTEXT_HEURISTIC",
        authority: "SYSTEM",
      },
      secondary: [],
      context: null,
    },
    intentLink: null,
    attention: null,
    coverageGaps: [],
    matchedSystemRuleId: "app.atlas",
    isAudible: true,
    pendingInterpretation: true,
  };

  const hourly = Array.from({ length: 24 }, (_, idx) => {
    const start = new Date(Date.UTC(2026, 11, 17, idx, 0, 0));
    const end = new Date(Date.UTC(2026, 11, 17, idx + 1, 0, 0));
    let activeMs = 0;
    let awayMs = 0;
    let noDataMs = 0;
    if (idx === 9 || idx === 10 || idx === 12) activeMs = 60 * 60_000;
    if (idx === 11) {
      awayMs = 10 * 60_000;
      noDataMs = 50 * 60_000;
    }
    return {
      hourStart: start.toISOString(),
      hourEnd: end.toISOString(),
      hourIndex: idx,
      label: `${String(idx).padStart(2, "0")}:00`,
      activeMs,
      awayMs,
      unavailableMs: 0,
      noDataMs,
    };
  });

  return {
    date: "2026-12-17",
    timezone: "UTC",
    lastSyncedAt: "2026-12-17T13:02:00.000Z",
    totalDurationMs: 180 * 60_000,
    summary: {
      totalTrackedMs: 190 * 60_000,
      focusedMs: 120 * 60_000,
      browserMs: 0,
      leisureMs: 0,
      breakMs: 10 * 60_000,
      communicationMs: 0,
      generalMs: 60 * 60_000,
      segmentsCount: 3,
      developmentMs: 120 * 60_000,
      unknownMs: 60 * 60_000,
      blocksCount: 3,
    },
    currentActivity: null,
    stale: false,
    segments: [],
    blocks: [blkDev, blkAfk, blkUnknown],
    window: {
      startTime: "2026-12-17T09:00:00.000Z",
      endTime: "2026-12-17T13:00:00.000Z",
      recordedStartTime: "2026-12-17T09:00:00.000Z",
      recordedEndTime: "2026-12-17T13:00:00.000Z",
      fullDayStart: "2026-12-17T00:00:00.000Z",
      fullDayEnd: "2026-12-18T00:00:00.000Z",
      observedHorizon: "2026-12-17T13:00:00.000Z",
      totalWindowMs: 240 * 60_000,
    },
    partition: {
      activeMs: 180 * 60_000,
      awayMs: 10 * 60_000,
      unavailableMs: 0,
      noDataMs: 50 * 60_000,
      totalWindowMs: 240 * 60_000,
    },
    hourly,
    gaps: [
      {
        id: "gap-1110",
        startTime: "2026-12-17T11:10:00.000Z",
        endTime: "2026-12-17T12:00:00.000Z",
        durationMs: 50 * 60_000,
        coverageState: "NO_DATA",
        reconciliationState: "UNEXPLAINED",
        explanation: null,
      },
    ],
    breakdown: {
      totalActiveMs: 180 * 60_000,
      categories: [
        {
          family: "development",
          label: "Development",
          durationMs: 120 * 60_000,
          shareOfActive: 120 / 180,
          blockCount: 1,
        },
        {
          family: "unknown",
          label: "Unclassified",
          durationMs: 60 * 60_000,
          shareOfActive: 60 / 180,
          blockCount: 1,
        },
      ],
      applications: [
        {
          key: "Code.exe||development",
          application: "Code.exe",
          domain: null,
          family: "development",
          durationMs: 120 * 60_000,
          shareOfActive: 120 / 180,
          blockCount: 1,
        },
        {
          key: "Chrome|intranet.internal|unknown",
          application: "Chrome",
          domain: "intranet.internal",
          family: "unknown",
          durationMs: 60 * 60_000,
          shareOfActive: 60 / 180,
          blockCount: 1,
        },
      ],
    },
    ...overrides,
  };
}

function renderTimeline() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <TimelineView />
    </QueryClientProvider>,
  );
}

describe("TimelineView Design Kit + Classification Kit v2", () => {
  beforeEach(() => {
    vi.spyOn(liveTelemetryHook, "useLiveTelemetry").mockReturnValue({
      connected: true,
      activeApp: "Code.exe",
      windowTitle: "projection.ts",
      activeDomain: null,
      activeTabTitle: null,
      isAfk: false,
      lastSyncTime: new Date("2026-12-17T13:02:00.000Z"),
      secondsAgo: 5,
      eventCount: 2,
      recentEvents: [],
    });

    vi.spyOn(tasksClient, "getTasks").mockResolvedValue([
      {
        id: "task-ship-v2",
        userId: "user-1",
        title: "Ship Timeline v2",
        description: null,
        status: "todo",
        priority: "high",
        plannedDurationMinutes: 90,
        plannedStart: null,
        actualDurationSeconds: 0,
        dueAt: null,
        completedAt: null,
        goalId: null,
        goalTitle: null,
        productiveDate: "2026-12-17",
        createdAt: "2026-12-17T08:00:00.000Z",
        updatedAt: "2026-12-17T08:00:00.000Z",
        hasActiveSession: false,
      },
    ]);

    vi.spyOn(settingsClient, "getActivityRules").mockResolvedValue({
      rules: [
        {
          id: "rule-1",
          userId: "user-1",
          name: "Intranet console is admin",
          priority: 20,
          isEnabled: true,
          applicationPattern: null,
          domainPattern: "^intranet\\.internal$",
          titlePattern: null,
          urlPattern: null,
          assignedModality: "administration",
          assignedActivityType: "administration",
          assignedContext: "Ops",
          defaultRelevance: null,
          createdAt: "2026-12-17T08:00:00.000Z",
          updatedAt: "2026-12-17T08:00:00.000Z",
        },
      ],
    });
    vi.spyOn(settingsClient, "getActivityOverrides").mockResolvedValue({ overrides: [] });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders proportional range bar, Activity table rows, friendly apps, Audio attribution, and 50 min gap", async () => {
    vi.spyOn(timelineClient, "getTimeline").mockResolvedValue(makeFixtureTimeline());
    renderTimeline();

    await waitFor(() => {
      expect(screen.getAllByText("Coding · ProductiveHix").length).toBeGreaterThanOrEqual(1);
    });

    expect(screen.getByText("Active 3h")).toBeTruthy();
    expect(screen.getAllByText("Away 10m").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("No data 50m").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("VS Code").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("No activity recorded").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Audio: youtube\.com/i)).toBeTruthy();
    expect(screen.getByText("Playing")).toBeTruthy();
    expect(screen.getAllByText("Internal Tooling Console").length).toBeGreaterThanOrEqual(1);
  });

  it("shows Updating banner on stale day and honest Empty state on empty days", async () => {
    const spy = vi
      .spyOn(timelineClient, "getTimeline")
      .mockResolvedValueOnce(makeFixtureTimeline({ stale: true }))
      .mockResolvedValueOnce(
        makeFixtureTimeline({
          blocks: [],
          gaps: [],
          totalDurationMs: 0,
          partition: { activeMs: 0, awayMs: 0, unavailableMs: 0, noDataMs: 0, totalWindowMs: 0 },
          breakdown: { totalActiveMs: 0, categories: [], applications: [] },
        }),
      );

    renderTimeline();
    await waitFor(() => {
      expect(screen.getByText(/Showing the last saved activity/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Previous day" }));
    await waitFor(() => {
      expect(spy).toHaveBeenCalledTimes(2);
      expect(screen.getByText("No activity recorded for this day")).toBeTruthy();
      expect(screen.getByRole("link", { name: "View devices" })).toBeTruthy();
    });
  });

  it("switches to Breakdown with Categories, Applications, and By hour grid, and cross-filters Activity", async () => {
    vi.spyOn(timelineClient, "getTimeline").mockResolvedValue(makeFixtureTimeline());
    renderTimeline();

    await waitFor(() => {
      expect(screen.getAllByText("Coding · ProductiveHix").length).toBeGreaterThanOrEqual(1);
    });

    fireEvent.click(screen.getByRole("tab", { name: "Breakdown" }));
    expect(screen.getByText("Categories")).toBeTruthy();
    expect(screen.getByText("Applications")).toBeTruthy();
    expect(screen.getByText("By hour")).toBeTruthy();
    expect(screen.getByText("09:00–10:00")).toBeTruthy();

    // Clicking an hour bucket jumps back to Activity filtered to that hour
    fireEvent.click(screen.getByText("12:00–13:00").closest("button")!);
    expect(screen.getAllByText("Internal Tooling Console").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText("Coding · ProductiveHix")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(screen.getAllByText("Coding · ProductiveHix").length).toBeGreaterThanOrEqual(1);
  });

  it("opens Activity details drawer with disambiguated metrics, task linking, atomic correction, and Escape focus restore", async () => {
    vi.spyOn(timelineClient, "getTimeline").mockResolvedValue(makeFixtureTimeline());
    const linkSpy = vi.spyOn(timelineClient, "linkBlockToTask").mockResolvedValue({
      taskLink: { id: "lnk-1" },
      taskTitle: "Ship Timeline v2",
    });
    const atomicSpy = vi.spyOn(timelineClient, "createAtomicOverrideCorrection").mockResolvedValue({
      overrides: [{ id: "ov-1" }],
    });

    renderTimeline();
    await waitFor(() => {
      expect(screen.getAllByText("Coding · ProductiveHix").length).toBeGreaterThanOrEqual(1);
    });

    const triggerBtn = screen.getAllByText("Coding · ProductiveHix")[0]!.closest("button")!;
    triggerBtn.focus();
    fireEvent.click(triggerBtn);

    expect(screen.getByRole("dialog", { name: "Activity details" })).toBeTruthy();
    expect(screen.getByText("Elapsed")).toBeTruthy();
    expect(screen.getByText("Observed active")).toBeTruthy();
    expect(screen.getByText("Unobserved within interval")).toBeTruthy();
    expect(screen.getByText("app.vscode")).toBeTruthy();

    // Expand inline task picker and link task
    fireEvent.click(screen.getByRole("button", { name: "Link a task" }));
    fireEvent.click(screen.getByText("Ship Timeline v2").closest("button")!);
    await waitFor(() => {
      expect(linkSpy).toHaveBeenCalledWith(
        expect.objectContaining({ taskId: "task-ship-v2", targetApplication: "Code.exe" }),
      );
    });

    // Open Correct this interval view & save correction
    fireEvent.click(screen.getByRole("button", { name: "Correct this interval" }));
    expect(screen.getByText("Only this interval changes")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Activity type"), { target: { value: "debugging" } });
    fireEvent.click(screen.getByRole("button", { name: "Save correction" }));

    await waitFor(() => {
      expect(atomicSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          targetApplication: "Code.exe",
          assignedModality: "development",
          assignedActivityType: "debugging",
        }),
      );
    });

    fireEvent.click(triggerBtn);
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(triggerBtn);
  });

  it("opens Recording gap drawer and persists note", async () => {
    vi.spyOn(timelineClient, "getTimeline").mockResolvedValue(makeFixtureTimeline());
    const gapSpy = vi.spyOn(timelineClient, "explainTimelineGap").mockResolvedValue({
      gap: { id: "g-1" },
      explanation: { id: "e-1" },
    });

    renderTimeline();
    await waitFor(() => {
      expect(screen.getAllByText("No activity recorded").length).toBeGreaterThanOrEqual(1);
    });

    fireEvent.click(screen.getAllByText("No activity recorded")[0]!.closest("button")!);
    expect(screen.getByRole("dialog", { name: "Recording gap" })).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "MEETING" } });
    fireEvent.change(screen.getByLabelText("Note (optional)"), {
      target: { value: "Whiteboard review" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save note" }));

    await waitFor(() => {
      expect(gapSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          reasonCode: "MEETING",
          note: "Whiteboard review",
        }),
      );
    });
  });

  it("supports Rules table, Categories + interactive Rule Tester + Built-in Catalog exceptions, and New rule modal preview", async () => {
    vi.spyOn(timelineClient, "getTimeline").mockResolvedValue(makeFixtureTimeline());
    vi.spyOn(timelineClient, "getSystemCatalog").mockResolvedValue({
      version: "0.3.0",
      totalCount: 440,
      entries: [
        {
          id: "host.chess.com.board",
          order: 20,
          field: "host",
          value: "chess.com",
          path: "^/game/",
          title: null,
          family: "gaming",
          group: "Board",
          type: "gaming",
          context: "Chess",
          disabled: false,
        },
        {
          id: "host.tanstack.com.react-query",
          order: 15,
          field: "host",
          value: "tanstack.com",
          path: "^/query/.*/docs/framework/react/",
          title: null,
          family: "reading_research",
          group: "Documentation",
          type: "documentation",
          context: "React Query",
          disabled: false,
        },
      ],
      taxonomy: [],
      permittedTypesByFamily: {},
    });
    const exSpy = vi
      .spyOn(timelineClient, "updateCatalogRuleException")
      .mockResolvedValue({ systemRuleId: "host.chess.com.board", disabled: true });
    const previewSpy = vi.spyOn(timelineClient, "previewActivityRule").mockResolvedValue({
      matchedCount: 3,
      changedCount: 2,
      samples: [],
    });
    const createSpy = vi.spyOn(settingsClient, "createActivityRule").mockResolvedValue({
      rule: {
        id: "r-new",
        userId: "user-1",
        name: "My New Rule",
        priority: 30,
        isEnabled: true,
        applicationPattern: null,
        domainPattern: "^poki\\.com$",
        titlePattern: null,
        urlPattern: null,
        assignedModality: "gaming",
        assignedContext: null,
        defaultRelevance: null,
        createdAt: "2026-12-17T08:00:00.000Z",
        updatedAt: "2026-12-17T08:00:00.000Z",
      },
    });

    renderTimeline();
    fireEvent.click(screen.getByRole("tab", { name: "Rules" }));

    await waitFor(() => {
      expect(screen.getByText("Intranet console is admin")).toBeTruthy();
    });
    expect(screen.getByText("Start from an example")).toBeTruthy();

    // Open Categories & built-in catalog subview with interactive Rule Tester
    fireEvent.click(screen.getByRole("button", { name: /Categories & built-in catalog/i }));
    await waitFor(() => {
      expect(screen.getByText("Which rule would apply?")).toBeTruthy();
      expect(screen.getByText("Selected rule · host.tanstack.com.react-query")).toBeTruthy();
    });

    // Expand catalog row and disable it
    fireEvent.click(screen.getByText("chess.com").closest("button")!);
    fireEvent.click(screen.getByRole("button", { name: "Disable" }));
    await waitFor(() => {
      expect(exSpy).toHaveBeenCalledWith("host.chess.com.board", true);
    });

    // Open + New rule modal from top header
    fireEvent.click(screen.getByRole("button", { name: /New rule/i }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "My New Rule" } });
    fireEvent.change(screen.getByLabelText("Condition 1 value"), { target: { value: "poki.com" } });

    await waitFor(
      () => {
        expect(previewSpy).toHaveBeenCalled();
      },
      { timeout: 2000 },
    );

    fireEvent.click(screen.getByRole("button", { name: "Save rule" }));
    await waitFor(() => {
      expect(createSpy).toHaveBeenCalled();
    });
  });
});
