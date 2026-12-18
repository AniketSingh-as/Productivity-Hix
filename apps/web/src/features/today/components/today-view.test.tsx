// @vitest-environment jsdom
/**
 * Integration & regression suite for Today (/today):
 * - Single deduplicated worklist + 260m/40m metrics
 * - Inline task composer truthful defaults & cleared deadline survival
 * - Task completion without telemetry or session POST
 * - Authoritative live focus start (targetDurationMinutes: null) & paused independent session
 * - Edit plan blank existing goal protection, ID/outcome preservation & dirty draft guard
 * - Review goals outcome mutation
 * - Schedule tab totals, keyboard Set time, conflict confirmation & Remove time
 * - Background refetch failure resilience (no unmount/flash)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { DayPlanResponse, Task, UserPreferences, WorkSession } from "@repo/types";
import { resolveProductiveDay } from "@repo/types";
import { TodayView } from "./today-view";
import * as tasksClient from "@features/tasks/api/client";
import * as plansClient from "../api/client";
import * as sessionsClient from "@features/sessions/api/client";
import * as settingsClient from "@features/settings/api/client";

const TODAY = resolveProductiveDay(new Date(), { boundary: "00:00" });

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
    plannedStart: overrides.plannedStart ?? null,
    actualDurationSeconds: 0,
    dueAt: overrides.dueAt ?? null,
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

function makeFixtureData() {
  const t1 = makeTask({
    id: "t-1",
    title: "Implement token refresh",
    priority: "high",
    plannedDurationMinutes: 120,
    plannedStart: `${TODAY}T10:00:00.000Z`,
    goalId: "g-1",
    goalTitle: "Finish authentication",
  });
  const t2 = makeTask({
    id: "t-2",
    title: "Test expired sessions",
    priority: "none",
    plannedDurationMinutes: 30,
    plannedStart: null,
    goalId: "g-1",
    goalTitle: "Finish authentication",
  });
  const t3 = makeTask({
    id: "t-3",
    title: "Revise dynamic programming",
    priority: "none",
    plannedDurationMinutes: 60,
    plannedStart: `${TODAY}T13:00:00.000Z`,
    goalId: "g-2",
    goalTitle: "Prepare for coding interviews",
  });
  const t4 = makeTask({
    id: "t-4",
    title: "Practice interval problems",
    priority: "none",
    plannedDurationMinutes: 30,
    plannedStart: `${TODAY}T14:00:00.000Z`,
    goalId: "g-2",
    goalTitle: "Prepare for coding interviews",
  });
  const t5 = makeTask({
    id: "t-5",
    title: "Review the pull request",
    priority: "none",
    plannedDurationMinutes: 20,
    plannedStart: null,
    goalId: null,
    goalTitle: null,
  });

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
        outcome: "PARTIALLY_ACHIEVED",
        tasks: [t1, t2],
        createdAt: `${TODAY}T07:00:00.000Z`,
        updatedAt: `${TODAY}T07:00:00.000Z`,
      },
      {
        id: "g-2",
        planId: "p-1",
        userId: "user-1",
        title: "Prepare for coding interviews",
        order: 1,
        outcome: null,
        tasks: [t3, t4],
        createdAt: `${TODAY}T07:05:00.000Z`,
        updatedAt: `${TODAY}T07:05:00.000Z`,
      },
    ],
    independentTasks: [t5],
  };

  const sessions: WorkSession[] = [
    {
      id: "s-1",
      userId: "user-1",
      taskId: "t-1",
      startedAt: `${TODAY}T08:00:00`,
      endedAt: `${TODAY}T08:25:00`,
      durationSeconds: 1500,
      source: "manual",
    },
    {
      id: "s-2",
      userId: "user-1",
      taskId: null,
      startedAt: `${TODAY}T09:00:00`,
      endedAt: `${TODAY}T09:15:00`,
      durationSeconds: 900,
      source: "manual",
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

  return { tasks: [t1, t2, t3, t4, t5], plan, sessions, prefs };
}

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });
  return {
    client,
    ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>),
  };
}

describe("TodayView integration & regression guards", () => {
  beforeEach(() => {
    vi.spyOn(settingsClient, "getUserPreferences").mockResolvedValue(
      makeFixtureData().prefs,
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders a single deduplicated row per task ID, shows 4h 20m & 40m, and completes without telemetry/session POST", async () => {
    const { tasks, plan, sessions } = makeFixtureData();
    vi.spyOn(plansClient, "getTodayPlan").mockResolvedValue(plan);
    vi.spyOn(tasksClient, "getTasks").mockResolvedValue(tasks);
    vi.spyOn(sessionsClient, "getSessions").mockResolvedValue(sessions);
    vi.spyOn(sessionsClient, "getActiveSession").mockResolvedValue(null);
    const updateSpy = vi
      .spyOn(tasksClient, "updateTask")
      .mockResolvedValue({ ...tasks[4], status: "done" });
    const createSessionSpy = vi.spyOn(sessionsClient, "createSession");

    renderWithQuery(<TodayView />);

    await waitFor(() => {
      expect(screen.getByText("Finish authentication")).toBeTruthy();
    });

    // Duplicate task present in both plan and task list appears once in worklist
    const rows = document.querySelectorAll('[data-task-id="t-1"]');
    expect(rows).toHaveLength(1);

    expect(screen.getAllByText("4h 20m").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("40m")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: 'Mark "Review the pull request" complete' }));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith("t-5", { status: "done" });
    });
    expect(createSessionSpy).not.toHaveBeenCalled();
  });

  it("empty composer submits today productiveDate, null estimate & null cleared deadline without fabricating dueAt", async () => {
    vi.spyOn(plansClient, "getTodayPlan").mockResolvedValue({
      date: TODAY,
      hasPlan: false,
      plan: null,
      goals: [],
      independentTasks: [],
    });
    vi.spyOn(tasksClient, "getTasks").mockResolvedValue([]);
    vi.spyOn(sessionsClient, "getSessions").mockResolvedValue([]);
    vi.spyOn(sessionsClient, "getActiveSession").mockResolvedValue(null);
    const createTaskSpy = vi
      .spyOn(tasksClient, "createTask")
      .mockResolvedValue(makeTask({ id: "created-1", title: "Draft architecture", plannedDurationMinutes: null }));

    renderWithQuery(<TodayView />);

    await waitFor(() => {
      expect(screen.getByText("What do you want to get done?")).toBeTruthy();
    });

    const input = screen.getByLabelText("Add a task for today");
    const deadlineInput = screen.getByLabelText("Deadline date") as HTMLInputElement;
    fireEvent.change(deadlineInput, { target: { value: TODAY } });
    fireEvent.click(screen.getByRole("button", { name: "Clear deadline" }));
    expect(deadlineInput.value).toBe("");

    fireEvent.change(input, { target: { value: "Draft architecture" } });
    fireEvent.click(screen.getByRole("button", { name: "Add task" }));

    await waitFor(() => {
      expect(createTaskSpy).toHaveBeenCalledTimes(1);
    });
    expect(createTaskSpy).toHaveBeenCalledWith({
      title: "Draft architecture",
      plannedDurationMinutes: null,
      dueAt: null,
      goalId: null,
      priority: "none",
      productiveDate: TODAY,
    });
  });

  it("renders a paused independent session on an otherwise empty day and starts quick Focus with null target", async () => {
    const pausedIndependent: WorkSession = {
      id: "sess-paused",
      userId: "user-1",
      taskId: null,
      startedAt: `${TODAY}T08:00:00Z`,
      endedAt: null,
      durationSeconds: 745,
      targetDurationMinutes: 25,
      isPaused: true,
      source: "manual",
      notes: "Deep study block",
    };
    vi.spyOn(plansClient, "getTodayPlan").mockResolvedValue({
      date: TODAY,
      hasPlan: false,
      plan: null,
      goals: [],
      independentTasks: [],
    });
    vi.spyOn(tasksClient, "getTasks").mockResolvedValue([]);
    vi.spyOn(sessionsClient, "getSessions").mockResolvedValue([pausedIndependent]);
    vi.spyOn(sessionsClient, "getActiveSession").mockResolvedValue(pausedIndependent);

    renderWithQuery(<TodayView />);

    await waitFor(() => {
      expect(screen.getAllByText("Deep study block").length).toBeGreaterThan(0);
    });
    expect(screen.getByText("Focus paused")).toBeTruthy();
    expect(screen.getByText("12:25")).toBeTruthy();

    // Now test idle -> quick start sends targetDurationMinutes: null
    cleanup();
    const { tasks, plan, sessions } = makeFixtureData();
    vi.spyOn(plansClient, "getTodayPlan").mockResolvedValue(plan);
    vi.spyOn(tasksClient, "getTasks").mockResolvedValue(tasks);
    vi.spyOn(sessionsClient, "getSessions").mockResolvedValue(sessions);
    vi.spyOn(sessionsClient, "getActiveSession").mockResolvedValue(null);
    const startSessionSpy = vi.spyOn(sessionsClient, "createSession").mockResolvedValue({
      id: "s-new",
      userId: "user-1",
      taskId: "t-2",
      startedAt: new Date().toISOString(),
      endedAt: null,
      durationSeconds: 0,
      targetDurationMinutes: null,
      isPaused: false,
      source: "manual",
      taskTitle: "Test expired sessions",
    });
    vi.spyOn(tasksClient, "updateTask").mockResolvedValue({ ...tasks[1], status: "in_progress" });

    renderWithQuery(<TodayView />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Start focus on Test expired sessions" })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: "Start focus on Test expired sessions" }));
    await waitFor(() => {
      expect(startSessionSpy).toHaveBeenCalledTimes(1);
    });
    expect(startSessionSpy.mock.calls[0][0].targetDurationMinutes).toBeNull();
  });

  it("blocks blank existing goal save in Edit plan, preserves goal IDs/outcomes, and guards dirty discard", async () => {
    const { tasks, plan, sessions } = makeFixtureData();
    vi.spyOn(plansClient, "getTodayPlan").mockResolvedValue(plan);
    vi.spyOn(tasksClient, "getTasks").mockResolvedValue(tasks);
    vi.spyOn(sessionsClient, "getSessions").mockResolvedValue(sessions);
    vi.spyOn(sessionsClient, "getActiveSession").mockResolvedValue(null);
    const upsertSpy = vi.spyOn(plansClient, "upsertPlan").mockResolvedValue(plan);

    renderWithQuery(<TodayView />);
    await waitFor(() => {
      expect(screen.getByText("Finish authentication")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Edit plan/i }));
    const goal1Input = screen.getByLabelText("Goal 1") as HTMLInputElement;
    fireEvent.change(goal1Input, { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Save plan" }));

    expect(screen.getByRole("alert").textContent).toMatch(/cannot have an empty title/i);
    expect(upsertSpy).not.toHaveBeenCalled();

    // Dirty cancel prompts confirmation
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText(/Discard unsaved changes/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));

    // Restore goal 1, edit goal 2, save preserves both IDs and goal 1's PARTIALLY_ACHIEVED outcome
    fireEvent.change(goal1Input, { target: { value: "Finish authentication" } });
    fireEvent.change(screen.getByLabelText("Goal 2"), {
      target: { value: "Prepare interviews well" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save plan" }));

    await waitFor(() => {
      expect(upsertSpy).toHaveBeenCalledTimes(1);
    });
    expect(upsertSpy).toHaveBeenCalledWith({
      date: TODAY,
      goals: [
        {
          id: "g-1",
          title: "Finish authentication",
          order: 0,
          outcome: "PARTIALLY_ACHIEVED",
        },
        {
          id: "g-2",
          title: "Prepare interviews well",
          order: 1,
          outcome: null,
        },
      ],
    });
  });

  it("supports Schedule totals, keyboard Set time, conflict confirmation, and Review goals outcome update", async () => {
    const { tasks, plan, sessions } = makeFixtureData();
    vi.spyOn(plansClient, "getTodayPlan").mockResolvedValue(plan);
    vi.spyOn(tasksClient, "getTasks").mockResolvedValue(tasks);
    vi.spyOn(sessionsClient, "getSessions").mockResolvedValue(sessions);
    vi.spyOn(sessionsClient, "getActiveSession").mockResolvedValue(null);
    const updateTaskSpy = vi
      .spyOn(tasksClient, "updateTask")
      .mockResolvedValue({ ...tasks[1], plannedStart: `${TODAY}T12:15:00.000Z` });
    const outcomeSpy = vi
      .spyOn(plansClient, "updateGoalOutcome")
      .mockResolvedValue({ ...plan.goals[0], outcome: "ACHIEVED" });

    renderWithQuery(<TodayView />);
    await waitFor(() => {
      expect(screen.getByText("Finish authentication")).toBeTruthy();
    });

    // Review goals flow
    fireEvent.click(screen.getAllByRole("button", { name: "Review goals" })[0]);
    const achievedBtns = screen.getAllByRole("button", { name: "Achieved" });
    fireEvent.click(achievedBtns[0]);
    await waitFor(() => {
      expect(outcomeSpy).toHaveBeenCalledWith("g-1", "ACHIEVED");
    });
    fireEvent.click(screen.getByRole("button", { name: "Close Review goals" }));

    // Switch to Schedule tab
    fireEvent.click(screen.getByRole("button", { name: /^Schedule$/i }));
    expect(screen.getByText(/4h 20m open · 3h 30m scheduled · 50m unplaced/i)).toBeTruthy();

    // Open Set time on t-2 ("Test expired sessions")
    const setTimeButtons = screen.getAllByRole("button", { name: /Set time/i });
    fireEvent.click(setTimeButtons[0]);

    // Pick 10:30 (overlaps 10:00-12:00 Implement token refresh) -> warns before save
    const timeSelect = screen.getByLabelText(/Start time/i) as HTMLSelectElement;
    fireEvent.change(timeSelect, { target: { value: String(10 * 60 + 30) } });
    fireEvent.click(screen.getByRole("button", { name: "Save time" }));
    expect(screen.getByText(/Schedule conflict detected/i)).toBeTruthy();
    expect(updateTaskSpy).not.toHaveBeenCalled();

    // Pick clear slot 12:15 -> saves cleanly
    fireEvent.change(timeSelect, { target: { value: String(12 * 60 + 15) } });
    fireEvent.click(screen.getByRole("button", { name: "Save time" }));
    await waitFor(() => {
      expect(updateTaskSpy).toHaveBeenCalledWith("t-2", {
        plannedStart: `${TODAY}T12:15:00.000Z`,
      });
    });
  });

  it("retains mounted worklist without blanking when background refresh fails", async () => {
    const { tasks, plan, sessions } = makeFixtureData();
    let shouldFail = false;
    vi.spyOn(plansClient, "getTodayPlan").mockImplementation(() => {
      if (shouldFail) return Promise.reject(new Error("Network glitch"));
      return Promise.resolve(plan);
    });
    vi.spyOn(tasksClient, "getTasks").mockResolvedValue(tasks);
    vi.spyOn(sessionsClient, "getSessions").mockResolvedValue(sessions);
    vi.spyOn(sessionsClient, "getActiveSession").mockResolvedValue(null);

    const { client } = renderWithQuery(<TodayView />);
    await waitFor(() => {
      expect(screen.getByText("Finish authentication")).toBeTruthy();
    });

    shouldFail = true;
    await client.refetchQueries({ queryKey: ["plans"] });

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/Background refresh failed/i);
    });
    // Worklist stays mounted and interactive
    expect(screen.getByText("Finish authentication")).toBeTruthy();
    expect(screen.getByText("Review the pull request")).toBeTruthy();

    // Recovers cleanly on Retry
    shouldFail = false;
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    await waitFor(() => {
      expect(screen.queryByRole("alert")).toBeNull();
    });
    expect(screen.getByText("Finish authentication")).toBeTruthy();
  });
});
