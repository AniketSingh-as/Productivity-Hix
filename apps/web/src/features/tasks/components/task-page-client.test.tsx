// @vitest-environment jsdom
/**
 * Board stability & flash regression guard (Phase 2 correction):
 * - Once tasks resolve (including []), background refetches NEVER unmount the
 *   Board wrapper or columns into a loading skeleton.
 * - Initial query failure renders an explicit Retry alert instead of flashing
 *   between an empty Board and "Loading tasks".
 * - Background refresh failure keeps the mounted Board visible and recovers
 *   cleanly when subsequent refetch succeeds.
 * - Search "/" shortcut respects active text inputs.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Task } from "@repo/types";
import { TaskPageClient } from "./task-page-client";
import * as tasksClient from "../api/client";

vi.mock("@features/sessions/api/queries", () => ({
  useSessionsList: () => ({ data: [] }),
  sessionQueries: {
    all: () => ["sessions"],
    lists: () => ["sessions", "list"],
    active: () => ["sessions", "active"],
  },
}));

vi.mock("@features/sessions/api/mutations", () => ({
  useStartTaskSessionMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useEndTaskSessionMutation: () => ({ mutate: vi.fn(), isPending: false }),
  usePauseSessionMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useResumeSessionMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteSessionMutation: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("@features/today/api/queries", () => ({
  useTodayPlan: () => ({ data: null }),
}));

function makeTask(overrides: Partial<Task>): Task {
  return {
    id: "t1",
    userId: "u1",
    title: "Implement token refresh",
    description: null,
    status: "todo",
    priority: "high",
    plannedDurationMinutes: 60,
    plannedStart: null,
    actualDurationSeconds: 0,
    dueAt: null,
    completedAt: null,
    goalId: null,
    goalTitle: null,
    productiveDate: null,
    createdAt: "2026-12-16T08:00:00.000Z",
    updatedAt: "2026-12-16T08:00:00.000Z",
    sessionsCount: 0,
    hasActiveSession: false,
    ...overrides,
  } as Task;
}

function createTestClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });
}

describe("TaskPageClient: flash prevention, error recovery & interactions", () => {
  beforeEach(() => {
    window.localStorage.clear();
    if (!window.matchMedia) {
      Object.defineProperty(window, "matchMedia", {
        writable: true,
        value: vi.fn().mockImplementation((query: string) => ({
          matches: true,
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        })),
      });
    }
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("keeps the same Board DOM container mounted during slow background refetches and updates on real data change", async () => {
    let callCount = 0;
    let resolveSlowRefetch: ((val: Task[]) => void) | null = null;
    const initialTasks = [makeTask({ id: "task-1", title: "Review API validation" })];

    vi.spyOn(tasksClient, "getTasks").mockImplementation(() => {
      callCount += 1;
      if (callCount === 1) return Promise.resolve(initialTasks);
      return new Promise<Task[]>((resolve) => {
        resolveSlowRefetch = resolve;
      });
    });

    const qc = createTestClient();
    render(
      <QueryClientProvider client={qc}>
        <TaskPageClient />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Review API validation")).toBeTruthy();
    });

    const backlogLaneBefore = screen.getByLabelText(/Backlog column/i);

    // Trigger background refetch while query is still pending slow response
    await act(async () => {
      void qc.invalidateQueries({ queryKey: ["tasks", "list"] });
    });

    // Lane DOM identity must stay mounted without falling back to a loading skeleton
    expect(screen.queryByRole("status", { name: "Loading tasks" })).toBeNull();
    expect(screen.getByLabelText(/Backlog column/i)).toBe(backlogLaneBefore);
    expect(screen.getByText("Review API validation")).toBeTruthy();

    // Complete refetch with an external task update
    await act(async () => {
      resolveSlowRefetch?.([
        ...initialTasks,
        makeTask({ id: "task-2", title: "External synced task" }),
      ]);
    });

    await waitFor(() => {
      expect(screen.getByText("External synced task")).toBeTruthy();
    });
    expect(screen.getByLabelText(/Backlog column/i)).toBe(backlogLaneBefore);
  });

  it("preserves resolved Board on background refresh failure and recovers on Retry", async () => {
    let shouldFail = false;
    const populated = [makeTask({ id: "task-1", title: "Persist across error" })];

    vi.spyOn(tasksClient, "getTasks").mockImplementation(() => {
      if (shouldFail) return Promise.reject(new Error("500 Server Error"));
      return Promise.resolve(populated);
    });

    const qc = createTestClient();
    render(
      <QueryClientProvider client={qc}>
        <TaskPageClient />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Persist across error")).toBeTruthy();
    });

    shouldFail = true;
    await act(async () => {
      await qc.refetchQueries({ queryKey: ["tasks", "list"] });
    });

    await waitFor(() => {
      expect(screen.getByText(/Could not refresh tasks/i)).toBeTruthy();
    });
    // Board remains mounted & interactive
    expect(screen.getByText("Persist across error")).toBeTruthy();

    // Recover
    shouldFail = false;
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Could not refresh tasks/i)).toBeNull();
    });
    expect(screen.getByText("Persist across error")).toBeTruthy();
  });

  it("shows explicit error state with Retry on initial failure rather than flashing empty columns", async () => {
    vi.spyOn(tasksClient, "getTasks").mockRejectedValue(new Error("Authentication required"));

    const qc = createTestClient();
    render(
      <QueryClientProvider client={qc}>
        <TaskPageClient />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Unable to load tasks")).toBeTruthy();
    });
    expect(screen.queryByLabelText(/Backlog column/i)).toBeNull();
  });

  it("renders empty workspace composer without duplicate header Add task button", async () => {
    vi.spyOn(tasksClient, "getTasks").mockResolvedValue([]);

    const qc = createTestClient();
    render(
      <QueryClientProvider client={qc}>
        <TaskPageClient />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Add your first task")).toBeTruthy();
    });
    expect(screen.getByLabelText(/Today column, 0 tasks/i)).toBeTruthy();
    // Only the empty composer's submit "Add task" button is present, not the header CTA
    expect(screen.getAllByRole("button", { name: /Add task/i })).toHaveLength(1);
  });

  it("triggers '/' search shortcut outside inputs and filters/clears cleanly", async () => {
    vi.spyOn(tasksClient, "getTasks").mockResolvedValue([
      makeTask({ id: "t1", title: "Alpha task" }),
      makeTask({ id: "t2", title: "Beta task" }),
    ]);

    const qc = createTestClient();
    render(
      <QueryClientProvider client={qc}>
        <TaskPageClient />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Alpha task")).toBeTruthy();
    });

    const search = screen.getByLabelText("Search tasks") as HTMLInputElement;
    fireEvent.keyDown(document.body, { key: "/" });
    expect(document.activeElement).toBe(search);

    fireEvent.change(search, { target: { value: "nonexistent-xyz" } });
    expect(screen.getByText("No matching tasks")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByText("Alpha task")).toBeTruthy();
    expect(screen.getByText("Beta task")).toBeTruthy();
  });
});
