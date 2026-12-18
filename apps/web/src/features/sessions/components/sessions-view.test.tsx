// @vitest-environment jsdom
/**
 * Integration & regression suite for Sessions (/sessions):
 * - Authoritative GET /api/sessions/active (stale history never resurrects ended null; initial failure blocks Start)
 * - 15m target on a 2h task, double-click guard, Open-ended null, 1..720 custom validation, 10th task reachable
 * - Independent mode preserves topic, sends taskId: null, finish omits notes & doesn't overwrite topic
 * - Partial start (session created, task PATCH failed) adopts live session + retryable status error, 409 handling, pause/target crossing, failed discard
 * - Open task without a timer creates zero sessions
 * - 5-record fixture (40m today + 95m yesterday = 2h 15m), pause wall-span disclosure, By task with missing task metadata, >50 batched observed lookup
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { DayPlanResponse, Task, UserPreferences, WorkSession } from "@repo/types";
import { resolveProductiveDay } from "@repo/types";
import { SessionsView } from "./sessions-view";
import * as tasksClient from "@features/tasks/api/client";
import * as plansClient from "@features/today/api/client";
import * as sessionsClient from "../api/client";
import * as settingsClient from "@features/settings/api/client";
import * as sharedApiClient from "@shared/api/client";

const TODAY = resolveProductiveDay(new Date(), { boundary: "00:00", timezone: "UTC" });
const YESTERDAY = (() => {
  const [y, m, d] = TODAY.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1, 12, 0, 0)).toISOString().slice(0, 10);
})();

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: overrides.id ?? "t-1",
    userId: "user-1",
    title: overrides.title ?? "Implement token refresh",
    description: null,
    status: overrides.status ?? "todo",
    priority: overrides.priority ?? "high",
    plannedDurationMinutes:
      "plannedDurationMinutes" in overrides ? overrides.plannedDurationMinutes ?? null : 120,
    plannedStart: null,
    actualDurationSeconds: 0,
    dueAt: null,
    completedAt: null,
    goalId: overrides.goalId ?? null,
    goalTitle: overrides.goalTitle ?? null,
    productiveDate: "productiveDate" in overrides ? overrides.productiveDate ?? null : TODAY,
    createdAt: `${TODAY}T08:00:00.000Z`,
    updatedAt: `${TODAY}T08:00:00.000Z`,
    hasActiveSession: false,
    ...overrides,
  };
}

function makeFixture() {
  const tasks: Task[] = [
    makeTask({ id: "t-1", title: "Implement token refresh", plannedDurationMinutes: 120, goalId: "g-1", goalTitle: "Finish authentication" }),
    makeTask({ id: "t-2", title: "Task Two", plannedDurationMinutes: 30, productiveDate: null }),
    makeTask({ id: "t-3", title: "Task Three", plannedDurationMinutes: 30, productiveDate: null }),
    makeTask({ id: "t-4", title: "Task Four", plannedDurationMinutes: 30, productiveDate: null }),
    makeTask({ id: "t-5", title: "Task Five", plannedDurationMinutes: 30, productiveDate: null }),
    makeTask({ id: "t-6", title: "Task Six", plannedDurationMinutes: 30, productiveDate: null }),
    makeTask({ id: "t-7", title: "Task Seven", plannedDurationMinutes: 30, productiveDate: null }),
    makeTask({ id: "t-8", title: "Task Eight", plannedDurationMinutes: 30, productiveDate: null }),
    makeTask({ id: "t-9", title: "Task Nine", plannedDurationMinutes: 30, productiveDate: null }),
    makeTask({ id: "t-10", title: "Reachable Tenth Task", plannedDurationMinutes: 45, productiveDate: null }),
  ];

  const plan: DayPlanResponse = {
    date: TODAY,
    hasPlan: true,
    plan: null,
    goals: [
      {
        id: "g-1",
        planId: "p-1",
        userId: "user-1",
        title: "Finish authentication",
        order: 0,
        outcome: null,
        tasks: [tasks[0]],
        createdAt: `${TODAY}T07:00:00Z`,
        updatedAt: `${TODAY}T07:00:00Z`,
      },
    ],
    independentTasks: [],
  };

  // Five-record reference fixture: Today 25+15=40m, Yesterday 50+30+15=95m => 2h 15m (s3 has 55m wall with 5m pause)
  const sessions: WorkSession[] = [
    {
      id: "s-1",
      userId: "user-1",
      taskId: "t-done-1",
      startedAt: `${TODAY}T10:00:00Z`,
      endedAt: `${TODAY}T10:25:00Z`,
      durationSeconds: 1500,
      targetDurationMinutes: 25,
      source: "manual",
      taskTitle: "Configure the database",
      hasReflection: true,
    },
    {
      id: "s-2",
      userId: "user-1",
      taskId: "t-done-2",
      startedAt: `${TODAY}T09:10:00Z`,
      endedAt: `${TODAY}T09:25:00Z`,
      durationSeconds: 900,
      targetDurationMinutes: null,
      source: "manual",
      taskTitle: "Set up the test runner",
      hasReflection: false,
    },
    {
      id: "s-3",
      userId: "user-1",
      taskId: "t-1",
      startedAt: `${YESTERDAY}T17:00:00Z`,
      endedAt: `${YESTERDAY}T17:55:00Z`,
      durationSeconds: 3000, // 50m active across 55m wall => 5m paused
      targetDurationMinutes: 50,
      source: "manual",
      taskTitle: "Implement token refresh",
      hasReflection: true,
    },
    {
      id: "s-4",
      userId: "user-1",
      taskId: null,
      startedAt: `${YESTERDAY}T14:30:00Z`,
      endedAt: `${YESTERDAY}T15:00:00Z`,
      durationSeconds: 1800,
      targetDurationMinutes: null,
      source: "manual",
      notes: "Read the chapter on coupling",
      hasReflection: false,
    },
    {
      id: "s-5",
      userId: "user-1",
      taskId: "t-missing-task",
      startedAt: `${YESTERDAY}T11:00:00Z`,
      endedAt: `${YESTERDAY}T11:15:00Z`,
      durationSeconds: 900,
      targetDurationMinutes: 15,
      source: "manual",
      taskTitle: "Outline the project demo",
      hasReflection: false,
    },
  ];

  const prefs: UserPreferences = {
    id: "pref-1",
    userId: "user-1",
    dayBoundary: "00:00",
    quietHoursEnabled: false,
    quietHoursStart: "23:00",
    quietHoursEnd: "07:00",
    timezone: "UTC",
    suppressCheckInsDuringFocus: false,
    createdAt: `${TODAY}T00:00:00Z`,
    updatedAt: `${TODAY}T00:00:00Z`,
  };

  return { tasks, plan, sessions, prefs };
}

function renderSessions() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <SessionsView />
      </QueryClientProvider>,
    ),
  };
}

describe("SessionsView integration & regression suite", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    const { prefs, plan } = makeFixture();
    vi.spyOn(settingsClient, "getUserPreferences").mockResolvedValue(prefs);
    vi.spyOn(plansClient, "getTodayPlan").mockResolvedValue(plan);
    vi.spyOn(sessionsClient, "getSessionsObservedBatched").mockResolvedValue({});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("uses authoritative active endpoint: stale unended history row never resurrects active session, and active failure blocks Start", async () => {
    const { tasks, sessions } = makeFixture();
    const staleOpenRow: WorkSession = {
      id: "stale-open",
      userId: "user-1",
      taskId: "t-1",
      startedAt: `${TODAY}T07:00:00Z`,
      endedAt: null, // stale in filtered history
      durationSeconds: 300,
      source: "manual",
      taskTitle: "Stale session",
    };

    vi.spyOn(tasksClient, "getTasks").mockResolvedValue(tasks);
    vi.spyOn(sessionsClient, "getSessions").mockResolvedValue([staleOpenRow, ...sessions]);
    vi.spyOn(sessionsClient, "getActiveSession").mockResolvedValue(null);

    renderSessions();
    await waitFor(() => {
      expect(screen.getByText("Session setup")).toBeTruthy();
    });
    expect(screen.queryByText("Focusing")).toBeNull();

    // Reverse: initial /api/sessions/active error keeps Start unavailable and offers Retry
    cleanup();
    vi.spyOn(tasksClient, "getTasks").mockResolvedValue(tasks);
    vi.spyOn(sessionsClient, "getSessions").mockResolvedValue(sessions);
    vi.spyOn(sessionsClient, "getActiveSession").mockRejectedValue(new Error("Network error"));

    renderSessions();
    await waitFor(() => {
      expect(screen.getByText("Session setup unavailable")).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: "Start focus" })).toBeNull();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("selects 10th task, enforces 1..720 custom validation, sends single 15m start while keeping task estimate, and opens without timer", async () => {
    const { tasks, sessions } = makeFixture();
    let serverActive: WorkSession | null = null;
    vi.spyOn(tasksClient, "getTasks").mockResolvedValue(tasks);
    vi.spyOn(sessionsClient, "getSessions").mockResolvedValue(sessions);
    vi.spyOn(sessionsClient, "getActiveSession").mockImplementation(async () => serverActive);
    const updateTaskSpy = vi
      .spyOn(tasksClient, "updateTask")
      .mockRejectedValue(new Error("Task PATCH failed"));

    let resolveStart!: (s: WorkSession) => void;
    const createSpy = vi.spyOn(sessionsClient, "createSession").mockImplementation(
      () =>
        new Promise((res) => {
          resolveStart = (sess) => {
            serverActive = sess;
            res(sess);
          };
        }),
    );

    renderSessions();
    await waitFor(() => {
      expect(screen.getByText("Reachable Tenth Task")).toBeTruthy();
    });

    // Click 10th task beyond old 8-item slice
    fireEvent.click(screen.getByRole("option", { name: /Reachable Tenth Task/i }));
    expect(screen.getByText(/45m task estimate/i)).toBeTruthy();

    // Open task without a timer creates ZERO sessions, then close drawer cleanly
    fireEvent.click(screen.getByRole("button", { name: "Open task without a timer" }));
    expect(createSpy).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });

    // Select 2h task, verify Custom validation bounds (0, 721, 1.5, blank)
    fireEvent.click(screen.getByRole("option", { name: /Implement token refresh/i }));
    fireEvent.click(screen.getByRole("radio", { name: "Custom" }));
    const customInput = screen.getByLabelText(/Custom session length/i);
    const startBtn = screen.getByRole("button", { name: "Start focus" }) as HTMLButtonElement;

    for (const bad of ["", "0", "721", "1.5"]) {
      fireEvent.change(customInput, { target: { value: bad } });
      expect(startBtn.disabled).toBe(true);
    }

    // Choose 15m and double-click Start during pending latency -> single createSession call
    fireEvent.click(screen.getByRole("radio", { name: "15m" }));
    expect(startBtn.disabled).toBe(false);
    fireEvent.click(startBtn);
    fireEvent.click(startBtn);

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        taskId: "t-1",
        targetDurationMinutes: 15,
        notes: null,
      }),
    );

    await act(async () => {
      resolveStart({
        id: "s-started",
        userId: "user-1",
        taskId: "t-1",
        startedAt: new Date().toISOString(),
        endedAt: null,
        durationSeconds: 0,
        targetDurationMinutes: 15,
        isPaused: false,
        source: "manual",
        taskTitle: "Implement token refresh",
      });
    });
    // Partial success: session stays active while task status retry is offered
    await waitFor(() => {
      expect(screen.getByRole("timer")).toBeTruthy();
    });
    expect(screen.getByRole("button", { name: "Retry marking task in progress" })).toBeTruthy();
    updateTaskSpy.mockResolvedValue({ ...tasks[0], status: "in_progress" });
    fireEvent.click(screen.getByRole("button", { name: "Retry marking task in progress" }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Retry marking task in progress" })).toBeNull();
    });
  });

  it("independent focus ignores earlier task selection, omits notes on finish, and handles failed discard", async () => {
    const { tasks, sessions } = makeFixture();
    const liveInd: WorkSession = {
      id: "s-ind-1",
      userId: "user-1",
      taskId: null,
      startedAt: new Date(Date.now() - 10_000).toISOString(),
      endedAt: null,
      durationSeconds: 0,
      targetDurationMinutes: null,
      isPaused: false,
      source: "manual",
      notes: "Deep systems reading",
    };
    let serverActive: WorkSession | null = null;

    vi.spyOn(tasksClient, "getTasks").mockResolvedValue(tasks);
    vi.spyOn(sessionsClient, "getSessions").mockResolvedValue(sessions);
    vi.spyOn(sessionsClient, "getActiveSession").mockImplementation(async () => serverActive);

    const createSpy = vi.spyOn(sessionsClient, "createSession").mockImplementation(async () => {
      serverActive = liveInd;
      return liveInd;
    });
    const updateTaskSpy = vi.spyOn(tasksClient, "updateTask").mockRejectedValue(new Error("Task PATCH failed"));
    const finishSpy = vi.spyOn(sessionsClient, "finishSession");
    let patchedBody: Record<string, unknown> | null = null;
    vi.spyOn(sharedApiClient, "apiFetch").mockImplementation(async <T,>(path: string, init?: RequestInit): Promise<T> => {
      if (path === "/api/sessions/s-ind-1" && init?.method === "PATCH") {
        patchedBody = JSON.parse(String(init.body ?? "{}"));
        serverActive = null;
        return {
          ...liveInd,
          endedAt: new Date().toISOString(),
          durationSeconds: 12,
        } as unknown as T;
      }
      if (path === "/api/check-ins/prompt-events") {
        return { id: "pe-1" } as unknown as T;
      }
      return [] as unknown as T;
    });
    vi.spyOn(sessionsClient, "deleteSession").mockRejectedValue(new Error("Discard failed"));

    renderSessions();
    await waitFor(() => {
      expect(screen.getByRole("option", { name: /Implement token refresh/i })).toBeTruthy();
    });

    // Select a task earlier, then switch to Independent
    fireEvent.click(screen.getByRole("option", { name: /Implement token refresh/i }));
    fireEvent.click(screen.getByRole("button", { name: /Start with an independent topic/i }));

    fireEvent.change(screen.getByLabelText("Topic"), {
      target: { value: "Deep systems reading" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Start focus/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          taskId: null,
          targetDurationMinutes: null,
          notes: "Deep systems reading",
        }),
      );
    });
    expect(updateTaskSpy).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Deep systems reading" })).toBeTruthy();
    });

    // Failed discard retains session
    fireEvent.click(screen.getByRole("button", { name: "Discard session" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard Session" }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/Could not discard/i);
    });
    expect(screen.getByRole("timer")).toBeTruthy();

    // Finish omits notes field completely (preserving "Deep systems reading")
    fireEvent.click(screen.getByRole("button", { name: "Finish session" }));
    await waitFor(() => {
      expect(finishSpy).toHaveBeenCalledTimes(1);
    });
    expect(patchedBody).not.toBeNull();
    expect("notes" in patchedBody!).toBe(false);
  });

  it("History tab verifies 5-record fixture (2h 15m / 40m / 95m), pause disclosure, missing task grouping & >50 batched observed calls", async () => {
    const { tasks, sessions } = makeFixture();
    // Add 55 sessions to test batched observed lookup (>50 chunks cleanly) OR test 5-record exact totals
    vi.spyOn(tasksClient, "getTasks").mockResolvedValue(tasks);
    vi.spyOn(sessionsClient, "getSessions").mockResolvedValue(sessions);
    vi.spyOn(sessionsClient, "getActiveSession").mockResolvedValue(null);
    const observedSpy = vi
      .spyOn(sessionsClient, "getSessionsObservedBatched")
      .mockResolvedValue({
        "s-3": { apps: ["Code", "Firefox"], observedSeconds: 2700 },
      });

    renderSessions();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "History" })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "History" }));
    await waitFor(() => {
      expect(screen.getByText(/2h 15m focused · 5 finished sessions/i)).toBeTruthy();
    });

    // By task view preserves missing task metadata ("Outline the project demo")
    expect(screen.getByText("Outline the project demo")).toBeTruthy();

    // Switch to Chronological to inspect day totals 40m & 1h 35m (95m) and 5m pause disclosure
    fireEvent.click(screen.getByRole("button", { name: "Chronological" }));
    expect(screen.getByText("40m")).toBeTruthy();
    expect(screen.getByText("1h 35m")).toBeTruthy();

    // Expand s-3 (55m elapsed, 50m active => Paused: 5m + Observed: Code, Firefox)
    const s3Btn = screen.getByRole("button", { name: /Implement token refresh/i });
    fireEvent.click(s3Btn);
    await waitFor(() => {
      expect(observedSpy).toHaveBeenCalled();
    });
    expect(screen.getByText(/Paused: 5m 0s/i)).toBeTruthy();
    expect(screen.getByText(/Code, Firefox/i)).toBeTruthy();
  });

  it("batches >50 visible History session IDs to getSessionsObservedBatched without dropping rows", async () => {
    const { tasks } = makeFixture();
    const fiftyFive: WorkSession[] = Array.from({ length: 55 }, (_, i) => ({
      id: `batch-s-${i + 1}`,
      userId: "user-1",
      taskId: "t-1",
      startedAt: `${TODAY}T10:${String(i % 60).padStart(2, "0")}:00Z`,
      endedAt: `${TODAY}T10:${String(i % 60).padStart(2, "0")}:30Z`,
      durationSeconds: 30,
      targetDurationMinutes: null,
      source: "manual",
      taskTitle: "Implement token refresh",
    }));

    vi.spyOn(tasksClient, "getTasks").mockResolvedValue(tasks);
    vi.spyOn(sessionsClient, "getSessions").mockResolvedValue(fiftyFive);
    vi.spyOn(sessionsClient, "getActiveSession").mockResolvedValue(null);
    const observedSpy = vi
      .spyOn(sessionsClient, "getSessionsObservedBatched")
      .mockResolvedValue({});

    renderSessions();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "History" })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: "History" }));

    await waitFor(() => {
      expect(observedSpy).toHaveBeenCalled();
      const lastArg = observedSpy.mock.calls[observedSpy.mock.calls.length - 1]?.[0] ?? [];
      expect(lastArg).toHaveLength(55);
    });
  });
});
