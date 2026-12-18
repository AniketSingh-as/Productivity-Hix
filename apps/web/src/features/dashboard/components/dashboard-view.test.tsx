// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type {
  ActivitySummary,
  DayPlanResponse,
  LearningAssessment,
  Task,
  UserPreferences,
  WorkSession,
} from "@repo/types";
import { resolveProductiveDay } from "@repo/types";
import * as tasksClient from "@features/tasks/api/client";
import * as plansClient from "@features/today/api/client";
import * as sessionsClient from "@features/sessions/api/client";
import * as settingsClient from "@features/settings/api/client";
import * as dashboardClient from "../api/client";
import type { RecentActivityProjection } from "../types";
import { DashboardView } from "./dashboard-view";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const TODAY = resolveProductiveDay(new Date(), { boundary: "00:00", timezone: "UTC" });

function makePreferences(overrides: Partial<UserPreferences> = {}): UserPreferences {
  return {
    id: "pref-1",
    userId: "user-1",
    revision: 1,
    timezone: "UTC",
    dayBoundary: "00:00",
    quietHoursEnabled: false,
    quietHoursStart: "22:00",
    quietHoursEnd: "08:00",
    suppressCheckInsDuringFocus: true,
    createdAt: "2026-12-17T08:00:00.000Z",
    updatedAt: "2026-12-17T08:00:00.000Z",
    ...overrides,
  };
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: overrides.id ?? "t-1",
    userId: "user-1",
    title: overrides.title ?? "Review the Timeline pull request",
    description: null,
    status: overrides.status ?? "todo",
    priority: overrides.priority ?? "medium",
    plannedDurationMinutes:
      "plannedDurationMinutes" in overrides ? overrides.plannedDurationMinutes ?? null : 40,
    plannedStart: overrides.plannedStart ?? null,
    actualDurationSeconds: 0,
    dueAt: overrides.dueAt ?? null,
    completedAt: overrides.completedAt ?? null,
    goalId: overrides.goalId ?? null,
    goalTitle: overrides.goalTitle ?? null,
    productiveDate: "productiveDate" in overrides ? overrides.productiveDate ?? null : TODAY,
    createdAt: overrides.createdAt ?? `${TODAY}T08:00:00.000Z`,
    updatedAt: overrides.updatedAt ?? `${TODAY}T08:00:00.000Z`,
    hasActiveSession: false,
    ...overrides,
  };
}

function makePlan(overrides: Partial<DayPlanResponse> = {}): DayPlanResponse {
  return {
    date: TODAY,
    hasPlan: true,
    plan: null,
    goals: [
      {
        id: "g-1",
        planId: "plan-1",
        userId: "user-1",
        title: "ProductiveHix",
        order: 0,
        outcome: null,
        tasks: [],
        createdAt: `${TODAY}T08:00:00.000Z`,
        updatedAt: `${TODAY}T08:00:00.000Z`,
      },
    ],
    independentTasks: [],
    ...overrides,
  };
}

function makeRecent(overrides: Partial<RecentActivityProjection> = {}): RecentActivityProjection {
  return {
    items: [
      {
        id: "act-1",
        source: "desktop",
        application: "VS Code",
        domain: null,
        category: "Work",
        contextLabel: "Timeline tests",
        title: "Timeline tests",
        startedAt: `${TODAY}T16:20:00.000Z`,
        endedAt: `${TODAY}T16:24:00.000Z`,
        durationSeconds: 240,
      },
    ],
    lastConfirmedAt: `${TODAY}T16:24:00.000Z`,
    desktopLastActiveAt: `${TODAY}T16:24:00.000Z`,
    browserLastSeenAt: `${TODAY}T16:20:00.000Z`,
    desktopDeviceCount: 1,
    browserInstallationCount: 1,
    ...overrides,
  };
}

function makeSummary(activeTimeSeconds = 7800): ActivitySummary {
  return {
    activeTime: activeTimeSeconds,
    idleTime: 0,
    codingTime: activeTimeSeconds,
    browserTime: 0,
    applicationTime: activeTimeSeconds,
    sessions: 4,
  };
}

function renderHome() {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <DashboardView />
      </QueryClientProvider>,
    ),
  };
}

describe("DashboardView (Home)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(settingsClient, "getUserPreferences").mockResolvedValue(makePreferences());
    vi.spyOn(sessionsClient, "getActiveSession").mockResolvedValue(null);
    vi.spyOn(tasksClient, "getTasks").mockResolvedValue([]);
    vi.spyOn(plansClient, "getTodayPlan").mockResolvedValue(makePlan({ goals: [] }));
    vi.spyOn(dashboardClient, "getActivitySummary").mockResolvedValue(makeSummary(0));
    vi.spyOn(dashboardClient, "getRecentActivity").mockResolvedValue(
      makeRecent({
        items: [],
        lastConfirmedAt: null,
        desktopLastActiveAt: null,
        browserLastSeenAt: null,
        desktopDeviceCount: 0,
        browserInstallationCount: 0,
      }),
    );
    vi.spyOn(dashboardClient, "getLearningAssessments").mockResolvedValue([]);
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it("renders leading task, explicit estimate coverage (excluding missing), old vs today completions, exact deep links, and individual due question count", async () => {
    const tLead = makeTask({
      id: "task-lead",
      title: "Review the Timeline pull request",
      status: "in_progress",
      priority: "medium",
      plannedDurationMinutes: 40,
      goalId: "g-1",
      goalTitle: "ProductiveHix",
    });
    const t2 = makeTask({
      id: "task-2",
      title: "Practice two greedy problems",
      priority: "high",
      plannedDurationMinutes: 45,
      goalId: "g-1",
    });
    const t3 = makeTask({
      id: "task-3",
      title: "Revise operating system notes",
      priority: "low",
      plannedDurationMinutes: null,
    });
    const tTomorrowOnly = makeTask({
      id: "task-tomorrow",
      title: "Tomorrow deep dive",
      priority: "high",
      productiveDate: "2099-01-01",
      plannedDurationMinutes: 90,
    });
    const tOldDone = makeTask({
      id: "task-old-done",
      title: "Yesterday chore",
      status: "done",
      productiveDate: "2020-01-01",
      completedAt: "2020-01-01T15:00:00.000Z",
    });
    const tDoneToday = makeTask({
      id: "task-done-today",
      title: "Fixed morning bug",
      status: "done",
      productiveDate: TODAY,
      completedAt: `${TODAY}T09:30:00.000Z`,
    });

    const assessments: LearningAssessment[] = [
      {
        id: "assess-1",
        userId: "user-1",
        topic: "React Query",
        scheduledAt: `${TODAY}T07:00:00.000Z`,
        completedAt: null,
        score: null,
        questions: [
          {
            id: "q-1",
            assessmentId: "assess-1",
            prompt: "Q1",
            answer: null,
            expectedAnswer: "A1",
            score: null,
          },
          {
            id: "q-2",
            assessmentId: "assess-1",
            prompt: "Q2",
            answer: null,
            expectedAnswer: "A2",
            score: null,
          },
          {
            id: "q-3",
            assessmentId: "assess-1",
            prompt: "Q3",
            answer: null,
            expectedAnswer: "A3",
            score: null,
          },
        ],
      },
    ];

    vi.spyOn(tasksClient, "getTasks").mockResolvedValue([
      t2,
      tLead,
      t3,
      tTomorrowOnly,
      tOldDone,
      tDoneToday,
    ]);
    vi.spyOn(plansClient, "getTodayPlan").mockResolvedValue(
      makePlan({
        goals: [
          {
            id: "g-1",
            planId: "plan-1",
            userId: "user-1",
            title: "ProductiveHix",
            order: 0,
            outcome: null,
            tasks: [t2, tLead],
            createdAt: `${TODAY}T08:00:00.000Z`,
            updatedAt: `${TODAY}T08:00:00.000Z`,
          },
        ],
      }),
    );
    vi.spyOn(dashboardClient, "getActivitySummary").mockResolvedValue(makeSummary(7800));
    vi.spyOn(dashboardClient, "getRecentActivity").mockResolvedValue(makeRecent());
    vi.spyOn(dashboardClient, "getLearningAssessments").mockResolvedValue(assessments);

    renderHome();

    expect(
      await screen.findByRole("heading", { name: "Review the Timeline pull request" }),
    ).toBeDefined();
    expect(screen.queryByText("Tomorrow deep dive")).toBeNull();
    expect(screen.getByTestId("home-open-estimates-total").textContent).toBe("1h 25m");
    expect(screen.getByText("2 of 3 estimated")).toBeDefined();
    expect(screen.getByText("1 task completed today")).toBeDefined();
    expect(screen.getByText("3 review questions due")).toBeDefined();

    const openTaskLink = screen.getByRole("link", { name: "Open task" });
    expect(openTaskLink.getAttribute("href")).toBe("/tasks?taskId=task-lead");
    const focusOptionsLink = screen.getByRole("link", { name: "Focus options" });
    expect(focusOptionsLink.getAttribute("href")).toBe("/sessions?taskId=task-lead");
  });

  it("renders paused independent session ahead of planned tasks and supports resume", async () => {
    const pausedSession: WorkSession = {
      id: "sess-ind-1",
      userId: "user-1",
      taskId: null,
      startedAt: "2026-12-17T10:00:00.000Z",
      endedAt: null,
      lastResumedAt: null,
      durationSeconds: 756,
      isPaused: true,
      targetDurationMinutes: 25,
      source: "manual",
      notes: "Deep system architecture review",
    };

    vi.spyOn(sessionsClient, "getActiveSession").mockResolvedValue(pausedSession);
    vi.spyOn(tasksClient, "getTasks").mockResolvedValue([makeTask({ id: "t-1", title: "Task A" })]);
    const resumeSpy = vi
      .spyOn(sessionsClient, "resumeSession")
      .mockResolvedValue({ ...pausedSession, isPaused: false, lastResumedAt: new Date().toISOString() });

    renderHome();

    expect(await screen.findByText("Session paused")).toBeDefined();
    expect(screen.getByRole("heading", { name: "Deep system architecture review" })).toBeDefined();
    expect(screen.getByTestId("home-session-elapsed").textContent).toBe("12:36");

    const openSessionLink = screen.getByRole("link", { name: "Open session" });
    expect(openSessionLink.getAttribute("href")).toBe("/sessions?sessionId=sess-ind-1");

    fireEvent.click(screen.getByRole("button", { name: "Resume session" }));
    await waitFor(() => {
      expect(resumeSpy).toHaveBeenCalledWith("sess-ind-1");
    });
  });

  it("renders Can't check your session and Retry when active-session check fails while keeping planned tasks openable", async () => {
    const activeSpy = vi
      .spyOn(sessionsClient, "getActiveSession")
      .mockRejectedValueOnce(new Error("Network offline"))
      .mockResolvedValueOnce(null);
    vi.spyOn(tasksClient, "getTasks").mockResolvedValue([
      makeTask({ id: "t-1", title: "Primary work" }),
      makeTask({ id: "t-2", title: "Queued work" }),
    ]);

    renderHome();

    expect(await screen.findByText(/Can’t check your session|Can't check your session/)).toBeDefined();
    expect(screen.queryByRole("link", { name: "Focus options" })).toBeNull();
    expect(await screen.findByRole("link", { name: "Queued work" })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(activeSpy).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByRole("link", { name: "Focus options" })).toBeDefined();
  });

  it("shows honest unknown (—) when estimates are missing and never subtracts computer activity", async () => {
    vi.spyOn(tasksClient, "getTasks").mockResolvedValue([
      makeTask({ id: "t-no-est", title: "Unestimated task", plannedDurationMinutes: null }),
    ]);
    vi.spyOn(dashboardClient, "getActivitySummary").mockResolvedValue(makeSummary(5400));

    renderHome();

    expect(await screen.findByRole("heading", { name: "Unestimated task" })).toBeDefined();
    expect(screen.getByTestId("home-open-estimates-total").textContent).toBe("—");
    expect(screen.getByText("0 of 1 estimated")).toBeDefined();
    expect(screen.getByTestId("home-observed-activity-total").textContent).toBe("1h 30m");
  });

  it("distinguishes returning empty plan with live observations from genuine first use", async () => {
    vi.spyOn(dashboardClient, "getRecentActivity").mockResolvedValue(makeRecent());
    vi.spyOn(dashboardClient, "getActivitySummary").mockResolvedValue(makeSummary(7800));

    renderHome();

    expect(await screen.findByRole("heading", { name: "What would you like to do next?" })).toBeDefined();
    expect(screen.getByText("VS Code")).toBeDefined();
    expect(screen.getByText("Your plan can stay empty while you work.")).toBeDefined();
  });

  it("renders genuine first use only when tasks, devices, and observations are genuinely empty", async () => {
    renderHome();

    expect(await screen.findByRole("heading", { name: "Start with one task" })).toBeDefined();
    expect(screen.getByText("Choose how you use ProductiveHix")).toBeDefined();
  });

  it("keeps activity unavailable truthful instead of displaying 0m", async () => {
    vi.spyOn(tasksClient, "getTasks").mockResolvedValue([
      makeTask({ id: "t-1", title: "Draft memo", plannedDurationMinutes: 30 }),
    ]);
    vi.spyOn(dashboardClient, "getActivitySummary").mockRejectedValue(new Error("503"));
    vi.spyOn(dashboardClient, "getRecentActivity").mockRejectedValue(new Error("503"));

    renderHome();

    expect(await screen.findByText("Recent activity unavailable.")).toBeDefined();
    expect(screen.getByText("Unavailable")).toBeDefined();
  });

  it("inline capture creates task with productiveDate only, preserves draft on error, clears on Escape, and retains input across activity updates", async () => {
    vi.spyOn(tasksClient, "getTasks").mockResolvedValue([
      makeTask({ id: "t-1", title: "Lead task" }),
    ]);
    const createSpy = vi
      .spyOn(tasksClient, "createTask")
      .mockRejectedValueOnce(new Error("Temporary save error"))
      .mockResolvedValueOnce(makeTask({ id: "t-new", title: "Follow up PR" }));

    renderHome();

    const input = (await screen.findByLabelText("Add a task")) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Follow up PR" } });
    fireEvent.submit(input.closest("form")!);

    expect(await screen.findByText("Temporary save error")).toBeDefined();
    expect(input.value).toBe("Follow up PR");

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(2);
    });
    expect(createSpy).toHaveBeenNthCalledWith(2, {
      title: "Follow up PR",
      productiveDate: TODAY,
    });
    await waitFor(() => {
      expect(input.value).toBe("");
    });

    fireEvent.change(input, { target: { value: "Discard draft" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(input.value).toBe("");
  });

  it("rejects stale plan goals whose date differs from today and uses Kolkata 04:00 boundary date/bounds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    // 2026-12-18 01:30 Asia/Kolkata == 2026-12-17T20:00:00.000Z -> productive day 2026-12-17
    vi.setSystemTime(new Date("2026-12-17T20:00:00.000Z"));

    vi.spyOn(settingsClient, "getUserPreferences").mockResolvedValue(
      makePreferences({ timezone: "Asia/Kolkata", dayBoundary: "04:00" }),
    );
    const summarySpy = vi
      .spyOn(dashboardClient, "getActivitySummary")
      .mockResolvedValue(makeSummary(1800));

    vi.spyOn(plansClient, "getTodayPlan").mockResolvedValue(
      makePlan({
        date: "2026-12-16",
        goals: [
          {
            id: "g-stale",
            planId: "stale-plan",
            userId: "user-1",
            title: "Stale Goal",
            order: 0,
            outcome: null,
            tasks: [],
            createdAt: "2026-12-16T08:00:00.000Z",
            updatedAt: "2026-12-16T08:00:00.000Z",
          },
        ],
      }),
    );
    vi.spyOn(tasksClient, "getTasks").mockResolvedValue([
      makeTask({
        id: "t-kol",
        title: "Late night work",
        productiveDate: "2026-12-17",
        goalId: "g-stale",
        goalTitle: "Stale Goal",
      }),
    ]);

    renderHome();

    expect(await screen.findByText("Thursday, 17 December")).toBeDefined();
    expect(screen.getByRole("heading", { name: "Late night work" })).toBeDefined();
    expect(summarySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        date: "2026-12-17",
        timezone: "Asia/Kolkata",
        boundary: "04:00",
        from: "2026-12-16T22:30:00.000Z",
        to: "2026-12-17T22:30:00.000Z",
      }),
    );
  });
});
